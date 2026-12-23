// Part 5.3: the night driver. It runs the four watches over the job cards and
// calls the parts of src/night/parts.ts; it knows nothing about browsers,
// Tirion or SonarQube. Every part call that does something goes through
// durable.once with a key from stepKey, so a restarted night reuses finished
// steps and repeats none of their effects (SYSTEM-ARCHITECTURE §14, §16). The
// tries of watch 2 run through Omega's runVerifiedTaskTree: one goal per job,
// solve = fix + commit, certify = check, open, gate, decide, and the reason of
// a failed certificate reaches the next ask.reason word for word.

import { runVerifiedTaskTree } from "@future-agi/omega-core";
import type { CrewId, JobState, Outcome, Watch } from "../canon.ts";
import { CREW, LIMITS, OUTCOMES, outcomeName, stepKey } from "../canon.ts";
import type { GateResult } from "../gate/sonar.ts";
import type { JobCard } from "../jobs/card.ts";
import type { Did, LogLine, NightLog, SayExtra, Who } from "../log/log.ts";
import { causeOf, type NightRow, orderDeadEnds } from "./order.ts";
import type { Checked, Decided, Fixed, Listened, NightParts, Opened, Seen, Swept } from "./parts.ts";
import type { Durable, Step, StepContext } from "./types.ts";

export type JobOutcome = { job: string; outcome: Outcome; sentence: string; openedBy?: string };
export type EndedBecause = "finished" | "money" | "time" | "room" | "giveup";
export type NightSummary = { outcomes: JobOutcome[]; endedBecause: EndedBecause };
// The limits a caller may tune; the canon's values are the defaults.
export type NightLimits = Partial<{ TRIES_MAX: number; JOB_MAX: number; NIGHT_USD_MAX: number }>;

export type NightInput = {
  cards: readonly NightRow[];
  parts: NightParts;
  durable: Durable;
  log: NightLog;
  now: () => Date;
  until: Date;
  limits?: NightLimits;
  resumedFrom?: string;
  // Lets time pass. Without it the night never waits: short of memory it stops
  // at once, and it ends when its jobs do.
  pause?: (ms: number) => Promise<void>;
};

// Short of memory or disk, the night looks again every minute, this often.
const ROOM_LOOKS = 30;
const ROOM_PAUSE = 60_000;
// When the jobs are done and the night is not, every route is pressed again
// after each pause; the last stretch is left for dawn.
const GUARD_PAUSE = 20 * 60_000;
const DAWN_NEEDS = 20 * 60_000;

// What a job's done step stores: a restarted night takes the outcome and the
// route from here instead of judging a finished job again.
export type FinishedJob = {
  job: string;
  outcome: Outcome;
  sentence: string;
  openedBy?: string;
  route?: string[];
};

export type HandoffNote = { from: CrewId; to: CrewId; job: string; says: string; evidence: string[] };

// What the ear → hands handoff stores: the work order and the recording, so
// watch 2 knows the job is a dead end and the tries have what was heard.
export type DeadEndRecord = { note: HandoffNote; listened: Listened };

type TryPlan = { try: number; round: 1 | 2; strong: boolean };

// Why a try or the night stopped. Only these end a try cleanly; anything else
// thrown is a fault and makes the job unclear, never a pass.
type Stop =
  | { kind: "refused"; reason: string }
  | { kind: "unclear"; reason: string }
  | { kind: "person"; reason: string }
  | { kind: "night"; because: "money" | "time" | "room"; reason: string };

export class StopSignal extends Error {
  readonly stop: Stop;
  constructor(stop: Stop) {
    super(stop.reason);
    this.name = "StopSignal";
    this.stop = stop;
  }
}

// The run was cut mid-step, like a power cut (§14): nothing after it counts,
// the night log keeps what came before, and the night is resumed, not
// continued. The driver records nothing and never absorbs it.
export class CutRun extends Error {
  constructor() {
    super("the run was cut off mid-step");
    this.name = "CutRun";
  }
}

// One lower-case word per try-half, so round 2 of a try has its own keys and a
// restart never mixes the two rounds of one session.
const FIX_WORD = ["fix", "refit"] as const;
const COMMIT_WORD = ["commit", "recommit"] as const;
const SWEEP_WORD = ["sweep-fix", "resweep"] as const;
const CHECK_WORD = ["check", "recheck"] as const;
// An unclear check runs once more on the same commit before it costs the job.
const CHECK_AGAIN_WORD = ["check-again", "recheck-again"] as const;
const OPEN_WORD = ["open", "reopen"] as const;
const GATE_WORD = ["gate", "regate"] as const;
const DECIDE_WORD = ["decide", "redecide"] as const;

const nightKey = (word: string): string => `night/${word}#1`;

// The step word of a try round: round 1 or 2, never out of range.
function wordOf(pair: readonly [string, string], round: 1 | 2): string {
  return round === 1 ? pair[0] : pair[1];
}

function plain<T>(
  who: Who,
  run: (context: StepContext) => Promise<T> | T,
  say: (result: T) => string,
  ref?: (result: T) => string | undefined,
): Step<T> {
  return {
    who,
    repeatable: true,
    run: async (context) => run(context),
    say,
    ...(ref !== undefined ? { ref } : {}),
  };
}

function logged<T>(
  who: Who,
  run: (context: StepContext) => Promise<T> | T,
  say: (result: T) => string,
  lines: (result: T) => void,
  ref?: (result: T) => string | undefined,
): Step<T> {
  return {
    who,
    repeatable: true,
    run: async (context) => {
      const result = await run(context);
      lines(result);
      return result;
    },
    say,
    ...(ref !== undefined ? { ref } : {}),
  };
}

// Log sentences are one line of at most 25 words; everything the driver says
// goes through this.
export function trimWords(text: string, max = 25): string {
  const words = text
    .replace(/[\r\n]+/g, " ")
    .split(/\s+/)
    .filter((word) => word !== "");
  const kept = words.slice(0, max).join(" ");
  return kept === "" ? "nothing was said." : kept;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const shortCommit = (commit: string): string => commit.slice(0, 7);

function gateWords(gate: GateResult): string {
  const why = gate.reason !== undefined && gate.reason !== "" ? gate.reason : gate.words.join("; ");
  return why === "" ? "the gate refused the commit." : why;
}

// A gate that passed with a reason was not SonarQube's own word (the demo's
// stand-in): then the reason is what is said.
function gatePassed(gate: GateResult, commit: string): string {
  const who =
    gate.reason === undefined || gate.reason === "" ? "SonarQube passed" : `${gate.reason}, passed on`;
  return `${who} commit ${shortCommit(commit)}.`;
}

function crewName(who: Who): string {
  if (who === "night") return "Night";
  return CREW.find((member) => member.id === who)?.name ?? who;
}

// Every sentence starts with who did it, past tense (§12: a readable log);
// the whole line, name included, stays within the log's word limit.
function said(who: Who, text: string): string {
  return trimWords(`${crewName(who)}: ${text}`);
}

// A log line whose optional fields are only there when they have a value.
function logLine(
  log: NightLog,
  who: Who,
  did: Did,
  sentence: string,
  job?: string,
  ref?: string,
  ms?: number,
): void {
  const extra: SayExtra = {};
  if (job !== undefined) extra.job = job;
  if (ref !== undefined) extra.ref = ref;
  if (ms !== undefined) extra.ms = ms;
  log.say(who, did, sentence, extra);
}

// stateOf: the state of every job, worked out from the log only (§12), so the
// log and the states cannot disagree. The step lines' who says which sense
// produced them; the driver's own lines carry the rest of the transitions.
export function stateOf(lines: readonly LogLine[]): Map<string, JobState> {
  const states = new Map<string, JobState>();
  for (const line of lines) {
    if (line.job === undefined) continue;
    const job = line.job;
    if (line.did === "job.started") states.set(job, "queued");
    else if (line.did === "handoff" && line.who === "ear") states.set(job, "dead_end");
    else if (line.did === "check.passed") states.set(job, "checked");
    else if (line.did === "check.failed" || line.did === "fix.sent_back" || line.did === "gate.refused")
      states.set(job, "fixing");
    else if (line.did === "gate.passed") states.set(job, "passed");
    else if (line.did === "pr.opened") states.set(job, "in_review");
    else if (line.did === "pr.merged") states.set(job, "merged");
    else if (line.did === "job.done") {
      const outcome = outcomeOfSentence(line.say);
      if (outcome !== undefined) states.set(job, stateOfOutcome(outcome));
    } else if (line.did === "step.done" || line.did === "step.reused") {
      if (line.who === "eye") states.set(job, "seen");
      else if (line.who === "ear") states.set(job, "listened");
      else if (line.who === "hands") states.set(job, "fixed");
    }
  }
  return states;
}

function outcomeOfSentence(sentence: string): Outcome | undefined {
  return OUTCOMES.find((row) => sentence.startsWith(`${row.name}: `))?.id;
}

function stateOfOutcome(outcome: Outcome): JobState {
  return outcome === "opened_up" || outcome === "cleaned" ? "closed" : outcome;
}

export async function runNight(input: NightInput): Promise<NightSummary> {
  const { cards, parts, durable, log, now, until } = input;
  const limits = {
    TRIES_MAX: LIMITS.TRIES_MAX,
    JOB_MAX: LIMITS.JOB_MAX,
    NIGHT_USD_MAX: LIMITS.NIGHT_USD_MAX,
    ...input.limits,
  };
  const outcomes = new Map<string, JobOutcome>();
  const routes = new Map<string, string[]>();
  const mergedJobs: { job: string; cause: string }[] = [];
  const cardById = new Map(cards.map((row) => [row.id, row]));
  const night = { endedBecause: "finished" as EndedBecause, dawnBroke: null as string | null };
  // Set when no new work may start; every job after it ends needs_a_person.
  let stop: { because: EndedBecause; sentence: string } | null = null;

  const resumed = input.resumedFrom !== undefined || log.read().length > 0;
  logLine(
    log,
    "night",
    resumed ? "night.resumed" : "night.started",
    resumed
      ? said(
          "night",
          `the night was resumed${input.resumedFrom === undefined ? "" : ` after ${input.resumedFrom}`}.`,
        )
      : said("night", `the night began with ${cards.length} ${cards.length === 1 ? "job" : "jobs"}.`),
  );

  const call = <T>(
    who: Who,
    job: string,
    word: string,
    n: number,
    run: (context: StepContext) => Promise<T> | T,
    say: (result: T) => string,
    ref?: (result: T) => string | undefined,
  ): Promise<T> => durable.once(stepKey(job, word, n), plain(who, run, say, ref));

  const callLogged = <T>(
    who: Who,
    job: string,
    word: string,
    n: number,
    run: (context: StepContext) => Promise<T> | T,
    say: (result: T) => string,
    lines: (result: T) => void,
    ref?: (result: T) => string | undefined,
  ): Promise<T> => durable.once(stepKey(job, word, n), logged(who, run, say, lines, ref));

  async function watchLine(watch: Watch, what: string): Promise<void> {
    const sentence = said("night", `the ${watch} watch began: ${what}.`);
    await durable.once(
      nightKey(`watch-${watch}`),
      plain(
        "night",
        () => {
          logLine(log, "night", "watch.started", sentence);
          return null;
        },
        () => sentence,
      ),
    );
  }

  async function jobStarted(row: NightRow): Promise<void> {
    const job = row.id;
    const sentence = said("night", `the job began: ${row.goal}.`);
    await durable.once(
      stepKey(job, "started", 1),
      plain(
        "night",
        () => {
          logLine(log, "night", "job.started", sentence, job);
          return null;
        },
        () => sentence,
      ),
    );
  }

  // A finished job stays finished: the newest done step wins, so a dawn
  // refusal that re-finished a job is found first.
  function finishedRecord(row: NightRow): FinishedJob | undefined {
    for (const word of ["dawn-done", "done"]) {
      const done = durable.peek<FinishedJob>(stepKey(row.id, word, 1));
      if (done === undefined) continue;
      outcomes.set(row.id, {
        job: done.job,
        outcome: done.outcome,
        sentence: done.sentence,
        ...(done.openedBy !== undefined ? { openedBy: done.openedBy } : {}),
      });
      if (done.route !== undefined) routes.set(done.job, done.route);
      return done;
    }
    return undefined;
  }

  // The job's one terminal line, with the outcome and route stored as the
  // step's result for the next run.
  async function finish(
    row: NightRow,
    outcome: Outcome,
    sentence: string,
    word = "done",
    openedBy?: string,
    route?: string[],
  ): Promise<void> {
    const job = row.id;
    const text = trimWords(sentence);
    outcomes.set(job, { job, outcome, sentence: text, ...(openedBy !== undefined ? { openedBy } : {}) });
    if (route !== undefined) routes.set(job, route);
    const record: FinishedJob = {
      job,
      outcome,
      sentence: text,
      ...(openedBy !== undefined ? { openedBy } : {}),
      ...(route !== undefined ? { route } : {}),
    };
    // job.done is the one line whose first word is the outcome's name.
    const line = trimWords(`${outcomeName(outcome)}: ${text}`);
    await durable.once(
      stepKey(job, word, 1),
      logged(
        "night",
        async () => {
          // A cut between this line and the finished call would write the line
          // again on the resumed run; the log itself is the guard.
          const written = log
            .read()
            .some((written) => written.job === job && written.did === "job.done" && written.say === line);
          if (!written) logLine(log, "night", "job.done", line, job);
          if (parts.finished !== undefined) await parts.finished(job, line);
          return record;
        },
        () => said("night", `the job ended: ${line}`),
        () => undefined,
      ),
    );
  }

  // The working copy back on the merged code. Its own failure is not the job's
  // fault: the working copy is then not in a known state, and the fixing watch
  // ends with the reason.
  async function giveUp(row: NightRow): Promise<void> {
    await durable.once(
      stepKey(row.id, "giveup", 1),
      plain(
        "hands",
        () => parts.giveUp(row).then(() => null),
        () => said("hands", "put the working copy back on the merged code."),
      ),
    );
  }

  // The money of the night: the sum of costUsd over every recorded fix step,
  // read back silently so a restart does not lose it and no step line repeats.
  function moneySpent(): number {
    let total = 0;
    for (const row of cards) {
      for (const word of FIX_WORD) {
        for (let n = 1; n <= limits.TRIES_MAX; n += 1) {
          const fixed = durable.peek<Fixed>(stepKey(row.id, word, n));
          if (fixed !== undefined) total += fixed.costUsd;
        }
      }
    }
    return total;
  }

  // Room, money and time are asked only before new work: before a job's first
  // fix and before each new fix. Never while a fix is being judged: a fix that
  // exists is always judged to the end.
  // Another program can take the memory for a moment. That is no reason to end
  // a night, so it waits, and says so.
  async function waitForRoom(): Promise<void> {
    const { pause } = input;
    if (pause === undefined || parts.room().ok) return;
    logLine(log, "night", "wait.started", said("night", `waiting for room: ${parts.room().sentence}`));
    for (let looks = 0; looks < ROOM_LOOKS && !parts.room().ok && now() < until; looks += 1) {
      await pause(ROOM_PAUSE);
    }
    logLine(log, "night", "wait.done", said("night", `waited: ${parts.room().sentence}`));
  }

  function checkBeforeNewWork(): void {
    const room = parts.room();
    if (!room.ok) throw new StopSignal({ kind: "night", because: "room", reason: trimWords(room.sentence) });
    const spent = moneySpent();
    if (spent >= limits.NIGHT_USD_MAX) {
      throw new StopSignal({
        kind: "night",
        because: "money",
        reason: trimWords(`the night's money is spent: ${spent} dollars of ${limits.NIGHT_USD_MAX}.`),
      });
    }
    if (now().getTime() >= until.getTime()) {
      throw new StopSignal({ kind: "night", because: "time", reason: "the night is over." });
    }
  }

  function openedByFor(row: NightRow): string | undefined {
    const cause = causeOf(row);
    const same = mergedJobs.filter((entry) => entry.cause === cause);
    return (same.at(-1) ?? mergedJobs.at(-1))?.job;
  }

  // Maps why a job's tries stopped onto its outcome; a night-level stop (room,
  // money or time) also ends the fixing watch for every job after it.
  async function absorb(error: unknown, row: NightRow): Promise<void> {
    if (error instanceof CutRun) throw error;
    if (error instanceof StopSignal) {
      const why = error.stop;
      if (why.kind === "night") {
        stop = { because: why.because, sentence: why.reason };
        night.endedBecause = why.because;
        await finish(row, "needs_a_person", why.reason);
      } else if (why.kind === "person") {
        await finish(row, "needs_a_person", why.reason);
      } else if (why.kind === "refused") {
        await finish(row, "refused", why.reason);
      } else {
        await finish(row, "unclear", why.reason);
      }
      return;
    }
    await finish(row, "unclear", reasonOf(error));
  }

  // Work beside the jobs: the map after, the clean-up. When it breaks, the log says so
  // and the night goes on; it never costs the jobs or the dawn.
  async function beside(what: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (error instanceof CutRun) throw error;
      logLine(
        log,
        "night",
        "step.failed",
        said("night", `${what} could not be finished: ${reasonOf(error)}`),
      );
    }
  }

  // Watch 1, listening: the map before, then per card eye, sweep, ear. A
  // thrown error of one job never ends the night.
  async function watchListening(): Promise<void> {
    await watchLine("listening", "every job was tried on the untouched app");
    // Without this one nothing goes on: it opens every screen, so when it fails
    // the app is not standing.
    await durable.once(
      nightKey("map-before"),
      plain(
        "eye",
        () => parts.map("before"),
        (m) => said("eye", `drew the lights-off map: ${m.lit} lit, ${m.dark} dark.`),
      ),
    );
    for (const row of cards) {
      if (finishedRecord(row) !== undefined) continue;
      const job = row.id;
      await jobStarted(row);
      try {
        const eye = await call(
          "eye",
          job,
          "eye",
          1,
          () => parts.eye(row),
          (s) =>
            said(
              "eye",
              s.ok ? `the mouse could do it: ${s.sentence}` : `the mouse could not do it: ${s.sentence}`,
            ),
          (s) => s.evidence[0],
        );
        if (!eye.ok) {
          await finish(row, "unclear", eye.sentence);
          continue;
        }
        const swept = await call(
          "referee",
          job,
          "sweep",
          1,
          () => parts.sweep(row),
          (s) => said("referee", `swept by key and the walk ${s.result.replace("_", " ")}: ${s.sentence}`),
          (s) => s.evidence[0],
        );
        if (swept.result === "finished") {
          await finish(row, "fine_already", swept.sentence, "done", undefined, swept.route);
          continue;
        }
        const listened = await call(
          "ear",
          job,
          "ear",
          1,
          () => parts.ear(row),
          (l) => said("ear", `tried it by sound: ${l.says}`),
          (l) => l.evidence[0],
        );
        const sweptDead =
          swept.result === "never_reached" ||
          swept.result === "reached_but_dead" ||
          swept.result === "silent";
        if (sweptDead && listened.result === "stuck") {
          await handOffDeadEnd(row, listened);
        } else {
          await finish(
            row,
            "unclear",
            `the sweep said ${swept.result}, the ear said ${listened.result}; they do not agree.`,
          );
        }
      } catch (error) {
        if (error instanceof CutRun) throw error;
        await finish(row, "unclear", reasonOf(error));
      }
    }
  }

  // The work order: the dead end goes from the Ear to Hands, and this step's
  // result is the record that tells watch 2 the job is a dead end.
  async function handOffDeadEnd(row: NightRow, listened: Listened): Promise<void> {
    const job = row.id;
    const sentence = said("ear", `handed the dead end to Hands: ${listened.says}`);
    await durable.once(
      stepKey(job, "handoff", 1),
      logged(
        "ear",
        async () => {
          const note: HandoffNote = {
            from: "ear",
            to: "hands",
            job,
            says: listened.says,
            evidence: listened.evidence,
          };
          await parts.handoff(note);
          return { note, listened };
        },
        () => sentence,
        () => logLine(log, "ear", "handoff", sentence, job, listened.evidence[0]),
        () => listened.evidence[0],
      ),
    );
  }

  // Watch 2, fixing: dead ends, biggest cause first. The sweep runs again; a
  // fix by an earlier job can already have opened the door.
  async function watchFixing(): Promise<void> {
    await watchLine("fixing", "dead ends, biggest cause first");
    const deadRows = cards.filter(
      (row) => durable.peek<DeadEndRecord>(stepKey(row.id, "handoff", 1)) !== undefined,
    );
    for (const row of orderDeadEnds(deadRows)) {
      const job = row.id;
      const done = finishedRecord(row);
      if (done !== undefined) {
        // A job that opened itself up by its own fix is one of the night's
        // merges, in the order the watch reaches it.
        if (
          done.outcome === "opened_up" &&
          done.openedBy === undefined &&
          !mergedJobs.some((entry) => entry.job === job)
        ) {
          mergedJobs.push({ job, cause: causeOf(row) });
        }
        continue;
      }
      if (stop !== null) {
        await finish(row, "needs_a_person", stop.sentence);
        continue;
      }
      let mergedJob = false;
      try {
        const swept = await call(
          "referee",
          job,
          "sweep-again",
          1,
          () => parts.sweep(row),
          (s) => said("referee", `swept again, ${s.result.replace("_", " ")}: ${s.sentence}`),
          (s) => s.evidence[0],
        );
        let tryFix = true;
        if (swept.result === "finished") {
          const seen = await call(
            "referee",
            job,
            "replay",
            1,
            () => parts.replay(row, swept.route),
            (s) => said("referee", `replayed the route on the merged code: ${s.sentence}`),
            (s) => s.evidence[0],
          );
          if (seen.ok) {
            await finish(row, "opened_up", seen.sentence, "done", openedByFor(row), swept.route);
            tryFix = false;
          }
        } else if (swept.result === "unclear") {
          // The sweep cannot say: the job is unclear, not tried.
          await finish(row, "unclear", swept.sentence);
          tryFix = false;
        }
        if (tryFix) mergedJob = await runTries(row, swept, listenedOf(job));
      } catch (error) {
        await absorb(error, row);
      }
      if (!mergedJob) {
        try {
          await giveUp(row);
        } catch (error) {
          stop = {
            because: "giveup",
            sentence: trimWords(`the working copy is not in a known state: ${reasonOf(error)}`),
          };
          night.endedBecause = "giveup";
        }
      }
    }
  }

  function listenedOf(job: string): Listened {
    return (
      durable.peek<DeadEndRecord>(stepKey(job, "handoff", 1))?.listened ?? {
        result: "stuck",
        says: "",
        heard: [],
        evidence: [],
      }
    );
  }

  // The tries of one dead end, run through Omega's verified task tree. The
  // plan of try and round is driver state: the certifier sets it after every
  // failed certificate and the solver reads it, so a restarted night replays
  // the same chain from the recorded steps and reaches the same outcome.
  async function runTries(row: NightRow, sweptAgain: Swept, listened: Listened): Promise<boolean> {
    const job = row.id;
    const card: JobCard = row;
    let plan: TryPlan = { try: 1, round: 1, strong: false };
    let mergedJob = false;
    // No new job starts when until is less than JOB_MAX/3 away (§16: a job
    // takes up to JOB_MAX, so it must fit before the night ends).
    if (
      !durable.isDone(stepKey(job, wordOf(FIX_WORD, 1), 1)) &&
      until.getTime() - now().getTime() < limits.JOB_MAX / 3
    ) {
      throw new StopSignal({
        kind: "night",
        because: "time",
        reason: "not enough night left for another job.",
      });
    }

    // A fix step: a bench fault does not use up a try, at most twice, and the
    // costs of the repeats are added up.
    const fixRun = async (ask: Parameters<NightParts["fix"]>[1], context: StepContext): Promise<Fixed> => {
      let fixed = await parts.fix(card, ask, context);
      let cost = fixed.costUsd;
      for (let faults = 0; fixed.stop === "bench" && faults < 2; faults += 1) {
        fixed = await parts.fix(card, ask, context);
        cost += fixed.costUsd;
      }
      return { ...fixed, costUsd: cost };
    };

    // The try failed: refused in round 1 by a check or the gate goes back to
    // the same session (round 2); anything else goes to the next try.
    const afterFail = (
      reason: string,
      canResend: boolean,
    ): { verdict: "fail"; evidence: string; certificateKind: "execute" } => {
      if (canResend && plan.round === 1) {
        plan = { try: plan.try, round: 2, strong: plan.try >= limits.TRIES_MAX };
      } else {
        const nextTry = plan.try + 1;
        if (nextTry > limits.TRIES_MAX)
          throw new StopSignal({ kind: "refused", reason: trimWords(`the third try failed: ${reason}`) });
        plan = { try: nextTry, round: 1, strong: nextTry >= limits.TRIES_MAX };
      }
      return { verdict: "fail", evidence: reason, certificateKind: "execute" };
    };

    await runVerifiedTaskTree(row.goal, {
      maxDepth: 0,
      maxAttemptsPerNode: 2 * limits.TRIES_MAX,
      deadRouteThreshold: 2 * limits.TRIES_MAX + 1,
      concurrency: 1,
      solve: async (_node, treeContext) => {
        // Before each new fix, not before a fix that is already on disk.
        if (!durable.isDone(stepKey(job, wordOf(FIX_WORD, plan.round), plan.try))) {
          await waitForRoom();
          checkBeforeNewWork();
        }
        const ask = {
          try: plan.try,
          round: plan.round,
          strong: plan.strong,
          reason: treeContext.feedback ?? null,
          swept: sweptAgain,
          listened,
        };
        const fixed = await callLogged<Fixed>(
          "hands",
          job,
          wordOf(FIX_WORD, plan.round),
          plan.try,
          (context) =>
            fixRun(ask, context).then(async (made) => {
              if (made.result !== "finished" || made.stop !== "works") {
                await parts.handoff({
                  from: "referee",
                  to: "hands",
                  job,
                  says: made.sentence,
                  evidence: made.changed,
                });
              }
              return made;
            }),
          (f) =>
            f.result === "finished" && f.stop === "works"
              ? said("hands", f.sentence.replace(/^Hands: /, ""))
              : said("hands", `could not finish the fix: ${f.sentence}`),
          (f) => {
            if (f.result !== "finished" || f.stop !== "works") {
              logLine(
                log,
                "referee",
                "fix.sent_back",
                said("referee", `sent it back to Hands: ${f.sentence}`),
                job,
                f.changed[0],
              );
            }
          },
          (f) => f.changed[0],
        );
        if (fixed.result !== "finished" || fixed.stop !== "works") {
          return { output: { plan, fixed: { result: fixed.result, stop: fixed.stop }, commit: null } };
        }
        const commit = await callLogged<{ commit: string | null; files: string[] }>(
          "desk",
          job,
          wordOf(COMMIT_WORD, plan.round),
          plan.try,
          async () => {
            const made = await parts.commit(card, plan.try, plan.round);
            if (made.commit !== null) {
              await parts.handoff({
                from: "hands",
                to: "referee",
                job,
                says: `commit ${made.commit}`,
                evidence: made.files,
              });
            } else {
              await parts.handoff({
                from: "referee",
                to: "hands",
                job,
                says: "nothing was changed.",
                evidence: [],
              });
            }
            return made;
          },
          (c) =>
            said(
              "desk",
              c.commit === null
                ? "could not commit: nothing was changed."
                : `made commit ${shortCommit(c.commit)} with ${c.files.length} files.`,
            ),
          (c) => {
            if (c.commit === null)
              logLine(
                log,
                "referee",
                "fix.sent_back",
                said("referee", "sent it back to Hands: nothing was changed."),
                job,
              );
          },
          (c) => (c.commit === null ? undefined : c.commit),
        );
        return { output: { plan, fixed: { result: fixed.result, stop: fixed.stop }, commit: commit.commit } };
      },
      certify: async () => {
        const fixed = readBack<Fixed>(stepKey(job, wordOf(FIX_WORD, plan.round), plan.try));
        if (fixed.result !== "finished" || fixed.stop !== "works") return afterFail(fixed.sentence, false);
        const commit = readBack<{ commit: string | null; files: string[] }>(
          stepKey(job, wordOf(COMMIT_WORD, plan.round), plan.try),
        );
        if (commit.commit === null) return afterFail("Nothing was changed.", false);
        const swept = await call(
          "referee",
          job,
          wordOf(SWEEP_WORD, plan.round),
          plan.try,
          () => parts.sweep(card),
          (s) => said("referee", `swept the fixed page, ${s.result.replace("_", " ")}: ${s.sentence}`),
          (s) => s.evidence[0],
        );
        let checked = await checkStep(job, card, commit.commit, swept, plan);
        // Real browsers and Orca hiccup: an unclear check runs once more on
        // the same commit, and only the second unclear costs the job. A
        // failed check is never repeated.
        if (checked.verdict === "unclear") {
          checked = await checkStep(job, card, commit.commit, swept, plan, CHECK_AGAIN_WORD, checked.reason);
        }
        if (checked.verdict === "unclear") throw new StopSignal({ kind: "unclear", reason: checked.reason });
        if (checked.verdict === "failed") return afterFail(checked.reason, true);
        const opened = await openStep(job, card, commit.commit, checked, plan);
        const gate = await gateStep(job, opened, commit.commit, plan);
        if (gate.state === "unclear")
          throw new StopSignal({
            kind: "unclear",
            reason: gate.reason ?? "the gate gave no verdict in time.",
          });
        if (gate.state === "refused") return afterFail(gateWords(gate), true);
        const decided = await decideStep(job, card, commit.commit, checked, gate, plan);
        if (decided.word === "needs_human")
          throw new StopSignal({ kind: "person", reason: decided.sentence });
        if (decided.word === "reject") return afterFail(decided.sentence, false);
        await mergeStep(job, card, opened, commit.commit, plan.try);
        mergedJobs.push({ job, cause: causeOf(row) });
        mergedJob = true;
        await finish(row, "opened_up", decided.sentence, "done", undefined, swept.route);
        return { verdict: "pass" as const, evidence: decided.sentence, certificateKind: "execute" as const };
      },
      decompose: async () => ({ subgoals: [] }),
    });
    if (mergedJob) return true;
    throw new StopSignal({
      kind: "refused",
      reason: trimWords("the third try failed: the tries ended without a verdict."),
    });
  }

  // Reads a recorded step back, silently. The certifier only asks for keys the
  // solver just recorded or a restart found, so a missing one is a fault.
  function readBack<T>(key: string): T {
    const value = durable.peek<T>(key);
    if (value === undefined) throw new Error(`step ${key} was expected to be recorded on disk`);
    return value;
  }

  async function checkStep(
    job: string,
    card: JobCard,
    commit: string,
    swept: Swept,
    plan: TryPlan,
    words: readonly [string, string] = CHECK_WORD,
    why?: string,
  ): Promise<Checked> {
    return callLogged(
      "referee",
      job,
      wordOf(words, plan.round),
      plan.try,
      async () => {
        const checked = await parts.check(card, commit, swept);
        if (checked.verdict === "failed") {
          await parts.handoff({
            from: "referee",
            to: "hands",
            job,
            says: checked.reason,
            evidence: checked.results.flatMap((result) => result.evidence),
          });
        }
        return checked;
      },
      (c) =>
        said(
          "referee",
          why !== undefined
            ? `the checks were unclear: ${why}, so they ran once more on the same commit.`
            : c.verdict === "passed"
              ? "ran the checks and they passed."
              : c.verdict === "failed"
                ? `ran the checks and they refused: ${c.reason}`
                : `the checks were unclear: ${c.reason}`,
        ),
      (c) => {
        for (const result of c.results) {
          const did =
            result.state === "passed"
              ? "check.passed"
              : result.state === "failed"
                ? "check.failed"
                : "check.unclear";
          logLine(log, "referee", did, said("referee", result.sentence), job, result.evidence[0], result.ms);
        }
        if (c.verdict === "failed")
          logLine(
            log,
            "referee",
            "fix.sent_back",
            said("referee", `sent it back to Hands: ${c.reason}`),
            job,
          );
      },
      (c) => c.results.find((result) => result.evidence.length > 0)?.evidence[0],
    );
  }

  async function openStep(
    job: string,
    card: JobCard,
    commit: string,
    checked: Checked,
    plan: TryPlan,
  ): Promise<Opened> {
    return callLogged(
      "desk",
      job,
      // A round has its own word: the pull request of round 1 must not answer
      // for a commit it never saw.
      wordOf(OPEN_WORD, plan.round),
      plan.try,
      async () => {
        const opened = await parts.open(card, commit, checked);
        await parts.handoff({
          from: "referee",
          to: "gate",
          job,
          says: `pull request #${opened.number}`,
          evidence: [opened.url],
        });
        return opened;
      },
      (o) =>
        said(
          "desk",
          plan.round === 1
            ? `opened pull request #${o.number}.`
            : `pushed the new commit to pull request #${o.number}.`,
        ),
      (o) => {
        // The pull request line is round 1's event; round 2 only pushes, and
        // the durable's own step line carries its sentence.
        if (plan.round === 1) {
          logLine(
            log,
            "desk",
            "pr.opened",
            said("desk", `opened pull request #${o.number} for the job.`),
            job,
            o.url,
          );
        }
      },
      (o) => o.url,
    );
  }

  async function gateStep(job: string, opened: Opened, commit: string, plan: TryPlan): Promise<GateResult> {
    return callLogged(
      "gate",
      job,
      wordOf(GATE_WORD, plan.round),
      plan.try,
      async () => {
        const gate = await parts.gate(opened, commit);
        // The verdict goes to the Desk only when it passed; a refusal goes
        // back to Hands with its words; no verdict goes nowhere.
        if (gate.state === "passed") {
          await parts.handoff({
            from: "gate",
            to: "desk",
            job,
            says: "the gate passed the commit",
            evidence: gate.words,
          });
        } else if (gate.state === "refused") {
          await parts.handoff({
            from: "gate",
            to: "hands",
            job,
            says: gateWords(gate),
            evidence: gate.words,
          });
        }
        return gate;
      },
      (g) =>
        said(
          "gate",
          g.state === "passed"
            ? gatePassed(g, commit)
            : g.state === "refused"
              ? `SonarQube refused: ${gateWords(g)}`
              : "SonarQube gave no verdict in time.",
        ),
      (g) => {
        if (g.state === "passed")
          logLine(log, "gate", "gate.passed", said("gate", gatePassed(g, commit)), job);
        else if (g.state === "refused")
          logLine(log, "gate", "gate.refused", said("gate", `SonarQube refused: ${gateWords(g)}`), job);
      },
    );
  }

  async function decideStep(
    job: string,
    card: JobCard,
    commit: string,
    checked: Checked,
    gate: GateResult,
    plan: TryPlan,
  ): Promise<Decided> {
    return callLogged(
      "referee",
      job,
      wordOf(DECIDE_WORD, plan.round),
      plan.try,
      async () => {
        const decided = await parts.decide(card, commit, checked, gate);
        if (decided.word === "reject") {
          await parts.handoff({ from: "referee", to: "hands", job, says: decided.sentence, evidence: [] });
        }
        return decided;
      },
      (d) => said("referee", `gave the verdict ${d.word}: ${d.sentence}`),
      (d) => {
        if (d.word === "reject")
          logLine(
            log,
            "referee",
            "fix.sent_back",
            said("referee", `sent it back to Hands: ${d.sentence}`),
            job,
          );
      },
    );
  }

  async function mergeStep(
    job: string,
    card: JobCard,
    opened: Opened,
    commit: string,
    tryNumber: number,
  ): Promise<{ commit: string }> {
    return callLogged(
      "desk",
      job,
      "merge",
      tryNumber,
      () => parts.merge(card, opened, commit),
      (m) => said("desk", `merged pull request #${opened.number} as ${shortCommit(m.commit)}.`),
      (m) =>
        logLine(
          log,
          "desk",
          "pr.merged",
          said("desk", `merged pull request #${opened.number} as ${shortCommit(m.commit)}.`),
          job,
        ),
      (m) => m.commit,
    );
  }

  async function watchCleaning(): Promise<void> {
    await watchLine("cleaning", "issues in files tonight's routes run through");
    const clean = parts.clean;
    if (clean === undefined) return;
    const list = [...routes.entries()].map(([job, route]) => ({ job, route }));
    if (list.length === 0) return;
    if (until.getTime() - now().getTime() < 30 * 60_000) return;
    const sentence = said("desk", `cleaned along ${list.length} ${list.length === 1 ? "route" : "routes"}.`);
    await beside("the clean-up", () =>
      durable.once(
        nightKey("clean"),
        plain(
          "desk",
          async () => {
            await clean(list, until);
            return null;
          },
          () => sentence,
        ),
      ),
    );
  }

  // The jobs are done and the night is not: keep guard over what was opened.
  // It is replaying, not repairing, and the log calls it that. What broke is
  // judged at dawn.
  async function keepGuard(): Promise<void> {
    const { pause } = input;
    if (pause === undefined || routes.size === 0) return;
    for (let round = 1; until.getTime() - now().getTime() > GUARD_PAUSE + DAWN_NEEDS; round += 1) {
      // A restarted night goes on with the next round.
      if (durable.isDone(nightKey(`guard-${round}`))) continue;
      logLine(
        log,
        "night",
        "wait.started",
        said("night", "every job is done; the next round of guard is in 20 minutes."),
      );
      await pause(GUARD_PAUSE);
      logLine(log, "night", "wait.done", said("night", "the pause is over."));
      await durable.once(
        nightKey(`guard-${round}`),
        plain(
          "referee",
          async () => {
            const broken: string[] = [];
            for (const [job, route] of routes) {
              const row = cardById.get(job);
              const seen =
                row === undefined ? undefined : await parts.replay(row, route).catch(() => undefined);
              if (seen?.ok !== true) broken.push(job);
            }
            return broken;
          },
          (broken) =>
            said(
              "referee",
              `kept guard, round ${round}: ${routes.size - broken.length} of ${routes.size} opened routes still work${broken.length === 0 ? "" : `; not ${broken.join(", ")}`}.`,
            ),
        ),
      );
    }
  }

  // Watch 4, dawn: every route is replayed on the final code, each through
  // once; one that fails now turns the job refused.
  async function watchDawn(): Promise<void> {
    await watchLine("dawn", "every route was replayed on the final code");
    for (const [job, route] of [...routes]) {
      const row = cardById.get(job);
      if (row === undefined) continue;
      let seen: Seen;
      try {
        seen = await call(
          "referee",
          job,
          "dawn",
          1,
          () => parts.replay(row, route),
          (s) => said("referee", `replayed the route at dawn: ${s.sentence}`),
          (s) => s.evidence[0],
        );
      } catch (error) {
        if (error instanceof CutRun) throw error;
        // Nobody saw it work at dawn, and nobody saw it fail.
        routes.delete(job);
        await finish(row, "unclear", `could not be replayed at dawn: ${reasonOf(error)}`, "dawn-done");
        continue;
      }
      if (!seen.ok) {
        routes.delete(job);
        const fineBefore = outcomes.get(job)?.outcome === "fine_already";
        night.dawnBroke = fineBefore
          ? "Worked before the night, broke by dawn."
          : "Worked at first, broke by dawn.";
        await finish(
          row,
          "refused",
          fineBefore ? "Worked before the night, broke by dawn." : "Worked at first, broke by dawn.",
          "dawn-done",
        );
      }
    }
    await beside("the map after", () =>
      durable.once(
        nightKey("map-after"),
        plain(
          "eye",
          () => parts.map("after"),
          (m) => said("eye", `drew the lights-off map again: ${m.lit} lit, ${m.dark} dark.`),
        ),
      ),
    );
  }

  // begin and end are about this process, not about the night: after a
  // restart the bench must come up again. They are called directly.
  let cut = false;
  await parts.begin();
  try {
    await watchListening();
    await watchFixing();
    await watchCleaning();
    await keepGuard();
    await watchDawn();
  } catch (error) {
    // A cut run is a power cut: nothing is recorded and the caller resumes.
    if (error instanceof CutRun) {
      cut = true;
      throw error;
    }
    // A watch itself failed: every job without an outcome becomes unclear.
    for (const row of cards) {
      if (outcomes.get(row.id) === undefined) await finish(row, "unclear", reasonOf(error));
    }
  } finally {
    // end is about this process: a cut process is dead and stops nothing.
    if (!cut) await parts.end();
  }

  const counts = new Map<Outcome, number>();
  for (const entry of outcomes.values()) counts.set(entry.outcome, (counts.get(entry.outcome) ?? 0) + 1);
  const numbers = OUTCOMES.filter((row) => (counts.get(row.id) ?? 0) > 0)
    .map((row) => `${counts.get(row.id)} ${row.name.toLowerCase()}`)
    .join(", ");
  logLine(
    log,
    "night",
    "night.ended",
    said(
      "night",
      `the night ended (${night.endedBecause})${night.dawnBroke !== null ? `, and a route broke by dawn: ${night.dawnBroke}` : ""}${numbers === "" ? " with no jobs." : `: ${numbers}.`}`,
    ),
  );
  return {
    outcomes: cards.flatMap((row) => {
      const outcome = outcomes.get(row.id);
      return outcome === undefined ? [] : [outcome];
    }),
    endedBecause: night.endedBecause,
  };
}
