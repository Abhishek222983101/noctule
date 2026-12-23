// Part 8.1: what `noctule verify` recounts. The chain of the log and of the
// verdicts, every number of report.json counted again, the lookups on GitHub
// and SonarQube when they are given, and the private scan. Fixture:
// night-small.

import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildReport } from "../src/report/build.ts";
import type { Report } from "../src/report/types.ts";
import { type Answer, type PullRequestReader, verifyNight } from "../src/report/verify.ts";
import { COMMIT, FINE, makeNightSmall, PR_NUMBER, REFUSED } from "./fixtures/night-small.ts";

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`test setup lost ${what}`);
  return value;
}

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "noctule-verify-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function small(): Promise<string> {
  return makeNightSmall(dir);
}

// The fixture night with its report.json built, so the recount has a file.
async function built(): Promise<string> {
  const night = await small();
  buildReport({ night });
  return night;
}

// The night says #123 is merged at the commit the gate judged.
const githubOk: PullRequestReader = {
  state: async (number: number) => (number === PR_NUMBER ? { merged: true, head: COMMIT } : null),
};
const sonarOk = {
  gateFor: async () => ({ state: "passed" as const }),
};

function answerFor(answers: Answer[], part: string): Answer {
  const hit = answers.find((one) => one.what.includes(part) || one.sentence.includes(part));
  if (hit === undefined) {
    throw new Error(`no answer for ${part}; got ${answers.map((one) => one.what).join(", ")}`);
  }
  return hit;
}

function rawLines(file: string): string[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((raw) => raw !== "");
}

describe("verifyNight", () => {
  it("answers ok for a healthy night, outside lookups included", async () => {
    const answers = await verifyNight({ night: await built(), github: githubOk, sonar: sonarOk });
    expect(answers.every((one) => one.ok)).toBe(true);
    expect(answerFor(answers, "the log chain").sentence).toContain("log lines verified");
    expect(answerFor(answers, "the verdicts chain").sentence).toContain("verdict lines verified");
    expect(answerFor(answers, "the recount").sentence).toContain("counted again");
    expect(answerFor(answers, "nothing private").ok).toBe(true);
    expect(answerFor(answers, "on GitHub").sentence).toContain("merged at");
    expect(answerFor(answers, "SonarQube gate").sentence).toContain("gate passed");
  });

  it("says not checked for a lookup nobody gave, never ok", async () => {
    const answers = await verifyNight({ night: await built() });
    expect(answerFor(answers, "on GitHub").sentence).toBe("not checked: no GitHub was given");
    expect(answerFor(answers, "SonarQube gate").sentence).toBe("not checked: no SonarQube was given");
    expect(answerFor(answers, "on GitHub").ok).toBe(false);
  });

  it("catches one changed number of report.json", async () => {
    const night = await built();
    const file = join(night, "report.json");
    const report = JSON.parse(readFileSync(file, "utf8")) as { cost: { value: number } };
    report.cost.value += 1;
    writeFileSync(file, JSON.stringify(report, null, 2));
    const answers = await verifyNight({ night });
    expect(answerFor(answers, "cost").ok).toBe(false);
    expect(answerFor(answers, "cost").sentence).toContain("does not match the night folder");
  });

  it("catches one changed log line through the chain", async () => {
    const night = await built();
    const file = join(night, "night.jsonl");
    const raw = rawLines(file);
    // A job.started sentence: no fact of the report comes from it, so only
    // the chain can catch the edit.
    const edited = raw.map((line) => {
      const parsed = JSON.parse(line) as { did: string; say: string; hash: string };
      if (parsed.did !== "job.started" || parsed.say.includes("footer")) return line;
      parsed.say = "Night: the job began with a different sentence.";
      return JSON.stringify(parsed);
    });
    writeFileSync(file, `${edited.join("\n")}\n`);
    const answers = await verifyNight({ night });
    const chain = answerFor(answers, "the log chain");
    expect(chain.ok).toBe(false);
    expect(chain.sentence).toContain("edited");
    // The job.started sentence is not a fact of the report, so the recount still holds.
    expect(answerFor(answers, "the recount").ok).toBe(true);
  });

  it("says not checked when a file is missing", async () => {
    const night = await small();
    const answers = await verifyNight({ night });
    expect(answerFor(answers, "the recount").sentence).toBe("not checked: report.json is missing");
    expect(answerFor(answers, "the recount").ok).toBe(false);
    rmSync(join(night, "verdicts.jsonl"));
    const again = await verifyNight({ night });
    expect(answerFor(again, "the verdicts chain").sentence).toContain("not checked");
  });

  it("catches a fact that names a log line the log does not hold", async () => {
    const night = await built();
    const file = join(night, "report.json");
    const report = JSON.parse(readFileSync(file, "utf8")) as {
      lastHash: { from: number[] };
    };
    report.lastHash.from = [999];
    writeFileSync(file, JSON.stringify(report, null, 2));
    const answers = await verifyNight({ night });
    expect(answerFor(answers, "999").ok).toBe(false);
    expect(answerFor(answers, "999").sentence).toContain("the log has");
  });

  it("finds private text in the night folder", async () => {
    const night = await small();
    writeFileSync(
      join(night, "jobs", FINE, "card.json"),
      JSON.stringify({ goal: "call squ_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }),
    );
    const answers = await verifyNight({ night });
    const found = answerFor(answers, "nothing private");
    expect(found.ok).toBe(false);
    expect(found.sentence).toContain("card.json");
  });

  it("takes no verdicts for an answer only when the log says nothing was judged", async () => {
    const night = await small();
    rmSync(join(night, "verdicts.jsonl"));
    const log = join(night, "night.jsonl");
    const quiet = rawLines(log).filter((raw) => !/verdict|decide/.test(raw));
    writeFileSync(log, `${quiet.join("\n")}\n`);
    const answer = answerFor(await verifyNight({ night }), "the verdicts chain");
    expect(answer.ok).toBe(true);
    expect(answer.sentence).toContain("no repair came as far as a verdict");
  });

  it("lets one named path stand, says so, and still finds everything else", async () => {
    const night = await built();
    const at = "/home/someone/app/cache";
    const note = join(night, "note.json");
    const allow = (sha256: string): void =>
      writeFileSync(
        join(night, "allowed-paths.json"),
        JSON.stringify([{ file: "note.json", sha256, why: "the lines are chained" }]),
      );
    writeFileSync(note, JSON.stringify({ at }));
    allow(createHash("sha256").update(at).digest("hex"));
    const good = answerFor(await verifyNight({ night }), "nothing private");
    expect(good.ok).toBe(true);
    expect(good.sentence).toContain("note.json that the owner let stand");
    writeFileSync(note, JSON.stringify({ at, other: "/home/someone/else" }));
    expect(answerFor(await verifyNight({ night }), "nothing private").ok).toBe(false);
    writeFileSync(note, JSON.stringify({ at, call: "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ12345678" }));
    expect(answerFor(await verifyNight({ night }), "nothing private").ok).toBe(false);
    allow("not a fingerprint");
    expect(answerFor(await verifyNight({ night }), "nothing private").sentence).toContain("not checked");
  });

  it("refuses a pull request that is not merged at the commit the gate judged", async () => {
    const wrongHead: PullRequestReader = {
      state: async () => ({ merged: true, head: `${COMMIT.slice(0, 39)}0` }),
    };
    const answers = await verifyNight({ night: await built(), github: wrongHead, sonar: sonarOk });
    expect(answerFor(answers, "on GitHub").ok).toBe(false);
    expect(answerFor(answers, "on GitHub").sentence).toContain("not at the commit");
  });

  it("answers for a gate that refused, one that could not say, and a commit nobody measured", async () => {
    const night = await built();
    const file = join(night, "report.json");
    const report = JSON.parse(readFileSync(file, "utf8")) as Report;
    const pull = (job: string) =>
      must(
        must(
          report.jobs.find((one) => one.job === job),
          job,
        ).pullRequest,
        job,
      );
    must(pull("merge-two-payees"), "pr").number = { value: 2, from: [] };
    const third = pull("add-category-row");
    third.number = { value: 3, from: [] };
    third.merged = { value: true, from: [] };
    const openedJob = must(
      report.jobs.find((one) => one.job === "add-category-row"),
      "job",
    );
    openedJob.sonar = null; // the commit behind pull request #3 is not measured
    const refusedJob = must(
      report.jobs.find((one) => one.job === REFUSED),
      "job",
    );
    refusedJob.pullRequest = {
      url: { value: "https://github.com/actualbudget/actual/pull/5", from: [] },
      number: { value: 5, from: [] },
      merged: { value: true, from: [] },
    };
    // The refused job has a gate answer for its try, so the commit is known.
    refusedJob.sonar = {
      commit: { value: COMMIT, from: [] },
      status: { value: "OK", from: [] },
      conditions: { value: [], from: [] },
    };
    writeFileSync(file, JSON.stringify(report, null, 2));
    const github: PullRequestReader = {
      state: async (number) => {
        if (number === PR_NUMBER || number === 3) return { merged: true, head: "x" };
        if (number === 2) return { merged: false, head: "" };
        return null;
      },
    };
    const sonar = {
      gateFor: async (input: { pullRequest: number }) => {
        if (input.pullRequest === 2) {
          return { state: "refused" as const, reason: "17.1% of the new lines are duplicated" };
        }
        if (input.pullRequest === 5) return { state: "unclear" as const, reason: "still analysing" };
        return { state: "passed" as const };
      },
    };
    const answers = await verifyNight({ night, github, sonar });
    expect(answerFor(answers, "#2 on GitHub").sentence).toContain("is not merged");
    expect(answerFor(answers, "SonarQube gate for pull request #2").ok).toBe(false);
    expect(answerFor(answers, "SonarQube gate for pull request #2").sentence).toContain("refused");
    expect(answerFor(answers, "#3 on GitHub").sentence).toContain("not measured");
    expect(answerFor(answers, "SonarQube gate for pull request #3").sentence).toContain("not checked");
    expect(answerFor(answers, "#5 on GitHub").sentence).toContain("GitHub has no pull request #5");
    expect(answerFor(answers, "SonarQube gate for pull request #5").sentence).toContain(
      "not checked: still analysing",
    );
  });

  it("says not checked when the log or the report cannot be read", async () => {
    const night = await built();
    writeFileSync(join(night, "report.json"), "{oops");
    let answers = await verifyNight({ night });
    expect(answerFor(answers, "the recount").sentence).toContain("not valid JSON");
    rmSync(join(night, "night.jsonl"));
    answers = await verifyNight({ night });
    const chain = answerFor(answers, "the log chain");
    expect(chain.ok).toBe(false);
    expect(chain.sentence).toBe("not checked: night.jsonl is missing");
  });
});
