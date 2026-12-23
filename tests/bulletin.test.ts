// The spoken bulletin: only what the report says, in the right order, within
// a minute.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { computeReport } from "../src/report/build.ts";
import { bulletin, bulletinText } from "../src/report/bulletin.ts";
import type { JobReport, Report } from "../src/report/types.ts";
import { makeNightSmall } from "./fixtures/night-small.ts";

let dir: string;
let report: Report;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "noctule-bulletin-"));
  report = computeReport(await makeNightSmall(dir));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const words = (text: string): number => text.split(/\s+/).filter((word) => word !== "").length;
const nothing = { value: null, from: [] };

describe("the spoken bulletin", () => {
  it("says who needs you first, then what opened up, one thing to hear, what was refused", () => {
    const parts = bulletin(report).map((line) => line.part);
    expect([...new Set(parts)]).toEqual(["needs you", "opened up", "heard", "refused", "read more"]);
    const text = bulletinText(report);
    expect(text).toContain("One job needs you.");
    expect(text).toContain("Three jobs that could not be finished without a mouse now work by keyboard.");
    expect(text).toContain("And one job more.");
    expect(text).toContain("This morning it says: Edit budgeted amount for Gift, 75.00, button.");
    expect(text).toContain("One job was refused and not merged.");
  });

  it("a night without results says so plainly, and leaves out what was not measured", () => {
    expect(bulletinText({ ...report, jobs: [] })).toBe(
      "Good morning. This is the night report.\nNothing needs you this morning.\nNo job was opened up tonight.\nThe whole night, with every proof, is in the report.\n",
    );
    const mute = report.jobs.map(
      (job): JobReport => ({
        ...job,
        goal: nothing,
        question: nothing,
        heard: { before: nothing, after: nothing, control: nothing },
      }),
    );
    const text = bulletinText({ ...report, jobs: mute });
    expect(text).not.toContain("screen reader");
    expect(text).not.toMatch(/null|undefined|not measured/);
  });

  it("stays within a minute, and always ends with where to read more", () => {
    const long = report.jobs.map(
      (job): JobReport => ({
        ...job,
        goal: { value: `${"Open the very long list of names ".repeat(9)}\nhttps://example.test/x`, from: [] },
      }),
    );
    const text = bulletinText({ ...report, jobs: [...long, ...long, ...long, ...long, ...long] });
    expect(words(text)).toBeLessThanOrEqual(160);
    expect(text).not.toContain("https:");
    expect(text).toContain("15 jobs");
    expect(text.trimEnd().endsWith("is in the report.")).toBe(true);
  });
});
