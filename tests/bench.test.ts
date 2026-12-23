// The bench: its lock, its server, and at(), which puts the bench on a commit,
// waits until the server really serves it, runs something, and always goes
// back. Every test builds its own git repository and its own server in a fresh
// temporary folder and cleans everything up.
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { type Bench, openBench } from "../src/bench/bench.ts";
import { BenchFault } from "../src/bench/browser.ts";
import { copyApp } from "../src/bench/copy.ts";
import { viteSource } from "../src/bench/fresh.ts";
import { commitAll, git } from "../src/bench/git.ts";
import { rememberServer, stopLeftServer } from "../src/bench/server.ts";
import { loadApp } from "../src/jobs/app.ts";
import { isAlive } from "../src/process.ts";

const DEMO = fileURLToPath(new URL("../demo-app", import.meta.url));

const READY = "bench ready";
const FRESH_MS = 400;

let dirs: string[] = [];
let benches: Bench[] = [];
let children: ChildProcess[] = [];

afterEach(async () => {
  for (const bench of benches) await bench.close().catch(() => {});
  benches = [];
  for (const child of children) {
    child.kill("SIGKILL");
    if (child.pid !== undefined) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // not a group leader, or already gone
      }
    }
  }
  children = [];
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

function newDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

async function freePort(): Promise<number> {
  const holder = createServer();
  await new Promise<void>((resolve) => holder.listen(0, "127.0.0.1", () => resolve()));
  const port = (holder.address() as AddressInfo).port;
  await new Promise<void>((resolve) => holder.close(() => resolve()));
  return port;
}

// A fresh repository per test, with an identity so commits can be made.
async function newRepo(): Promise<string> {
  const repo = newDir("noctule-bench-repo-");
  await git(repo, ["init", "-b", "main"]);
  await git(repo, ["config", "user.name", "Noctule Tests"]);
  await git(repo, ["config", "user.email", "noctule@example.invalid"]);
  return repo;
}

async function commit(repo: string, name: string, text: string, message: string): Promise<string> {
  writeFileSync(join(repo, name), text);
  return commitAll(repo, message);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// The servers the tests use. Each is a file the test writes, so what it serves
// is visible here: plain serves the disk, vite-like serves a transformed
// module with an inline source map and remembers what it read, static serves
// one text for every path.
const PLAIN_SERVER = `
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = process.argv[2];
const port = Number(process.argv[3]);
const pidFile = process.argv[4];
if (pidFile) {
  const stat = fs.readFileSync("/proc/" + process.pid + "/stat", "utf8");
  const fields = stat.slice(stat.lastIndexOf(")") + 1).trim().split(" ");
  fs.writeFileSync(pidFile, JSON.stringify({ pid: process.pid, start: fields[19] ?? null }));
}
http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0].replace(/^\\/+/, ""));
  if (rel === "") { res.end(${JSON.stringify(`${READY}\n`)}); return; }
  if (rel.indexOf("hidden") !== -1) { res.statusCode = 404; res.end(""); return; }
  fs.readFile(path.join(root, rel), (error, data) => {
    if (error) { res.statusCode = 404; res.end(""); return; }
    res.end(data);
  });
}).listen(port, "127.0.0.1");
`;

const VITE_SERVER = `
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = process.argv[2];
const port = Number(process.argv[3]);
const cache = new Map();
http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0].replace(/^\\/+/, ""));
  if (rel === "") { res.end(${JSON.stringify(`${READY}\n`)}); return; }
  if (!cache.has(rel)) {
    try {
      cache.set(rel, fs.readFileSync(path.join(root, rel), "utf8"));
    } catch {
      res.statusCode = 404;
      res.end("");
      return;
    }
  }
  const map = { sourcesContent: [cache.get(rel)], sources: [rel] };
  const encoded = Buffer.from(JSON.stringify(map)).toString("base64");
  res.setHeader("content-type", "text/javascript");
  res.end("// transformed\\n//# sourceMappingURL=data:application/json;base64," + encoded + "\\n");
}).listen(port, "127.0.0.1");
`;

const STATIC_SERVER = `
const http = require("node:http");
const port = Number(process.argv[2]);
const body = process.argv[3];
http.createServer((req, res) => {
  if ((req.url ?? "/") === "/") { res.end(${JSON.stringify(`${READY}\n`)}); return; }
  res.end(body);
}).listen(port, "127.0.0.1");
`;

function writeScript(dir: string, name: string, text: string): string {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
}

type PlainStart = { url: string; start: string[]; pidFile: string };

async function plainStart(repo: string): Promise<PlainStart> {
  const scripts = newDir("noctule-bench-scripts-");
  const pidFile = join(scripts, "server-pid.json");
  const port = await freePort();
  return {
    url: `http://127.0.0.1:${port}`,
    start: ["node", writeScript(scripts, "plain.cjs", PLAIN_SERVER), repo, String(port), pidFile],
    pidFile,
  };
}

type BenchOptions = { readyTimeoutMs?: number; freshTimeoutMs?: number };

type OpenBench = { bench: Bench; url: string; pidFile: string };

async function openPlainBench(repo: string, options: BenchOptions = {}): Promise<OpenBench> {
  const started = await plainStart(repo);
  const bench = await openBench(
    {
      url: started.url,
      bench: {
        folder: repo,
        start: started.start,
        serves: "plain",
        root: repo,
        ready: READY,
        proof: "app.ts",
      },
    },
    { readyTimeoutMs: 5_000, freshTimeoutMs: FRESH_MS, ...options },
  );
  benches.push(bench);
  return { bench, url: started.url, pidFile: started.pidFile };
}

async function openViteBench(repo: string): Promise<OpenBench> {
  const scripts = newDir("noctule-bench-scripts-");
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const bench = await openBench(
    {
      url,
      bench: {
        folder: repo,
        start: ["node", writeScript(scripts, "vite.cjs", VITE_SERVER), repo, String(port)],
        serves: "vite",
        root: repo,
        ready: READY,
        proof: "app.ts",
      },
    },
    { readyTimeoutMs: 5_000, freshTimeoutMs: FRESH_MS },
  );
  benches.push(bench);
  return { bench, url, pidFile: "" };
}

// A server the bench did not start, kept in children for the cleanup.
function spawnForeign(script: string, args: string[]): ChildProcess {
  const child = spawn("node", [script, ...args], { stdio: "ignore" });
  children.push(child);
  return child;
}

async function foreignScript(): Promise<string> {
  const scripts = newDir("noctule-bench-scripts-");
  return writeScript(scripts, "plain.cjs", PLAIN_SERVER);
}

// A foreign server just spawned needs a moment before it answers.
async function waitUp(url: string): Promise<void> {
  for (let waited = 0; waited < 5_000; waited += 50) {
    try {
      await fetch(url);
      return;
    } catch {
      await sleep(50);
    }
  }
  throw new Error(`nothing answered ${url}`);
}

async function pidFrom(pidFile: string): Promise<{ pid: number; start: string | null } | null> {
  for (let waited = 0; waited < 5_000; waited += 50) {
    if (existsSync(pidFile)) {
      const value: unknown = JSON.parse(readFileSync(pidFile, "utf8"));
      if (
        typeof value === "object" &&
        value !== null &&
        typeof (value as { pid?: unknown }).pid === "number"
      ) {
        const { pid, start } = value as { pid: number; start?: unknown };
        return { pid, start: typeof start === "string" ? start : null };
      }
    }
    await sleep(50);
  }
  return null;
}

it("at() runs fn on the old text and the bench is new again after", async () => {
  const repo = await newRepo();
  await commit(repo, "package.json", "{}\n", "Package");
  const first = await commit(repo, "app.ts", "one\n", "First");
  const second = await commit(repo, "app.ts", "two\n", "Second");
  const { bench, url } = await openViteBench(repo);
  // The server remembers what it read: on the way in it holds old text and
  // the bench must restart it, on the way back the same, so after at() the
  // served text is the new one.
  const before = viteSource(await (await fetch(`${url}/app.ts`)).text());
  expect(before).toBe("two\n");
  await bench.at(first, async () => {
    const served = await (await fetch(`${url}/app.ts`)).text();
    expect(viteSource(served)).toBe("one\n");
  });
  expect(viteSource(await (await fetch(`${url}/app.ts`)).text())).toBe("two\n");
  expect(await bench.current()).toEqual({ commit: second, branch: "main" });
}, 30_000);

it("an error in fn still goes back", async () => {
  const repo = await newRepo();
  const first = await commit(repo, "app.ts", "one\n", "First");
  const second = await commit(repo, "app.ts", "two\n", "Second");
  const { bench, url } = await openPlainBench(repo);
  await expect(
    bench.at(first, () => {
      throw new Error("fn failed");
    }),
  ).rejects.toThrow("fn failed");
  expect(await bench.current()).toEqual({ commit: second, branch: "main" });
  expect(await (await fetch(`${url}/app.ts`)).text()).toBe("two\n");
}, 20_000);

it("unsaved work is refused and still there", async () => {
  const repo = await newRepo();
  const first = await commit(repo, "app.ts", "one\n", "First");
  writeFileSync(join(repo, "extra.txt"), "unsaved\n");
  const { bench } = await openPlainBench(repo);
  await expect(bench.at(first, () => "never")).rejects.toThrow(/not clean[\s\S]*extra\.txt/);
  expect(readFileSync(join(repo, "extra.txt"), "utf8")).toBe("unsaved\n");
}, 20_000);

it("a server that serves another folder is refused, and is not stopped by close", async () => {
  const repo = await newRepo();
  await commit(repo, "package.json", "ours\n", "Package");
  const other = newDir("noctule-bench-other-");
  writeFileSync(join(other, "package.json"), "theirs\n");
  const port = await freePort();
  const script = await foreignScript();
  const foreign = spawnForeign(script, [other, String(port)]);
  const url = `http://127.0.0.1:${port}`;
  await waitUp(url);
  await expect(
    openBench({
      url,
      bench: {
        folder: repo,
        start: ["node", "-e", ""],
        serves: "plain",
        root: repo,
        ready: READY,
        proof: "package.json",
      },
    }),
  ).rejects.toThrow(/did not start[\s\S]*differs/);
  expect(foreign.exitCode).toBeNull();
}, 20_000);

it("a stale foreign server that cannot be restarted is a bench fault", async () => {
  const repo = await newRepo();
  await commit(repo, "package.json", "old\n", "Package");
  await commit(repo, "app.ts", "one\n", "First");
  await commit(repo, "app.ts", "two\n", "Second");
  const scripts = newDir("noctule-bench-scripts-");
  const port = await freePort();
  spawnForeign(writeScript(scripts, "static.cjs", STATIC_SERVER), [String(port), "old\n"]);
  await waitUp(`http://127.0.0.1:${port}`);
  const bench = await openBench(
    {
      url: `http://127.0.0.1:${port}`,
      bench: {
        folder: repo,
        start: ["node", "-e", ""],
        serves: "plain",
        root: repo,
        ready: READY,
        proof: "package.json",
      },
    },
    { freshTimeoutMs: FRESH_MS },
  );
  benches.push(bench);
  const head = (await bench.current()).commit;
  // A foreign server cannot be restarted, so the stale state is a fault.
  await expect(
    bench.at(await git(repo, ["rev-parse", "HEAD~1"]).then((s) => s.trim()), () => "x"),
  ).rejects.toThrow(/cannot be restarted/);
  expect((await bench.current()).branch).toBe("main");
  expect(head).toBeTruthy();
}, 20_000);

it("the lock refuses a second bench on the same folder", async () => {
  const repo = await newRepo();
  await commit(repo, "app.ts", "one\n", "First");
  const { bench } = await openPlainBench(repo);
  const second = await plainStart(repo);
  await expect(
    openBench({
      url: second.url,
      bench: {
        folder: repo,
        start: second.start,
        serves: "plain",
        root: repo,
        ready: READY,
        proof: "app.ts",
      },
    }),
  ).rejects.toThrow(/another writer holds/);
  await bench.close();
}, 20_000);

it("the server's process group is gone after close", async () => {
  const repo = await newRepo();
  await commit(repo, "app.ts", "one\n", "First");
  const opened = await openPlainBench(repo);
  const holder = await pidFrom(opened.pidFile);
  expect(holder).not.toBeNull();
  // The started server belongs to the bench we opened; close must take its
  // whole group with it.
  const server = holder as { pid: number; start: string | null };
  await opened.bench.close();
  expect(isAlive(server.pid, server.start)).toBe(false);
}, 20_000);

it("two at() calls one after the other, the second waiting", async () => {
  const repo = await newRepo();
  const first = await commit(repo, "app.ts", "one\n", "First");
  const second = await commit(repo, "app.ts", "two\n", "Second");
  const { bench } = await openPlainBench(repo);
  const order: string[] = [];
  const results = await Promise.all([
    bench.at(first, async () => {
      order.push("a-in");
      await sleep(100);
      order.push("a-out");
      return "a";
    }),
    bench.at(second, () => {
      order.push("b-in");
      order.push("b-out");
      return "b";
    }),
  ]);
  expect(results).toEqual(["a", "b"]);
  expect(order).toEqual(["a-in", "a-out", "b-in", "b-out"]);
}, 20_000);

// A server that answers ready and writes its whole environment to a file, so
// a test can see what the server inherited.
const ENV_SERVER = `
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = process.argv[4];
fs.writeFileSync(process.argv[2], JSON.stringify(process.env));
http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0].replace(/^\\/+/, ""));
  if (rel === "") { res.end(${JSON.stringify(`${READY}\n`)}); return; }
  fs.readFile(path.join(root, rel), (error, data) => {
    if (error) { res.statusCode = 404; res.end(""); return; }
    res.end(data);
  });
}).listen(Number(process.argv[3]), "127.0.0.1");
`;

// A server whose grandchild ignores SIGTERM: stopping must take the group.
const GRANDCHILD_SERVER = `
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const spawn = require("node:child_process").spawn;
const root = process.argv[2];
const port = Number(process.argv[3]);
const pidFile = process.argv[4];
const stat = fs.readFileSync("/proc/" + process.pid + "/stat", "utf8");
const fields = stat.slice(stat.lastIndexOf(")") + 1).trim().split(" ");
fs.writeFileSync(pidFile, JSON.stringify({ pid: process.pid, start: fields[19] ?? null }));
spawn(process.execPath, ["-e", "process.on('SIGTERM', function () {}); setInterval(function () {}, 1000);"], { stdio: "ignore" });
http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0].replace(/^\\/+/, ""));
  if (rel === "") { res.end(${JSON.stringify(`${READY}\n`)}); return; }
  fs.readFile(path.join(root, rel), (error, data) => {
    if (error) { res.statusCode = 404; res.end(""); return; }
    res.end(data);
  });
}).listen(port, "127.0.0.1");
`;

// Killed inside at(): the folder stays on the other commit and the return
// file must be there for the next openBench.
const KILLED_WORKER = `
const [srcPath, repo, port, serverScript, commit] = process.argv.slice(2);
const { openBench } = await import(srcPath);
const bench = await openBench({
  url: "http://127.0.0.1:" + port,
  bench: { folder: repo, start: ["node", serverScript, repo, String(port)], serves: "plain", root: repo, ready: ${JSON.stringify(READY)}, proof: "app.ts" },
}, { readyTimeoutMs: 5_000, freshTimeoutMs: 400 });
await bench.at(commit, () => {
  process.kill(process.pid, "SIGKILL");
});
`;

async function waitFile(path: string): Promise<void> {
  for (let waited = 0; waited < 5_000; waited += 50) {
    if (existsSync(path)) return;
    await sleep(50);
  }
  throw new Error(`${path} never appeared`);
}

it("at() is refused when no source file of the change can be proven fresh", async () => {
  const repo = await newRepo();
  await commit(repo, "app.ts", "one\n", "First");
  // The change holds only a file the server refuses to show.
  await git(repo, ["switch", "-c", "next"]);
  await commit(repo, "hidden.ts", "two\n", "Hidden");
  await git(repo, ["switch", "main"]);
  const next = (await git(repo, ["rev-parse", "next"])).trim();
  const { bench } = await openPlainBench(repo);
  const failure = bench.at(next, () => "never");
  await expect(failure).rejects.toThrow(/hidden\.ts/);
  await expect(failure).rejects.toBeInstanceOf(BenchFault);
  expect((await bench.current()).branch).toBe("main");
}, 20_000);

it("a proven source file lets at() go on, and fn sees what was unchecked", async () => {
  const repo = await newRepo();
  await commit(repo, "app.ts", "one\n", "First");
  await git(repo, ["switch", "-c", "next"]);
  await commit(repo, "app.ts", "two\n", "Second");
  await commit(repo, "hidden.ts", "side\n", "Hidden");
  await git(repo, ["switch", "main"]);
  const next = (await git(repo, ["rev-parse", "next"])).trim();
  const { bench } = await openPlainBench(repo);
  let uncheckedSeen: string[] = [];
  const answer = await bench.at(next, (seen) => {
    uncheckedSeen = seen.unchecked;
    return "ran";
  });
  expect(answer).toBe("ran");
  expect(uncheckedSeen).toHaveLength(1);
  expect(uncheckedSeen[0]?.endsWith("hidden.ts")).toBe(true);
}, 20_000);

it("the server inherits a minimal environment and none of our tokens", async () => {
  process.env.GITHUB_TOKEN = "tok-github";
  process.env.SONAR_TOKEN = "tok-sonar";
  try {
    const repo = await newRepo();
    await commit(repo, "app.ts", "one\n", "First");
    const scripts = newDir("noctule-bench-scripts-");
    const envFile = join(scripts, "server-env.json");
    const port = await freePort();
    const bench = await openBench(
      {
        url: `http://127.0.0.1:${port}`,
        bench: {
          folder: repo,
          start: ["node", writeScript(scripts, "env.cjs", ENV_SERVER), envFile, String(port), repo],
          serves: "plain",
          root: repo,
          ready: READY,
          proof: "app.ts",
          env: { BENCH_MARKER: "bench-env" },
        },
      },
      { readyTimeoutMs: 5_000, freshTimeoutMs: FRESH_MS },
    );
    benches.push(bench);
    await waitFile(envFile);
    const env = JSON.parse(readFileSync(envFile, "utf8")) as Record<string, string>;
    expect(Object.keys(env)).toContain("PATH");
    expect(env.BENCH_MARKER).toBe("bench-env");
    expect(Object.keys(env)).not.toContain("GITHUB_TOKEN");
    expect(Object.keys(env)).not.toContain("SONAR_TOKEN");
  } finally {
    delete process.env.GITHUB_TOKEN;
    delete process.env.SONAR_TOKEN;
  }
}, 20_000);

it("a kill inside at() is settled by the next openBench", async () => {
  const repo = await newRepo();
  await commit(repo, "package.json", "{}\n", "Package");
  const first = await commit(repo, "app.ts", "one\n", "First");
  const second = await commit(repo, "app.ts", "two\n", "Second");
  const scripts = newDir("noctule-bench-scripts-");
  const plainScript = writeScript(scripts, "plain.cjs", PLAIN_SERVER);
  const worker = writeScript(scripts, "killed-worker.mjs", KILLED_WORKER);
  const port = await freePort();
  const child = spawn(
    process.execPath,
    [worker, join(process.cwd(), "src", "bench", "bench.ts"), repo, String(port), plainScript, first],
    { stdio: "ignore" },
  );
  children.push(child);
  const exit = await new Promise<{ code: number | null; signal: string | null }>((resolve) => {
    child.on("exit", (code, signal) => resolve({ code, signal }));
  });
  expect(exit.signal).toBe("SIGKILL");
  expect(existsSync(`${repo}.bench-return`)).toBe(true);
  expect((await git(repo, ["rev-parse", "HEAD"])).trim()).toBe(first);
  // The orphaned server still answers. The next open knows it for its own,
  // stops it and starts another; close() then leaves nobody behind.
  const url = `http://127.0.0.1:${port}`;
  await waitUp(url);
  const bench = await openBench(
    {
      url,
      bench: {
        folder: repo,
        start: ["node", plainScript, repo, String(port)],
        serves: "plain",
        root: repo,
        ready: READY,
        proof: "app.ts",
      },
    },
    { readyTimeoutMs: 5_000, freshTimeoutMs: FRESH_MS },
  );
  benches.push(bench);
  expect(await bench.current()).toEqual({ commit: second, branch: "main" });
  expect(existsSync(`${repo}.bench-return`)).toBe(false);
  await bench.close();
  await expect(fetch(url)).rejects.toThrow();
}, 30_000);

it("a server written down is only stopped while it is still that process", async () => {
  const folder = newDir("noctule-bench-server-");
  const file = join(folder, "app.server");
  const stranger = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    detached: true,
    stdio: "ignore",
  });
  children.push(stranger);
  writeFileSync(file, JSON.stringify({ pid: stranger.pid, start: "1" }));
  await stopLeftServer(file);
  expect(existsSync(file)).toBe(false);
  expect(stranger.exitCode).toBeNull();
  expect(stranger.signalCode).toBeNull();
  rememberServer(file, { child: stranger });
  const ended = new Promise((settle) => stranger.once("exit", settle));
  await stopLeftServer(file);
  await ended;
  expect(stranger.signalCode).toBe("SIGTERM");
  await stopLeftServer(file);
}, 20_000);

it("close() leaves nobody of the server's process group alive", async () => {
  const repo = await newRepo();
  await commit(repo, "app.ts", "one\n", "First");
  const scripts = newDir("noctule-bench-scripts-");
  const pidFile = join(scripts, "grand-pid.json");
  const port = await freePort();
  const bench = await openBench(
    {
      url: `http://127.0.0.1:${port}`,
      bench: {
        folder: repo,
        start: [
          "node",
          writeScript(scripts, "grandchild.cjs", GRANDCHILD_SERVER),
          repo,
          String(port),
          pidFile,
        ],
        serves: "plain",
        root: repo,
        ready: READY,
        proof: "app.ts",
      },
    },
    { readyTimeoutMs: 5_000, freshTimeoutMs: FRESH_MS },
  );
  benches.push(bench);
  const server = await pidFrom(pidFile);
  expect(server).not.toBeNull();
  const pid = (server as { pid: number }).pid;
  await bench.close();
  expect(() => process.kill(-pid, 0)).toThrow();
}, 20_000);

it("a foreign server that cannot check the proof file is refused", async () => {
  const repo = await newRepo();
  await commit(repo, "package.json", "ours\n", "Package");
  // The foreign folder has no package.json, so the proof cannot be checked.
  const other = newDir("noctule-bench-other-");
  const port = await freePort();
  const script = await foreignScript();
  spawnForeign(script, [other, String(port)]);
  const url = `http://127.0.0.1:${port}`;
  await waitUp(url);
  await expect(
    openBench({
      url,
      bench: {
        folder: repo,
        start: ["node", "-e", ""],
        serves: "plain",
        root: repo,
        ready: READY,
        proof: "package.json",
      },
    }),
  ).rejects.toThrow(/did not start[\s\S]*cannot be[\s\S]*checked/);
}, 20_000);

it("at() works into a commit where the proof file itself differs", async () => {
  const repo = await newRepo();
  await commit(repo, "app.ts", "one\n", "First");
  await git(repo, ["switch", "-c", "next"]);
  await commit(repo, "app.ts", "two\n", "The proof changes");
  await git(repo, ["switch", "main"]);
  const next = (await git(repo, ["rev-parse", "next"])).trim();
  const mainHead = (await git(repo, ["rev-parse", "main"])).trim();
  const { bench, url } = await openPlainBench(repo);
  const served = await bench.at(next, async () => await (await fetch(`${url}/app.ts`)).text());
  expect(served).toBe("two\n");
  expect(await bench.current()).toEqual({ commit: mainHead, branch: "main" });
}, 20_000);

it("openBench refuses the repository that runs the bench itself", async () => {
  const repo = realpathSync(process.cwd());
  await expect(
    openBench({
      url: "http://127.0.0.1:1",
      bench: {
        folder: repo,
        start: ["node", "-e", ""],
        serves: "plain",
        root: repo,
        ready: READY,
        proof: "package.json",
      },
    }),
  ).rejects.toThrow(/can't switch versions of Noctule itself/);
  // Refused before anything started: no lock left behind.
  expect(existsSync(`${repo}.lock`)).toBe(false);
}, 20_000);

it("loadApp and openBench run the demo till on a clone, at() into another till.js and back", async () => {
  // A copy of the repository's demo-app in its own repository, with its own
  // port: the bench must never sit on Noctule's own checkout.
  const holder = newDir("noctule-bench-demo-");
  const clone = await copyApp(DEMO, join(holder, "till"));
  const port = await freePort();
  const appFile = join(clone, "app.json");
  const raw = JSON.parse(readFileSync(appFile, "utf8")) as {
    url: string;
    bench: { start: string[] };
  };
  raw.url = `http://127.0.0.1:${port}`;
  raw.bench.start = ["node", "server.ts", String(port)];
  writeFileSync(appFile, `${JSON.stringify(raw, null, 2)}\n`);
  await commitAll(clone, "The demo app with its bench");

  const app = loadApp(clone);
  if (app.bench === undefined) throw new Error("the demo app.json has no bench");
  const bench = await openBench(
    { url: app.url, bench: app.bench },
    { readyTimeoutMs: 5_000, freshTimeoutMs: FRESH_MS },
  );
  benches.push(bench);
  const original = readFileSync(join(clone, "till.js"), "utf8");
  const mainHead = (await bench.current()).commit;

  // Another till.js on a branch: at() must serve that one and go back to
  // main, where the first till is still served.
  await git(clone, ["switch", "-c", "next"]);
  writeFileSync(join(clone, "till.js"), "// another till\n");
  const other = await commitAll(clone, "Another till");
  await git(clone, ["switch", "main"]);
  const served = await bench.at(other, async () => await (await fetch(`${app.url}/till.js`)).text());
  expect(served).toBe("// another till\n");
  expect(await bench.current()).toEqual({ commit: mainHead, branch: "main" });
  expect(await (await fetch(`${app.url}/till.js`)).text()).toBe(original);
}, 30_000);

it("a file the change adds is not there before it, so at() does not call it unchecked", async () => {
  const repo = await newRepo();
  const first = await commit(repo, "app.ts", "one\n", "First");
  writeFileSync(join(repo, "app.test.ts"), "a new test\n");
  await commit(repo, "app.ts", "two\n", "A repair with a new test");
  const { bench } = await openPlainBench(repo);
  let seen: string[] | null = null;
  await bench.at(first, (at) => {
    expect(existsSync(join(repo, "app.test.ts"))).toBe(false);
    seen = at.unchecked;
  });
  expect(seen).toEqual([]);
  expect(existsSync(join(repo, "app.test.ts"))).toBe(true);
}, 20_000);

it("a change that only adds files proves nothing, so they stay unchecked", async () => {
  const repo = await newRepo();
  const first = await commit(repo, "app.ts", "one\n", "First");
  await commit(repo, "added.ts", "new\n", "Only a new file");
  const { bench } = await openPlainBench(repo);
  let seen: string[] = [];
  await bench.at(first, (at) => {
    seen = at.unchecked;
  });
  expect(seen).toHaveLength(1);
  expect(seen[0]?.endsWith("added.ts")).toBe(true);
}, 20_000);
