// Part 8.1: what `noctule verify` recounts (DATA-MODEL §8). Read-only: the
// chain of the log and of the verdicts, every number of report.json counted
// again from the night folder it names, each merged pull request looked up on
// GitHub (merged, same commit) and in SonarQube (the gate passed for that
// commit) when those are given, and the whole folder scanned for private
// text. Every answer is { what, ok, sentence }; a check that could not run is
// not ok and says "not checked".

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { verifyChain } from "../log/verify.ts";
import { verifyVerdicts } from "../night/verdict.ts";
import { computeReport } from "./build.ts";
import { allowedPaths, findPrivateInFolder } from "./private.ts";
import type { Report } from "./types.ts";

export interface Answer {
  what: string;
  ok: boolean;
  sentence: string;
}

// Only reads: the pull request's state and its head commit, or null when
// GitHub has no such pull request. Never merge: verify asks, it does not act.
export interface PullRequestReader {
  state(number: number): Promise<{ merged: boolean; head: string } | null>;
}

export interface GateReader {
  gateFor(
    input: { pullRequest: number; commit: string },
    options?: { waitMs?: number },
  ): Promise<{ state: "passed" | "refused" | "unclear"; reason?: string }>;
}

export interface VerifyInput {
  night: string;
  github?: PullRequestReader;
  sonar?: GateReader;
}

function notChecked(what: string, why: string): Answer {
  return { what, ok: false, sentence: `not checked: ${why}` };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function chainAnswer(night: string): Answer {
  const file = join(night, "night.jsonl");
  if (!existsSync(file)) return notChecked("the log chain", "night.jsonl is missing");
  try {
    const chain = verifyChain(readFileSync(file, "utf8"));
    if (chain.ok)
      return { what: "the log chain", ok: true, sentence: `all ${chain.lines} log lines verified` };
    const first = chain.problems[0];
    return {
      what: "the log chain",
      ok: false,
      sentence: first === undefined ? "the log chain is broken" : first.sentence,
    };
  } catch (error) {
    return notChecked("the log chain", messageOf(error));
  }
}

// What the log says once the Referee has begun to decide on a repair.
const JUDGED = /gave the verdict |\/(?:re)?decide#/;

// No file is right only when the log agrees that nothing was ever judged.
function withoutVerdicts(night: string): Answer {
  const what = "the verdicts chain";
  const log = join(night, "night.jsonl");
  if (!existsSync(log) || JUDGED.test(readFileSync(log, "utf8"))) {
    return notChecked(what, "verdicts.jsonl is missing");
  }
  return { what, ok: true, sentence: "no repair came as far as a verdict, and the log says the same" };
}

function verdictAnswer(night: string): Answer {
  const file = join(night, "verdicts.jsonl");
  if (!existsSync(file)) return withoutVerdicts(night);
  const check = verifyVerdicts(file);
  return { what: "the verdicts chain", ok: check.ok, sentence: check.sentence };
}

function logLines(night: string): number {
  return readFileSync(join(night, "night.jsonl"), "utf8")
    .split("\n")
    .filter((raw) => raw !== "").length;
}

// Every Measured fact names its log lines; a line the log does not hold is a
// broken provenance, not a fact.
function fromProblems(value: unknown, path: string, lines: number, out: string[]): void {
  if (Array.isArray(value)) {
    value.forEach((one, index) => {
      fromProblems(one, `${path}[${index}]`, lines, out);
    });
    return;
  }
  if (typeof value !== "object" || value === null) return;
  const row = value as Record<string, unknown>;
  if (Array.isArray(row.from) && "value" in row) {
    for (const one of row.from) {
      if (typeof one !== "number" || !Number.isInteger(one) || one < 1 || one > lines) {
        out.push(`report.json: ${path} names log line ${JSON.stringify(one)}, the log has ${lines} lines`);
      }
    }
  }
  for (const [key, one] of Object.entries(row)) {
    fromProblems(one, path === "" ? key : `${path}.${key}`, lines, out);
  }
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function diffPaths(disk: unknown, mine: unknown, path: string, out: string[]): void {
  if (sameJson(disk, mine)) return;
  if (
    typeof disk === "object" &&
    disk !== null &&
    typeof mine === "object" &&
    mine !== null &&
    !Array.isArray(disk) &&
    !Array.isArray(mine)
  ) {
    const a = disk as Record<string, unknown>;
    const b = mine as Record<string, unknown>;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (key === "builtAt" && path === "") continue; // the build time is not a fact
      diffPaths(a[key], b[key], path === "" ? key : `${path}.${key}`, out);
    }
    return;
  }
  out.push(path);
}

function recountAnswers(night: string): Answer[] {
  const file = join(night, "report.json");
  if (!existsSync(file)) return [notChecked("the recount", "report.json is missing")];
  let disk: unknown;
  try {
    disk = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return [{ what: "the recount", ok: false, sentence: "report.json is not valid JSON" }];
  }
  let mine: Report;
  try {
    mine = computeReport(night);
  } catch (error) {
    // A folder file that does not fit is an error in build; for verify it is a
    // check that could not run.
    return [notChecked("the recount", messageOf(error))];
  }
  const paths: string[] = [];
  diffPaths(disk, mine, "", paths);
  const lines = logLines(night);
  const provenance: string[] = [];
  fromProblems(disk, "", lines, provenance);
  if (paths.length === 0 && provenance.length === 0) {
    return [
      {
        what: "the recount",
        ok: true,
        sentence: "every number of report.json was counted again from the night folder",
      },
    ];
  }
  const answers: Answer[] = paths.map((path) => ({
    what: `report.json: ${path}`,
    ok: false,
    sentence: `report.json's ${path} does not match the night folder`,
  }));
  return [...answers, ...provenance.map((sentence) => ({ what: "the recount", ok: false, sentence }))];
}

// report.json and REPORT.md are written into the night folder, so the folder
// scan answers for them too.
function privateAnswer(night: string): Answer {
  const what = "nothing private";
  let found: string[];
  let allowed: string[];
  try {
    found = findPrivateInFolder(night);
    allowed = allowedPaths(night).map((row) => row.file);
  } catch (error) {
    return notChecked(what, messageOf(error));
  }
  if (found.length === 0) {
    const but =
      allowed.length === 0 ? "" : `, but for a path in ${allowed.join(", ")} that the owner let stand`;
    return {
      what,
      ok: true,
      sentence: `no private text was found in what the night publishes (state/ is not published)${but}`,
    };
  }
  return {
    what: "nothing private",
    ok: false,
    sentence: found.slice(0, 3).join("; "),
  };
}

interface MergedJob {
  number: number;
  commit: string | null;
}

function mergedJobs(report: Report): MergedJob[] {
  const out: MergedJob[] = [];
  for (const job of report.jobs) {
    const pull = job.pullRequest;
    if (pull === null || pull.merged.value !== true || pull.number.value === null) continue;
    out.push({ number: pull.number.value, commit: job.sonar?.commit.value ?? null });
  }
  return out;
}

async function githubAnswer(github: PullRequestReader | undefined, pull: MergedJob): Promise<Answer> {
  const what = `pull request #${pull.number} on GitHub`;
  if (github === undefined) return notChecked(what, "no GitHub was given");
  try {
    const state = await github.state(pull.number);
    if (state === null) {
      return { what, ok: false, sentence: `GitHub has no pull request #${pull.number}` };
    }
    if (!state.merged) {
      return { what, ok: false, sentence: `pull request #${pull.number} is not merged` };
    }
    if (pull.commit === null) {
      return notChecked(what, "the commit behind it is not measured");
    }
    if (state.head !== pull.commit) {
      return {
        what,
        ok: false,
        sentence: `pull request #${pull.number} is merged, but not at the commit the gate judged`,
      };
    }
    return {
      what,
      ok: true,
      sentence: `pull request #${pull.number} is merged at ${pull.commit.slice(0, 12)}`,
    };
  } catch (error) {
    return notChecked(what, messageOf(error));
  }
}

async function sonarAnswer(sonar: GateReader | undefined, pull: MergedJob): Promise<Answer> {
  const what = `the SonarQube gate for pull request #${pull.number}`;
  if (sonar === undefined) return notChecked(what, "no SonarQube was given");
  if (pull.commit === null) return notChecked(what, "the commit is not measured");
  try {
    const gate = await sonar.gateFor({ pullRequest: pull.number, commit: pull.commit }, { waitMs: 0 });
    if (gate.state === "passed") {
      return { what, ok: true, sentence: `the gate passed commit ${pull.commit.slice(0, 12)}` };
    }
    if (gate.state === "refused") {
      return {
        what,
        ok: false,
        sentence: gate.reason === undefined ? "the gate refused" : `the gate refused: ${gate.reason}`,
      };
    }
    return notChecked(what, gate.reason ?? "the gate could not say");
  } catch (error) {
    return notChecked(what, messageOf(error));
  }
}

async function outsideAnswers(input: VerifyInput): Promise<Answer[]> {
  const file = join(input.night, "report.json");
  if (!existsSync(file)) return []; // the recount already answers for the missing report
  let report: Report;
  try {
    report = JSON.parse(readFileSync(file, "utf8")) as Report;
  } catch {
    return []; // not valid JSON: the recount says so
  }
  const answers: Answer[] = [];
  for (const pull of mergedJobs(report)) {
    answers.push(await githubAnswer(input.github, pull));
    answers.push(await sonarAnswer(input.sonar, pull));
  }
  return answers;
}

export async function verifyNight(input: VerifyInput): Promise<Answer[]> {
  return [
    chainAnswer(input.night),
    verdictAnswer(input.night),
    ...recountAnswers(input.night),
    privateAnswer(input.night),
    ...(await outsideAnswers(input)),
  ];
}
