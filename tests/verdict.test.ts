import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CheckId } from "../src/canon.ts";
import { decide, type JudgedResult, verifyVerdicts, whoOf } from "../src/night/verdict.ts";

const NOW = "2026-12-23T21:11:07.412Z";
const now = (): string => NOW;

const SEVEN = ["heard", "saved", "variation", "red_without", "looks_same", "own_tests", "sonarqube"] as const;

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "noctule-verdict-"));
  // Every pass names its proof file under the night folder; the folder gets
  // the real files, so a healthy verdict stays a pass.
  for (const check of SEVEN) {
    const file = join(dir, "jobs", "budget-set-gift", "shots", `${check}.txt`);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, "proof\n");
  }
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const ledgerFile = (): string => join(dir, "verdicts.jsonl");

function result(check: CheckId, over: Partial<JudgedResult> = {}): JudgedResult {
  return {
    check,
    state: "passed",
    sentence: `${check} ran and held`,
    evidence: [`jobs/budget-set-gift/shots/${check}.txt`],
    ms: 12,
    ...over,
  };
}

function seven(over: Partial<JudgedResult> = {}): JudgedResult[] {
  return SEVEN.map((check) => result(check, over));
}

function decideSeven(over: Partial<JudgedResult> = {}) {
  return decide({
    job: "budget-set-gift",
    commit: "c0ffee1",
    results: seven(over),
    root: dir,
    ledgerFile: ledgerFile(),
    now,
  });
}

function rawLines(file: string): string[] {
  const raw = readFileSync(file, "utf8").split("\n");
  if (raw[raw.length - 1] === "") raw.pop();
  return raw;
}

describe("the verdict on one commit", () => {
  it("promotes when all seven checks ran and passed", () => {
    const verdict = decideSeven();
    expect(verdict.word).toBe("promote");
    expect(verdict.sentence).toBe("all seven checks passed on commit c0ffee1.");
    expect(verdict.entry).toBe(1);
    expect(verdict.reasons).toEqual([]);
    expect(existsSync(ledgerFile())).toBe(true);
  });

  it("rejects when the gate refused this commit", () => {
    const verdict = decide({
      ...sevenArgs(),
      results: seven().map((one) =>
        one.check === "sonarqube" ? { ...one, state: "failed", sentence: "Two copies of one block." } : one,
      ),
    });
    expect(verdict.word).toBe("reject");
    // Tirion gets this sentence: it names what to change, not the policy.
    expect(verdict.sentence).toBe("Two copies of one block.");
    expect(verdict.reasons).toContain("failed_receipt");
  });

  it("needs a human when one of the seven never ran", () => {
    const withoutVariation = seven().filter((one) => one.check !== "variation");
    const verdict = decide({ ...sevenArgs(), results: withoutVariation });
    expect(verdict.word).toBe("needs_human");
    expect(verdict.reasons).toContain("missing_check");
    expect(verdict.sentence).toBe("checks that did not run: variation");
  });

  it("rejects a pass graded by the maker of the fix", () => {
    const gradedByHands = seven().map((one) => ({ ...one, who: "hands" }));
    const verdict = decide({ ...sevenArgs(), results: gradedByHands });
    expect(verdict.word).toBe("reject");
    expect(verdict.reasons).toContain("self_authored_grader");
  });

  it("never passes an unclear check", () => {
    const unclearEar = seven().map((one) =>
      one.check === "heard"
        ? { ...one, state: "unclear" as const, sentence: "the check could not run" }
        : one,
    );
    const verdict = decide({ ...sevenArgs(), results: unclearEar });
    expect(verdict.word).toBe("needs_human");
    expect(verdict.reasons).toContain("oracle_insufficient");
  });

  it("never passes a check whose proof file is not on the disk", () => {
    const gone = seven().map((one) =>
      one.check === "saved" ? { ...one, evidence: ["jobs/budget-set-gift/shots/gone.txt"] } : one,
    );
    const verdict = decide({ ...sevenArgs(), results: gone });
    expect(verdict.word).toBe("needs_human");
    expect(rawLines(ledgerFile()).join("\n")).toContain(
      "saved: its proof jobs/budget-set-gift/shots/gone.txt is not there",
    );
  });

  it("never passes a check that answers a pass with no proof at all", () => {
    const none = seven().map((one) => (one.check === "heard" ? { ...one, evidence: [] } : one));
    expect(decide({ ...sevenArgs(), results: none }).word).toBe("needs_human");
  });

  it("an empty proof file is no proof", () => {
    writeFileSync(join(dir, "jobs", "budget-set-gift", "shots", "heard.txt"), "");
    const empty = seven().map((one) =>
      one.check === "heard" ? { ...one, evidence: ["jobs/budget-set-gift/shots/heard.txt"] } : one,
    );
    expect(decide({ ...sevenArgs(), results: empty }).word).toBe("needs_human");
  });

  it("still rejects when one check failed and another is unclear", () => {
    const mixed = seven().map((one) => {
      if (one.check === "sonarqube") return { ...one, state: "failed" as const };
      if (one.check === "heard") return { ...one, state: "unclear" as const };
      return one;
    });
    const verdict = decide({ ...sevenArgs(), results: mixed });
    expect(verdict.word).toBe("reject");
  });
});

function sevenArgs() {
  return { job: "budget-set-gift", commit: "c0ffee1", root: dir, ledgerFile: ledgerFile(), now };
}

describe("decide refuses bad input", () => {
  it("refuses a check that ran twice", () => {
    expect(() => decide({ ...sevenArgs(), results: [...seven(), result("heard")] })).toThrow(/twice/);
  });

  it("refuses a check the canon does not know", () => {
    const stranger = result("no_such_check" as unknown as CheckId);
    expect(() => decide({ ...sevenArgs(), results: [...seven(), stranger] })).toThrow(/canon/);
  });

  it("takes the verifier from the canon's who, or from the result", () => {
    expect(whoOf("heard")).toBe("ear");
    expect(whoOf("sonarqube")).toBe("gate");
    expect(whoOf("heard", "referee")).toBe("referee");
    expect(() => whoOf("no_such_check" as unknown as CheckId)).toThrow(/canon/);
  });

  it("refuses a result that belongs to another commit", () => {
    const foreign = seven().map((one) => (one.check === "saved" ? { ...one, commit: "deadbeef" } : one));
    expect(() => decide({ ...sevenArgs(), results: foreign })).toThrow(/deadbeef/);
  });
});

describe("the verdict ledger", () => {
  it("answers the same twice without a second entry", () => {
    const first = decideSeven();
    const second = decideSeven();
    expect(second).toEqual(first);
    expect(second.entry).toBe(1);
    expect(rawLines(ledgerFile())).toHaveLength(1);
  });

  it("gives the next line to the next commit", () => {
    decideSeven();
    const next = decide({
      job: "budget-set-gift",
      commit: "c0ffee2",
      results: seven(),
      root: dir,
      ledgerFile: ledgerFile(),
      now,
    });
    expect(next.word).toBe("promote");
    expect(next.entry).toBe(2);
    expect(rawLines(ledgerFile())).toHaveLength(2);
  });

  it("leaves no absolute path in the file", () => {
    decideSeven();
    const text = readFileSync(ledgerFile(), "utf8");
    expect(text.includes(dir)).toBe(false);
    expect(text.includes(tmpdir())).toBe(false);
  });

  it("verifies an untouched ledger and names the first edited line", () => {
    decideSeven();
    const good = verifyVerdicts(ledgerFile());
    expect(good.ok).toBe(true);
    expect(good.checkedEntries).toBe(1);
    const raw = rawLines(ledgerFile());
    const line = JSON.parse(raw[0] ?? "{}") as { decision: { reason: string } };
    line.decision.reason = "all good, trust me";
    raw[0] = JSON.stringify(line);
    writeFileSync(ledgerFile(), `${raw.join("\n")}\n`);
    const edited = verifyVerdicts(ledgerFile());
    expect(edited.ok).toBe(false);
    expect(edited.sentence).toContain("line 1");
  });

  it("calls a missing ledger a failure, never a pass", () => {
    const missing = verifyVerdicts(join(dir, "gone.jsonl"));
    expect(missing.ok).toBe(false);
  });
});
