// Part 4.2, check 6: own_tests (docs/02-architecture/CHECKS.md §6). The
// Referee runs the app's own checks one after another: no shell, an argument
// array each, ten minutes at most, and an environment with nothing but the
// four names a toolchain needs, with CI=1. The first failure stops: it is
// reported with the first twelve useful lines of the output, home paths and
// colour codes removed. A command that cannot start or runs out of time is
// "unclear", never failed or passed. Then every route opened earlier tonight
// is replayed; one that no longer works is a fail that names its job. Last,
// the diff must bring a new or changed test file with a new test in it.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { type DiffFile, parseDiff } from "./diff.ts";
import { type CheckAnswer, type CheckResult, runCheck } from "./result.ts";

const TIME_LIMIT_MS = 10 * 60_000;
const USEFUL_LINES = 12;
const OUTPUT_BUFFER = 16 * 1024 * 1024;

const execFilePromise = promisify(execFile);

export type OwnTestsInput = {
  // The app's folder, and its own checks from app.json: command and
  // arguments, never a shell.
  app: { dir: string; checks: string[][] };
  // The diff of the fix, for the new-test rule.
  diff: string;
  // Every route opened earlier tonight, with the job it belongs to.
  routes: { job: string; route: string }[];
  replay: (route: string) => Promise<{ ok: boolean; sentence: string }>;
  // Only tests set this; a real run keeps the ten-minute limit.
  limitMs?: number;
};

const answer = (state: CheckAnswer["state"], sentence: string): CheckAnswer => ({
  state,
  sentence,
  evidence: [],
});

const text = (value: unknown): string =>
  typeof value === "string" ? value : value instanceof Buffer ? value.toString("utf8") : "";

// Colour codes an ANSI terminal sends, built from code points so the pattern
// itself holds no raw control characters.
const ESC = String.fromCharCode(27);
const COLOUR = new RegExp(`${ESC}\\[[0-9;]*[A-Za-z]|${ESC}\\][^\\u0007]*\\u0007`, "g");

// A home folder as a path, whoever owns it: the report names no person.
const HOME_PATH = /\/home\/[^/\s]+/g;

// The output a person can use: no colour codes, no home paths, no empty
// lines, and only the first twelve lines.
function useful(output: string, home: string): string {
  return output
    .replace(COLOUR, "")
    .split(/\r?\n/)
    .map((line) => {
      const clean = home === "" ? line.trim() : line.trim().split(home).join("~");
      return clean.replace(HOME_PATH, "~");
    })
    .filter((line) => line !== "")
    .slice(0, USEFUL_LINES)
    .join("\n");
}

// One check: no shell, a time limit, and a clean environment. Answered is
// what the command printed, or a thrown error that carries stdout and stderr.
async function runOne(app: { dir: string }, check: string[], limitMs: number): Promise<string> {
  const command = check[0];
  if (command === undefined) throw new Error("a check without a command");
  const { stdout, stderr } = await execFilePromise(command, check.slice(1), {
    cwd: app.dir,
    timeout: limitMs,
    maxBuffer: OUTPUT_BUFFER,
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      LANG: process.env.LANG ?? "",
      CI: "1",
    },
  });
  return `${stdout}${stderr}`;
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

// it( or test(, plain or parametrised; .skip and .only name no new test.
const NEW_TEST = /\b(?:it|test)(?:\.each)?\s*\(/;

function bringsNewTest(parsed: ReturnType<typeof parseDiff>): boolean {
  for (const file of parsed.files) {
    if (!TEST_FILE.test(file.path)) continue;
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.kind === "added" && NEW_TEST.test(line.text.replace(/\r$/, ""))) return true;
      }
    }
  }
  return false;
}

async function judge(input: OwnTestsInput): Promise<CheckAnswer> {
  if (input.app.checks.length === 0) {
    return answer("unclear", "no own checks are configured for this app, so nothing can be proven here");
  }
  const parsed = parseDiff(input.diff);
  if (!parsed.files.some((file) => !unchanged(file))) {
    throw new Error("empty diff: a fix with no change is not a fix");
  }
  const limitMs = input.limitMs ?? TIME_LIMIT_MS;
  const home = process.env.HOME ?? "";
  for (const check of input.app.checks) {
    const command = check[0] ?? "";
    try {
      await runOne(input.app, check, limitMs);
    } catch (error) {
      const run = error as {
        code?: unknown;
        killed?: boolean;
        stdout?: unknown;
        stderr?: unknown;
        message?: unknown;
      };
      if (run.killed === true) {
        return answer("unclear", `the check ${command} was stopped after ${limitMs} ms without finishing`);
      }
      if (run.code === "ENOENT") {
        return answer("unclear", `the check ${command} could not be started: ${text(run.message)}`);
      }
      const lines = useful(`${text(run.stdout)}${text(run.stderr)}`, home);
      return answer(
        "failed",
        `${command}: the first failure, word for word:\n${lines === "" ? "(it said nothing)" : lines}`,
      );
    }
  }
  for (const { job, route } of input.routes) {
    const heard = await input.replay(route);
    if (!heard.ok) {
      return answer("failed", `${job}: the route opened earlier tonight no longer works: ${heard.sentence}`);
    }
  }
  if (!bringsNewTest(parsed)) {
    return answer(
      "failed",
      "the diff brings no new or changed test file with a new test in it: a fix must bring a component test",
    );
  }
  return answer(
    "passed",
    `all ${input.app.checks.length} own checks passed, all ${input.routes.length} earlier routes still work, and the diff brings a new test`,
  );
}

export function ownTests(input: OwnTestsInput): Promise<CheckResult> {
  return runCheck("own_tests", () => judge(input));
}
