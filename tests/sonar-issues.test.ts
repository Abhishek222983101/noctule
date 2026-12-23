// Dead ends in SonarQube's generic issue format: the open ones only, each at a
// place that is known, never one that is made up.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildReport, computeReport } from "../src/report/build.ts";
import { deadEndsForSonar, placeOfPatch } from "../src/report/sonar.ts";
import {
  EXPORT_CAUSE,
  FINE,
  makeNightSmall,
  NEEDS_PERSON,
  OPENED,
  REFUSED,
  TABLE_CAUSE,
} from "./fixtures/night-small.ts";

let dir: string;
let night: string;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "noctule-sonar-issues-"));
  night = await makeNightSmall(dir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const PATCH =
  "diff --git a/src/a.tsx b/src/a.tsx\n--- a/src/a.tsx\n+++ b/src/a.tsx\n@@ -12,3 +12,4 @@ list\n x\n";

function cause(job: string, value: string): void {
  const file = join(night, "jobs", job, "card.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), cause: value }));
}
const ends = (all = false) => deadEndsForSonar({ night, report: computeReport(night), all });

describe("dead ends for SonarQube", () => {
  it("gives the refused one, and says why each other one is left out", () => {
    const { document, leftOut } = ends();
    expect(document.rules).toHaveLength(1);
    expect(document.issues).toEqual([
      {
        ruleId: "dead-end",
        effortMinutes: 30,
        primaryLocation: {
          message: "A keyboard can't finish: Export the transactions as CSV.",
          filePath: EXPORT_CAUSE,
        },
      },
    ]);
    expect(leftOut).toHaveLength(OPENED.length + 2);
    expect(leftOut.join("\n")).toContain(`${NEEDS_PERSON}: the file of its control is not known`);
    expect(leftOut.join("\n")).toContain(`${FINE}: a keyboard could finish it`);
  });

  it("for a scan of the code as it was, the opened ones are in it too", () => {
    const files = ends(true).document.issues.map((one) => one.primaryLocation.filePath);
    expect(files).toEqual([TABLE_CAUSE, TABLE_CAUSE, TABLE_CAUSE, EXPORT_CAUSE]);
  });

  it("takes the line from the card, or the place from the last fix that was tried", () => {
    cause(REFUSED, "src/export.tsx:41");
    const folder = join(night, "jobs", NEEDS_PERSON, "try-1");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "diff.patch"), PATCH);
    const places = ends().document.issues.map((one) => one.primaryLocation);
    expect(places).toMatchObject([
      { filePath: "src/export.tsx", textRange: { startLine: 41 } },
      { filePath: "src/a.tsx", textRange: { startLine: 12 } },
    ]);
  });

  it.each(["/etc/passwd", "../other/file.ts", "C:\\file.ts"])("never names %s", (path) => {
    cause(REFUSED, path);
    expect(ends().document.issues).toEqual([]);
  });

  it("a patch that only adds a file has no place before it", () => {
    expect(placeOfPatch("--- /dev/null\n+++ b/new.ts\n@@ -0,0 +1 @@\n+x\n")).toBeNull();
    expect(placeOfPatch("--- a/a.ts\n+++ b/a.ts\n@@ -0,0 +1 @@\n+x\n")).toEqual({ filePath: "a.ts" });
    expect(placeOfPatch("")).toBeNull();
  });

  it("the report writes the file beside itself", () => {
    buildReport({ night });
    const written = JSON.parse(readFileSync(join(night, "dead-ends.sonar.json"), "utf8")) as unknown;
    expect(written).toEqual(ends().document);
  });
});
