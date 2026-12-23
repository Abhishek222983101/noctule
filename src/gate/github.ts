// Part 4.3: the gate's GitHub side. It pushes our branch, opens the pull
// request and merges it — always looking before it makes, and never forcing.
// The repository name is fixed in the app's settings and checked before any
// request; a git folder whose origin is another repository is refused. The
// token reaches git only as an http extraHeader in the environment
// (GIT_CONFIG_COUNT) and the API only in a header — never in an address, an
// argument or .git/config. See SYSTEM-ARCHITECTURE.md §13–14 and
// THREAT-MODEL.md risk 10.

import { type GitEnv, runGit } from "../bench/git.ts";
import { CHECKS, type CheckId, type CheckState } from "../canon.ts";
import { requestJson } from "./http.ts";

export type GitHubOptions = {
  repo: string; // "owner/name"
  token: string;
  api?: string; // default https://api.github.com
  // Where git may send. ls-remote and push go to `${gitBase}/${repo}.git`, an
  // address built here, never to the folder's own remote; default github.com.
  // Plain http is refused, except for 127.0.0.1 in tests.
  gitBase?: string;
  allowed: readonly string[];
  // How long a merge may keep asking whether the pull request is mergeable,
  // and how often. The defaults are what the night runs with.
  mergeableWaitMs?: number;
  mergeablePollMs?: number;
};

export type GitHub = {
  pushBranch(dir: string, branch: string, commit: string): Promise<{ made: boolean }>;
  openPullRequest(input: {
    branch: string;
    base: string;
    title: string;
    body: string;
  }): Promise<{ made: boolean; number: number; url: string }>;
  merge(number: number, commit: string): Promise<{ made: boolean }>;
};

export type PullRequestBodyInput = {
  job: string;
  whatWasWrong: string;
  heardBefore: string;
  heardAfter: string;
  checks: Record<CheckId, CheckState>;
  howToRepeat: string;
};

const DEFAULT_API = "https://api.github.com";
const DEFAULT_GIT_BASE = "https://github.com";
const BRANCH_PREFIX = "noctule/";
const MERGE_WAIT_MS = 30_000;
const MERGE_POLL_MS = 500;

type PullJson = {
  number: number;
  state: string;
  merged: boolean;
  mergeable: boolean | null;
  merge_commit_sha: string | null;
  head: { ref: string; sha: string };
  base: { ref: string };
  html_url: string;
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// The place a remote address names: its host (with port) and its owner/name.
// Works for https://host/owner/name.git and for git@host:owner/name.git.
// Null when the address does not name a repository.
function remotePlace(url: string): { host: string; repo: string } | null {
  const withoutScheme = url.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const withoutUser = withoutScheme.replace(/^[^/@]+@/, "");
  const hostMatch = /^([^/:?#]+)(?::(\d+))?[:/]/.exec(withoutUser);
  if (hostMatch === null) return null;
  const host = hostMatch[2] !== undefined ? `${hostMatch[1]}:${hostMatch[2]}` : (hostMatch[1] ?? "");
  const parts = withoutUser
    .slice(hostMatch[0].length)
    .replace(/\.git$/i, "")
    .split("/")
    .filter((part) => part !== "");
  if (parts.length < 2) return null;
  const owner = parts[parts.length - 2];
  const name = parts[parts.length - 1];
  if (owner === undefined || name === undefined) return null;
  return { host, repo: `${owner}/${name}`.toLowerCase() };
}

// Plain http leaks the token to anyone on the way; only 127.0.0.1 (tests) may.
function refusePlainHttp(url: string, what: string): void {
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(url)?.[1]?.toLowerCase() ?? "";
  const host = remotePlace(url)?.host ?? "";
  if (scheme === "http" && !host.startsWith("127.0.0.1")) {
    throw new Error(`refused: ${what} (${url}) is plain http; only 127.0.0.1 may use it`);
  }
}

// Page text may not make html, links, mentions or issue references. Entities
// render as the original character; ":" and "." are escaped so no bare address
// turns into a link, except where none can start: at the end of a word, and a
// "." inside an amount; back-ticks are escaped so they cannot open code spans or
// break the escaping; a zero-width space after "@", "#" and "GH-" breaks
// mentions and references; line breaks become spaces so no new block can
// start; "|" is escaped so no table cell can be forged.
export function escapePageText(text: string): string {
  // The zero-width spaces go in first: they must sit after the raw "@", "#"
  // and "GH-", not after the "#" of an entity the escaping creates.
  return text
    .replaceAll(/\r\n|\r|\n/g, " ")
    .replaceAll("GH-", "GH-\u200b")
    .replaceAll("@", "@\u200b")
    .replaceAll("#", "#\u200b")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("[", "&#91;")
    .replaceAll("]", "&#93;")
    .replaceAll(/:(?!\s|$)/g, "&#58;")
    .replaceAll(/\.(?!\s|$)/g, (_dot, at: number, all: string) =>
      /^\d\.\d$/.test(all.slice(at - 1, at + 2)) ? "." : "&#46;",
    )
    .replaceAll("|", "&#124;")
    .replaceAll("`", "&#96;");
}

export function bodyFor(input: PullRequestBodyInput): string {
  const rows = CHECKS.map(
    (check) => `| ${check.id} | ${escapePageText(check.question)} | ${input.checks[check.id]} |`,
  );
  return [
    `## Noctule: ${escapePageText(input.job)}`,
    "",
    `**What was wrong:** ${escapePageText(input.whatWasWrong)}`,
    "",
    `**What the Ear heard before:** ${escapePageText(input.heardBefore)}`,
    "",
    `**What the Ear heard after:** ${escapePageText(input.heardAfter)}`,
    "",
    "## The seven checks",
    "",
    "| Check | Question | State |",
    "| --- | --- | --- |",
    ...rows,
    "",
    "## How to repeat it",
    "",
    escapePageText(input.howToRepeat),
    "",
  ].join("\n");
}

function assertBranch(branch: string): string {
  if (!branch.startsWith(BRANCH_PREFIX)) {
    throw new Error(`refused: branch "${branch}" must start with "${BRANCH_PREFIX}"`);
  }
  const rest = branch.slice(BRANCH_PREFIX.length);
  if (rest === "" || rest.startsWith("-") || rest.includes("..") || !/^[\w./-]+$/.test(rest)) {
    throw new Error(`refused: branch "${branch}" is not a branch we may push`);
  }
  return branch;
}

function assertRef(ref: string, what: string): string {
  if (!/^[\w][\w./-]*$/.test(ref) || ref.includes("..")) {
    throw new Error(`refused: ${what} "${ref}" is not a ref we accept`);
  }
  return ref;
}

// Every commit this gate names or reads is a full 40-character id; anything
// else is refused, never compared.
function assertCommit(commit: string): string {
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error(`refused: "${commit}" is not a full 40-character commit id`);
  }
  return commit;
}

function fullSha(value: string, what: string): string {
  if (!/^[0-9a-f]{40}$/.test(value)) {
    throw new Error(`refused: ${what} "${value}" is not a full 40-character commit id`);
  }
  return value;
}

function messageOf(body: unknown): string {
  if (typeof body === "object" && body !== null) {
    const message = (body as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "";
}

function asPull(body: unknown): PullJson {
  if (typeof body !== "object" || body === null) {
    throw new Error("the pull request answer is not an object");
  }
  return body as PullJson;
}

function isAncestorError(error: unknown): boolean {
  return (error as { code?: unknown }).code === 1;
}

// The token as a header for one remote address, in the environment only.
function gitAuthEnv(remoteUrl: string, token: string): GitEnv {
  const header = `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`;
  return {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `http.${remoteUrl}.extraHeader`,
    GIT_CONFIG_VALUE_0: header,
  };
}

function withoutEndSlashes(address: string): string {
  let end = address.length;
  while (address[end - 1] === "/") end -= 1;
  return address.slice(0, end);
}

export function createGitHub(options: GitHubOptions): GitHub {
  // Split, not a regex that backtracks its way through a long name.
  const parts = options.repo.split("/");
  if (parts.length !== 2 || parts[0] === "" || parts[1] === "" || /\s/.test(options.repo)) {
    throw new Error(`"${options.repo}" is not owner/name`);
  }
  if (!options.allowed.includes(options.repo)) {
    throw new Error(`refused: repository "${options.repo}" is not in the allowed list`);
  }
  const repo = options.repo;
  const api = options.api ?? DEFAULT_API;
  const owner = repo.slice(0, repo.indexOf("/"));
  // Where git may send: an address built here, never the folder's own remote.
  const gitBase = withoutEndSlashes(options.gitBase ?? DEFAULT_GIT_BASE);
  let gitBaseOrigin: URL;
  try {
    gitBaseOrigin = new URL(`${gitBase}/`);
  } catch {
    throw new Error(`"${gitBase}" is not an address`);
  }
  if (gitBaseOrigin.protocol !== "http:" && gitBaseOrigin.protocol !== "https:") {
    throw new Error(`refused: ${gitBase} is not http(s)`);
  }
  if (gitBaseOrigin.protocol === "http:" && !gitBaseOrigin.hostname.startsWith("127.0.0.1")) {
    throw new Error(`refused: ${gitBase} is plain http; only 127.0.0.1 may use it`);
  }
  const gitHost = gitBaseOrigin.host;
  const gitUrl = `${gitBase}/${repo}.git`;

  async function call(
    method: "GET" | "POST" | "PUT",
    path: string,
    input?: Record<string, unknown>,
  ): Promise<{ status: number; body: unknown }> {
    return requestJson(`${api}/repos/${repo}${path}`, {
      method,
      headers: {
        authorization: `token ${options.token}`,
        accept: "application/vnd.github+json",
        "user-agent": "noctule",
        ...(input === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
    });
  }

  async function readPull(number: number): Promise<PullJson> {
    const result = await call("GET", `/pulls/${number}`);
    if (result.status !== 200) {
      throw new Error(`pull request #${number} could not be read (status ${result.status})`);
    }
    return asPull(result.body);
  }

  async function findOpenPull(branch: string): Promise<PullJson | null> {
    const result = await call(
      "GET",
      `/pulls?state=open&head=${encodeURIComponent(owner)}:${encodeURIComponent(branch)}`,
    );
    if (result.status !== 200) {
      throw new Error(`looking for the pull request of ${branch} failed (status ${result.status})`);
    }
    const first = Array.isArray(result.body) ? result.body[0] : undefined;
    return first === undefined ? null : asPull(first);
  }

  async function readRemoteHead(dir: string, branch: string, env: GitEnv): Promise<string | null> {
    const out = (await runGit(dir, ["ls-remote", gitUrl, `refs/heads/${branch}`], env)).trim();
    const first = out.split("\n")[0] ?? "";
    const sha = first.split("\t")[0] ?? "";
    return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
  }

  // False when git says the first commit is not an ancestor of the second; a
  // commit the folder does not have cannot be an ancestor either.
  async function isAncestor(dir: string, maybeAncestor: string, descendant: string): Promise<boolean> {
    try {
      await runGit(dir, ["merge-base", "--is-ancestor", maybeAncestor, descendant]);
      return true;
    } catch (error) {
      if (isAncestorError(error)) return false;
      if (/not a valid commit name/i.test(String((error as Error).message))) return false;
      throw error;
    }
  }

  return {
    async pushBranch(dir: string, branch: string, commit: string): Promise<{ made: boolean }> {
      assertBranch(branch);
      assertCommit(commit);
      const sha = (await runGit(dir, ["rev-parse", "--verify", commit])).trim();
      // The folder's own remote is only read, never sent to: its address and
      // its pushurl must name our repository on our host.
      const addresses = new Set([
        (await runGit(dir, ["remote", "get-url", "origin"])).trim(),
        (await runGit(dir, ["remote", "get-url", "--push", "origin"])).trim(),
      ]);
      for (const url of addresses) {
        refusePlainHttp(url, `the remote of ${dir}`);
        const place = remotePlace(url);
        if (place === null) {
          throw new Error(`refused: the remote of ${dir} (${url}) does not name a repository`);
        }
        if (place.repo !== repo.toLowerCase()) {
          throw new Error(`refused: the remote of ${dir} is ${place.repo}, not ${repo}`);
        }
        if (place.host !== gitHost) {
          throw new Error(`refused: the remote of ${dir} is on ${place.host}, not ${gitHost}`);
        }
      }
      const env = gitAuthEnv(gitUrl, options.token);
      const remote = await readRemoteHead(dir, branch, env);
      if (remote === sha) return { made: false };
      if (remote !== null && !(await isAncestor(dir, remote, sha))) {
        throw new Error(
          `refused: the remote ${branch} is at ${remote}, which is not an ancestor of ${sha}; never force`,
        );
      }
      try {
        await runGit(dir, ["push", gitUrl, `${sha}:refs/heads/${branch}`], env);
      } catch (error) {
        // The push may have arrived even though its answer was lost.
        try {
          if ((await readRemoteHead(dir, branch, env)) === sha) return { made: false };
        } catch {
          // The look failed too; the original error is the one to report.
        }
        throw error;
      }
      return { made: true };
    },

    async openPullRequest(input: {
      branch: string;
      base: string;
      title: string;
      body: string;
    }): Promise<{ made: boolean; number: number; url: string }> {
      assertBranch(input.branch);
      assertRef(input.base, "base");
      const found = await findOpenPull(input.branch);
      if (found !== null) {
        fullSha(found.head.sha, `the head of pull request #${found.number}`);
        return { made: false, number: found.number, url: found.html_url };
      }
      try {
        const result = await call("POST", "/pulls", {
          title: input.title,
          body: input.body,
          head: input.branch,
          base: input.base,
        });
        if (result.status !== 201) {
          throw new Error(
            `opening the pull request failed (status ${result.status}): ${messageOf(result.body)}`,
          );
        }
        const created = asPull(result.body);
        fullSha(created.head.sha, "the head of the new pull request");
        return { made: true, number: created.number, url: created.html_url };
      } catch (error) {
        // The pull request may have been opened even though the answer was lost.
        const again = await findOpenPull(input.branch).catch(() => null);
        if (again !== null) {
          fullSha(again.head.sha, `the head of pull request #${again.number}`);
          return { made: false, number: again.number, url: again.html_url };
        }
        throw error;
      }
    },

    async merge(number: number, commit: string): Promise<{ made: boolean }> {
      assertCommit(commit);
      if (!Number.isInteger(number) || number < 1) {
        throw new Error(`merge: ${number} is not a pull request number`);
      }
      const waitMs = options.mergeableWaitMs ?? MERGE_WAIT_MS;
      const pollMs = options.mergeablePollMs ?? MERGE_POLL_MS;
      const deadline = Date.now() + waitMs;
      for (;;) {
        const pr = await readPull(number);
        const headSha = fullSha(pr.head.sha, `the head of pull request #${number}`);
        if (pr.merged) {
          if (headSha === commit) return { made: false };
          throw new Error(
            `refused: pull request #${number} was already merged with head ${headSha}, not ${commit}`,
          );
        }
        if (headSha !== commit) {
          throw new Error(`refused: the head of pull request #${number} is ${headSha}, not ${commit}`);
        }
        if (pr.mergeable === false) {
          throw new Error(`refused: pull request #${number} has a conflict (mergeable false)`);
        }
        if (pr.mergeable === null) {
          if (Date.now() >= deadline) {
            throw new Error(`pull request #${number} was not mergeable after ${waitMs} ms`);
          }
          await sleep(pollMs);
          continue;
        }
        break;
      }
      try {
        const result = await call("PUT", `/pulls/${number}/merge`, {
          merge_method: "squash",
          sha: commit,
        });
        if (result.status !== 200) {
          throw new Error(
            `merging pull request #${number} failed (status ${result.status}): ${messageOf(result.body)}`,
          );
        }
        return { made: true };
      } catch (error) {
        // The merge may have happened even though the answer was lost; a moved
        // head is a refusal, not a reason to try again.
        const pr = await readPull(number).catch(() => null);
        if (pr !== null) {
          const headSha = fullSha(pr.head.sha, `the head of pull request #${number}`);
          if (pr.merged && headSha === commit) return { made: false };
          if (headSha !== commit) {
            throw new Error(`refused: the head of pull request #${number} moved to ${headSha}`);
          }
        }
        throw error;
      }
    },
  };
}
