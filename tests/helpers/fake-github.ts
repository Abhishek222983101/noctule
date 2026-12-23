// A real http server that stands in for GitHub in the gate's tests: bare git
// repositories on disk, answered through `git http-backend`; pull request
// state in memory; failures at a chosen request (the write is done, then the
// connection is dropped — what a kill between write and answer looks like);
// and a count of every write.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

export type FakePullRequest = {
  number: number;
  branch: string;
  base: string;
  title: string;
  body: string;
  state: "open" | "closed";
  merged: boolean;
  mergeCommitSha: string | null;
  mergedHeadSha: string | null;
  // The next GETs of this pull request answer mergeable null this often.
  mergeableNullLeft: number;
  // mergeable false: a conflict.
  conflicted: boolean;
  // A lie the next answers tell about the head, to test what the gate does
  // with an answer that is not a full commit id.
  headOverride: string | null;
};

export type FakeFailure = {
  method: string;
  pathIncludes: string;
  // The nth time a request matching arrives; 1 is the first.
  occurrence: number;
  action: "drop-after-write" | "status";
  status?: number;
};

export type FakeGitHub = {
  origin: string;
  writes(): number;
  requests(pathIncludes: string): number;
  authHeaders(): string[];
  failWith(failure: FakeFailure): void;
  clearFailures(): void;
  pull(number: number): FakePullRequest | null;
  closePullRequest(number: number): void;
  makeNotMergeableYet(number: number, nullAnswers: number): void;
  makeConflicting(number: number): void;
  sabotagePullHead(number: number, sha: string): void;
  branchHead(owner: string, name: string, branch: string): Promise<string | null>;
  close(): Promise<void>;
};

type ProcessResult = { code: number; stdout: Buffer; stderr: string };

type Reply = { status: number; headers?: Record<string, string>; body: string | Buffer } | "drop";

type RepoState = { prs: FakePullRequest[]; nextNumber: number };

function runProcess(
  command: string,
  args: string[],
  options: { cwd?: string; input?: Buffer | null; env?: Record<string, string> },
): Promise<ProcessResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: options.cwd, env: { ...process.env, ...options.env } });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("close", (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err).toString("utf8"),
      });
    });
    child.stdin.end(options.input ?? null);
  });
}

function readBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function parseJsonBody(body: Buffer): Record<string, unknown> {
  const text = body.toString("utf8");
  if (text.trim() === "") return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// The answer of `git http-backend` is CGI: headers, a blank line, then the body.
function parseCgi(raw: Buffer): { status: number; headers: Record<string, string>; body: Buffer } {
  const separator = raw.indexOf("\r\n\r\n");
  const headerText = separator === -1 ? "" : raw.subarray(0, separator).toString("utf8");
  const body = separator === -1 ? raw : raw.subarray(separator + 4);
  const headers: Record<string, string> = {};
  let status = 200;
  for (const line of headerText.split("\r\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (name === "status") {
      const code = Number(value.split(" ")[0]);
      if (Number.isInteger(code) && code >= 200) status = code;
    } else {
      headers[name] = value;
    }
  }
  return { status, headers, body };
}

// A sha-shaped merge commit, so the tests can tell it from a branch head.
function fakeSha(number: number): string {
  return `cafe${number.toString(16).padStart(4, "0")}f00d${"a".repeat(28)}`;
}

export async function startFakeGitHub(): Promise<FakeGitHub> {
  const root = mkdtempSync(join(tmpdir(), "noctule-fake-github-"));
  const repos = new Map<string, RepoState>();
  const counts = new Map<string, number>();
  const auths: string[] = [];
  const failures: FakeFailure[] = [];
  const failureCounts = new Map<string, number>();
  let writes = 0;
  let origin = "http://127.0.0.1:0";

  function repoState(owner: string, name: string): RepoState {
    const key = `${owner}/${name}`;
    const found = repos.get(key);
    if (found !== undefined) return found;
    const created: RepoState = { prs: [], nextNumber: 1 };
    repos.set(key, created);
    return created;
  }

  async function ensureBare(owner: string, name: string): Promise<string> {
    const dir = join(root, owner, `${name}.git`);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
      await runProcess("git", ["init", "--bare", "-b", "main"], { cwd: dir });
      await runProcess("git", ["config", "http.receivepack", "true"], { cwd: dir });
    }
    return dir;
  }

  async function branchTip(dir: string, branch: string): Promise<string | null> {
    const result = await runProcess("git", ["rev-parse", "--verify", `refs/heads/${branch}`], { cwd: dir });
    return result.code === 0 ? result.stdout.toString("utf8").trim() : null;
  }

  async function refSnapshot(dir: string): Promise<string> {
    const result = await runProcess("git", ["for-each-ref", "--format=%(refname) %(objectname)"], {
      cwd: dir,
    });
    return result.stdout.toString("utf8");
  }

  async function pullJson(
    owner: string,
    name: string,
    pr: FakePullRequest,
  ): Promise<Record<string, unknown>> {
    let mergeable: boolean | null = true;
    if (!pr.merged && pr.mergeableNullLeft > 0) {
      pr.mergeableNullLeft -= 1;
      mergeable = null;
    }
    if (pr.conflicted) mergeable = false;
    const dir = await ensureBare(owner, name);
    const headSha =
      pr.headOverride ?? (pr.merged ? (pr.mergedHeadSha ?? "") : ((await branchTip(dir, pr.branch)) ?? ""));
    return {
      number: pr.number,
      state: pr.state,
      title: pr.title,
      body: pr.body,
      merged: pr.merged,
      mergeable,
      merge_commit_sha: pr.mergeCommitSha,
      head: { ref: pr.branch, sha: headSha },
      base: { ref: pr.base },
      html_url: `${origin}/${owner}/${name}/pull/${pr.number}`,
    };
  }

  function findFailure(method: string, path: string): FakeFailure | undefined {
    for (const failure of failures) {
      if (failure.method !== method || !path.includes(failure.pathIncludes)) continue;
      const key = `${method} ${failure.pathIncludes}`;
      const seen = (failureCounts.get(key) ?? 0) + 1;
      failureCounts.set(key, seen);
      return seen === failure.occurrence ? failure : undefined;
    }
    return undefined;
  }

  async function serveGit(
    url: URL,
    method: string,
    request: IncomingMessage,
    payload: Buffer,
    drop: boolean,
  ): Promise<Reply> {
    const match = /^(\/[^/]+)\/([^/]+?)(?:\.git)?\/(info\/refs|git-(?:upload|receive)-pack)$/.exec(
      url.pathname,
    );
    if (match === null) return { status: 404, body: '{"message":"no such git path"}' };
    const owner = (match[1] ?? "").slice(1);
    const name = match[2] ?? "";
    const tail = match[3] ?? "";
    const dir = await ensureBare(owner, name);
    const isWrite = method === "POST" && tail === "git-receive-pack";
    if (drop && !isWrite) return "drop";
    // A write is counted only when the refs change: git itself repeats a POST
    // whose answer was lost, and that repetition changes nothing.
    const env: Record<string, string> = {
      GIT_PROJECT_ROOT: root,
      GIT_HTTP_EXPORT_ALL: "1",
      PATH_INFO: url.pathname,
      REQUEST_METHOD: method,
      QUERY_STRING: url.search.startsWith("?") ? url.search.slice(1) : url.search,
      CONTENT_TYPE: request.headers["content-type"] ?? "",
      CONTENT_LENGTH: String(payload.length),
      REMOTE_USER: "noctule",
    };
    const protocol = request.headers["git-protocol"];
    if (typeof protocol === "string") env.GIT_PROTOCOL = protocol;
    const before = isWrite ? await refSnapshot(dir) : "";
    const result = await runProcess("git", ["http-backend"], {
      input: method === "GET" ? null : payload,
      env,
    });
    if (isWrite && (await refSnapshot(dir)) !== before) writes += 1;
    if (drop) return "drop";
    if (result.code !== 0 && result.stdout.length === 0) {
      return { status: 500, body: JSON.stringify({ message: result.stderr.slice(-500) }) };
    }
    const cgi = parseCgi(result.stdout);
    return { status: cgi.status, headers: cgi.headers, body: cgi.body };
  }

  async function serveApi(
    owner: string,
    name: string,
    tail: string,
    method: string,
    url: URL,
    body: Buffer,
    drop: boolean,
  ): Promise<Reply> {
    const state = repoState(owner, name);
    const input = parseJsonBody(body);
    if (tail === "pulls" && method === "GET") {
      const wanted = url.searchParams.get("state") ?? "open";
      const head = url.searchParams.get("head") ?? "";
      const list: Record<string, unknown>[] = [];
      for (const pr of state.prs) {
        if (wanted !== "all" && pr.state !== wanted) continue;
        if (head !== "" && head !== `${owner}:${pr.branch}` && head !== pr.branch) continue;
        list.push(await pullJson(owner, name, pr));
      }
      return { status: 200, body: JSON.stringify(list) };
    }
    if (tail === "pulls" && method === "POST") {
      const head = input.head;
      const base = input.base;
      if (typeof head !== "string" || typeof base !== "string") {
        return { status: 422, body: JSON.stringify({ message: "head and base are required" }) };
      }
      const dir = await ensureBare(owner, name);
      const tip = await branchTip(dir, head);
      if (tip === null) {
        return { status: 422, body: JSON.stringify({ message: `head branch ${head} does not exist` }) };
      }
      const pr: FakePullRequest = {
        number: state.nextNumber,
        branch: head,
        base,
        title: typeof input.title === "string" ? input.title : "",
        body: typeof input.body === "string" ? input.body : "",
        state: "open",
        merged: false,
        mergeCommitSha: null,
        mergedHeadSha: null,
        mergeableNullLeft: 0,
        conflicted: false,
        headOverride: null,
      };
      state.nextNumber += 1;
      state.prs.push(pr);
      writes += 1;
      if (drop) return "drop";
      return { status: 201, body: JSON.stringify(await pullJson(owner, name, pr)) };
    }
    const numberMatch = /^pulls\/(\d+)(?:\/merge)?$/.exec(tail);
    if (numberMatch !== null) {
      const number = Number(numberMatch[1]);
      const pr = state.prs.find((candidate) => candidate.number === number);
      if (pr === undefined) return { status: 404, body: JSON.stringify({ message: "Not Found" }) };
      if (method === "GET") {
        return { status: 200, body: JSON.stringify(await pullJson(owner, name, pr)) };
      }
      if (method === "PUT" && tail.endsWith("/merge")) {
        if (pr.merged || pr.state !== "open") {
          return { status: 405, body: JSON.stringify({ message: "pull request is not mergeable" }) };
        }
        const dir = await ensureBare(owner, name);
        const tip = await branchTip(dir, pr.branch);
        if (input.sha !== tip) {
          return {
            status: 409,
            body: JSON.stringify({
              message: "Head branch was modified. Review the pull request's commits",
            }),
          };
        }
        pr.merged = true;
        pr.mergedHeadSha = tip;
        pr.mergeCommitSha = fakeSha(number);
        writes += 1;
        if (drop) return "drop";
        return { status: 200, body: JSON.stringify({ merged: true, sha: pr.mergeCommitSha }) };
      }
    }
    return { status: 404, body: JSON.stringify({ message: "Not Found" }) };
  }

  const server = createServer((request, response) => {
    void handle(request, response);
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const method = request.method ?? "GET";
    const raw = await readBody(request);
    counts.set(`${method} ${url.pathname}`, (counts.get(`${method} ${url.pathname}`) ?? 0) + 1);
    const auth = request.headers.authorization;
    if (typeof auth === "string") auths.push(auth);
    const failure = findFailure(method, url.pathname);
    if (failure !== undefined && failure.action === "status") {
      response.writeHead(failure.status ?? 500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ message: "injected failure" }));
      return;
    }
    const drop = failure?.action === "drop-after-write";
    let payload = raw;
    if ((request.headers["content-encoding"] ?? "") === "gzip") payload = gunzipSync(raw);
    let reply: Reply;
    if (/(?:^|\/)(?:info\/refs|git-(?:upload|receive)-pack)$/.test(url.pathname)) {
      reply = await serveGit(url, method, request, payload, drop);
    } else {
      const apiMatch = /^\/repos\/([^/]+)\/([^/]+)\/(.+)$/.exec(url.pathname);
      reply =
        apiMatch === null
          ? { status: 404, body: JSON.stringify({ message: "Not Found" }) }
          : await serveApi(
              apiMatch[1] ?? "",
              apiMatch[2] ?? "",
              apiMatch[3] ?? "",
              method,
              url,
              payload,
              drop,
            );
    }
    if (reply === "drop") {
      request.socket.destroy();
      return;
    }
    response.writeHead(reply.status, {
      "content-type": "application/json; charset=utf-8",
      ...reply.headers,
    });
    response.end(reply.body);
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = address !== null && typeof address === "object" ? address.port : 0;
  origin = `http://127.0.0.1:${port}`;

  return {
    origin,
    writes: () => writes,
    requests: (pathIncludes: string) => {
      let total = 0;
      for (const [key, count] of counts) {
        if (key.includes(pathIncludes)) total += count;
      }
      return total;
    },
    authHeaders: () => [...auths],
    failWith: (failure: FakeFailure) => {
      failures.push(failure);
    },
    clearFailures: () => {
      failures.length = 0;
      failureCounts.clear();
    },
    pull: (number: number) => {
      for (const state of repos.values()) {
        const found = state.prs.find((candidate) => candidate.number === number);
        if (found !== undefined) return { ...found };
      }
      return null;
    },
    closePullRequest: (number: number) => {
      for (const state of repos.values()) {
        const found = state.prs.find((candidate) => candidate.number === number);
        if (found !== undefined) found.state = "closed";
      }
    },
    makeNotMergeableYet: (number: number, nullAnswers: number) => {
      for (const state of repos.values()) {
        const found = state.prs.find((candidate) => candidate.number === number);
        if (found !== undefined) found.mergeableNullLeft = nullAnswers;
      }
    },
    makeConflicting: (number: number) => {
      for (const state of repos.values()) {
        const found = state.prs.find((candidate) => candidate.number === number);
        if (found !== undefined) found.conflicted = true;
      }
    },
    sabotagePullHead: (number: number, sha: string) => {
      for (const state of repos.values()) {
        const found = state.prs.find((candidate) => candidate.number === number);
        if (found !== undefined) found.headOverride = sha;
      }
    },
    branchHead: async (owner: string, name: string, branch: string) =>
      branchTip(await ensureBare(owner, name), branch),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          rmSync(root, { recursive: true, force: true });
          resolve();
        });
      }),
  };
}
