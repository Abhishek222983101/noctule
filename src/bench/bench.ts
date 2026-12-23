// Part 3.1: the bench: one running copy of the app that proves which code it
// serves. openBench takes the folder lock, starts the dev server when nothing
// answers on the url, and before anything runs on a commit it checks that the
// server really serves that code: a check against old code is worse than no
// check. A run cut inside at() leaves a return file, so the next open goes
// back before anything else. See docs/02-architecture/SYSTEM-ARCHITECTURE.md §8.

import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { stopGroup } from "../group.ts";
import { acquireLock, releaseLock } from "../lock.ts";
import { BenchFault } from "./browser.ts";
import { answers, type Freshness, fileIsFresh, type Serves, servesFiles } from "./fresh.ts";
import { branchOf, changedFiles, head, isClean, runGit, safeRef, switchTo } from "./git.ts";
import {
  forgetServer,
  type RunningServer,
  rememberServer,
  startServer,
  stopLeftServer,
  stopServer,
  waitReady,
} from "./server.ts";

export type BenchSettings = {
  folder: string;
  start: string[];
  serves: Serves;
  root: string;
  ready: string;
  // A source file relative to the root that proves the server serves this
  // folder: for a Vite app "src/index.tsx", for a plain server "till.js".
  proof: string;
  env?: Record<string, string>;
};

export type BenchApp = { url: string; bench: BenchSettings };

export type BenchOptions = {
  // How long the server may take to show the ready text. A real dev server
  // needs up to 60 s to start.
  readyTimeoutMs?: number;
  // How long changed files may stay old before the server is restarted once.
  freshTimeoutMs?: number;
};

export type BenchCommit = { commit: string; branch: string | null };

export type Bench = {
  serves(files: string[]): Promise<Freshness>;
  at<T>(commit: string, fn: (seen: { unchecked: string[] }) => T | Promise<T>): Promise<T>;
  current(): Promise<BenchCommit>;
  close(): Promise<void>;
};

const READY_TIMEOUT_MS = 90_000;
const FRESH_TIMEOUT_MS = 10_000;
const POLL_MS = 250;

// The source kinds a change must prove on the server; tests are left out.
const SOURCE_KINDS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".css", ".html"] as const;

const RETURN_SUFFIX = ".bench-return";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function returnPath(folder: string): string {
  return `${folder}${RETURN_SUFFIX}`;
}

// The branch and commit to go back to, written to a private file, fsynced and
// renamed into place before at() switches, so a kill inside fn never leaves
// the folder stranded on the other commit.
function writeReturnFile(folder: string, from: BenchCommit): void {
  const path = returnPath(folder);
  const temp = `${path}.${process.pid}.tmp`;
  const fd = openSync(temp, "w");
  try {
    writeFileSync(fd, JSON.stringify({ branch: from.branch, commit: from.commit }));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temp, path);
}

function readReturnFile(folder: string): BenchCommit | null {
  try {
    const value: unknown = JSON.parse(readFileSync(returnPath(folder), "utf8"));
    if (typeof value !== "object" || value === null) return null;
    const { branch, commit } = value as { branch?: unknown; commit?: unknown };
    if (typeof commit !== "string") return null;
    return { commit, branch: typeof branch === "string" ? branch : null };
  } catch {
    return null; // no file, or one we cannot read: nothing to settle
  }
}

// A run was cut inside at(): the return file says where to go back, and the
// next openBench goes back before anything else. Unsaved work is never lost,
// so a dirty folder is refused and said what to do.
async function settleReturnFile(folder: string): Promise<void> {
  const saved = readReturnFile(folder);
  if (saved === null) return;
  if (!(await isClean(folder))) {
    throw new Error(
      `a run of the bench was cut inside at(): ${returnPath(folder)} says to go back to ` +
        `${saved.branch ?? saved.commit}, but ${folder} is not clean. Resolve or set aside the ` +
        `unsaved work first, then delete ${returnPath(folder)} and open the bench again`,
    );
  }
  await switchTo(folder, saved.branch ?? saved.commit);
  rmSync(returnPath(folder), { force: true });
}

// The proof file is the one file that must show the server serves this
// folder, for one we found running and for one we started ourselves alike.
// Vite rewrites package.json and index.html, so they can prove nothing; the
// caller names a source file instead. Missing, stale and unchecked are each
// refused with their own sentence.
async function proveFolder(settings: BenchSettings, url: string): Promise<void> {
  const file = join(settings.root, settings.proof);
  if (!existsSync(file)) {
    throw new Error(
      `the proof file ${file} does not exist on disk, so no server can be proven to serve ${settings.root}`,
    );
  }
  const verdict = await fileIsFresh(settings.root, settings.serves, url, file);
  if (verdict === "fresh") return;
  if (verdict === "stale") {
    throw new Error(
      `something answers on ${url} that we did not start, and its ${settings.proof} differs from ` +
        `${settings.root}: it does not serve our folder and is not used`,
    );
  }
  throw new Error(
    `something answers on ${url} that we did not start, and its ${settings.proof} cannot be ` +
      `checked there (refused, or no readable source map), so it cannot prove it serves ${settings.root}`,
  );
}

// Polls until every checkable file is fresh, the time runs out (answered with
// the last comparison) or the server stops answering (answered with null).
async function pollFresh(
  serve: (files: string[]) => Promise<Freshness>,
  files: string[],
  timeoutMs: number,
): Promise<Freshness | null> {
  const interval = Math.max(25, Math.min(POLL_MS, Math.floor(timeoutMs / 4)));
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let result: Freshness | null = null;
    try {
      result = await serve(files);
    } catch {
      result = null; // no answer yet: not fresh yet
    }
    if (result?.fresh) return result;
    if (Date.now() >= deadline) return result;
    await sleep(interval);
  }
}

function staleText(result: Freshness | null): string {
  if (result === null) return "the server stopped answering";
  if (result.stale.length === 0) return "nothing answers";
  return `stale: ${result.stale.join(", ")}`;
}

// Waits until every checkable file is fresh: up to the time limit, then the
// server is restarted once, then it is a bench fault. Answers the comparison
// the server passed with, so the caller can see what was left unchecked.
async function ensureFresh(
  serve: (files: string[]) => Promise<Freshness>,
  files: string[],
  timeoutMs: number,
  restart: (() => Promise<void>) | null,
): Promise<Freshness> {
  const first = await pollFresh(serve, files, timeoutMs);
  if (first?.fresh) return first;
  if (restart === null) {
    throw new BenchFault(`the server still serves old code after ${timeoutMs} ms (${staleText(first)})`);
  }
  await restart();
  const second = await pollFresh(serve, files, timeoutMs);
  if (second?.fresh) return second;
  throw new BenchFault(`the server still serves old code after a restart (${staleText(second)})`);
}

// The source files of a change that sit inside the root and exist on disk;
// tests are left out. At least one of them must be proven fresh before a
// check may run, because all-unchecked would let it run against old code.
function proofCandidates(root: string, files: string[]): string[] {
  return files.filter((file) => {
    const rel = relative(root, file);
    if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return false;
    if (!SOURCE_KINDS.some((kind) => file.endsWith(kind))) return false;
    if (!existsSync(file)) return false;
    if (/(\.test\.|\.spec\.)/.test(basename(file))) return false;
    const first = rel.split(sep)[0] ?? rel;
    return first !== "tests" && first !== "test";
  });
}

function refuseUnproven(files: string[], root: string, seen: Freshness): void {
  const candidates = proofCandidates(root, files);
  if (candidates.length === 0) return; // nothing here can be proven at all
  const proven = candidates.filter((file) => !seen.stale.includes(file) && !seen.unchecked.includes(file));
  if (proven.length === 0) {
    throw new BenchFault(
      `no source file of the change could be proven fresh, so a check could run against ` +
        `old code: ${candidates.join(", ")}`,
    );
  }
}

// What fn is told was left unchecked. A file the change adds does not exist at
// the commit before it, so there is nothing to serve or to compare: it is left
// out, but only when another source file of the same change is proven fresh.
// A file that is there and could not be compared always stays in.
function leftUnchecked(files: string[], root: string, seen: Freshness): string[] {
  const proven = proofCandidates(root, files).some(
    (file) => !seen.stale.includes(file) && !seen.unchecked.includes(file),
  );
  return proven ? seen.unchecked.filter((file) => existsSync(file)) : seen.unchecked;
}

// The git top level of the folder this module runs from, as real paths, or
// null when it is not inside a repository (a copied-out bench has none).
async function runningFrom(): Promise<string | null> {
  const here = dirname(fileURLToPath(import.meta.url));
  try {
    return realpathSync((await runGit(here, ["rev-parse", "--show-toplevel"])).trim());
  } catch {
    return null;
  }
}

// The bench switches versions with git, so it must never sit on the
// repository whose checkout is running it: switching there would swap the
// code that is running. Refused before anything is started.
async function refuseOwnRepository(folder: string): Promise<void> {
  const mine = await runningFrom();
  if (mine === null) return;
  let theirs: string;
  try {
    theirs = realpathSync((await runGit(folder, ["rev-parse", "--show-toplevel"])).trim());
  } catch {
    return; // not a git repository, so there is nothing to switch
  }
  if (theirs === mine) {
    throw new Error(
      `the bench can't switch versions of Noctule itself; use a copy of the app in its own ` +
        `repository (${folder} is the repository this bench runs from)`,
    );
  }
}

export async function openBench(app: BenchApp, options: BenchOptions = {}): Promise<Bench> {
  const { folder, root, serves: servesKind, ready } = app.bench;
  await refuseOwnRepository(folder);
  const lockPath = `${folder}.lock`;
  const serverPath = `${folder}.server`;
  acquireLock(lockPath);
  const readyTimeoutMs = options.readyTimeoutMs ?? READY_TIMEOUT_MS;
  const freshTimeoutMs = options.freshTimeoutMs ?? FRESH_TIMEOUT_MS;
  const asFile = (file: string): string => (isAbsolute(file) ? file : join(folder, file));
  const serve = (files: string[]): Promise<Freshness> =>
    servesFiles(root, servesKind, app.url, files.map(asFile));

  let owned: RunningServer | null = null;
  let closed = false;

  const startOwn = async (): Promise<void> => {
    const started = startServer(app.bench);
    owned = started;
    rememberServer(serverPath, started);
    let spawnError: unknown = null;
    started.child.on("error", (error: unknown) => {
      spawnError = error;
    });
    try {
      await waitReady(app.url, ready, readyTimeoutMs);
      if (spawnError !== null) throw spawnError;
    } catch (error) {
      owned = null;
      await stopServer(started);
      throw error;
    }
  };

  const restartOwn = async (): Promise<void> => {
    const started = owned;
    if (started === null) {
      throw new BenchFault(`the server on ${app.url} is not ours, so it cannot be restarted`);
    }
    await stopServer(started);
    await startOwn();
  };

  const onSignal = (signal: NodeJS.Signals): void => {
    const pid = owned?.child.pid;
    if (pid !== undefined) stopGroup(pid, "SIGTERM");
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  const onInterrupt = (): void => onSignal("SIGINT");
  const onTerminate = (): void => onSignal("SIGTERM");
  process.on("SIGINT", onInterrupt);
  process.on("SIGTERM", onTerminate);
  const removeSignals = (): void => {
    process.removeListener("SIGINT", onInterrupt);
    process.removeListener("SIGTERM", onTerminate);
  };

  try {
    await stopLeftServer(serverPath);
    await settleReturnFile(folder);
    if (await answers(app.url)) {
      await proveFolder(app.bench, app.url);
    } else {
      if (app.bench.start.length === 0) {
        throw new Error("bench.start must name a command when nothing answers on the url");
      }
      await startOwn();
      await proveFolder(app.bench, app.url);
    }
  } catch (error) {
    removeSignals();
    releaseLock(lockPath);
    throw error;
  }

  // One at() at a time: the next one waits for the previous, whatever it did.
  let last: Promise<unknown> = Promise.resolve();
  const keepChain = (): void => {};

  const goBackFrom = async (from: BenchCommit, switched: boolean, files: string[]): Promise<unknown> => {
    try {
      if (switched) await switchTo(folder, from.branch ?? from.commit);
      rmSync(returnPath(folder), { force: true });
      await ensureFresh(serve, files, freshTimeoutMs, restartOwn);
      return null;
    } catch (error) {
      return error;
    }
  };

  const runAt = async <T>(
    commit: string,
    fn: (seen: { unchecked: string[] }) => T | Promise<T>,
  ): Promise<T> => {
    const status = await runGit(folder, ["status", "--porcelain"]);
    if (status.trim() !== "") {
      throw new Error(
        `the bench folder ${folder} is not clean, and unsaved work is never lost:\n${status.trim()}`,
      );
    }
    const from: BenchCommit = { commit: await head(folder), branch: await branchOf(folder) };
    writeReturnFile(folder, from);
    let files: string[] = [];
    let switched = false;
    let failure: { error: unknown } | null = null;
    let seen: Freshness = { fresh: true, stale: [], unchecked: [] };
    let result: T | undefined;
    try {
      await runGit(folder, ["switch", "--detach", safeRef("at", commit)]);
      switched = true;
      files = (await changedFiles(folder, from.commit, commit)).map(asFile);
      seen = await ensureFresh(serve, files, freshTimeoutMs, restartOwn);
      refuseUnproven(files, root, seen);
      result = await fn({ unchecked: leftUnchecked(files, root, seen) });
    } catch (error) {
      failure = { error };
    }
    const returnFailure = await goBackFrom(from, switched, files);
    if (failure !== null) {
      if (returnFailure === null) throw failure.error;
      throw new Error(
        `after fn, the bench could not go back to ${from.branch ?? from.commit}: ` +
          `${describe(returnFailure)}`,
        { cause: failure.error },
      );
    }
    if (returnFailure !== null) throw returnFailure;
    return result as T;
  };

  return {
    serves: serve,
    current: async (): Promise<BenchCommit> => ({
      commit: await head(folder),
      branch: await branchOf(folder),
    }),
    at: <T>(commit: string, fn: (seen: { unchecked: string[] }) => T | Promise<T>): Promise<T> => {
      const run = last.then(
        () => runAt(commit, fn),
        () => runAt(commit, fn),
      );
      last = run.then(keepChain, keepChain);
      return run;
    },
    close: async (): Promise<void> => {
      if (closed) return;
      closed = true;
      removeSignals();
      const started = owned;
      owned = null;
      if (started !== null) {
        await stopServer(started);
        forgetServer(serverPath);
      }
      releaseLock(lockPath);
    },
  };
}
