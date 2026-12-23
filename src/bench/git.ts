// Part 4.3: the git helpers the bench and the gate share. Every command runs
// without a shell, with a time limit, and without prompts; core.hooksPath is
// forced to /dev/null, so no hook of any repository or of the machine runs.
// A ref that starts with "-" is refused before git ever sees it.
// See docs/02-architecture/SYSTEM-ARCHITECTURE.md §8 and BUILD-PLAN 4.3.

import { execFile } from "node:child_process";
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const execFilePromise = promisify(execFile);

const GIT_TIMEOUT_MS = 60_000;
const GIT_MAX_BUFFER = 64 * 1024 * 1024;

// Extra config pairs for one command, given through the environment
// (GIT_CONFIG_COUNT), never written into any .git/config.
export type GitEnv = Record<string, string>;

// Never a shell: the arguments travel to git as arguments, so ";", "$()" and
// back-ticks in a ref or a message stay letters. Command-line config (-c)
// wins over the repository's own config, so hooks are always off.
export async function runGit(dir: string, args: string[], extraEnv: GitEnv = {}): Promise<string> {
  const result = await execFilePromise("git", ["-c", "core.hooksPath=/dev/null", ...args], {
    cwd: dir,
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: GIT_MAX_BUFFER,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...extraEnv },
  });
  return result.stdout;
}

// The helper the rest of the bench and the tests use.
export function git(dir: string, args: string[]): Promise<string> {
  return runGit(dir, args);
}

// A ref is data, never an option: one that starts with "-" would be read by
// git as a flag.
export function safeRef(where: string, ref: string): string {
  if (ref.startsWith("-")) {
    throw new Error(`${where}: "${ref}" starts with "-", so it is refused as a ref`);
  }
  return ref;
}

export async function head(dir: string): Promise<string> {
  return (await runGit(dir, ["rev-parse", "HEAD"])).trim();
}

// The checked-out branch, or null when HEAD is detached.
export async function branchOf(dir: string): Promise<string | null> {
  const name = (await runGit(dir, ["branch", "--show-current"])).trim();
  return name === "" ? null : name;
}

export async function isClean(dir: string): Promise<boolean> {
  return (await runGit(dir, ["status", "--porcelain"])).trim() === "";
}

// Paths of `git status --porcelain -z`: NUL separated, each "XY path". After
// a rename or copy the old path follows as its own entry, without letters.
function parsePorcelain(out: string): string[] {
  const changed: string[] = [];
  const entries = out.split("\0");
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i] ?? "";
    if (entry.length <= 3) continue;
    changed.push(entry.slice(3));
    if (/^[RC]/.test(entry) && (entries[i + 1] ?? "") !== "") {
      changed.push(entries[i + 1] ?? "");
      i += 1;
    }
  }
  return changed;
}

// What git names changed in the working tree and the index: the paths of
// `git status --porcelain -z`. An error comes back in one piece, so the
// caller can refuse a turn whose changes cannot be read, instead of
// reporting "nothing changed".
export async function uncommittedFiles(dir: string): Promise<{ changed: string[]; error: string | null }> {
  try {
    const out = await runGit(dir, ["status", "--porcelain", "-z"]);
    return { changed: parsePorcelain(out), error: null };
  } catch (error) {
    return { changed: [], error: error instanceof Error ? error.message : String(error) };
  }
}

export async function changedFiles(dir: string, from: string, to: string): Promise<string[]> {
  safeRef("changedFiles", from);
  safeRef("changedFiles", to);
  // -z separates names with the zero byte, so an accented name comes back as
  // itself, not quoted.
  const out = await runGit(dir, ["diff", "--name-only", "-z", from, to]);
  return out.split("\0").filter((line) => line !== "");
}

export async function diff(dir: string, from: string, to: string): Promise<string> {
  safeRef("diff", from);
  safeRef("diff", to);
  // Fixed prefixes and no external tools: the patch must not depend on the
  // reader's own git settings.
  return runGit(dir, [
    "diff",
    "--no-ext-diff",
    "--no-color",
    "--no-textconv",
    "--src-prefix=a/",
    "--dst-prefix=b/",
    from,
    to,
  ]);
}

function trailerText(message: string, trailers: Record<string, string>): string {
  for (const key of Object.keys(trailers)) {
    if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(key)) {
      throw new Error(`commitAll: "${key}" is not a trailer key`);
    }
  }
  const lines = Object.entries(trailers).map(([key, value]) => `${key}: ${value}`);
  return lines.length === 0 ? message : `${message}\n\n${lines.join("\n")}`;
}

// The extra arguments one commit needs for an author: none when the
// repository or the machine already names one, else the night's own, so a
// commit also works on a clean machine with no git identity at all.
export async function commitIdentity(dir: string): Promise<string[]> {
  try {
    if ((await runGit(dir, ["config", "user.email"])).trim() !== "") return [];
  } catch {
    // No identity set anywhere: git answers with a failure.
  }
  return ["-c", "user.name=Noctule", "-c", "user.email=noctule@localhost"];
}

// Stages everything in the directory, commits once, and answers the new head.
export async function commitAll(
  dir: string,
  message: string,
  trailers: Record<string, string> = {},
): Promise<string> {
  await runGit(dir, ["add", "-A"]);
  // The identity's -c flags come before the subcommand, like git wants them.
  await runGit(dir, [...(await commitIdentity(dir)), "commit", "-m", trailerText(message, trailers)]);
  return head(dir);
}

// A branch is switched directly; a tag or a commit is reached detached.
export async function switchTo(dir: string, ref: string): Promise<void> {
  safeRef("switchTo", ref);
  try {
    await runGit(dir, ["switch", ref]);
  } catch {
    await runGit(dir, ["switch", "--detach", ref]);
  }
}

// How long a lock must lie untouched before it counts as left behind: a git
// that outlived the cut by a moment still finishes its own work.
const LOCK_STILL_MS = 2_000;

function lockFiles(folder: string, deep: boolean): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true, recursive: deep })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".lock"))
    .map((entry) => join(entry.parentPath, entry.name));
}

// A git killed while it swaps a file has taken the old one away and not yet
// written the new one. Brings back what is missing: the files named, or every
// file git knows.
export async function restoreMissing(dir: string, only?: string[]): Promise<string[]> {
  const gone = (
    await runGit(dir, ["ls-files", "--deleted", "-z", ...(only === undefined ? [] : ["--", ...only])])
  )
    .split("\0")
    .filter((file) => file !== "");
  if (gone.length > 0) await runGit(dir, ["checkout", "--", ...gone]);
  return gone;
}

// A git killed in the middle of its work leaves its lock files, and every
// later git refuses to run. Only for a folder the night has to itself, after a
// cut, when nothing of the old night runs any more. Answers what it removed.
export async function clearLeftLocks(dir: string): Promise<string[]> {
  const own = resolve(dir, (await runGit(dir, ["rev-parse", "--git-dir"])).trim());
  const shared = resolve(dir, (await runGit(dir, ["rev-parse", "--git-common-dir"])).trim());
  const removed: string[] = [];
  for (const file of new Set([...lockFiles(own, false), ...lockFiles(join(shared, "refs"), true)])) {
    while (existsSync(file) && Date.now() - statSync(file).mtimeMs < LOCK_STILL_MS) {
      await new Promise((settle) => setTimeout(settle, 100));
    }
    if (!existsSync(file)) continue;
    rmSync(file, { force: true });
    removed.push(file);
  }
  return removed;
}
