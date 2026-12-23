// Part 8.1: the morning report is built from the night folder and nothing
// else. Every number carries its log lines, a missing file stays "not
// measured", and nothing private is ever written. Fixture: night-small.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildReport } from "../src/report/build.ts";
import { reportMarkdown } from "../src/report/markdown.ts";
import { findPrivate } from "../src/report/private.ts";
import type { Report } from "../src/report/types.ts";
import {
  APP,
  FINE,
  FIRST_OPENED,
  makeNightSmall,
  NEEDS_PERSON,
  NIGHT_ID,
  OPENED,
  PR_URL,
  QUESTION,
  REFUSAL,
  REFUSED,
  TABLE_CAUSE,
} from "./fixtures/night-small.ts";

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "noctule-report-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function built(): Report {
  return buildReport({ night: makeNightSmall(dir) });
}

describe("buildReport", () => {
  it("counts the outcomes the night left behind", () => {
    const report = built();
    const outcomes = report.jobs.map((job) => [job.job, job.outcome.value]);
    expect(report.night).toBe(NIGHT_ID);
    expect(report.app).toBe(APP);
    // The order of the log: the first half, the cut, then the resumed night.
    expect(outcomes).toEqual([
      [FIRST_OPENED, "opened_up"],
      [FINE, "fine_already"],
      [REFUSED, "refused"],
      [NEEDS_PERSON, "needs_a_person"],
      ["merge-two-payees", "opened_up"],
      ["add-category-row", "opened_up"],
    ]);
    const opened = report.jobs.find((job) => job.job === FIRST_OPENED);
    expect(opened?.outcome.from.length).toBeGreaterThan(0);
  });

  it("measures the times, including the wait and the power cut", () => {
    const report = built();
    expect(report.times.start.value).toBe("2026-12-23T21:01:00.000Z");
    expect(report.times.working.value).not.toBeNull();
    expect(report.times.waiting.value).not.toBeNull();
    expect(report.times.cutOff.value).toBe(14 * 60_000);
    const working = report.times.working.value ?? 0;
    const waiting = report.times.waiting.value ?? 0;
    const cut = report.times.cutOff.value ?? 0;
    const total = Date.parse(report.times.end.value ?? "") - Date.parse(report.times.start.value ?? "");
    expect(working + waiting + cut).toBe(total);
    expect(report.times.waiting.from.length).toBeGreaterThanOrEqual(2);
  });

  it("carries the facts of one job: goal, heard, pictures, checks, pr, gate", () => {
    const report = built();
    const job = report.jobs.find((one) => one.job === FIRST_OPENED);
    if (job === undefined) throw new Error("the opened-up job is missing");
    expect(job.goal.value).toBe("Change the budgeted amount for Gift to 100");
    expect(job.heard.before.value).toBe("Gift, 75.00 … View notes, button … an unnamed button");
    expect(job.heard.after.value).toBe("Gift, 75.00 … Edit budgeted amount for Gift, 75.00, button");
    expect(job.heard.control.value).toBe("Edit budgeted amount for Gift, 75.00, button");
    expect(job.heard.before.from.length).toBe(1);
    expect(job.pictures.before).toEqual([`jobs/${FIRST_OPENED}/before/eye.png`]);
    expect(job.pictures.after).toEqual([`jobs/${FIRST_OPENED}/after/eye.png`]);
    expect(job.checks.saved.sentence.value).toBe("100.00 is still there after a reload.");
    expect(job.checks.saved.state.value).toBe("passed");
    expect(job.tries.value).toBe(1);
    expect(job.pullRequest?.url.value).toBe(PR_URL);
    expect(job.pullRequest?.merged.value).toBe(true);
    expect(job.sonar?.status.value).toBe("OK");
    expect(job.sonar?.conditions.value).toEqual([
      { metric: "new_duplicated_lines_density", status: "OK", actual: "1.2", limit: "3" },
    ]);
  });

  it("groups the causes biggest first, with their controls and jobs", () => {
    const report = built();
    expect(report.causes).toEqual([
      {
        cause: TABLE_CAUSE,
        controls: expect.arrayContaining([`row(Gift) > ${FIRST_OPENED}`]),
        jobs: OPENED,
      },
      {
        cause: "packages/desktop-client/src/components/export.tsx",
        controls: ["row(Export) > button"],
        jobs: [REFUSED],
      },
    ]);
  });

  it("tells who saw what, what was refused, and what needs a person", () => {
    const report = built();
    // In log order: the resumed night named the refused job first.
    expect(report.whoSaw.both).toEqual([FIRST_OPENED, REFUSED, "merge-two-payees", "add-category-row"]);
    expect(report.whoSaw.onlyEar).toEqual([NEEDS_PERSON]);
    expect(report.whoSaw.onlySonar).toEqual([]);
    const refused = report.jobs.find((one) => one.job === REFUSED);
    expect(refused?.saidNo.value).toBe(REFUSAL);
    expect(refused?.sendBacks).toHaveLength(1);
    expect(refused?.sendBacks[0]?.reason.value).toBe(REFUSAL);
    const person = report.jobs.find((one) => one.job === NEEDS_PERSON);
    // The sentence's final period is punctuation, not part of the fact.
    expect(person?.question.value).toBe(QUESTION.replace(/\.$/, ""));
  });

  it("adds up the cost and the model requests of every try", () => {
    const report = built();
    expect(report.cost.value).toBeCloseTo(4.09, 6);
    expect(report.requests.value).toBe(25);
  });

  it("holds the maps, the last hash, and a never-empty not-checked list", () => {
    const report = built();
    expect(report.map.before).toEqual(["map/budget-before.json"]);
    expect(report.map.after).toEqual(["map/budget-after.json"]);
    expect(report.lastHash.value).toMatch(/^[0-9a-f]{64}$/);
    expect(report.lastHash.from.length).toBe(1);
    expect(report.notChecked.length).toBeGreaterThan(0);
    expect(report.notChecked.some((sentence) => sentence.includes("No disabled person"))).toBe(true);
  });

  it("writes report.json and REPORT.md with the same facts", () => {
    const night = makeNightSmall(dir);
    const report = buildReport({ night });
    const onDisk = JSON.parse(readFileSync(join(night, "report.json"), "utf8")) as Report;
    expect(onDisk.lastHash).toEqual(report.lastHash);
    const markdown = readFileSync(join(night, "REPORT.md"), "utf8");
    expect(markdown).toContain(`jobs opened up`);
    expect(markdown).toContain(REFUSAL);
    expect(markdown).toContain("noctule verify");
  });

  it("says not measured when a file is missing, never 0 and never a guess", () => {
    const night = makeNightSmall(dir);
    rmSync(join(night, "jobs", FINE, "card.json"));
    const report = buildReport({ night });
    const fine = report.jobs.find((one) => one.job === FINE);
    expect(fine?.goal).toEqual({ value: null, from: [] });
    expect(fine?.outcome.value).toBe("fine_already");
  });

  it("refuses to write anything private, in the report or the folder", () => {
    const night = makeNightSmall(dir);
    const card = join(night, "jobs", FINE, "card.json");
    writeFileSync(card, JSON.stringify({ goal: "Look at ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ12345678" }));
    expect(() => buildReport({ night })).toThrow(/private/);
    expect(existsSync(join(night, "report.json"))).toBe(false);
  });
});

describe("findPrivate", () => {
  it("names a home path, a token and an email address", () => {
    expect(findPrivate("see /home/arch-nitro/notes.txt")).toHaveLength(1);
    expect(findPrivate("token ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ123456")).toHaveLength(1);
    expect(findPrivate("write to noctule@example.com")).toHaveLength(1);
  });

  it("lets the night folder's own facts through", () => {
    expect(findPrivate("hash b71e9f2c0000000000000000000000000000000000000000000000000000ab12")).toEqual([]);
    expect(findPrivate("jobs/budget-set-amount/before/ear.jsonl")).toEqual([]);
    expect(findPrivate("https://github.com/actualbudget/actual/pull/123")).toEqual([]);
  });
});

// A report whose facts the night left out, so the markdown has to say "not
// measured" for every one of them instead of printing a 0 or a guess.
const none = <T>(): { value: T | null; from: number[] } => ({ value: null, from: [] });

const sparseJob = (job: string): Report["jobs"][number] => ({
  job,
  outcome: none(),
  goal: none(),
  heard: { before: none(), after: none(), control: none() },
  pictures: { before: [], after: [] },
  checks: {
    heard: { state: none(), sentence: none() },
  } as Report["jobs"][number]["checks"],
  tries: none(),
  sendBacks: [],
  pullRequest: { url: none(), number: none(), merged: none() },
  sonar: null,
  saidNo: none(),
  question: none(),
  reason: none(),
});

describe("reportMarkdown", () => {
  it("says not measured for everything the night left out", () => {
    const report: Report = {
      night: "2026-12-24-demo",
      app: "demo",
      builtAt: "2026-12-24T08:00:00.000Z",
      times: {
        start: { value: "not a date", from: [] },
        end: none(),
        working: { value: 5_400_000, from: [] },
        waiting: { value: 240_000, from: [] },
        cutOff: none(),
      },
      jobs: [
        sparseJob("sort-out-the-list"),
        {
          ...sparseJob("clean-one-issue"),
          outcome: { value: "cleaned", from: [3] },
          goal: { value: "Fix the duplicated block", from: [] },
          pullRequest: {
            url: { value: "https://github.com/example/project/pull/9", from: [2] },
            number: { value: 9, from: [2] },
            merged: { value: true, from: [2] },
          },
          sonar: { commit: none(), status: { value: "OK", from: [] }, conditions: none() },
        },
        {
          ...sparseJob("ask-the-person"),
          outcome: { value: "refused", from: [4] },
        },
        {
          ...sparseJob("fine-one"),
          outcome: { value: "fine_already", from: [5] },
        },
        {
          ...sparseJob("gate-unsaid"),
          outcome: { value: "opened_up", from: [6] },
          sonar: { commit: none(), status: none(), conditions: none() },
        },
      ],
      causes: [],
      whoSaw: { onlySonar: [], onlyEar: [], both: [] },
      map: { before: [], after: [] },
      cost: none(),
      requests: none(),
      notChecked: ["No disabled person has tested the results yet."],
      lastHash: none(),
    };
    const text = reportMarkdown(report);
    expect(text).toContain("not measured");
    expect(text).toContain("(none this night)");
    expect(text).toContain("Cut off: no");
    expect(text).toContain("1 h 30 min");
    expect(text).toContain("clean-one-issue");
    expect(text).not.toContain("undefined");
    expect(text).not.toContain("NaN");
  });
});

describe("buildReport refuses what does not fit", () => {
  it("refuses a folder file that does not fit, and a missing log", () => {
    const night = makeNightSmall(dir);
    const checks = join(night, "jobs", FIRST_OPENED, "try-1", "checks.json");
    writeFileSync(checks, JSON.stringify({ results: [{ check: "heard" }] }));
    expect(() => buildReport({ night })).toThrow(/misses its check/);
    writeFileSync(checks, JSON.stringify({ results: [{ check: "heard", state: "nope", sentence: "x" }] }));
    expect(() => buildReport({ night })).toThrow(/not a check state/);
    writeFileSync(checks, JSON.stringify({ results: [null] }));
    expect(() => buildReport({ night })).toThrow(/is not an object/);
    writeFileSync(checks, JSON.stringify({ results: [] }));
    const gate = join(night, "jobs", FIRST_OPENED, "try-1", "gate.json");
    writeFileSync(gate, JSON.stringify({ conditions: [] }));
    expect(() => buildReport({ night })).toThrow(/misses its status/);
    writeFileSync(gate, JSON.stringify({ status: "OK", conditions: [{ metric: "x" }] }));
    expect(() => buildReport({ night })).toThrow(/misses its metric/);
    const ear = join(night, "jobs", FIRST_OPENED, "before", "ear.jsonl");
    writeFileSync(ear, '{"i":1}\n');
    expect(() => buildReport({ night })).toThrow(/does not fit an ear recording/);
    writeFileSync(ear, "{oops}\n");
    expect(() => buildReport({ night })).toThrow(/a line is not valid JSON/);
    writeFileSync(ear, '{"i":1,"key":"Tab","said":"x","ms":1,"driver":"orca"}\n');
    // A condition without actual or limit is carried as it came: empty.
    writeFileSync(gate, JSON.stringify({ status: "OK", conditions: [{ metric: "m", status: "OK" }] }));
    const report = buildReport({ night });
    const opened = report.jobs.find((one) => one.job === FIRST_OPENED);
    expect(opened?.sonar?.conditions.value).toEqual([{ metric: "m", status: "OK", actual: "", limit: "" }]);
    writeFileSync(join(night, "night.jsonl"), "not json\n");
    expect(() => buildReport({ night })).toThrow(/not valid JSON/);
    rmSync(join(night, "night.jsonl"));
    expect(() => buildReport({ night })).toThrow(/night\.jsonl is missing/);
  });
});
