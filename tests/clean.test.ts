// Tests for src/night/clean.ts with fakes: pickIssues, the lane's rounds and
// keys, its stop conditions, and a restart after every single step, run
// against the same store.
import { describe, expect, it } from "vitest";
import { isJobId } from "../src/canon.ts";
import type { RouteFile } from "../src/leads/coverage.ts";
import type { OpenIssue } from "../src/leads/sonar.ts";
import type { LogLine } from "../src/log/line.ts";
import type { NightLog, SayExtra } from "../src/log/log.ts";
import type { CleanParts, LaneResult } from "../src/night/clean.ts";
import { cleanKey, cleanLane, pickIssues, stepKey } from "../src/night/clean.ts";
import type { Durable } from "../src/night/types.ts";

function issue(parts: Partial<OpenIssue> & { key: string }): OpenIssue {
  return {
    rule: "typescript:S1234",
    message: "the message",
    severity: "MAJOR",
    type: "CODE_SMELL",
    file: "src/app.ts",
    line: 5,
    url: "https://sonarcloud.io/project/issues?id=p&issues=known",
    ...parts,
  };
}

function fakeDurable(store = new Map<string, unknown>()): { durable: Durable; store: Map<string, unknown> } {
  const durable: Durable = {
    async once(key, step) {
      if (store.has(key)) return store.get(key) as never;
      const result = await step.run({ resumed: false, signal: new AbortController().signal });
      store.set(key, result);
      return result;
    },
    isDone: (key) => store.has(key),
    // The finished result from disk, silently: no log line, nothing runs.
    peek: (key) => (store.has(key) ? (store.get(key) as never) : undefined),
  };
  return { durable, store };
}

function fakeLog(): { log: NightLog; lines: string[] } {
  const lines: string[] = [];
  const log: NightLog = {
    say: (who, did, sentence, extra?: SayExtra) => {
      lines.push(`${who} ${did} ${sentence}${extra?.job === undefined ? "" : ` job=${extra.job}`}`);
      const line: LogLine = {
        n: lines.length,
        t: "0",
        who,
        did,
        say: sentence,
        ...(extra?.job === undefined ? {} : { job: extra.job }),
        ...(extra?.ref === undefined ? {} : { ref: extra.ref }),
        prev: "0".repeat(64),
        hash: "0".repeat(64),
      };
      return line;
    },
    read: () => [],
    close: () => {},
  };
  return { log, lines };
}

function fakeParts(
  answers: Partial<CleanParts> = {},
  breakAt?: number,
  round1CheckFails = false,
): {
  parts: CleanParts;
  calls: string[];
} {
  const calls: string[] = [];
  let count = 0;
  let checks = 0;
  const gate = (name: string): void => {
    count += 1;
    calls.push(name);
    if (breakAt !== undefined && count === breakAt) throw new Error(`the tool broke at ${name}`);
  };
  const parts: CleanParts = {
    fix: async (row, ask) => {
      gate("fix");
      calls.push(`fix:${ask.round}:${ask.reason === null ? "null" : ask.reason}`);
      return {
        result: "ok",
        sentence: `Hands: fixed ${row.key}, round ${ask.round}`,
        changed: true,
        costUsd: 1,
      };
    },
    commit: async () => {
      gate("commit");
      return "abc123def456";
    },
    check: async () => {
      gate("check");
      if (round1CheckFails && checks === 0) {
        checks += 1;
        return { passed: false, reason: "routes broke" };
      }
      return { passed: true };
    },
    open: async () => {
      gate("open");
      return "pr-1";
    },
    gate: async () => {
      gate("gate");
      return { passed: true };
    },
    gone: async () => {
      gate("gone");
      return { gone: true };
    },
    merge: async () => {
      gate("merge");
    },
    giveUp: async () => {
      gate("giveUp");
    },
    ...answers,
  };
  return { parts, calls };
}

const PROOF: RouteFile[][] = [[{ file: "src/app.ts", lines: null }]];
const UNTIL = new Date(4_000_000_000_000);

function lane(
  parts: CleanParts,
  durable: Durable,
  log: NightLog,
  extra?: Partial<Parameters<typeof cleanLane>[0]>,
): () => Promise<LaneResult> {
  return () =>
    cleanLane({
      issues: [issue({ key: "k" })],
      routes: PROOF,
      parts,
      durable,
      log,
      until: UNTIL,
      now: () => new Date(),
      max: 10,
      ...extra,
    });
}

describe("keys", () => {
  it("makes a valid job id of an issue and of a step", () => {
    const job = cleanKey({ rule: "typescript:S1234", key: "AXk8vQ7YbJz1" });
    expect(job).toBe("clean-s1234-axk8vq7ybjz1");
    expect(isJobId(job)).toBe(true);
    expect(stepKey(job, "gone", 1)).toBe("clean-s1234-axk8vq7ybjz1-gone-1");
    expect(isJobId(stepKey(job, "give-up", 1))).toBe(true);
  });
});

describe("pickIssues", () => {
  it("picks issues a route ran through, on a line that ran", () => {
    const routes: RouteFile[][] = [[{ file: "src/app.ts", lines: [4, 5, 6] }]];
    const { picked } = pickIssues([issue({ key: "on", line: 5 })], routes);
    expect(picked.map((row) => row.key)).toEqual(["on"]);
  });

  it("skips an issue whose line never ran", () => {
    const routes: RouteFile[][] = [[{ file: "src/app.ts", lines: [4, 5, 6] }]];
    const { picked, skipped } = pickIssues([issue({ key: "off", line: 40 })], routes);
    expect(picked).toEqual([]);
    expect(skipped[0]?.reason).toBe("line 40 of src/app.ts never ran on the route");
  });

  it("skips issues in files no route ran through", () => {
    const { picked, skipped } = pickIssues([issue({ key: "k", file: "src/other.ts", line: null })], PROOF);
    expect(picked).toEqual([]);
    expect(skipped[0]?.reason).toBe("no route tonight runs through src/other.ts");
  });

  it("picks on file proof when the route knows no lines", () => {
    const { picked } = pickIssues([issue({ key: "k", line: null })], PROOF);
    expect(picked.map((row) => row.key)).toEqual(["k"]);
  });

  it("skips an issue without a line when the file was heard line by line", () => {
    const routes: RouteFile[][] = [[{ file: "src/app.ts", lines: [1] }]];
    const { picked, skipped } = pickIssues([issue({ key: "k", line: null })], routes);
    expect(picked).toEqual([]);
    expect(skipped[0]?.reason).toContain("no line");
  });

  it("keeps at most one issue per file", () => {
    const { picked, skipped } = pickIssues([issue({ key: "first" }), issue({ key: "second" })], PROOF);
    expect(picked.map((row) => row.key)).toEqual(["first"]);
    expect(skipped[0]?.reason).toContain("already being cleaned");
  });
});

describe("cleanLane", () => {
  it("fixes, commits, checks, opens, hears the gate, hears it is gone, merges", async () => {
    const { parts, calls } = fakeParts();
    const { durable, store } = fakeDurable();
    const { log, lines } = fakeLog();
    const result = await lane(parts, durable, log)();
    expect(result.cleaned).toEqual([{ issue: issue({ key: "k" }), outcome: "cleaned" }]);
    expect(result.skipped).toEqual([]);
    expect(calls).toEqual(["fix", "fix:1:null", "commit", "check", "open", "gate", "gone", "merge"]);
    // Code-unit order, the same on every machine.
    expect([...store.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual([
      "clean-s1234-k-check-1",
      "clean-s1234-k-commit-1",
      "clean-s1234-k-fix-1",
      "clean-s1234-k-gate-1",
      "clean-s1234-k-gone-1",
      "clean-s1234-k-merge-1",
      "clean-s1234-k-open-1",
    ]);
    expect(lines).toContain("night job.started Night: started cleaning clean-s1234-k job=clean-s1234-k");
    expect(lines).toContain("night job.done Night: cleaned clean-s1234-k job=clean-s1234-k");
    expect(lines).toContain("gate gate.passed Gate: SonarQube passed commit abc123def456 job=clean-s1234-k");
    expect(lines).toContain(
      "gate check.passed Gate: SonarQube no longer lists clean-s1234-k job=clean-s1234-k",
    );
  });

  it("a no in round 1 sends the issue back through the whole round", async () => {
    let checks = 0;
    const { parts, calls } = fakeParts({
      check: async () => {
        checks += 1;
        return checks === 1 ? { passed: false, reason: "routes broke" } : { passed: true };
      },
    });
    const { durable, store } = fakeDurable();
    const { log, lines } = fakeLog();
    const result = await lane(parts, durable, log)();
    expect(result.cleaned[0]?.outcome).toBe("cleaned");
    expect(calls).toEqual([
      "fix",
      "fix:1:null",
      "commit",
      "fix",
      "fix:2:routes broke",
      "commit",
      "open",
      "gate",
      "gone",
      "merge",
    ]);
    expect(calls).toContain("fix:2:routes broke");
    expect(store.has("clean-s1234-k-gone-2")).toBe(true);
    expect(lines.filter((line) => line.includes("fix.sent_back"))).toEqual([]);
  });

  it("only a second no ends refused, with one send-back", async () => {
    const { parts, calls } = fakeParts({
      check: async () => ({ passed: false, reason: "routes broke" }),
    });
    const { durable } = fakeDurable();
    const { log, lines } = fakeLog();
    const result = await lane(parts, durable, log)();
    expect(result.cleaned).toEqual([
      { issue: issue({ key: "k" }), outcome: "refused", reason: "routes broke" },
    ]);
    expect(calls).toEqual(["fix", "fix:1:null", "commit", "fix", "fix:2:routes broke", "commit", "giveUp"]);
    const sent = lines.filter((line) => line.includes("fix.sent_back"));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("routes broke");
    expect(lines.some((line) => line.startsWith("night job.done") && line.includes("refused"))).toBe(true);
  });

  it("nothing changed is refused without a second round", async () => {
    const { parts, calls } = fakeParts({
      fix: async () => ({ result: "none", sentence: "Hands: changed nothing", changed: false, costUsd: 0 }),
    });
    const { durable } = fakeDurable();
    const { log, lines } = fakeLog();
    const result = await lane(parts, durable, log)();
    expect(result.cleaned).toEqual([
      { issue: issue({ key: "k" }), outcome: "refused", reason: "Nothing was changed." },
    ]);
    expect(calls).toEqual(["giveUp"]);
    expect(lines.filter((line) => line.includes("fix.sent_back"))).toHaveLength(1);
  });

  it("an unclear answer from gone is not gone", async () => {
    const { parts, calls } = fakeParts({
      gone: async () => ({ gone: "unclear", reason: "the analysis is late" }),
    });
    const { durable } = fakeDurable();
    const { log, lines } = fakeLog();
    const result = await lane(parts, durable, log)();
    expect(result.cleaned[0]?.outcome).toBe("refused");
    expect(result.cleaned[0]?.reason).toBe("the analysis is late");
    expect(calls).not.toContain("merge");
    expect(lines.filter((line) => line.includes("fix.sent_back"))).toHaveLength(1);
  });

  it("a restart after every single step keeps every side effect once", async () => {
    for (let n = 1; n <= 8; n++) {
      const store = new Map<string, unknown>();
      const broken = fakeParts({}, n);
      const firstRun = fakeLog();
      const first = await lane(broken.parts, fakeDurable(store).durable, firstRun.log)();
      const again = fakeParts();
      const secondRun = fakeLog();
      const second = await lane(again.parts, fakeDurable(store).durable, secondRun.log)();
      expect(second).toEqual(first);
      // The replay makes no new calls: every side effect happened once.
      expect(again.calls).toEqual([]);
      expect(secondRun.lines).toEqual([]);
    }
  });

  it("a restart after every step of the send-back round replays too", async () => {
    // With a no in round 1 the calls are fix, commit, check, then the send-back
    // round fix .. gone (4..10), then merge and the give-up (11).
    for (let n = 4; n <= 11; n++) {
      const store = new Map<string, unknown>();
      const broken = fakeParts({}, n, true);
      const firstRun = fakeLog();
      const first = await lane(broken.parts, fakeDurable(store).durable, firstRun.log)();
      const again = fakeParts({}, undefined, true);
      const secondRun = fakeLog();
      const second = await lane(again.parts, fakeDurable(store).durable, secondRun.log)();
      expect(second).toEqual(first);
      expect(again.calls).toEqual([]);
      expect(secondRun.lines).toEqual([]);
      // A fault in round 2 or at the merge ends refused; with no call at that
      // position (n=11) the send-back round simply passes and the issue is
      // cleaned.
      expect(first.cleaned[0]?.outcome, `break at call ${n}`).toBe(n >= 11 ? "cleaned" : "refused");
    }
  });

  it("a finished issue is not attempted again", async () => {
    const { parts, calls } = fakeParts();
    const store = new Map<string, unknown>();
    const firstLog = fakeLog();
    const first = await lane(parts, fakeDurable(store).durable, firstLog.log)();
    const secondLog = fakeLog();
    const second = await lane(parts, fakeDurable(store).durable, secondLog.log)();
    expect(second).toEqual(first);
    expect(calls).toEqual(["fix", "fix:1:null", "commit", "check", "open", "gate", "gone", "merge"]);
    expect(secondLog.lines).toEqual([]);
  });

  it("stops at max, and no new issue less than twenty minutes before until", async () => {
    const first = fakeParts();
    const firstRun = fakeLog();
    const resultsMax = await lane(first.parts, fakeDurable().durable, firstRun.log, {
      issues: [issue({ key: "one" }), issue({ key: "two", file: "src/two.ts" })],
      routes: [...PROOF, [{ file: "src/two.ts", lines: null }]],
      max: 1,
    })();
    expect(resultsMax.cleaned).toHaveLength(1);

    const second = fakeParts();
    const secondRun = fakeLog();
    const late = await lane(second.parts, fakeDurable().durable, secondRun.log, {
      until: UNTIL,
      now: () => new Date(UNTIL.getTime() - 19 * 60_000),
    })();
    expect(late.cleaned).toEqual([]);

    const third = fakeParts();
    const thirdRun = fakeLog();
    const early = await lane(third.parts, fakeDurable().durable, thirdRun.log, {
      until: UNTIL,
      now: () => new Date(UNTIL.getTime() - 21 * 60_000),
    })();
    expect(early.cleaned).toHaveLength(1);
  });
});
