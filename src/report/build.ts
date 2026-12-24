// Part 8.1: the morning report's facts (docs/03-design/REPORT-SPEC.md,
// DATA-MODEL §8). buildReport reads only the night folder and writes
// report.json and REPORT.md. Every number carries the night-log lines it
// came from; a fact that lives in a folder file (a recording, a gate answer,
// a Tirion result) is re-read by the recount instead, so its `from` is empty.
// Anything the folder does not say stays "not measured": never 0, never a
// guess.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { CHECKS, type CheckId, type CheckState, OUTCOMES, type Outcome, stepKey } from "../canon.ts";
import { withoutHome } from "../homePath.ts";
import { isLogLine, type LogLine } from "../log/line.ts";
import { resultPath } from "../night/durable.ts";
import { bulletinText } from "./bulletin.ts";
import { reportMarkdown } from "./markdown.ts";
import { findPrivate, findPrivateInFolder } from "./private.ts";
import { deadEndsForSonar } from "./sonar.ts";
import type {
  Cause,
  CheckFact,
  Condition,
  JobReport,
  Measured,
  Report,
  SendBack,
  SonarFact,
  Times,
  WhoSaw,
} from "./types.ts";

// The outcome of a job.done line: the driver writes say =
// "<outcomeName(outcome)>: <sentence>" (src/night/driver.ts finish()), and the
// job comes from line.job, never from the sentence.
function outcomeOf(line: LogLine): { outcome: Outcome; tail: string } | null {
  for (const row of OUTCOMES) {
    if (line.say.startsWith(`${row.name}: `)) {
      return { outcome: row.id, tail: line.say.slice(row.name.length + 2) };
    }
  }
  return null;
}

interface FinishedFile {
  job?: unknown;
  outcome?: unknown;
  sentence?: unknown;
}

// The done step's own stored result (src/night/durable.ts), which a restarted
// night answers from; the newest one wins, like the driver's finishedRecord.
function finishedOf(night: string, job: string): FinishedFile | null {
  for (const word of ["dawn-done", "done"]) {
    const path = resultPath(join(night, "state"), stepKey(job, word, 1));
    if (!existsSync(path)) continue;
    // The file holds { key, at, result } (src/night/durable.ts); the result is
    // the step's own FinishedJob.
    const file = readJson(path) as { result?: unknown };
    if (typeof file.result !== "object" || file.result === null) {
      throw new Error(`${job}: the done step's result file holds no result`);
    }
    return file.result as FinishedFile;
  }
  return null;
}

// The outcome: the durable result when the night folder has it, checked
// against the line; otherwise the line itself. A job.done line that fits no
// outcome is an error, never skipped.
function jobDoneOf(night: string, job: string, done: LogLine): { outcome: Outcome; tail: string; n: number } {
  const stored = finishedOf(night, job);
  if (stored !== null) {
    const outcome = textOf(stored.outcome);
    const sentence = textOf(stored.sentence);
    if (outcome === null || !OUTCOMES.some((row) => row.id === outcome) || sentence === null) {
      throw new Error(`${job}: the done step's result does not hold an outcome and a sentence`);
    }
    const fromLine = outcomeOf(done);
    if (fromLine === null || fromLine.outcome !== outcome) {
      throw new Error(`${job}: the done step's result and the job.done line disagree`);
    }
    return { outcome, tail: sentence, n: done.n };
  }
  const fromLine = outcomeOf(done);
  if (fromLine === null) {
    throw new Error(`line ${done.n} is a job.done line that names no outcome`);
  }
  return { outcome: fromLine.outcome, tail: fromLine.tail, n: done.n };
}

const HEARD_PHRASES = 3;
const JOINED_PHRASES = " … ";

const FIXED_LIMITS = [
  "No disabled person has tested the results yet: we removed keyboard dead ends, we did not prove anyone's experience.",
  "One screen reader (Orca), one language, desktop size.",
  "A dead end is judged for the job cards we have: other dead ends exist that we never looked at.",
  "A hash chain shows edits in the middle of a log; it can't stop its author from writing a new one.",
  "The voice in our recordings is added afterwards: the words are Orca's.",
];

interface CardFile {
  goal?: unknown;
  mustHear?: unknown;
  cause?: unknown;
  target?: unknown;
}

interface RouteFile {
  arrives?: unknown;
}

interface CheckResultFile {
  results?: unknown;
}

interface GateFile {
  status?: unknown;
  conditions?: unknown;
}

interface TirionFile {
  total?: { requests?: unknown; costUsd?: unknown };
}

function measured<T>(value: T, from: number[] = []): Measured<T> {
  return { value, from };
}

function notMeasured<T>(): Measured<T> {
  return { value: null, from: [] };
}

function textOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function readJson(path: string): unknown {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  return value;
}

// The night log: the report's ground truth. A missing log is an error, a
// malformed line is an error; nothing is skipped.
function readLog(night: string): LogLine[] {
  const file = join(night, "night.jsonl");
  if (!existsSync(file)) {
    throw new Error(`${file} is missing: a report is built from the night log`);
  }
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((raw) => raw !== "")
    .map((raw) => {
      let value: unknown;
      try {
        value = JSON.parse(raw);
      } catch {
        throw new Error(`${file}: a line is not valid JSON`);
      }
      if (!isLogLine(value)) throw new Error(`${file}: a line does not fit a night-log line`);
      return { ...value, say: withoutHome(value.say) };
    });
}

function jobIdsOf(night: string, lines: LogLine[]): string[] {
  const ids: string[] = [];
  const add = (job: unknown): void => {
    if (typeof job === "string" && !ids.includes(job)) ids.push(job);
  };
  for (const line of lines) add(line.job);
  const jobsDir = join(night, "jobs");
  if (existsSync(jobsDir)) {
    for (const name of readdirSync(jobsDir)) add(name);
  }
  return ids;
}

function tryFolders(night: string, job: string): string[] {
  const base = join(night, "jobs", job);
  if (!existsSync(base)) return [];
  return readdirSync(base)
    .filter((name) => /^try-\d+$/.test(name))
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
}

function folderHas(folder: string, ...parts: string[]): boolean {
  return existsSync(join(folder, ...parts));
}

function pngPictures(night: string, job: string, when: "before" | "after"): string[] {
  const dir = join(night, "jobs", job, when);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".png"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => relative(night, join(dir, name)));
}

// After the fix: the Eye's own second look when there was one, otherwise the
// picture the check "looks_same" took of the fixed page.
function afterPictures(night: string, job: string): string[] {
  const own = pngPictures(night, job, "after");
  const last = tryFolders(night, job).at(-1);
  if (own.length > 0 || last === undefined) return own;
  const file = `jobs/${job}/${last}/after.png`;
  return existsSync(join(night, file)) ? [file] : [];
}

type Phrase = { key: string; said: string };
const MOVES = /^(?:Shift\+)?(?:Tab|Arrow(?:Up|Down|Left|Right))$/;

// A recording: `said` per line, exactly what Orca said (DATA-MODEL §3).
function readRecording(night: string, rel: string): Phrase[] {
  const path = join(night, rel);
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((raw) => raw !== "")
    .map((raw) => {
      let value: unknown;
      try {
        value = JSON.parse(raw);
      } catch {
        throw new Error(`${path}: a line is not valid JSON`);
      }
      const row = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
      if (typeof row.said !== "string") throw new Error(`${path}: a line does not fit an ear recording`);
      return { key: textOf(row.key) ?? "", said: row.said };
    });
}

function lastPhrases(phrases: Phrase[]): Measured<string> {
  const last = phrases
    .map((one) => one.said)
    .filter((said) => said !== "")
    .slice(-HEARD_PHRASES);
  return last.length === 0 ? notMeasured() : measured(last.join(JOINED_PHRASES));
}

// Where the phrase that names the control is: the last one a moving key brought
// after the fix (what is typed there afterwards is not the way to it) that carries
// every word the job card says must be heard, or the route's own
// "arrives" text when the night wrote one.
function controlAt(after: Phrase[], card: CardFile | null, route: RouteFile | null): number {
  const arrives = route === null ? null : textOf(route.arrives);
  const listed = Array.isArray(card?.mustHear) ? card.mustHear.map(textOf) : [];
  const words = arrives === null ? listed.filter((word) => word !== null) : [arrives];
  if (words.length === 0) return -1;
  return after.findLastIndex(
    ({ key, said }) =>
      MOVES.test(key) && words.every((word) => said.toLowerCase().includes(word.toLowerCase())),
  );
}

// The recording after the fix: a second listening of the Ear when there was
// one, otherwise the record the check "heard" made on the fixed page.
function afterRecording(night: string, job: string): string {
  const last = tryFolders(night, job).at(-1);
  const files = [`jobs/${job}/after/ear.jsonl`];
  if (last !== undefined) files.push(`jobs/${job}/${last}/heard-record.jsonl`);
  return files.find((file) => existsSync(join(night, file))) ?? files[0] ?? "";
}

// The log lines that point at a file: the recording behind a heard fact.
function linesReferring(lines: LogLine[], rel: string): number[] {
  return lines.filter((line) => line.ref !== undefined && line.ref === rel).map((line) => line.n);
}

function heardOf(night: string, job: string, lines: LogLine[]): JobReport["heard"] {
  const before = readRecording(night, `jobs/${job}/before/ear.jsonl`);
  const afterFile = afterRecording(night, job);
  const after = readRecording(night, afterFile);
  const routePath = join(night, "jobs", job, "route.json");
  let route: RouteFile | null = null;
  if (existsSync(routePath)) route = readJson(routePath) as RouteFile;
  // What is shown ends at the control, not at the keys typed after it.
  const at = controlAt(after, cardOf(night, job), route);
  const control = at === -1 ? undefined : after[at]?.said;
  return {
    before: { ...lastPhrases(before), from: linesReferring(lines, `jobs/${job}/before/ear.jsonl`) },
    after: {
      ...lastPhrases(at === -1 ? after : after.slice(0, at + 1)),
      from: linesReferring(lines, afterFile),
    },
    control: control === undefined ? notMeasured() : measured(control),
  };
}

function checksOf(night: string, job: string): Record<CheckId, CheckFact> {
  const out = {} as Record<CheckId, CheckFact>;
  for (const check of CHECKS) out[check.id] = { state: notMeasured(), sentence: notMeasured() };
  const last = tryFolders(night, job).at(-1);
  if (last === undefined) return out;
  const checksPath = join(night, "jobs", job, last, "checks.json");
  if (!existsSync(checksPath)) return out;
  const file = readJson(checksPath) as CheckResultFile;
  if (!Array.isArray(file.results)) return out;
  for (const one of file.results) {
    if (typeof one !== "object" || one === null) {
      throw new Error(`${job}/${last}/checks.json: a result is not an object`);
    }
    const row = one as Record<string, unknown>;
    const check = textOf(row.check);
    const state = textOf(row.state);
    const sentence = textOf(row.sentence);
    if (check === null || state === null || sentence === null) {
      throw new Error(`${job}/${last}/checks.json: a result misses its check, state or sentence`);
    }
    if (state !== "passed" && state !== "failed" && state !== "unclear") {
      throw new Error(`${job}/${last}/checks.json: "${state}" is not a check state`);
    }
    const id = check as CheckId;
    if (out[id] === undefined) continue;
    out[id] = { state: measured<CheckState>(state, []), sentence: measured(sentence, []) };
  }
  if (out.sonarqube.state.value === null) out.sonarqube = sonarCheckOf(night, job, last);
  return out;
}

// The seventh check is SonarQube's answer, and the night keeps that answer in
// a file of its own.
function sonarCheckOf(night: string, job: string, last: string): CheckFact {
  const path = join(night, "jobs", job, last, "gate.json");
  const status = existsSync(path) ? textOf((readJson(path) as GateFile).status) : null;
  if (status === "OK") {
    return {
      state: measured<CheckState>("passed"),
      sentence: measured("SonarQube passed this exact commit."),
    };
  }
  if (status === "ERROR") {
    return { state: measured<CheckState>("failed"), sentence: measured("SonarQube refused this commit.") };
  }
  return { state: notMeasured(), sentence: notMeasured() };
}

// A log sentence stops at 25 words. One that was cut shows it.
export function whole(text: string): string {
  return /[\p{L}\p{N},;:]$/u.test(text) && text.split(/\s+/).length >= 15 ? `${text}…` : text;
}

function sendBacksOf(lines: LogLine[], job: string): SendBack[] {
  const out: SendBack[] = [];
  for (const line of lines) {
    if (line.did !== "fix.sent_back" || line.job !== job) continue;
    // The sentence starts with the who; the reason is what follows the first
    // ": " without the who (src/night/driver.ts).
    const cut = line.say.indexOf(": ");
    const reason = cut === -1 ? line.say : line.say.slice(cut + 2);
    out.push({ reason: measured(whole(reason), [line.n]) });
  }
  return out;
}

// The pull request number is the last part of its address.
function pullNumber(url: string): number | null {
  const last = url
    .split("/")
    .filter((part) => part !== "")
    .at(-1);
  return last !== undefined && /^\d+$/.test(last) ? Number(last) : null;
}

function pullRequestOf(lines: LogLine[], job: string): JobReport["pullRequest"] {
  const own = [...lines].reverse().filter((line) => line.job === job);
  // A later round pushes to the pull request that already stands, and then only
  // its finished step names the address.
  const opened =
    own.find((line) => line.did === "pr.opened") ??
    own.find(
      (line) => line.did === "step.done" && line.who === "desk" && /\/pull\/\d+$/.test(line.ref ?? ""),
    );
  const merged = [...lines].reverse().find((line) => line.did === "pr.merged" && line.job === job);
  // Round 2 pushes to the pull request round 1 opened (src/night/driver.ts),
  // so a job can merge without a pr.opened line of its own.
  if (opened === undefined && merged === undefined) return null;
  const url = opened?.ref;
  const number = typeof url === "string" ? pullNumber(url) : null;
  return {
    url: typeof url === "string" ? measured(url, [opened?.n ?? 0]) : notMeasured(),
    number: number !== null ? measured(number, [opened?.n ?? 0]) : notMeasured(),
    merged:
      merged !== undefined
        ? measured(true, opened === undefined ? [merged.n] : [merged.n, opened.n])
        : notMeasured(),
  };
}

// SonarQube's answer as it came back, never translated (DATA-MODEL §6).
function sonarOf(night: string, job: string): SonarFact | null {
  const last = tryFolders(night, job).at(-1);
  if (last === undefined) return null;
  const gatePath = join(night, "jobs", job, last, "gate.json");
  if (!existsSync(gatePath)) return null;
  const file = readJson(gatePath) as GateFile;
  if (textOf(file.status) === null || !Array.isArray(file.conditions)) {
    throw new Error(`${job}/${last}/gate.json: a gate answer misses its status or conditions`);
  }
  const commit = textOf((file as { commit?: unknown }).commit);
  const conditions: Condition[] = file.conditions.map((one) => {
    if (typeof one !== "object" || one === null) {
      throw new Error(`${job}/${last}/gate.json: a condition is not an object`);
    }
    const row = one as Record<string, unknown>;
    const metric = textOf(row.metric);
    const status = textOf(row.status);
    if (metric === null || status === null) {
      throw new Error(`${job}/${last}/gate.json: a condition misses its metric or status`);
    }
    return {
      metric,
      status,
      actual: textOf(row.actual) ?? "",
      limit: textOf(row.limit) ?? "",
    };
  });
  return {
    commit: commit === null ? notMeasured() : measured(commit),
    status: measured(textOf(file.status) ?? "", []),
    conditions: measured(conditions, []),
  };
}

function cardOf(night: string, job: string): CardFile | null {
  const path = join(night, "jobs", job, "card.json");
  return existsSync(path) ? (readJson(path) as CardFile) : null;
}

// Tirion's own counts, from the result file of every try
// (src/night/real/hands.ts). One try with no known price, and the price of the
// night is not known.
function tirionFacts(night: string, jobs: string[]): { cost: Measured<number>; requests: Measured<number> } {
  const totals = jobs.flatMap((job) =>
    tryFolders(night, job)
      .map((one) => join(night, "jobs", job, one, "tirion.json"))
      .filter((path) => existsSync(path))
      .map((path) => (readJson(path) as TirionFile).total),
  );
  const sumOf = (values: unknown[]): Measured<number> => {
    const known = values.filter((value) => typeof value === "number");
    if (known.length === 0 || known.length < values.length) return notMeasured();
    return measured(known.reduce((sum, value) => sum + value, 0));
  };
  return {
    cost: sumOf(totals.map((one) => one?.costUsd)),
    requests: sumOf(totals.map((one) => one?.requests)),
  };
}

function waitingOf(lines: LogLine[]): { value: Measured<number>; from: number[] } {
  let started: LogLine | null = null;
  let ms = 0;
  const from: number[] = [];
  let counted = false;
  for (const line of lines) {
    if (line.did === "wait.started") {
      started = line;
      continue;
    }
    if (line.did !== "wait.done" || started === null) continue;
    const span = Date.parse(line.t) - Date.parse(started.t);
    if (Number.isFinite(span) && span >= 0) {
      counted = true;
      ms += span;
      from.push(started.n, line.n);
    }
    started = null;
  }
  return { value: counted ? measured(ms, from) : notMeasured(), from };
}

// The gate's step lines carry ms: the time the night spent waiting for
// SonarQube's analysis (src/night/durable.ts times the step). Waiting is
// never counted as work.
function gateWaitingOf(lines: LogLine[]): { value: Measured<number>; from: number[] } {
  let ms = 0;
  const from: number[] = [];
  let counted = false;
  for (const line of lines) {
    if ((line.did !== "step.done" && line.did !== "step.reused") || line.who !== "gate") continue;
    if (typeof line.ms !== "number" || line.ms < 0) continue;
    counted = true;
    ms += line.ms;
    from.push(line.n);
  }
  return { value: counted ? measured(ms, from) : notMeasured(), from };
}

// A power cut: the gap between the last line the night wrote and the
// night.resumed that followed it.
function cutOffOf(lines: LogLine[]): { value: Measured<number>; from: number[] } {
  let ms = 0;
  const from: number[] = [];
  let counted = false;
  lines.forEach((line, index) => {
    if (line.did !== "night.resumed" || index === 0) return;
    const before = lines[index - 1];
    if (before === undefined) return;
    const gap = Date.parse(line.t) - Date.parse(before.t);
    if (Number.isFinite(gap) && gap >= 0) {
      counted = true;
      ms += gap;
      from.push(before.n, line.n);
    }
  });
  return { value: counted ? measured(ms, from) : notMeasured(), from };
}

function timesOf(lines: LogLine[]): Times {
  const start = lines.find((line) => line.did === "night.started");
  const end = [...lines].reverse().find((line) => line.did === "night.ended");
  // Its own pauses, and the time SonarQube took. The two never overlap.
  const pairs = waitingOf(lines);
  const gate = gateWaitingOf(lines);
  const waited = [pairs, gate].filter((one) => one.value.value !== null);
  const waitingFrom = waited.flatMap((one) => one.from);
  const waitingMs = waited.reduce((sum, one) => sum + (one.value.value ?? 0), 0);
  const cutOff = cutOffOf(lines);
  let working = notMeasured<number>();
  if (start !== undefined && end !== undefined) {
    const total = Date.parse(end.t) - Date.parse(start.t);
    if (Number.isFinite(total)) {
      // A log without a pause or a cut has none: every line of it is there.
      working = measured(total - waitingMs - (cutOff.value.value ?? 0), [
        start.n,
        end.n,
        ...waitingFrom,
        ...cutOff.from,
      ]);
    }
  }
  return {
    start: start !== undefined ? measured(start.t, [start.n]) : notMeasured(),
    end: end !== undefined ? measured(end.t, [end.n]) : notMeasured(),
    working,
    waiting: waited.length === 0 ? notMeasured() : measured(waitingMs, waitingFrom),
    cutOff: cutOff.value,
  };
}

// One fix, many doors: the jobs that name the same component, biggest first.
function causesOf(jobs: JobReport[], cards: Map<string, CardFile | null>): Cause[] {
  const byCause = new Map<string, Cause>();
  for (const job of jobs) {
    const card = cards.get(job.job) ?? null;
    const cause = card === null ? null : textOf(card.cause);
    if (cause === null) continue;
    let entry = byCause.get(cause);
    if (entry === undefined) {
      entry = { cause, controls: [], jobs: [] };
      byCause.set(cause, entry);
    }
    entry.jobs.push(job.job);
    const control = card === null ? null : textOf(card.target);
    if (control !== null && !entry.controls.includes(control)) entry.controls.push(control);
  }
  return [...byCause.values()].sort(
    (a, b) => b.jobs.length - a.jobs.length || (a.cause < b.cause ? -1 : a.cause > b.cause ? 1 : 0),
  );
}

// The Ear's finds are the dead ends it was stuck in. SonarQube's are the
// issues of its own list that the night cleaned up. A gate's answer about a fix
// is not a find: SonarQube never said that a job was a dead end.
function whoSawOf(night: string, jobs: JobReport[]): WhoSaw {
  const ids = (some: JobReport[]): string[] => some.map((one) => one.job);
  return {
    ear: ids(
      jobs.filter(
        (one) =>
          one.outcome.value !== "fine_already" &&
          one.outcome.value !== "cleaned" &&
          folderHas(night, "jobs", one.job, "before", "ear.jsonl"),
      ),
    ),
    sonar: ids(jobs.filter((one) => one.outcome.value === "cleaned")),
  };
}

// Always there, never empty: the fixed facts of docs/05-judges/LIMITS.md plus
// what tonight left out.
function notCheckedOf(jobs: JobReport[]): string[] {
  const out = [...FIXED_LIMITS];
  for (const job of jobs) {
    if (job.outcome.value !== "opened_up") continue;
    for (const check of CHECKS) {
      const state = job.checks[check.id].state.value;
      if (state === null) out.push(`The check ${check.id} of ${job.job} never ran.`);
      else if (state !== "passed") out.push(`The check ${check.id} of ${job.job} did not pass.`);
    }
  }
  return out;
}

function jobOf(night: string, job: string, lines: LogLine[]): JobReport {
  const card = cardOf(night, job);
  const goal = card === null ? null : textOf(card.goal);
  const done = [...lines].reverse().find((line) => line.did === "job.done" && line.job === job);
  const outcome = done === undefined ? null : jobDoneOf(night, job, done);
  const doneLine = outcome === null ? [] : [outcome.n];
  return {
    job,
    outcome: outcome === null ? notMeasured() : measured(outcome.outcome, doneLine),
    goal: goal === null ? notMeasured() : measured(goal),
    heard: heardOf(night, job, lines),
    pictures: { before: pngPictures(night, job, "before"), after: afterPictures(night, job) },
    checks: checksOf(night, job),
    tries: measured(tryFolders(night, job).length),
    sendBacks: sendBacksOf(lines, job),
    pullRequest: pullRequestOf(lines, job),
    sonar: sonarOf(night, job),
    saidNo: outcome?.outcome === "refused" ? measured(whole(outcome.tail), doneLine) : notMeasured(),
    question: outcome?.outcome === "needs_a_person" ? measured(whole(outcome.tail), doneLine) : notMeasured(),
    reason: outcome?.outcome === "unclear" ? measured(whole(outcome.tail), doneLine) : notMeasured(),
  };
}

// The whole report, computed from the folder and nothing else. Exported for
// verifyNight, which recounts it the same way.
export function computeReport(night: string, now: () => Date = () => new Date()): Report {
  const lines = readLog(night);
  const jobs = jobIdsOf(night, lines);
  const jobReports = jobs.map((job) => jobOf(night, job, lines));
  const cards = new Map(jobs.map((job) => [job, cardOf(night, job)]));
  const tirion = tirionFacts(night, jobs);
  const app = basename(night).replace(/^\d{4}-\d{2}-\d{2}-/, "");
  return {
    night: basename(night),
    app,
    builtAt: now().toISOString(),
    times: timesOf(lines),
    jobs: jobReports,
    causes: causesOf(jobReports, cards),
    whoSaw: whoSawOf(night, jobReports),
    map: { before: mapFiles(night, "before"), after: mapFiles(night, "after") },
    cost: tirion.cost,
    requests: tirion.requests,
    notChecked: notCheckedOf(jobReports),
    lastHash: lastHashOf(lines),
  };
}

function mapFiles(night: string, when: "before" | "after"): string[] {
  const dir = join(night, "map");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(`-${when}.json`) || name.endsWith(`-${when}.png`))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => relative(night, join(dir, name)));
}

function lastHashOf(lines: LogLine[]): Measured<string> {
  const last = lines.at(-1);
  return last === undefined ? notMeasured() : measured(last.hash, [last.n]);
}

export interface BuildInput {
  night: string;
  now?: () => Date;
}

export const REPORT_FILES = {
  json: "report.json",
  markdown: "REPORT.md",
  bulletin: "bulletin.txt",
  sonar: "dead-ends.sonar.json",
} as const;

// Nothing private may reach a file of the night folder (DATA-MODEL, "Never on
// disk"). A finding is refused, never redacted.
export function buildReport(input: BuildInput): Report {
  const { night } = input;
  const report = computeReport(night, input.now);
  const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
  const files: [string, string][] = [
    [REPORT_FILES.json, json(report)],
    [REPORT_FILES.markdown, reportMarkdown(report)],
    [REPORT_FILES.bulletin, bulletinText(report)],
    [REPORT_FILES.sonar, json(deadEndsForSonar({ night, report }).document)],
  ];
  const found = [
    ...files.flatMap(([, text]) => findPrivate(text).map((one) => one.sentence)),
    ...findPrivateInFolder(night),
  ];
  if (found.length > 0) throw new Error(`nothing private may be written: ${found.join("; ")}`);
  for (const [name, text] of files) writeFileSync(join(night, name), text);
  return report;
}
