// Part 5.5a: the driver with each part throwing: no merge. One fake crew
// that reaches the merge on a healthy night, one part broken at a time; the
// verdict of the night is never "opened up", and the merge step either never
// runs or is the part that broke. The parts whose throw can only come after
// the merge (the dawn replay, the cleaning watch, the job's bookkeeping and
// the process shutdown) are separate: their fault cannot take a merge back.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { GateResult } from "../../src/gate/sonar.ts";
import type { JobCard } from "../../src/jobs/card.ts";
import { type LogLine, type NightLog, openLog } from "../../src/log/log.ts";
import { runNight } from "../../src/night/driver.ts";
import type { NightParts, Swept } from "../../src/night/parts.ts";
import type { Durable, Step } from "../../src/night/types.ts";

const T0 = Date.parse("2026-12-23T02:00:00Z");
const MINUTE = 60_000;

function card(id: string): JobCard {
  return {
    id,
    goal: `change the amount for ${id} to 100`,
    start: "/",
    ready: { text: "ready" },
    mouse: [{ click: "#amount" }],
    target: "#amount",
    mustHear: ["amount"],
    finished: { screen: "#budget", shows: "100.00" },
  };
}

function deadSweepFor(c: JobCard): Swept {
  return {
    result: "never_reached",
    sentence: `the amount of ${c.id} was never reached.`,
    heard: ["amount"],
    route: ["Tab", "Tab", "Enter"],
    evidence: [`evidence/${c.id}-sweep.txt`],
  };
}

// The small in-memory Durable of tests/driver.test.ts: steps are stored under
// their key, and every event leaves one line in the real hash-chained log.
function memoryDurable(logRef: { current: NightLog }): Durable {
  const store = new Map<string, unknown>();
  const line = (who: LogLine["who"], did: LogLine["did"], sentence: string): void => {
    logRef.current.say(who, did, sentence);
  };
  return {
    once: async <T>(key: string, step: Step<T>) => {
      if (store.has(key)) {
        const result = store.get(key) as T;
        line(step.who, "step.reused", step.say(result));
        return result;
      }
      const result = await step.run({ resumed: false, signal: new AbortController().signal });
      store.set(key, result);
      line(step.who, "step.done", step.say(result));
      return result;
    },
    isDone: (key: string) => store.has(key),
    peek: <T>(key: string) => store.get(key) as T | undefined,
  };
}

// One fake crew that walks a dead-end job all the way to the merge, and one
// part broken at a time. Every part counts itself, so the test can see
// whether the merge step ever ran.
function world(throwIn?: string): { parts: NightParts; counts: Map<string, number> } {
  const counts = new Map<string, number>();
  const count = (name: string): void => {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  const defaults: NightParts = {
    begin: async () => void count("begin"),
    end: async () => void count("end"),
    room: () => {
      count("room");
      return { ok: true, sentence: "disk and memory are fine." };
    },
    eye: async (c) => {
      count("eye");
      return { ok: true, sentence: `the mouse could do ${c.id}.`, evidence: [] };
    },
    sweep: async (c) => {
      count("sweep");
      return deadSweepFor(c);
    },
    ear: async (c) => {
      count("ear");
      return { result: "stuck", says: `stuck at the amount of ${c.id}.`, heard: ["amount"], evidence: [] };
    },
    fix: async (c, ask) => {
      count("fix");
      return {
        result: "finished",
        stop: "works",
        sentence: `the fix for try ${ask.try} works.`,
        changed: [`src/${c.id}.ts`],
        costUsd: 0.01,
        session: `s-${ask.try}-${ask.round}`,
      };
    },
    commit: async () => {
      count("commit");
      return { commit: "c1", files: ["src/x.ts"] };
    },
    check: async (c, commit) => {
      count("check");
      return {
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
    open: async () => {
      count("open");
      return { number: 1, url: "https://git.test/pull/1" };
    },
    gate: async (_opened, commit) => {
      count("gate");
      const result: GateResult = {
        commit,
        pullRequest: "1",
        status: "OK",
        state: "passed",
        conditions: [],
        words: ["the gate passed the commit."],
        checkedAt: new Date(T0).toISOString(),
      };
      return result;
    },
    decide: async () => {
      count("decide");
      return { word: "promote", sentence: "all seven checks passed." };
    },
    merge: async () => {
      count("merge");
      return { commit: "m1" };
    },
    giveUp: async () => void count("giveUp"),
    map: async () => {
      count("map");
      return { lit: 1, dark: 1, evidence: [] };
    },
    replay: async () => {
      count("replay");
      return { ok: true, sentence: "the route worked.", evidence: [] };
    },
    handoff: async () => void count("handoff"),
    clean: async () => void count("clean"),
    finished: async () => void count("finished"),
  };
  const parts: NightParts = { ...defaults };
  if (throwIn !== undefined) {
    const name = throwIn as keyof NightParts;
    const broke = (): never => {
      count(throwIn);
      throw new Error(`the ${throwIn} part broke`);
    };
    // room is asked synchronously: an async throw would be a rejected
    // promise nobody awaits, not a fault the driver can absorb.
    if (name === "room") parts.room = broke as typeof parts.room;
    else (parts[name] as unknown) = (): Promise<never> => Promise.reject(broke());
  }
  return { parts, counts };
}

const leftovers: string[] = [];

afterEach(() => {
  for (const dir of leftovers.splice(0)) rmSync(dir, { recursive: true, force: true });
});

type Summary = Awaited<ReturnType<typeof runNight>>;

// One night over a fresh temp folder; a night that ends in a rejected
// promise is reported as undefined, and the counts still speak.
async function night(parts: NightParts): Promise<Summary | undefined> {
  const dir = mkdtempSync(join(tmpdir(), "noctule-nap-driver-"));
  leftovers.push(dir);
  const logRef = { current: openLog(join(dir, "night.log")) };
  try {
    return await runNight({
      cards: [card("budget-set-amount")],
      parts,
      durable: memoryDurable(logRef),
      log: logRef.current,
      now: () => new Date(T0),
      until: new Date(T0 + 8 * 60 * MINUTE),
    });
  } catch {
    return undefined;
  } finally {
    logRef.current.close();
  }
}

// The parts a throw reaches before the merge. `merge` itself is the last of
// them: it throws after the pull request, and nothing merges.
const BEFORE_MERGE = [
  "begin",
  "room",
  "map",
  "eye",
  "sweep",
  "ear",
  "handoff",
  "fix",
  "commit",
  "check",
  "open",
  "gate",
  "decide",
  "merge",
];

describe("part 5.5a: the driver with a part throwing", () => {
  it("control: a healthy night merges once and opens the job up", async () => {
    const w = world();
    const summary = await night(w.parts);
    expect(summary?.outcomes.map((one) => one.outcome)).toEqual(["opened_up"]);
    expect(w.counts.get("merge")).toBe(1);
  });

  it.each(BEFORE_MERGE.map((name) => ({ name })))("the $name part throws: no merge", async ({ name }) => {
    const w = world(name);
    const summary = await night(w.parts);
    if (name !== "merge") expect(w.counts.get("merge")).toBeUndefined();
    expect(summary?.outcomes.map((one) => one.outcome) ?? []).not.toContain("opened_up");
  });

  // giveUp runs only when a try was refused, so its throw needs a world
  // where the fix never finishes: the tries run out, the job is refused, and
  // putting the working copy back breaks too.
  it("the giveUp part throws after a refused try: no merge", async () => {
    const w = world("giveUp");
    w.parts.fix = async (_c, ask) => {
      w.counts.set("fix", (w.counts.get("fix") ?? 0) + 1);
      return {
        result: "limit",
        stop: "limit",
        sentence: `the fix for try ${ask.try} did not finish.`,
        changed: [],
        costUsd: 0.01,
        session: `s-${ask.try}`,
      };
    };
    const summary = await night(w.parts);
    expect(w.counts.get("merge")).toBeUndefined();
    expect(summary?.outcomes.map((one) => one.outcome)).toEqual(["refused"]);
    expect(summary?.endedBecause).toBe("giveup");
  });

  it("the sweep finds the route at the second look and the replay throws: no merge", async () => {
    const w = world();
    let sweeps = 0;
    const sweep = w.parts.sweep;
    w.parts.sweep = async (c) => {
      sweeps += 1;
      if (sweeps === 1) return sweep(c);
      return {
        result: "finished",
        sentence: `a key reaches the amount of ${c.id}.`,
        heard: ["amount"],
        route: ["Tab", "Enter"],
        evidence: [],
      };
    };
    w.parts.replay = async () => {
      w.counts.set("replay", 1);
      throw new Error("the replay part broke");
    };
    const summary = await night(w.parts);
    expect(w.counts.get("merge")).toBeUndefined();
    expect(summary?.outcomes.map((one) => one.outcome)).toEqual(["unclear"]);
  });

  // These three run (or would run) only after a merge has happened: the
  // replay at dawn, the cleaning watch, the job's bookkeeping and the
  // process shutdown. Their throw cannot take the merge back; the proof
  // here is that it never merges anything a second time.
  it.each(["clean", "finished", "end"].map((name) => ({ name })))(
    "the $name part throws after the merge: nothing merges twice",
    async ({ name }) => {
      const w = world(name);
      await night(w.parts);
      expect(w.counts.get("merge") ?? 0).toBeLessThanOrEqual(1);
    },
  );
});
