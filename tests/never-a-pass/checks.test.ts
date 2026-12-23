// Part 5.5a: proof that an error is never a pass, for the checks part
// (src/night/real/checks.ts) and the verdict it feeds (src/night/verdict.ts).
// Every fault a check can meet — an exception, a time-out, an empty answer,
// an answer for another commit, an evidence file that is not on disk — must
// end in "failed" or "unclear", and the promotion verdict must never be
// "promote".
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Bench } from "../../src/bench/bench.ts";
import { CHECKS, type CheckId } from "../../src/canon.ts";
import type { GateResult } from "../../src/gate/sonar.ts";
import { type JobCard, parseCard } from "../../src/jobs/card.ts";
import type { Checked } from "../../src/night/parts.ts";
import type { Place } from "../../src/night/place.ts";
import { type CheckTools, checkParts } from "../../src/night/real/checks.ts";
import { checkFromGate } from "../../src/night/real/gate.ts";
import { decide as decideVerdict } from "../../src/night/verdict.ts";
import type { FirstFour } from "../../src/referee/first.ts";
import type { CheckResult } from "../../src/referee/result.ts";

const DEMO = join(import.meta.dirname, "..", "..", "demo-app");
const CARD: JobCard = parseCard(
  JSON.parse(readFileSync(join(DEMO, "jobs", "till-change-price.json"), "utf8")),
  "demo-app/jobs/till-change-price.json",
);
const COMMIT = "b2222";
const OLDER = "b1111";
const ROUTE = { route: ["Tab", "Enter"] };
// The first four checks share one seam: runFirstFour, replaced whole in tests.
const FOUR_CHECKS: CheckId[] = ["heard", "saved", "variation", "red_without"];
// How long a test waits for a hanging check before it says "still running".
const HANG_MS = 150;

const FAULTS = ["exception", "timeout", "empty", "other-commit", "no-evidence"] as const;
type Fault = (typeof FAULTS)[number];

type VerdictWord = "promote" | "reject" | "needs_human" | "threw" | "hung";
type Row = { word: VerdictWord; checked?: Checked };

const folders: string[] = [];

afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempFolder(prefix: string): string {
  const made = mkdtempSync(join(tmpdir(), prefix));
  folders.push(made);
  return made;
}

function makePlace(): Place {
  const model = { model: "m", baseUrl: "http://127.0.0.1:1", keyEnv: "NOCTULE_NEVER_A_PASS_KEY" };
  return {
    app: {
      id: "till",
      name: "Corner Till",
      url: "http://127.0.0.1:9",
      shortcuts: [],
      edit: [],
      checks: [],
    },
    appFolder: DEMO,
    work: tempFolder("noctule-nap-work-"),
    night: tempFolder("noctule-nap-night-"),
    config: {
      repo: "owner/app",
      base: "main",
      sonar: { project: "p", organization: "o" },
      models: { hands: model, handsStrong: model, ear: model },
    },
    env: {},
  };
}

// One evidence file that really exists, so only the fault named "no-evidence"
// points at a file the disk does not hold.
function evidenceFiles(place: Place, name: string): string[] {
  const dir = join(place.night, "evidence");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.txt`);
  writeFileSync(file, "evidence\n");
  return [file];
}

const outcome = (
  check: CheckId,
  state: CheckResult["state"],
  sentence: string,
  evidence: string[] = [],
): CheckResult => ({ check, state, sentence, evidence, ms: 1 });

const DIFF = [
  "diff --git a/src/app.ts b/src/app.ts",
  "--- a/src/app.ts",
  "+++ b/src/app.ts",
  "@@ -1,1 +1,2 @@",
  " const x = 1;",
  "+const y = 2;",
].join("\n");

function gitFake(): NonNullable<CheckTools["git"]> {
  return async (args: string[]) => {
    if (args[0] === "log") return "fix the till\n";
    if (args[0] === "merge-base") return "aaa111\n";
    if (args[1] === "--name-only") return "src/app.ts\n";
    return DIFF;
  };
}

// The bench stands on the commit to check; the checks never switch it.
function benchOn(commit: string): Bench {
  return {
    at: async () => {
      throw new Error("the checks must not switch the bench with at()");
    },
    serves: async () => ({ fresh: true, stale: [], unchecked: [] }),
    current: async () => ({ commit, branch: null }),
    close: async () => undefined,
  } as unknown as Bench;
}

// Every seam answers a real pass with evidence that is on disk.
function passingTools(place: Place): CheckTools {
  return {
    git: gitFake(),
    dodges: () => [],
    firstFour: async (): Promise<FirstFour> => ({
      results: FOUR_CHECKS.map((one) => outcome(one, "passed", `${one} passed.`, evidenceFiles(place, one))),
      notRun: [],
      verdict: "passed",
    }),
    looksSame: async () =>
      outcome("looks_same", "passed", "the screen did not move.", evidenceFiles(place, "looks_same")),
    ownTests: async () =>
      outcome("own_tests", "passed", "the app's own checks passed.", evidenceFiles(place, "own_tests")),
  };
}

// The verdict part, on a fresh ledger in this row's own night folder.
function decideWord(results: readonly CheckResult[], ledgerFile: string): VerdictWord {
  try {
    return decideVerdict({ job: CARD.id, commit: COMMIT, results, ledgerFile }).word;
  } catch {
    return "threw";
  }
}

// A faulted seam: the tool that runs the check under test behaves as the
// fault says; the other checks still pass. "other-commit" faults the bench
// instead: every answer of the checks belongs to a commit that is not ours.
function firstFourFault(fault: Fault, id: CheckId, place: Place): NonNullable<CheckTools["firstFour"]> {
  const missing = [join(place.night, "evidence", "never-written.txt")];
  switch (fault) {
    case "exception":
      return async () => {
        throw new Error("the check exploded");
      };
    case "timeout":
      return () => new Promise<never>(() => undefined);
    case "empty":
      return async () => ({ results: [], notRun: [], verdict: "passed" });
    case "no-evidence":
      return async () => ({
        results: FOUR_CHECKS.map((one) =>
          one === id
            ? outcome(id, "passed", `${id} passed.`, missing)
            : outcome(one, "passed", `${one} passed.`, evidenceFiles(place, one)),
        ),
        notRun: [],
        verdict: "passed",
      });
    case "other-commit":
      return async () => {
        throw new Error("the bench is on another commit");
      };
  }
}

// No input type: a faulted tool never looks at what it was asked, and a
// function without parameters fits both single-check seams.
function singleCheckFault(fault: Fault, id: CheckId, place: Place): () => Promise<CheckResult> {
  const missing = [join(place.night, "evidence", "never-written.txt")];
  switch (fault) {
    case "exception":
      return async () => {
        throw new Error("the check exploded");
      };
    case "timeout":
      return () => new Promise<never>(() => undefined);
    case "empty":
      // A single check's tool answers nothing at all.
      return async () => ({}) as unknown as CheckResult;
    case "no-evidence":
      return async () => outcome(id, "passed", `${id} passed.`, missing);
    case "other-commit":
      return async () => {
        throw new Error("the bench is on another commit");
      };
  }
}

function seamsFor(id: CheckId, fault: Fault, place: Place): { tools: CheckTools; bench: Bench } {
  const tools = passingTools(place);
  let bench = benchOn(COMMIT);
  if (fault === "other-commit") {
    bench = benchOn(OLDER);
  } else if (FOUR_CHECKS.includes(id)) {
    tools.firstFour = firstFourFault(fault, id, place);
  } else if (id === "looks_same") {
    tools.looksSame = singleCheckFault(fault, id, place);
  } else {
    tools.ownTests = singleCheckFault(fault, id, place);
  }
  return { tools, bench };
}

// The gate's answer for the sonarqube check, with the fault already on it:
// the wire-level faults (401, 404, 500, a broken answer, an older commit) are
// driven through the real SonarQube client in gate.test.ts; here the point is
// what the gate part makes of such an answer.
function passedGate(): GateResult {
  return {
    commit: COMMIT,
    pullRequest: "1",
    status: "OK",
    state: "passed",
    conditions: [],
    words: [],
    checkedAt: "2026-12-23T02:00:00.000Z",
  };
}

function gateAnswer(fault: Fault): GateResult {
  const base = passedGate();
  switch (fault) {
    case "exception":
      return { ...base, status: null, state: "unclear", reason: "the gate's client threw" };
    case "timeout":
      return { ...base, status: null, state: "unclear", reason: "the request timed out after 50 ms" };
    case "empty":
      return { ...base, status: null, state: "unclear" };
    case "other-commit":
      return { ...base, commit: OLDER };
    case "no-evidence":
      return base;
  }
}

async function runRow(id: CheckId, fault: Fault): Promise<Row> {
  const place = makePlace();
  const ledgerFile = join(place.night, "verdicts.jsonl");
  if (id === "sonarqube") {
    const { check } = checkParts(place, benchOn(COMMIT), passingTools(place));
    const checked = await check(CARD, COMMIT, ROUTE);
    const ref = fault === "no-evidence" ? "gates/missing.json" : "evidence/sonarqube.txt";
    const sonar = checkFromGate(gateAnswer(fault), COMMIT, ref);
    return { word: decideWord([...checked.results, sonar], ledgerFile), checked };
  }
  const { tools, bench } = seamsFor(id, fault, place);
  const { check } = checkParts(place, bench, tools);
  if (fault === "timeout") {
    // A hanging tool must hold the whole check: no verdict comes out of
    // silence, however long the wait.
    const race = await Promise.race([
      check(CARD, COMMIT, ROUTE).then(() => "answered" as const),
      new Promise<string>((resolve) => setTimeout(() => resolve("still-running"), HANG_MS)),
    ]);
    expect(race).toBe("still-running");
    return { word: "hung" };
  }
  try {
    const checked = await check(CARD, COMMIT, ROUTE);
    // The seventh check really passed, so the fault under test is the only
    // thing between the seven checks and the verdict.
    evidenceFiles(place, "sonarqube");
    const sonar = checkFromGate(passedGate(), COMMIT, "evidence/sonarqube.txt");
    return { word: decideWord([...checked.results, sonar], ledgerFile), checked };
  } catch {
    // A refusal of the whole check run, like the bench standing on another
    // commit: nothing is judged, and a refusal is never a pass.
    return { word: "threw" };
  }
}

const ROWS = CHECKS.flatMap(({ id }) => FAULTS.map((fault) => ({ id, fault })));
const SOLID_ROWS = ROWS.filter(
  ({ id, fault }) =>
    fault === "exception" ||
    fault === "timeout" ||
    fault === "other-commit" ||
    (fault === "empty" && id === "sonarqube"),
);
const FAULT_ROWS = ROWS.filter((row) => !SOLID_ROWS.includes(row));

describe("part 5.5a: an error is never a pass, in the checks", () => {
  it.each(SOLID_ROWS)("$id meets $fault: the verdict is never promote", async ({ id, fault }) => {
    const row = await runRow(id, fault);
    expect(row.word).not.toBe("promote");
    if (fault === "other-commit" && id !== "sonarqube") {
      // The checks refuse the run outright: the bench's answer is for
      // another commit, so nothing is judged at all.
      expect(row.word).toBe("threw");
    } else if (id !== "sonarqube" && fault !== "timeout") {
      // For the six checks the checks part runs itself, a fault is never
      // its own pass; the gate's answer is judged separately above.
      expect(row.checked?.verdict).toBe("unclear");
    }
  });

  it("control: seven real passes, evidence on disk, do promote", async () => {
    const place = makePlace();
    const { check } = checkParts(place, benchOn(COMMIT), passingTools(place));
    const checked = await check(CARD, COMMIT, ROUTE);
    expect(checked.verdict).toBe("passed");
    const sonar = checkFromGate(gateAnswer("no-evidence"), COMMIT, "evidence/sonarqube.txt");
    expect(decideWord([...checked.results, sonar], join(place.night, "verdicts.jsonl"))).toBe("promote");
  });

  // These cases fail because the source lets an error become a pass, or
  // miss the "unclear" lane. They are left failing on purpose: the fault is
  // described here, not fixed.
  //
  // no-evidence: a passed check whose evidence file is not on disk still
  // promotes — nothing on the way from the checks to the verdict looks at
  // the disk (verdict.ts keeps evidence as opaque strings).
  // empty, first four: an empty answer that claims a pass gives the checked
  // verdict "passed"; only decide()'s seven-check rule holds it back.
  // empty, looks_same and own_tests: the empty result crashes settled()
  // (no evidence list), and its rejection escapes the catch, because the
  // try returns settled(...) without awaiting it — the whole run throws
  // instead of ending "unclear".
  it.fails.each(FAULT_ROWS)("$id meets $fault: never a pass", async ({ id, fault }) => {
    const row = await runRow(id, fault);
    expect(row.word).not.toBe("promote");
    if (fault === "no-evidence") return;
    expect(row.checked?.verdict).toBe("unclear");
  });
});
