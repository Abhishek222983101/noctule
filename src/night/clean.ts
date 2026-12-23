// Part 5.6a: the clean-up lane. SonarQube issues in files that tonight's
// routes run through, one fix round and then one send-back round, cleaned
// only when the routes still finish, the gate passes this commit, and
// SonarQube's own analysis of the pull request no longer lists the issue.
// Every outside action sits in its own durable.once, so a kill after the
// pull request was opened never calls Tirion again. See
// SYSTEM-ARCHITECTURE.md §16: the second lane.

import { isJobId, type Outcome } from "../canon.ts";
import type { RouteFile } from "../leads/coverage.ts";
import type { OpenIssue } from "../leads/sonar.ts";
import type { Did, Who } from "../log/line.ts";
import type { NightLog } from "../log/log.ts";
import type { Durable, Step } from "./types.ts";

export type FixRequest = { round: 1 | 2; reason: string | null };

export type FixAnswer = { result: unknown; sentence: string; changed: boolean; costUsd: number };

// What a check answers: a refusal is a result, not a thrown error.
export type Verdict = { passed: boolean; reason?: string };

export type GoneAnswer = { gone: boolean | "unclear"; reason?: string };

// The parts Omega injects. Every answer is plain data: it goes on disk.
export type CleanParts = {
  // Tirion fixes the issue; round 2 carries the reason round 1 said no.
  fix: (issue: OpenIssue, ask: FixRequest) => Promise<FixAnswer>;
  // One commit holding the fix; answers the commit id.
  commit: () => Promise<string>;
  // The routes through the issue's file still finish (and the rest of the
  // proof: looks the same, the app's tests).
  check: (issue: OpenIssue, commit: string) => Promise<Verdict>;
  // The pull request opened from that commit; answers its id.
  open: (issue: OpenIssue, commit: string) => Promise<string>;
  // The gate's verdict for exactly that commit on that pull request.
  gate: (issue: OpenIssue, pullRequest: string, commit: string) => Promise<Verdict>;
  // Whether SonarQube's own analysis of the pull request still lists the
  // issue. An unclear answer is not gone.
  gone: (issue: OpenIssue, pullRequest: string, commit: string) => Promise<GoneAnswer>;
  merge: (issue: OpenIssue, pullRequest: string, commit: string) => Promise<void>;
  // The one send-back: the issue is handed to a person.
  giveUp: (issue: OpenIssue, reason: string) => Promise<void>;
};

export type SkippedIssue = { issue: OpenIssue; reason: string };

export type CleanResult = { issue: OpenIssue; outcome: Outcome; reason?: string };

export type LaneResult = { cleaned: CleanResult[]; skipped: SkippedIssue[] };

// No new issue starts less than this before the lane must stop.
const START_MARGIN_MS = 20 * 60_000;

// Trims the hyphens at both ends without a regular expression: a simple
// loop cannot run away on a crafted word (typescript:S8786).
function trimHyphens(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === "-") start += 1;
  while (end > start && text[end - 1] === "-") end -= 1;
  return text.slice(start, end);
}

// The rule number, lower case: "typescript:S1234" is "s1234".
function ruleNumber(rule: string): string {
  const number = rule.slice(rule.indexOf(":") + 1);
  const word = trimHyphens(number.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
  return word === "" ? "rule" : word;
}

// A valid job id made of an issue: "clean-s1234-<short key>".
export function cleanKey(issue: Pick<OpenIssue, "rule" | "key">): string {
  const short = trimHyphens(issue.key.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
  const key = `clean-${ruleNumber(issue.rule)}-${short}`;
  if (!isJobId(key)) throw new Error(`"${key}" is not a valid job id for the issue ${issue.key}`);
  return key;
}

// The durable key of one outside action: <job>-<word>-<round or 1>.
export function stepKey(job: string, word: string, number: number): string {
  const key = `${job}-${word}-${number}`;
  if (!isJobId(key)) throw new Error(`"${key}" is not a valid job id for the step ${word}`);
  return key;
}

// One line of text: the log refuses line breaks.
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// A sentence for the log, at most 25 words.
function short(text: string, max = 25): string {
  const words = oneLine(text)
    .split(" ")
    .filter((word) => word !== "");
  return words.length <= max ? oneLine(text) : `${words.slice(0, max).join(" ")}…`;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Only issues a route ran through, one per file at a time, each skipped one
// with its reason in plain words.
export function pickIssues(
  issues: OpenIssue[],
  routes: RouteFile[][],
): {
  picked: OpenIssue[];
  skipped: SkippedIssue[];
} {
  const picked: OpenIssue[] = [];
  const skipped: SkippedIssue[] = [];
  const beingCleaned = new Set<string>();
  const through = routes.flat();
  for (const issue of issues) {
    if (beingCleaned.has(issue.file)) {
      skipped.push({ issue, reason: `${issue.file} is already being cleaned once tonight` });
      continue;
    }
    const matching = through.filter((file) => file.file === issue.file);
    if (matching.length === 0) {
      skipped.push({ issue, reason: `no route tonight runs through ${issue.file}` });
      continue;
    }
    if (matching.some((file) => file.lines === null)) {
      // File proof is enough when one route knows no lines.
      picked.push(issue);
      beingCleaned.add(issue.file);
      continue;
    }
    const line = issue.line;
    if (line === null) {
      skipped.push({
        issue,
        reason: `${issue.file} was heard line by line, and the issue carries no line to prove`,
      });
      continue;
    }
    const heard = matching.some((file) => (file.lines ?? []).includes(line));
    if (!heard) {
      skipped.push({ issue, reason: `line ${line} of ${issue.file} never ran on the route` });
      continue;
    }
    picked.push(issue);
    beingCleaned.add(issue.file);
  }
  return { picked, skipped };
}

// A step's answer: the value, or the refusal with its reason. Both are plain
// data that the durable store keeps; a restart reads them back instead of
// calling the outside world again.
type StepAnswer<T> = { ok: true; value: T } | { ok: false; reason: string };

async function once<T>(options: {
  durable: Durable;
  log: NightLog;
  job: string;
  key: string;
  who: Who;
  ref?: string;
  // Written inside the same once, before the action; a restart does not
  // write it a second time.
  enter?: () => void;
  action: () => Promise<T>;
  sayLine: (value: T) => { did: Did; sentence: string };
}): Promise<StepAnswer<T>> {
  const step: Step<StepAnswer<T>> = {
    who: options.who,
    repeatable: true,
    run: async (): Promise<StepAnswer<T>> => {
      try {
        if (options.enter !== undefined) options.enter();
        const value = await options.action();
        const line = options.sayLine(value);
        options.log.say(options.who, line.did, short(line.sentence), {
          job: options.job,
          ...(options.ref === undefined ? {} : { ref: options.ref }),
        });
        return { ok: true, value };
      } catch (error) {
        // A thrown error is a fault of the tool, stored as the step's answer.
        return { ok: false, reason: describe(error) };
      }
    },
    say: (result) =>
      result.ok ? short(options.sayLine(result.value).sentence) : `failed: ${oneLine(result.reason)}`,
    ...(options.ref === undefined ? {} : { ref: () => options.ref }),
  };
  return options.durable.once(options.key, step);
}

type Round =
  | { kind: "passed"; commit: string; pullRequest: string }
  // A round said no: round 1 leads to round 2, round 2 to the send-back.
  | { kind: "no"; reason: string }
  // A fault of the tool, or a fix that changed nothing: no second round.
  | { kind: "stop"; reason: string };

async function round(options: {
  issue: OpenIssue;
  parts: CleanParts;
  durable: Durable;
  log: NightLog;
  job: string;
  number: 1 | 2;
  reason: string | null;
}): Promise<Round> {
  const { issue, parts, durable, log, job } = options;
  const number = options.number;
  const fixed = await once({
    durable,
    log,
    job,
    key: stepKey(job, "fix", number),
    who: "hands",
    ref: issue.url,
    ...(number === 1
      ? {
          enter: () =>
            log.say("night", "job.started", short(`Night: started cleaning ${job}`), {
              job,
              ref: issue.url,
            }),
        }
      : {}),
    action: () => parts.fix(issue, { round: number, reason: options.reason }),
    sayLine: (answer) => ({ did: "step.done", sentence: answer.sentence }),
  });
  if (!fixed.ok) return { kind: "stop", reason: fixed.reason };
  if (!fixed.value.changed) return { kind: "stop", reason: "Nothing was changed." };
  const commit = await once({
    durable,
    log,
    job,
    key: stepKey(job, "commit", number),
    who: "hands",
    ref: issue.url,
    action: () => parts.commit(),
    sayLine: (id) => ({ did: "step.done", sentence: `Hands: committed the fix as ${id.slice(0, 12)}` }),
  });
  if (!commit.ok) return { kind: "stop", reason: commit.reason };
  const checks = await once({
    durable,
    log,
    job,
    key: stepKey(job, "check", number),
    who: "referee",
    ref: issue.url,
    action: () => parts.check(issue, commit.value),
    sayLine: (verdict) => ({
      did: verdict.passed ? "check.passed" : "check.failed",
      sentence: verdict.passed
        ? `Referee: the routes through ${issue.file} still finish`
        : `Referee: the routes through ${issue.file} did not finish: ${verdict.reason ?? ""}`,
    }),
  });
  if (!checks.ok) return { kind: "stop", reason: checks.reason };
  if (!checks.value.passed) {
    return { kind: "no", reason: checks.value.reason ?? "the checks did not pass" };
  }
  const opened = await once({
    durable,
    log,
    job,
    key: stepKey(job, "open", number),
    who: "hands",
    ref: issue.url,
    action: () => parts.open(issue, commit.value),
    sayLine: () => ({ did: "pr.opened", sentence: `Hands: opened the pull request for ${job}` }),
  });
  if (!opened.ok) return { kind: "stop", reason: opened.reason };
  const gate = await once({
    durable,
    log,
    job,
    key: stepKey(job, "gate", number),
    who: "gate",
    ref: opened.value,
    action: () => parts.gate(issue, opened.value, commit.value),
    sayLine: (verdict) => ({
      did: verdict.passed ? "gate.passed" : "gate.refused",
      sentence: verdict.passed
        ? `Gate: SonarQube passed commit ${commit.value.slice(0, 12)}`
        : `Gate: SonarQube refused commit ${commit.value.slice(0, 12)}: ${verdict.reason ?? ""}`,
    }),
  });
  if (!gate.ok) return { kind: "stop", reason: gate.reason };
  if (!gate.value.passed) {
    return { kind: "no", reason: gate.value.reason ?? "the gate did not pass this commit" };
  }
  const gone = await once({
    durable,
    log,
    job,
    key: stepKey(job, "gone", number),
    who: "gate",
    ref: opened.value,
    action: () => parts.gone(issue, opened.value, commit.value),
    sayLine: (answer) => ({
      did:
        answer.gone === true ? "check.passed" : answer.gone === "unclear" ? "check.unclear" : "check.failed",
      sentence:
        answer.gone === true
          ? `Gate: SonarQube no longer lists ${job}`
          : `Gate: SonarQube's answer about ${job} is ${answer.gone}: ${answer.reason ?? ""}`,
    }),
  });
  if (!gone.ok) return { kind: "stop", reason: gone.reason };
  if (gone.value.gone !== true) {
    return {
      kind: "no",
      reason:
        gone.value.reason ??
        (gone.value.gone === "unclear"
          ? "SonarQube's answer about the issue is unclear"
          : "SonarQube still lists the issue"),
    };
  }
  return { kind: "passed", commit: commit.value, pullRequest: opened.value };
}

// One issue's whole attempt: one fix round, then one send-back round, then
// the merge or the one send-back. Every action in its own once.
async function attempt(
  issue: OpenIssue,
  parts: CleanParts,
  durable: Durable,
  log: NightLog,
): Promise<CleanResult> {
  const job = cleanKey(issue);
  const shared = { issue, parts, durable, log, job };
  let final = await round({ ...shared, number: 1, reason: null });
  if (final.kind === "no") {
    final = await round({ ...shared, number: 2, reason: final.reason });
  }
  if (final.kind === "passed") {
    const commit = final.commit;
    const pullRequest = final.pullRequest;
    const merged = await once({
      durable,
      log,
      job,
      key: stepKey(job, "merge", 1),
      who: "hands",
      ref: pullRequest,
      action: async () => {
        await parts.merge(issue, pullRequest, commit);
        log.say("night", "job.done", short(`Night: cleaned ${job}`), { job, ref: issue.url });
        return { done: true };
      },
      sayLine: () => ({ did: "pr.merged", sentence: `Hands: merged the pull request for ${job}` }),
    });
    if (merged.ok) return { issue, outcome: "cleaned" };
    final = { kind: "stop", reason: merged.reason };
  }
  const reason = final.reason;
  await durable.once(stepKey(job, "give-up", 1), {
    who: "desk",
    repeatable: true,
    run: async () => {
      try {
        await parts.giveUp(issue, reason);
        log.say("desk", "fix.sent_back", short(`Desk: sent ${job} back: ${reason}`), {
          job,
          ref: issue.url,
        });
      } catch {
        // The send-back itself failed; the issue is refused all the same.
      }
      log.say("night", "job.done", short(`Night: refused ${job}: ${reason}`), { job, ref: issue.url });
      return { refused: true };
    },
    say: () => short(`Desk: sent ${job} back: ${reason}`),
    ref: () => issue.url,
  });
  return { issue, outcome: "refused", reason };
}

// The lane: at most one fix round and one send-back round per issue, at most
// `max` issues, and no new issue less than twenty minutes before `until`.
export async function cleanLane(options: {
  issues: OpenIssue[];
  routes: RouteFile[][];
  parts: CleanParts;
  durable: Durable;
  log: NightLog;
  until: Date;
  now: () => Date;
  max: number;
}): Promise<LaneResult> {
  const { picked, skipped } = pickIssues(options.issues, options.routes);
  const cleaned: CleanResult[] = [];
  for (const issue of picked) {
    if (options.until.getTime() - options.now().getTime() < START_MARGIN_MS) break;
    if (cleaned.length >= options.max) break;
    cleaned.push(await attempt(issue, options.parts, options.durable, options.log));
  }
  return { cleaned, skipped };
}
