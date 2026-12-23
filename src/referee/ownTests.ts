// Part 4.2, check 6: own_tests (docs/02-architecture/CHECKS.md §6). The
// Referee runs the app's own checks one after another: no shell, an argument
// array each, ten minutes at most, and an environment with nothing but the
// four names a toolchain needs, with CI=1. Each check runs detached in its
// own process group, so a time limit takes yarn, vitest and their workers
// with it, not only the first process. failed is only a command that ran and
// ended with a number other than 0; a command that cannot start, runs out of
// time, or dies by a signal we did not send is "unclear", never failed or
// passed. The first failure stops: it is reported with twelve lines that
// begin at the first line naming a failure, home paths and colour codes
// removed, and the whole cleaned output goes to an evidence file. Then every
// route opened earlier tonight is replayed; one that no longer works is a
// fail that names its job. Last, the change must add more test lines than it
// removes over all test files together: a renamed or moved test keeps the
// number equal, and comments never count, so neither is a new test.

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { groupGone, stopGroup } from "../group.ts";
import { type DiffFile, parseDiff } from "./diff.ts";
import { type CheckAnswer, type CheckResult, runCheck } from "./result.ts";

const TIME_LIMIT_MS = 10 * 60_000;
const SENTENCE_LINES = 12;
const KILL_GRACE_MS = 5_000;
const OUTPUT_BUFFER = 16 * 1024 * 1024;

export type OwnTestsInput = {
  // The app's folder, and its own checks from app.json: command and
  // arguments, never a shell.
  app: { dir: string; checks: string[][] };
  // The diff of the fix, for the new-test rule.
  diff: string;
  // Every route opened earlier tonight, with the job it belongs to.
  routes: { job: string; route: string }[];
  replay: (route: string) => Promise<{ ok: boolean; sentence: string }>;
  // Where evidence files are saved.
  shots: string;
  // Only tests set this; a real run keeps the ten-minute limit.
  limitMs?: number;
};

const answer = (state: CheckAnswer["state"], sentence: string, evidence: string[]): CheckAnswer => ({
  state,
  sentence,
  evidence,
});

const plain = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// Colour codes an ANSI terminal sends, built from code points so the pattern
// itself holds no raw control characters.
const ESC = String.fromCharCode(27);
const COLOUR = new RegExp(`${ESC}\\[[0-9;]*[A-Za-z]|${ESC}\\][^\\u0007]*\\u0007`, "g");

// A home folder as a path, whoever owns it: the report names no person.
const HOME_PATH = /\/home\/[^/\s]+/g;

// The output a person can use: no colour codes, no home paths, no empty lines.
function cleaned(output: string, home: string): string[] {
  return output
    .replace(COLOUR, "")
    .split(/\r?\n/)
    .map((line) => {
      const clean = home === "" ? line.trim() : line.trim().split(home).join("~");
      return clean.replace(HOME_PATH, "~");
    })
    .filter((line) => line !== "");
}

// A line that names a failure, in the words test runners use.
const FAILURE_MARK = /\bFAIL\b|[×✗]|\bnot ok\b|error/i;

// Twelve lines that begin at the first line naming a failure, when there is
// one: test runners print a long head first.
function failureLines(lines: string[]): string {
  const at = lines.findIndex((line) => FAILURE_MARK.test(line));
  const window = at === -1 ? lines.slice(0, SENTENCE_LINES) : lines.slice(at, at + SENTENCE_LINES);
  return window.join("\n");
}

function saveEvidence(input: OwnTestsInput, check: string[], lines: string[]): string {
  mkdirSync(input.shots, { recursive: true });
  const file = join(input.shots, `own-tests-${check.join(" ").replace(/[^A-Za-z0-9.-]+/g, "-")}.txt`);
  writeFileSync(file, `$ ${check.join(" ")}\n${lines.join("\n")}\n`);
  return file;
}

type Ended = { state: "ok" | "failed" | "unclear"; output: string; why: string };

// One check: detached, in its own process group, so the time limit can take
// the whole group and not only the first process. No shell: the command and
// its arguments go straight to the process. failed is only a clean end with
// a number other than 0.
function runOne(app: { dir: string }, check: string[], limitMs: number): Promise<Ended> {
  const command = check[0];
  if (command === undefined) {
    return Promise.resolve({ state: "unclear", output: "", why: "the check has no command" });
  }
  return new Promise((resolve) => {
    let settled = false;
    let stopped = false;
    let output = "";
    let timer: NodeJS.Timeout | undefined;
    const finish = (state: Ended["state"], why: string): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve({ state, output, why });
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, check.slice(1), {
        cwd: app.dir,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          PATH: process.env.PATH ?? "",
          HOME: process.env.HOME ?? "",
          LANG: process.env.LANG ?? "",
          CI: "1",
          // The app's tests share the laptop with a browser and a night.
          VITEST_MAX_WORKERS: "4",
        },
      });
    } catch (error) {
      resolve({
        state: "unclear",
        output: "",
        why: `the check ${command} could not be started: ${plain(error)}`,
      });
      return;
    }
    const collect = (chunk: Buffer): void => {
      if (output.length < OUTPUT_BUFFER) output += chunk.toString("utf8");
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    child.on("error", (error: Error) => {
      finish("unclear", `the check ${command} could not be started: ${error.message}`);
    });
    // The time limit takes the whole group: SIGTERM, and SIGKILL for whatever
    // is still alive after the grace.
    timer = setTimeout(() => {
      stopped = true;
      const pid = child.pid;
      if (pid === undefined) return;
      stopGroup(pid, "SIGTERM");
      void groupGone(pid, KILL_GRACE_MS).then((gone) => {
        if (!gone) stopGroup(pid, "SIGKILL");
      });
    }, limitMs);
    child.on("close", (code, signal) => {
      if (stopped) {
        finish("unclear", `the check ${command} was stopped after ${limitMs} ms without finishing`);
        return;
      }
      if (signal !== null) {
        finish("unclear", `the check ${command} ended by a signal we did not send (${signal})`);
        return;
      }
      finish(code === 0 ? "ok" : "failed", "");
    });
    // A group that answers nothing must not hang the whole night.
    setTimeout(
      () => finish("unclear", `the check ${command} would not die after the time limit`),
      limitMs + KILL_GRACE_MS + 2_000,
    ).unref();
  });
}

// A fix with no change is not a fix: an empty diff is an error, so it is
// never reported as a pass or a fail of the checks.
function unchanged(file: DiffFile): boolean {
  return (
    !file.binary &&
    !file.renamed &&
    file.hunks.every((hunk) => hunk.lines.every((line) => line.kind === "context"))
  );
}

// A test file of the change, by the path the Eye and the cards use too.
const TEST_FILE = /(?:^|[/\\])(?:tests?|spec|__tests__)[/\\]|\.test\.[cm]?[jt]sx?$|\.spec\.[cm]?[jt]sx?$/i;

// A line that holds a test: it( or test(, plain or parametrised; .skip,
// .only and .todo name no test that runs.
const TEST_LINE = /\b(?:it|test)(?:\.(?:each|for))?\s*\(/;
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/;

function testLines(file: DiffFile, kind: "added" | "removed"): number {
  let count = 0;
  for (const hunk of file.hunks) {
    for (const line of hunk.lines) {
      if (line.kind !== kind) continue;
      const text = line.text.replace(/\r$/, "").trim();
      if (text === "" || COMMENT_LINE.test(text) || !TEST_LINE.test(text)) continue;
      count += 1;
    }
  }
  return count;
}

// A test is new when the change adds more test lines than it removes, over
// all test files together: renaming or moving an old test keeps the number
// equal, so it is not a new one.
function bringsNewTest(parsed: ReturnType<typeof parseDiff>): boolean {
  let added = 0;
  let removed = 0;
  for (const file of parsed.files) {
    if (!TEST_FILE.test(file.path) && !(file.renamed && TEST_FILE.test(file.oldPath))) continue;
    added += testLines(file, "added");
    removed += testLines(file, "removed");
  }
  return added > removed;
}

async function judge(input: OwnTestsInput): Promise<CheckAnswer> {
  if (input.app.checks.length === 0) {
    return answer("unclear", "no own checks are configured for this app, so nothing can be proven here", []);
  }
  const parsed = parseDiff(input.diff);
  if (!parsed.files.some((file) => !unchanged(file))) {
    throw new Error("empty diff: a fix with no change is not a fix");
  }
  const limitMs = input.limitMs ?? TIME_LIMIT_MS;
  const home = process.env.HOME ?? "";
  // What each command said, kept when it passes too: a pass without its proof
  // on the disk is no pass (src/night/verdict.ts).
  const proof: string[] = [];
  for (const check of input.app.checks) {
    const ended = await runOne(input.app, check, limitMs);
    if (ended.state === "unclear") return answer("unclear", ended.why, []);
    if (ended.state === "failed") {
      const lines = cleaned(ended.output, home);
      return answer(
        "failed",
        `${check[0] ?? ""}: the first failure, word for word:\n${failureLines(lines) || "(it said nothing)"}`,
        [saveEvidence(input, check, lines)],
      );
    }
    proof.push(saveEvidence(input, check, [...cleaned(ended.output, home), "ended with 0"]));
  }
  for (const { job, route } of input.routes) {
    const heard = await input.replay(route);
    if (!heard.ok) {
      return answer(
        "failed",
        `${job}: the route opened earlier tonight no longer works: ${heard.sentence}`,
        [],
      );
    }
  }
  if (!bringsNewTest(parsed)) {
    return answer(
      "failed",
      "the diff brings no new or changed test file with a new test in it: a fix must bring a component test",
      [],
    );
  }
  return answer(
    "passed",
    `all ${input.app.checks.length} own checks passed, all ${input.routes.length} earlier routes still work, and the diff brings a new test`,
    proof,
  );
}

export function ownTests(input: OwnTestsInput): Promise<CheckResult> {
  return runCheck("own_tests", () => judge(input));
}
