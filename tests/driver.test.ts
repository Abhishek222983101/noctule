// Tests for the night driver (part 5.3): fake parts, a small in-memory
// Durable that logs its steps like the real one, and the real hash-chained
// log. They cover the arrows of §12, one fix opening two doors, disagreement,
// tries with send-backs, the third refusal, an unclear gate, errors in one
// job, money, time and room, dawn, and a restart inside every single step.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { GateResult } from "../src/gate/sonar.ts";
import type { JobCard } from "../src/jobs/card.ts";
import { type LogLine, type NightLog, openLog } from "../src/log/log.ts";
import type { HandoffNote } from "../src/night/driver.ts";
import { CutRun, type NightLimits, type NightSummary, runNight, stateOf } from "../src/night/driver.ts";
import type {
  Checked,
  Decided,
  Fixed,
  Listened,
  NightParts,
  Opened,
  Seen,
  Swept,
} from "../src/night/parts.ts";
import { type Durable, IndeterminateStep, type Step } from "../src/night/types.ts";

const T0 = Date.parse("2026-12-23T02:00:00Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// A row of the night's input: the card plus how dark its cause is.
function card(id: string, extra: Partial<JobCard> & { dark?: number } = {}): JobCard & { dark?: number } {
  return {
    id,
    goal: `change the amount for ${id} to 100`,
    start: "/",
    ready: { text: "ready" },
    mouse: [{ click: "#amount" }],
    target: "#amount",
    mustHear: ["amount"],
    finished: { screen: "#budget", shows: "100.00" },
    ...extra,
  };
}

// The two sweep answers the fakes give.
function deadSweepFor(c: JobCard): Swept {
  return {
    result: "never_reached",
    sentence: `the amount of ${c.id} was never reached.`,
    heard: ["amount"],
    route: ["Tab", "Tab", "Enter"],
    evidence: [`evidence/${c.id}-sweep.txt`],
  };
}

function fineSweepFor(c: JobCard): Swept {
  return {
    result: "finished",
    sentence: `a key reaches the amount of ${c.id}.`,
    heard: ["amount"],
    route: ["Tab", "Enter"],
    evidence: [`evidence/${c.id}-sweep.txt`],
  };
}

// The small in-memory Durable: same contract as the real one, and like it, it
// logs a step line per event, with the job taken from the key.
function memoryDurable(logRef: { current: NightLog }): Durable {
  const store = new Map<string, unknown>();
  const jobOf = (key: string): string | undefined => {
    const head = key.slice(0, key.indexOf("/"));
    return head === "night" ? undefined : head;
  };
  const line = (
    who: LogLine["who"],
    did: LogLine["did"],
    sentence: string,
    job?: string,
    ref?: string,
  ): void => {
    const extra: { job?: string; ref?: string } = {};
    if (job !== undefined) extra.job = job;
    if (ref !== undefined) extra.ref = ref;
    logRef.current.say(who, did, sentence, extra);
  };
  return {
    once: async <T>(key: string, step: Step<T>) => {
      if (store.has(key)) {
        const result = store.get(key) as T;
        line(step.who, "step.reused", step.say(result), jobOf(key), step.ref?.(result));
        return result;
      }
      const result = await step.run({ resumed: false, signal: new AbortController().signal });
      store.set(key, result);
      line(step.who, "step.done", step.say(result), jobOf(key), step.ref?.(result));
      return result;
    },
    isDone: (key: string) => store.has(key),
    peek: <T>(key: string) => store.get(key) as T | undefined,
  };
}

type Counts = Map<string, number>;

// The fake crew: deterministic, stateless per call, and every fake counts
// itself so the restart test can prove each side effect happened once. The
// shared map is the part's outside world (the repo, SonarQube), which keeps
// existing across a cut: the parts that look first find their work there and
// do it not a second time.
function world(over: Partial<NightParts> = {}, shared?: Map<string, unknown>) {
  const counts: Counts = new Map();
  const notes: HandoffNote[] = [];
  const ended: { job: string; says: string }[] = [];
  const cleaned: { routes: { job: string; route: string[] }[]; until: Date }[] = [];
  const asks: Parameters<NightParts["fix"]>[1][] = [];
  const replays: { card: JobCard; route: string[] }[] = [];
  const count = (name: string): void => {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  // Look first (§14): finished work is found, not made again.
  const lookFirst = <T>(key: string, make: () => T): T => {
    if (shared === undefined) return make();
    const hit = shared.get(key);
    if (hit !== undefined) return hit as T;
    const made = make();
    // A part that answers nothing still leaves its work behind.
    shared.set(key, made === undefined || made === null ? true : (made as unknown));
    return made;
  };

  const defaults = {
    begin: async () => void count("begin"),
    end: async () => void count("end"),
    room: () => {
      count("room");
      return { ok: true, sentence: "disk and memory are fine." };
    },
    eye: async (c: JobCard): Promise<Seen> => {
      count("eye");
      return {
        ok: true,
        sentence: `the mouse set the amount of ${c.id}.`,
        evidence: [`evidence/${c.id}-eye.txt`],
      };
    },
    sweep: async (c: JobCard): Promise<Swept> => {
      count("sweep");
      return deadSweepFor(c);
    },
    ear: async (c: JobCard): Promise<Listened> => {
      count("ear");
      return {
        result: "stuck",
        says: `stuck at the amount of ${c.id}.`,
        heard: ["amount"],
        evidence: [`evidence/${c.id}-ear.txt`],
      };
    },
    fix: async (c: JobCard, ask: Parameters<NightParts["fix"]>[1]): Promise<Fixed> => {
      count("fix");
      asks.push(ask);
      return {
        result: "finished",
        stop: "works",
        sentence: `the fix for try ${ask.try} round ${ask.round} works.`,
        changed: [`src/${c.id}.ts`],
        costUsd: 0.01,
        session: `session-${ask.try}-${ask.round}`,
      };
    },
    commit: async (
      c: JobCard,
      t: number,
      r: number,
    ): Promise<{ commit: string; files: string[] } | { commit: null; files: [] }> =>
      lookFirst(`commit/${c.id}/${t}/${r}`, () => {
        count("commit");
        return { commit: `c${t}-${r}`, files: [`src/x-${t}-${r}.ts`] };
      }),
    check: async (c: JobCard, commit: string): Promise<Checked> => {
      count("check");
      return {
        results: [
          {
            check: "heard",
            state: "passed",
            sentence: `the keyboard can do ${c.id} on ${commit}.`,
            evidence: [`evidence/${c.id}-check.txt`],
            ms: 1,
          },
        ],
        verdict: "passed",
        reason: "",
      };
    },
    open: async (): Promise<Opened> =>
      lookFirst("open/pull", () => {
        count("open");
        return { number: 1, url: "https://git.test/pull/1" };
      }),
    gate: async (opened: Opened, commit: string): Promise<GateResult> =>
      lookFirst(`gate/${commit}`, () => {
        count("gate");
        return {
          commit,
          pullRequest: String(opened.number),
          status: "OK",
          state: "passed",
          conditions: [],
          words: ["the gate passed the commit."],
          checkedAt: new Date(T0).toISOString(),
        };
      }),
    decide: async (): Promise<Decided> => {
      count("decide");
      return { word: "promote", sentence: "all seven checks passed." };
    },
    merge: async (): Promise<{ commit: string }> => {
      count("merge");
      return { commit: "m1" };
    },
    giveUp: async (): Promise<void> => void count("giveUp"),
    map: async (): Promise<{ lit: number; dark: number; evidence: string[] }> => {
      count("map");
      return { lit: 3, dark: 2, evidence: ["evidence/map.txt"] };
    },
    replay: async (c: JobCard, route: string[]): Promise<Seen> => {
      count("replay");
      replays.push({ card: c, route });
      return { ok: true, sentence: "the route worked.", evidence: ["evidence/replay.txt"] };
    },
    handoff: async (note: HandoffNote): Promise<void> =>
      lookFirst(`handoff/${note.from}/${note.to}/${note.job}/${note.says}`, () => {
        count("handoff");
        notes.push(note);
      }),
    finished: async (job: string, says: string): Promise<void> =>
      lookFirst(`finished/${job}/${says}`, () => {
        count("finished");
        ended.push({ job, says });
      }),
    clean: async (routes: { job: string; route: string[] }[], until: Date): Promise<void> => {
      count("clean");
      cleaned.push({ routes, until });
    },
  };

  const parts: NightParts = {
    begin: over.begin ?? defaults.begin,
    end: over.end ?? defaults.end,
    room: over.room ?? defaults.room,
    eye: over.eye ?? defaults.eye,
    sweep: over.sweep ?? defaults.sweep,
    ear: over.ear ?? defaults.ear,
    fix: over.fix ?? defaults.fix,
    commit: over.commit ?? defaults.commit,
    check: over.check ?? defaults.check,
    open: over.open ?? defaults.open,
    gate: over.gate ?? defaults.gate,
    decide: over.decide ?? defaults.decide,
    merge: over.merge ?? defaults.merge,
    giveUp: over.giveUp ?? defaults.giveUp,
    map: over.map ?? defaults.map,
    replay: over.replay ?? defaults.replay,
    handoff: over.handoff ?? defaults.handoff,
  };
  if ("finished" in over && over.finished !== undefined) parts.finished = over.finished;
  else if (!("finished" in over)) parts.finished = defaults.finished;
  if ("clean" in over && over.clean !== undefined) parts.clean = over.clean;
  else if (!("clean" in over)) parts.clean = defaults.clean;
  return { parts, counts, notes, ended, cleaned, asks, replays, bump: count };
}

type NightOptions = {
  cards: (JobCard & { dark?: number })[];
  parts: NightParts;
  now?: () => Date;
  until?: Date;
  limits?: NightLimits;
  resumedFrom?: string;
  pause?: (ms: number) => Promise<void>;
};

// One night over a fresh temp folder; the folder is removed afterwards.
async function night(
  options: NightOptions,
): Promise<{ summary: NightSummary; lines: LogLine[]; durable: Durable }> {
  const dir = mkdtempSync(join(tmpdir(), "noctule-night-"));
  try {
    const logRef = { current: openLog(join(dir, "night.log")) };
    try {
      const durable = memoryDurable(logRef);
      const summary = await runNight({
        cards: options.cards,
        parts: options.parts,
        durable,
        log: logRef.current,
        now: options.now ?? (() => new Date(T0)),
        until: options.until ?? new Date(T0 + 8 * HOUR),
        ...(options.limits !== undefined ? { limits: options.limits } : {}),
        ...(options.pause !== undefined ? { pause: options.pause } : {}),
        ...(options.resumedFrom !== undefined ? { resumedFrom: options.resumedFrom } : {}),
      });
      return { summary, lines: logRef.current.read(), durable };
    } finally {
      logRef.current.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const linesOf = (lines: LogLine[], did: string): LogLine[] => lines.filter((line) => line.did === did);

// Every state the log shows along the way, by running stateOf over prefixes.
function statesAlongTheWay(lines: LogLine[]): Set<string> {
  const reached = new Set<string>();
  for (let end = 1; end <= lines.length; end += 1) {
    for (const state of stateOf(lines.slice(0, end)).values()) reached.add(state);
  }
  return reached;
}

const PART_NAMES: Record<string, string> = {
  begin: "begin",
  end: "end",
  room: "room",
  eye: "eye",
  sweep: "sweep",
  ear: "ear",
  fix: "fix",
  commit: "commit",
  check: "check",
  open: "open",
  gate: "gate",
  decide: "decide",
  merge: "merge",
  giveUp: "giveUp",
  map: "map",
  replay: "replay",
  handoff: "handoff",
  finished: "finished",
  clean: "clean",
};

function instrument(parts: NightParts, each: (name: string) => void): NightParts {
  const source = parts as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(PART_NAMES)) {
    const fn = source[name];
    if (typeof fn !== "function") continue;
    out[name] = (...args: unknown[]) => {
      each(name);
      return (fn as (...inner: unknown[]) => unknown)(...args);
    };
  }
  return out as unknown as NightParts;
}

let leftovers: string[] = [];

afterEach(() => {
  for (const dir of leftovers) rmSync(dir, { recursive: true, force: true });
  leftovers = [];
});

function keepDir(dir: string): string {
  leftovers.push(dir);
  return dir;
}

describe("the step contract", () => {
  it("IndeterminateStep names the step that was cut off", () => {
    const error = new IndeterminateStep("budget-set-amount/fix#1");
    expect(error.key).toBe("budget-set-amount/fix#1");
    expect(error.name).toBe("IndeterminateStep");
    expect(error.message).toContain("cut off");
  });
});

describe("watch 1, listening", () => {
  it("a key can do it from the start: fine already, the route is kept", async () => {
    const w = world({ sweep: async (c) => fineSweepFor(c) });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes).toEqual([
      { job: "budget-set-amount", outcome: "fine_already", sentence: expect.any(String) },
    ]);
    expect(summary.endedBecause).toBe("finished");
    expect(linesOf(lines, "job.done").at(-1)?.say).toMatch(/^Fine already: /);
    // The route is kept for the second night: dawn replays it.
    expect(w.replays).toEqual([{ card: expect.anything(), route: ["Tab", "Enter"] }]);
    expect(w.counts.get("fix")).toBeUndefined();
  });

  it("a mouse cannot do it either: unclear, and nobody sweeps", async () => {
    const w = world({
      eye: async (c) => ({ ok: false, sentence: `the mouse could not do ${c.id}.`, evidence: [] }),
    });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("unclear");
    expect(w.counts.get("sweep")).toBeUndefined();
    expect(w.counts.get("ear")).toBeUndefined();
    expect(linesOf(lines, "job.done").at(-1)?.say).toMatch(/^Unclear: /);
  });

  it("the sweep and the ear disagree: unclear", async () => {
    const w = world({
      ear: async () => ({ result: "finished", says: "a key worked.", heard: [], evidence: [] }),
    });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("unclear");
    expect(w.counts.get("fix")).toBeUndefined();
  });

  it("the ear is unclear: unclear", async () => {
    const w = world({
      ear: async () => ({ result: "unclear", says: "orca said nothing.", heard: [], evidence: [] }),
    });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("unclear");
  });

  it("an error in one job never ends the night", async () => {
    const w = world({
      eye: async (c) => {
        if (c.id === "budget-set-currency") throw new Error("the page would not load");
        return { ok: true, sentence: "the mouse did it.", evidence: [] };
      },
    });
    const { summary } = await night({
      cards: [card("budget-set-amount"), card("budget-set-currency")],
      parts: w.parts,
    });
    expect(summary.outcomes.map((outcome) => outcome.outcome)).toEqual(["opened_up", "unclear"]);
  });
});

describe("watch 2, fixing", () => {
  it("a dead end is fixed, checked, opened, gated, decided and merged", async () => {
    const w = world();
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes).toEqual([
      { job: "budget-set-amount", outcome: "opened_up", sentence: expect.any(String) },
    ]);
    expect(summary.endedBecause).toBe("finished");
    for (const name of ["fix", "commit", "check", "open", "gate", "decide", "merge"]) {
      expect(w.counts.get(name), name).toBe(1);
    }
    expect(w.counts.get("giveUp")).toBeUndefined();
    expect(w.asks[0]).toMatchObject({ try: 1, round: 1, strong: false, reason: null });
    // The crew's ledger shows who has the work.
    expect(w.notes.map((note) => `${note.from}->${note.to}`)).toEqual([
      "ear->hands",
      "hands->referee",
      "referee->gate",
      "gate->desk",
    ]);
    // The log walked §12's main line. (fixing shows itself only when a
    // refusal sends work back; the send-back test walks that arrow.)
    const reached = statesAlongTheWay(lines);
    for (const state of [
      "queued",
      "seen",
      "listened",
      "dead_end",
      "fixed",
      "checked",
      "in_review",
      "passed",
      "merged",
      "closed",
    ]) {
      expect(reached.has(state), state).toBe(true);
    }
    expect(linesOf(lines, "pr.opened")).toHaveLength(1);
    expect(linesOf(lines, "pr.merged")).toHaveLength(1);
    expect(linesOf(lines, "night.ended").at(-1)?.say).toContain("1 opened up");
    expect(w.ended).toEqual([{ job: "budget-set-amount", says: expect.stringMatching(/^Opened up: /) }]);
  });

  it("a check refusal goes back to the same session, then it counts", async () => {
    let calls = 0;
    const reason = "check heard only said button.";
    const w = world({
      check: async (c) => {
        w.bump("check");
        calls += 1;
        return calls === 1
          ? {
              results: [
                { check: "heard", state: "failed", sentence: reason, evidence: ["evidence/r.txt"], ms: 1 },
              ],
              verdict: "failed",
              reason,
            }
          : {
              results: [
                {
                  check: "heard",
                  state: "passed",
                  sentence: `the keyboard can do ${c.id}.`,
                  evidence: [],
                  ms: 1,
                },
              ],
              verdict: "passed",
              reason: "",
            };
      },
    });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("opened_up");
    expect(w.counts.get("fix")).toBe(2);
    expect(w.counts.get("check")).toBe(2);
    // The same session: round 2 of try 1, with the refusal's words word for word.
    expect(w.asks[1]).toMatchObject({ try: 1, round: 2, strong: false, reason });
    expect(linesOf(lines, "fix.sent_back")).toHaveLength(1);
    expect(
      w.notes.some((note) => note.from === "referee" && note.to === "hands" && note.says === reason),
    ).toBe(true);
    // The refusal's arrow: fixing, then fixed and checked again.
    const reached = statesAlongTheWay(lines);
    for (const state of ["fixing", "fixed", "checked"]) {
      expect(reached.has(state), state).toBe(true);
    }
  });

  it("a SonarQube refusal goes back with the gate's own words", async () => {
    const reason = "17.1 percent duplicated lines.";
    let calls = 0;
    const w = world({
      gate: async (opened, commit) => {
        w.bump("gate");
        calls += 1;
        return calls === 1
          ? {
              commit,
              pullRequest: String(opened.number),
              status: "FAIL",
              state: "refused",
              conditions: [],
              words: [reason],
              checkedAt: new Date(T0).toISOString(),
            }
          : {
              commit,
              pullRequest: String(opened.number),
              status: "OK",
              state: "passed",
              conditions: [],
              words: ["the gate passed the commit."],
              checkedAt: new Date(T0).toISOString(),
            };
      },
    });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("opened_up");
    expect(w.counts.get("gate")).toBe(2);
    expect(w.asks[1]?.reason).toBe(reason);
    expect(linesOf(lines, "gate.refused")).toHaveLength(1);
    expect(linesOf(lines, "gate.passed")).toHaveLength(1);
    expect(w.notes.some((note) => note.from === "gate" && note.to === "hands" && note.says === reason)).toBe(
      true,
    );
  });

  it("round 2 pushes the new commit to the pull request", async () => {
    // The gate answers unclear for any commit that parts.open was never
    // called with, so a stale note from round 1 cannot pass the gate.
    const opened: string[] = [];
    const w = world({
      open: async (_c, commit) => {
        w.bump("open");
        opened.push(commit);
        return { number: 7, url: "https://git.test/pull/7" };
      },
      gate: async (pr, commit) => {
        w.bump("gate");
        return opened.includes(commit)
          ? {
              commit,
              pullRequest: String(pr.number),
              status: "OK",
              state: "passed",
              conditions: [],
              words: ["the gate passed the commit."],
              checkedAt: new Date(T0).toISOString(),
            }
          : {
              commit,
              pullRequest: String(pr.number),
              status: null,
              state: "unclear",
              conditions: [],
              words: [],
              checkedAt: new Date(T0).toISOString(),
            };
      },
      check: async (c, commit) => {
        w.bump("check");
        return commit.endsWith("-1")
          ? {
              results: [
                { check: "heard", state: "failed", sentence: "the keyboard is stuck.", evidence: [], ms: 1 },
              ],
              verdict: "failed",
              reason: "the keyboard is stuck.",
            }
          : {
              results: [
                {
                  check: "heard",
                  state: "passed",
                  sentence: `the keyboard can do ${c.id}.`,
                  evidence: [],
                  ms: 1,
                },
              ],
              verdict: "passed",
              reason: "",
            };
      },
    });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("opened_up");
    // Round 1's check refused, so round 1 never opened; round 2 pushed c1-2
    // and parts.open was called with it, so the gate judged the new commit.
    expect(opened).toEqual(["c1-2"]);
    expect(w.counts.get("open")).toBe(1);
    expect(w.counts.get("gate")).toBe(1);
    // Round 2 only pushed: no pr.opened line for it, the durable's own
    // step.done line carries the sentence.
    expect(linesOf(lines, "pr.opened")).toHaveLength(0);
    expect(
      lines.some(
        (line) => line.did === "step.done" && line.say.includes("pushed the new commit to pull request #7."),
      ),
    ).toBe(true);
  });

  it("an unclear check runs once more on the same commit and then passes", async () => {
    let calls = 0;
    const w = world({
      check: async (c, commit) => {
        w.bump("check");
        calls += 1;
        return calls === 1
          ? {
              results: [
                { check: "heard", state: "unclear", sentence: "orca said nothing.", evidence: [], ms: 1 },
              ],
              verdict: "unclear",
              reason: "orca said nothing.",
            }
          : {
              results: [
                {
                  check: "heard",
                  state: "passed",
                  sentence: `the keyboard can do ${c.id} on ${commit}.`,
                  evidence: [],
                  ms: 1,
                },
              ],
              verdict: "passed",
              reason: "",
            };
      },
    });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("opened_up");
    expect(w.counts.get("check")).toBe(2);
    // The log line that says why the checks ran once more.
    expect(
      lines.some(
        (line) =>
          line.did === "step.done" &&
          line.say.includes("the checks were unclear: orca said nothing., so they ran once more"),
      ),
    ).toBe(true);
  });

  it("a second unclear check makes the job unclear", async () => {
    const w = world({
      check: async (_c, commit) => {
        w.bump("check");
        return {
          results: [
            {
              check: "heard",
              state: "unclear",
              sentence: `orca hiccuped on ${commit}.`,
              evidence: [],
              ms: 1,
            },
          ],
          verdict: "unclear",
          reason: `orca hiccuped on ${commit}.`,
        };
      },
    });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("unclear");
    // The checks ran twice, and nothing judged further.
    expect(w.counts.get("check")).toBe(2);
    expect(w.counts.get("gate")).toBeUndefined();
    expect(w.counts.get("giveUp")).toBe(1);
  });

  it("the third refusal refuses the job", async () => {
    const w = world({
      gate: async (opened, commit) => ({
        commit,
        pullRequest: String(opened.number),
        status: "FAIL",
        state: "refused",
        conditions: [],
        words: ["too much duplication."],
        checkedAt: new Date(T0).toISOString(),
      }),
    });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("refused");
    expect(w.counts.get("fix")).toBe(6);
    expect(w.counts.get("merge")).toBeUndefined();
    expect(w.counts.get("giveUp")).toBe(1);
    // Try 3 is strong, in both of its rounds.
    expect(w.asks.map((ask) => [ask.try, ask.round, ask.strong])).toEqual([
      [1, 1, false],
      [1, 2, false],
      [2, 1, false],
      [2, 2, false],
      [3, 1, true],
      [3, 2, true],
    ]);
  });

  it("a fix that does not work is a failed try with its sentence as the next reason", async () => {
    const w = world({
      fix: async (_c, ask) => {
        w.bump("fix");
        w.asks.push(ask);
        return {
          result: "failed",
          stop: "none",
          sentence: `the fix for try ${ask.try} did not work.`,
          changed: [],
          costUsd: 0.01,
          session: "s",
        };
      },
    });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("refused");
    expect(w.counts.get("fix")).toBe(3);
    expect(w.asks[1]?.reason).toBe("the fix for try 1 did not work.");
    expect(w.asks[2]?.reason).toBe("the fix for try 2 did not work.");
    expect(w.counts.get("commit")).toBeUndefined();
  });

  it("nothing changed is a failed try", async () => {
    const w = world({ commit: async () => ({ commit: null, files: [] }) });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("refused");
    expect(w.asks.map((ask) => ask.reason)).toEqual([null, "Nothing was changed.", "Nothing was changed."]);
    expect(w.counts.get("fix")).toBe(3);
  });

  it("a bench fault does not use up a try and its costs add up", async () => {
    let calls = 0;
    const w = world({
      fix: async (_c, ask) => {
        w.bump("fix");
        w.asks.push(ask);
        calls += 1;
        return calls <= 2
          ? {
              result: "failed",
              stop: "bench",
              sentence: "the bench is down.",
              changed: [],
              costUsd: 0.01,
              session: "s",
            }
          : {
              result: "finished",
              stop: "works",
              sentence: "the fix works.",
              changed: ["src/x.ts"],
              costUsd: 0.01,
              session: "s",
            };
      },
    });
    const { summary, durable } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("opened_up");
    expect(w.asks.map((ask) => ask.try)).toEqual([1, 1, 1]);
    expect(durable.peek<Fixed>("budget-set-amount/fix#1")?.costUsd).toBeCloseTo(0.03);
  });

  it("a verdict of needs human goes to a person", async () => {
    const w = world({
      decide: async () => ({ word: "needs_human", sentence: "the saved value needs a second opinion." }),
    });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("needs_a_person");
    expect(w.counts.get("merge")).toBeUndefined();
    expect(w.counts.get("giveUp")).toBe(1);
  });

  it("a rejected fix is a failed try without a second round", async () => {
    const w = world({ decide: async () => ({ word: "reject", sentence: "the variation failed." }) });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("refused");
    expect(w.counts.get("fix")).toBe(3);
    expect(w.asks.map((ask) => [ask.try, ask.round])).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
    ]);
  });

  it("the gate gives no verdict in time: unclear, the pull request stays open", async () => {
    const w = world({
      gate: async (opened, commit) => ({
        commit,
        pullRequest: String(opened.number),
        status: null,
        state: "unclear",
        conditions: [],
        words: [],
        checkedAt: new Date(T0).toISOString(),
      }),
    });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("unclear");
    expect(w.counts.get("open")).toBe(1);
    expect(w.counts.get("merge")).toBeUndefined();
    expect(w.counts.get("giveUp")).toBe(1);
  });
});

describe("one fix opens two doors", () => {
  it("the second job is opened by the first and names it", async () => {
    const swept: Record<string, number> = {};
    const w = world({
      sweep: async (c) => {
        w.bump("sweep");
        swept[c.id] = (swept[c.id] ?? 0) + 1;
        // The second sweep of the second job sees the first job's fix.
        if (c.id === "budget-set-currency" && (swept[c.id] ?? 0) >= 2) return fineSweepFor(c);
        return deadSweepFor(c);
      },
    });
    const a = card("budget-set-amount", { cause: "table", dark: 3 });
    const b = card("budget-set-currency", { cause: "table", dark: 2 });
    const { summary } = await night({ cards: [a, b], parts: w.parts });
    expect(summary.outcomes[0]).toMatchObject({ job: "budget-set-amount", outcome: "opened_up" });
    expect(summary.outcomes[1]).toMatchObject({
      job: "budget-set-currency",
      outcome: "opened_up",
      openedBy: "budget-set-amount",
    });
    // Only the first job was fixed; the second replayed the merged code.
    expect(w.counts.get("fix")).toBe(1);
    expect(w.replays[0]).toMatchObject({ card: b, route: ["Tab", "Enter"] });
  });
});

describe("the edges of watch 2", () => {
  it("the sweep cannot say again: unclear, not tried", async () => {
    let calls = 0;
    const w = world({
      sweep: async (c) => {
        w.bump("sweep");
        calls += 1;
        return calls === 1
          ? deadSweepFor(c)
          : { result: "unclear", sentence: "the walk never finished.", heard: [], route: [], evidence: [] };
      },
    });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("unclear");
    expect(w.counts.get("fix")).toBeUndefined();
    expect(w.counts.get("giveUp")).toBe(1);
  });

  it("the night's money is spent: the rest needs a person", async () => {
    const w = world({
      fix: async (_c, ask) => {
        w.bump("fix");
        w.asks.push(ask);
        return {
          result: "finished",
          stop: "works",
          sentence: "the fix works.",
          changed: [],
          costUsd: 0.02,
          session: "s",
        };
      },
    });
    const { summary } = await night({
      cards: [card("budget-set-amount", { cause: "table" }), card("budget-set-currency", { cause: "table" })],
      parts: w.parts,
      limits: { NIGHT_USD_MAX: 0.02 },
    });
    expect(summary.outcomes.map((outcome) => outcome.outcome)).toEqual(["opened_up", "needs_a_person"]);
    expect(summary.endedBecause).toBe("money");
    expect(w.counts.get("fix")).toBe(1);
  });

  it("no new job starts when the night is too short", async () => {
    const w = world();
    const { summary } = await night({
      cards: [card("budget-set-amount")],
      parts: w.parts,
      until: new Date(T0 + 19 * MINUTE),
    });
    expect(summary.outcomes[0]?.outcome).toBe("needs_a_person");
    expect(summary.endedBecause).toBe("time");
    expect(w.counts.get("fix")).toBeUndefined();
  });

  it("the room is gone: no new job starts", async () => {
    const w = world({ room: () => ({ ok: false, sentence: "the disk is full." }) });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("needs_a_person");
    expect(summary.endedBecause).toBe("room");
    expect(w.counts.get("fix")).toBeUndefined();
  });

  // A clock that only moves while the night waits.
  const clock = () => {
    let at = T0;
    return {
      now: () => new Date(at),
      pause: async (ms: number) => {
        at += ms;
      },
    };
  };

  it("short of memory for a moment: the night waits and goes on", async () => {
    let looks = 0;
    const w = world({
      room: () => {
        looks += 1;
        return looks < 6 ? { ok: false, sentence: "0.3 GB of memory." } : { ok: true, sentence: "3 GB." };
      },
    });
    const until = new Date(T0 + HOUR);
    const { summary, lines } = await night({
      cards: [card("budget-set-amount")],
      parts: w.parts,
      until,
      ...clock(),
    });
    expect(summary.outcomes[0]?.outcome).toBe("opened_up");
    expect(linesOf(lines, "wait.started")[0]?.say).toContain("waiting for room");
  });

  it("short of memory for half an hour: no new work starts", async () => {
    const w = world({ room: () => ({ ok: false, sentence: "0.3 GB of memory." }) });
    const { summary } = await night({ cards: [card("budget-set-amount")], parts: w.parts, ...clock() });
    expect(summary.endedBecause).toBe("room");
    expect(w.counts.get("fix")).toBeUndefined();
  });

  it("jobs done early: the routes are guarded until dawn, and the pauses are counted as waiting", async () => {
    const w = world();
    const until = new Date(T0 + 2 * HOUR);
    const { lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts, until, ...clock() });
    const rounds = linesOf(lines, "step.done").filter((line) => line.say.includes("kept guard"));
    expect(rounds).toHaveLength(4);
    expect(rounds[0]?.say).toContain("1 of 1 opened routes still work");
    expect(linesOf(lines, "wait.started")).toHaveLength(4);
    expect(linesOf(lines, "wait.done")).toHaveLength(4);
  });

  it("a route that breaks under guard is named, and dawn judges it", async () => {
    const w = world({ replay: async () => ({ ok: false, sentence: "gone.", evidence: [] }) });
    const until = new Date(T0 + HOUR);
    const { summary, lines } = await night({
      cards: [card("budget-set-amount")],
      parts: w.parts,
      until,
      ...clock(),
    });
    expect(
      lines.some((line) => line.say.includes("0 of 1 opened routes still work; not budget-set-amount")),
    ).toBe(true);
    expect(summary.outcomes[0]?.outcome).toBe("refused");
  });

  it("the cleaning watch runs when there are routes and time", async () => {
    const w = world();
    const until = new Date(T0 + 8 * HOUR);
    await night({ cards: [card("budget-set-amount")], parts: w.parts, until });
    expect(w.cleaned).toHaveLength(1);
    expect(w.cleaned[0]?.routes).toEqual([{ job: "budget-set-amount", route: ["Tab", "Tab", "Enter"] }]);
    expect(w.cleaned[0]?.until).toBe(until);
  });

  it("nothing to clean when no route exists", async () => {
    const w = world({ eye: async () => ({ ok: false, sentence: "no.", evidence: [] }) });
    await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(w.cleaned).toHaveLength(0);
  });
});

describe("dawn", () => {
  it("a broken clean-up or last map is logged, and the jobs and the dawn go on", async () => {
    const broken = async (): Promise<never> => {
      throw new Error("no answer.");
    };
    let maps = 0;
    const w = world({
      map: async () => {
        maps += 1;
        return maps === 1 ? { lit: 1, dark: 1, evidence: [] } : broken();
      },
      clean: broken,
    });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]?.outcome).toBe("opened_up");
    const failed = linesOf(lines, "step.failed").map((line) => line.say);
    expect(failed.some((say) => say.includes("the clean-up could not be finished"))).toBe(true);
    expect(failed.some((say) => say.includes("the map after could not be finished"))).toBe(true);
    expect(lines.some((line) => line.say.includes("replayed the route at dawn"))).toBe(true);
  });

  it("a dawn replay that cannot run makes that job unclear, and the next is still looked at", async () => {
    const w = world({
      replay: async (c) => {
        if (c.id === "budget-set-amount") throw new Error("the page never came up.");
        return { ok: true, sentence: "still works.", evidence: [] };
      },
    });
    const { summary } = await night({
      cards: [card("budget-set-amount"), card("payees-add-rule")],
      parts: w.parts,
    });
    expect(summary.outcomes.map((one) => one.outcome)).toEqual(["unclear", "opened_up"]);
  });

  it("a route that broke by dawn refuses the job", async () => {
    const w = world({ replay: async () => ({ ok: false, sentence: "the route is broken.", evidence: [] }) });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]).toMatchObject({ job: "budget-set-amount", outcome: "refused" });
    const done = linesOf(lines, "job.done");
    expect(done.at(-1)?.say).toContain("Worked at first, broke by dawn.");
    expect(linesOf(lines, "night.ended").at(-1)?.say).toContain("Worked at first, broke by dawn.");
  });

  it("what was fine already and broke by dawn is the worst thing", async () => {
    const w = world({
      sweep: async (c) => fineSweepFor(c),
      replay: async () => ({ ok: false, sentence: "the route is broken.", evidence: [] }),
    });
    const { summary, lines } = await night({ cards: [card("budget-set-amount")], parts: w.parts });
    expect(summary.outcomes[0]).toMatchObject({ outcome: "refused" });
    expect(linesOf(lines, "job.done").at(-1)?.say).toContain("Worked before the night, broke by dawn.");
    expect(linesOf(lines, "night.ended").at(-1)?.say).toContain("Worked before the night, broke by dawn.");
  });
});

describe("the log and its states", () => {
  it("a restarted night says it resumed", async () => {
    const dir = keepDir(mkdtempSync(join(tmpdir(), "noctule-night-")));
    const file = join(dir, "night.log");
    const logRef = { current: openLog(file) };
    try {
      const durable = memoryDurable(logRef);
      const w = world({ sweep: async (c) => fineSweepFor(c) });
      await runNight({
        cards: [card("budget-set-amount")],
        parts: w.parts,
        durable,
        log: logRef.current,
        now: () => new Date(T0),
        until: new Date(T0 + 8 * HOUR),
      });
      logRef.current.close();
      logRef.current = openLog(file);
      const second = await runNight({
        cards: [card("budget-set-amount")],
        parts: w.parts,
        durable,
        log: logRef.current,
        now: () => new Date(T0 + HOUR),
        until: new Date(T0 + 8 * HOUR),
      });
      expect(second.endedBecause).toBe("finished");
      const started = linesOf(logRef.current.read(), "night.resumed");
      expect(started).toHaveLength(1);
    } finally {
      logRef.current.close();
    }
  });

  it("stateOf walks the states of a job from the log alone", () => {
    const job = "budget-set-amount";
    const mk = (n: number, who: LogLine["who"], did: LogLine["did"], say: string): LogLine => ({
      n,
      t: new Date(T0).toISOString(),
      job,
      who,
      did,
      say,
      prev: "0".repeat(64),
      hash: "0".repeat(64),
    });
    const lines: LogLine[] = [
      mk(1, "night", "job.started", "Night: the job began."),
      mk(2, "eye", "step.done", "Eye: the mouse could do it."),
      mk(3, "referee", "step.done", "Referee: swept, never reached."),
      mk(4, "ear", "step.done", "Ear: tried it by sound."),
      mk(5, "ear", "handoff", "Ear: handed the dead end to Hands."),
      mk(6, "hands", "step.done", "Hands: finished the fix."),
      mk(7, "referee", "check.failed", "Referee: ran the checks and they refused."),
      mk(8, "referee", "fix.sent_back", "Referee: sent it back to Hands."),
      mk(9, "referee", "check.passed", "Referee: ran the checks and they passed."),
      mk(10, "desk", "pr.opened", "Desk: opened pull request #1."),
      mk(11, "gate", "gate.passed", "Gate: SonarQube passed commit abc0123."),
      mk(12, "desk", "pr.merged", "Desk: merged pull request #1."),
      mk(13, "night", "job.done", "Opened up: the job is done."),
    ];
    const reached = statesAlongTheWay(lines);
    for (const state of [
      "queued",
      "seen",
      "listened",
      "dead_end",
      "fixing",
      "fixed",
      "checked",
      "in_review",
      "passed",
      "merged",
      "closed",
    ]) {
      expect(reached.has(state), state).toBe(true);
    }
    // The side exits come out of a job.done line's outcome name.
    const refused = stateOf([
      mk(1, "night", "job.started", "Night: the job began."),
      mk(2, "night", "job.done", "Refused: the third try failed."),
    ]);
    expect(refused.get(job)).toBe("refused");
    const person = stateOf([mk(1, "night", "job.done", "Needs a person: money ran out.")]);
    expect(person.get(job)).toBe("needs_a_person");
    const unclear = stateOf([mk(1, "night", "job.done", "Unclear: they disagree.")]);
    expect(unclear.get(job)).toBe("unclear");
    const fine = stateOf([mk(1, "night", "job.done", "Fine already: a key could do it.")]);
    expect(fine.get(job)).toBe("fine_already");
  });
});

describe("a restart inside every single step", () => {
  // Three jobs: two dead ends whose gate refuses the first commit of each try
  // and passes the second, one fine already. Every fake is a function of its
  // arguments alone, so a replayed run reaches the same verdicts.
  const cards = [
    { ...card("budget-set-amount"), cause: "table", dark: 3 },
    { ...card("budget-set-currency"), cause: "table", dark: 2 },
    { ...card("menu-open-drawer"), cause: "menu", dark: 1 },
  ];
  // One restart-safe world: every answer depends on its arguments and on the
  // shared map, so a replayed run reaches the same verdicts. It holds a
  // send-back (the gate refuses the first commit of each try) and an unclear
  // check that passes the second time, and every sentence names its commit,
  // so two rounds of checks never write the same line.
  const restartWorld = (shared: Map<string, unknown>): ReturnType<typeof world> =>
    world(
      {
        sweep: async (c) => (c.id === "menu-open-drawer" ? fineSweepFor(c) : deadSweepFor(c)),
        // A browser hiccup: the first check of a commit is unclear and the
        // second passes. The count lives in the shared map, so a cut in the
        // middle replays to the same verdicts.
        check: async (c, commit) => {
          const key = `check/${c.id}/${commit}`;
          const seen = ((shared.get(key) as number | undefined) ?? 0) + 1;
          shared.set(key, seen);
          return seen >= 2
            ? {
                results: [
                  {
                    check: "heard",
                    state: "passed",
                    sentence: `the keyboard can do ${c.id} on ${commit}.`,
                    evidence: [],
                    ms: 1,
                  },
                ],
                verdict: "passed",
                reason: "",
              }
            : {
                results: [
                  {
                    check: "heard",
                    state: "unclear",
                    sentence: `orca hiccuped on ${commit}.`,
                    evidence: [],
                    ms: 1,
                  },
                ],
                verdict: "unclear",
                reason: `orca hiccuped on ${commit}.`,
              };
        },
        gate: async (opened, commit) =>
          commit.endsWith("-2")
            ? {
                commit,
                pullRequest: String(opened.number),
                status: "OK",
                state: "passed",
                conditions: [],
                words: ["the gate passed the commit."],
                checkedAt: new Date(T0).toISOString(),
              }
            : {
                commit,
                pullRequest: String(opened.number),
                status: "FAIL",
                state: "refused",
                conditions: [],
                words: ["too much duplication."],
                checkedAt: new Date(T0).toISOString(),
              },
      },
      shared,
    );
  const scenario = restartWorld(new Map());

  it("reaches the same outcomes and spends each side effect once", async () => {
    // The reference: one clean run, and the order of every part call in it.
    const order: string[] = [];
    const reference = await night({ cards, parts: instrument(scenario.parts, (name) => order.push(name)) });
    expect(order.length).toBeGreaterThan(20);
    expect(reference.summary.outcomes.map((outcome) => [outcome.job, outcome.outcome])).toEqual([
      ["budget-set-amount", "opened_up"],
      ["budget-set-currency", "opened_up"],
      ["menu-open-drawer", "fine_already"],
    ]);

    for (let n = 0; n < order.length; n += 1) {
      const dir = keepDir(mkdtempSync(join(tmpdir(), "noctule-cut-")));
      const file = join(dir, "night.log");
      const logRef = { current: openLog(file) };
      try {
        const durable = memoryDurable(logRef);
        const outside = new Map<string, unknown>();
        const first = restartWorld(outside);
        let calls = 0;
        const parts1 = instrument(first.parts, () => {
          if (calls === n) throw new CutRun();
          calls += 1;
        });
        let cut = false;
        try {
          await runNight({
            cards,
            parts: parts1,
            durable,
            log: logRef.current,
            now: () => new Date(T0),
            until: new Date(T0 + 8 * HOUR),
          });
        } catch (error) {
          cut = error instanceof CutRun;
          expect(cut, `the kill at step ${n} (${order[n]}) must be a cut run`).toBe(true);
        }
        expect(cut, `step ${n} (${order[n]}) was never reached`).toBe(true);
        logRef.current.close();

        // The night is run again on the same store and the same outside
        // world, with a later clock.
        const second = restartWorld(outside);
        logRef.current = openLog(file);
        const summary = await runNight({
          cards,
          parts: second.parts,
          durable,
          log: logRef.current,
          now: () => new Date(T0 + 30 * MINUTE),
          until: new Date(T0 + 8 * HOUR),
          resumedFrom: "the cut of step n",
        });
        expect(summary.outcomes, `restart at step ${n} (${order[n]})`).toEqual(reference.summary.outcomes);
        expect(summary.endedBecause, `restart at step ${n} (${order[n]})`).toBe(
          reference.summary.endedBecause,
        );

        // Each side effect of the fakes happened once in all; begin and end
        // are about the process, so each run has its own.
        const totals = new Map(first.counts);
        for (const [name, value] of second.counts) totals.set(name, (totals.get(name) ?? 0) + value);

        for (const [name, total] of scenario.counts) {
          // begin and end are about the process; room is about now, so a cut
          // fix looks at it once more on the resumed run.
          if (name === "begin" || name === "end") continue;
          if (name === "room") {
            expect(totals.get(name) ?? 0, `room at restart ${n} (${order[n]})`).toBeGreaterThanOrEqual(total);
            expect(totals.get(name) ?? 0, `room at restart ${n} (${order[n]})`).toBeLessThanOrEqual(
              total + 1,
            );
            continue;
          }
          expect(totals.get(name) ?? 0, `side effect ${name} at restart ${n} (${order[n]})`).toBe(total);
        }
        expect(second.counts.get("begin"), `begin at restart ${n}`).toBe(1);
        expect(second.counts.get("end"), `end at restart ${n}`).toBe(1);

        // No line about a job is written twice, except step.reused. The
        // durable's own step lines are its event; two different steps may say
        // the same words, so they are judged by their keys, not here.
        const seenLines = new Set<string>();
        for (const line of logRef.current.read()) {
          if (line.job === undefined || line.did.startsWith("step.")) continue;
          const key = `${line.job}|${line.did}|${line.say}`;
          expect(seenLines.has(key), `line written twice at restart ${n}: ${key}`).toBe(false);
          seenLines.add(key);
        }
      } finally {
        logRef.current.close();
      }
    }
  });
});
