import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  branchName,
  CHECKS,
  CREW,
  isJobId,
  JOB_STATES,
  LIMITS,
  nightId,
  OUTCOMES,
  type Outcome,
  outcomeName,
  STATES,
  sessionName,
  stepKey,
  WATCHES,
} from "../src/canon.ts";
import { backticked, cleanCell, parseTables, splitSections, type Table } from "./helpers/markdown.ts";

const canonText = readFileSync(fileURLToPath(new URL("../docs/_shared/CANON.md", import.meta.url)), "utf8");

// Every comparison reads the document and the code and returns the rows that
// disagree, so the tests can also prove the comparison fails on a changed copy.

function canonDifferences(text: string): string[] {
  return [
    ...watchDifferences(text),
    ...crewDifferences(text),
    ...outcomeDifferences(text),
    ...checkDifferences(text),
    ...stateDifferences(text),
    ...limitDifferences(text),
    ...nameDifferences(text),
  ];
}

function section(text: string, title: string): string {
  const body = splitSections(text).get(title);
  if (body === undefined) throw new Error(`CANON.md has no section "${title}"`);
  return body;
}

function firstTable(text: string, title: string): Table {
  const [table] = parseTables(section(text, title));
  if (table === undefined) throw new Error(`CANON.md section "${title}" has no table`);
  return table;
}

function watchDifferences(text: string): string[] {
  const line = section(text, "1. Words")
    .split("\n")
    .find((line) => line.startsWith("| **Watch**"));
  if (line === undefined) return ["watches: the doc has no Watch row"];
  const words = backticked(line);
  if (words.join(",") !== WATCHES.join(",")) {
    return [`watches: the doc lists ${words.join(", ")} and code lists ${WATCHES.join(", ")}`];
  }
  return [];
}

function crewDifferences(text: string): string[] {
  return rowDifferences(firstTable(text, "2. The crew"), CREW, "crew", 0, 1);
}

function outcomeDifferences(text: string): string[] {
  return rowDifferences(firstTable(text, "3. Outcomes of a job"), OUTCOMES, "outcomes", 0, 1);
}

function rowDifferences(
  table: Table,
  code: readonly { id: string; name: string }[],
  label: string,
  idColumn: number,
  nameColumn: number,
): string[] {
  const known = new Map(code.map((row) => [row.id, row]));
  const diffs: string[] = [];
  for (const row of table.rows) {
    const id = cleanCell(row[idColumn] ?? "");
    const name = cleanCell(row[nameColumn] ?? "");
    const match = known.get(id);
    if (match === undefined) {
      diffs.push(`${label}: doc row "${id}" is not in code`);
    } else if (match.name !== name) {
      diffs.push(`${label}: "${id}" is "${name}" in the doc and "${match.name}" in code`);
    }
    known.delete(id);
  }
  for (const [id] of known) diffs.push(`${label}: code has "${id}" but the doc has no row for it`);
  return diffs;
}

function checkDifferences(text: string): string[] {
  const table = firstTable(text, "4. The seven checks");
  const known = new Map<string, (typeof CHECKS)[number]>(CHECKS.map((check) => [check.id, check]));
  const diffs: string[] = [];
  for (const row of table.rows) {
    const id = cleanCell(row[1] ?? "");
    const question = cleanCell(row[2] ?? "");
    const who = cleanCell(row[3] ?? "");
    const match = known.get(id);
    if (match === undefined) {
      diffs.push(`checks: doc row "${id}" is not in code`);
    } else {
      if (match.question !== question) {
        diffs.push(`checks: "${id}" asks "${question}" in the doc and "${match.question}" in code`);
      }
      if (match.who !== who) {
        diffs.push(`checks: "${id}" is answered by "${who}" in the doc and "${match.who}" in code`);
      }
    }
    known.delete(id);
  }
  for (const [id] of known) diffs.push(`checks: code has "${id}" but the doc has no row for it`);
  const docOrder = table.rows.map((row) => cleanCell(row[1] ?? "")).join(",");
  const codeOrder = CHECKS.map((check) => check.id).join(",");
  if (docOrder !== codeOrder) {
    diffs.push(
      `checks: the doc orders ${docOrder.split(",").join(", ")}; code orders ${codeOrder.split(",").join(", ")}`,
    );
  }
  return diffs;
}

function stateDifferences(text: string): string[] {
  const body = section(text, "5. States of a job");
  const lines = body.split("\n");
  const diffs: string[] = [];
  const lineRow = lines.find((line) => line.includes("→"));
  if (lineRow === undefined) return ["states: the doc has no main line"];
  const mainLine = backticked(lineRow);
  if (mainLine.join(",") !== STATES.join(",")) {
    diffs.push(`states: the doc's main line is ${mainLine.join(" → ")}; code's is ${STATES.join(" → ")}`);
  }
  const exitRow = lines.find((line) => line.includes("Side exits"));
  if (exitRow === undefined) return [...diffs, "states: the doc lists no side exits"];
  const sideExits = backticked(exitRow);
  const codeExits = JOB_STATES.slice(STATES.length);
  if (sideExits.join(",") !== codeExits.join(",")) {
    diffs.push(
      `states: the doc's side exits are ${sideExits.join(", ")}; code's are ${codeExits.join(", ")}`,
    );
  }
  return diffs;
}

function limitDifferences(text: string): string[] {
  const table = firstTable(text, "6. Limits");
  const known = new Map(Object.entries(LIMITS));
  const diffs: string[] = [];
  for (const row of table.rows) {
    const names = cleanCell(row[0] ?? "")
      .split("/")
      .map((name) => name.trim());
    const values = limitValues(cleanCell(row[1] ?? ""));
    if (values.length !== names.length) {
      diffs.push(
        `limits: the row "${row[0] ?? ""}" names ${names.length} limits but ${values.length} values`,
      );
      continue;
    }
    for (const [i, name] of names.entries()) {
      const value = values[i] ?? Number.NaN;
      const match = known.get(name);
      if (match === undefined) {
        diffs.push(`limits: doc row "${name}" is not in code`);
      } else if (match !== value) {
        diffs.push(`limits: "${name}" is ${value} in the doc and ${match} in code`);
      }
      known.delete(name);
    }
  }
  for (const [name] of known) diffs.push(`limits: code has "${name}" but the doc has no row for it`);
  return diffs;
}

// "15 min per try" -> 900000; "2 GB" -> 2147483648; "5" -> 5.
function limitValues(cell: string): number[] {
  return cell.split("/").map((part) => {
    const match = part.match(/(\d+(?:\.\d+)?)\s*(min|GB)?/);
    if (match === null) throw new Error(`cannot parse limit value "${cell}"`);
    const amount = Number(match[1]);
    const unit = match[2];
    if (unit === "min") return amount * 60_000;
    if (unit === "GB") return amount * 1024 ** 3;
    return amount;
  });
}

const SAMPLE_NIGHT = "2026-12-23-actual";
const SAMPLE_JOB = "budget-set-amount";

function nameDifferences(text: string): string[] {
  const table = firstTable(text, "7. Names on disk and on GitHub");
  const diffs: string[] = [];
  for (const row of table.rows) {
    const thing = cleanCell(row[0] ?? "");
    const example = cleanCell(row[2] ?? "");
    if (example === "") continue;
    const expected = expectedName(thing, example);
    if (expected === null) {
      diffs.push(`names: no code builds the example of "${thing}"`);
    } else if (example !== expected) {
      diffs.push(`names: "${thing}" is "${example}" in the doc and "${expected}" in code`);
    }
  }
  return diffs;
}

function expectedName(thing: string, example: string): string | null {
  switch (thing) {
    case "Night id":
      return nightId(new Date(2026, 11, 23), "actual");
    case "Job id":
      return isJobId(example) ? example : `isJobId refuses "${example}"`;
    case "Branch":
      return branchName(SAMPLE_JOB);
    case "Tirion session":
      return sessionName(SAMPLE_NIGHT, SAMPLE_JOB, 1);
    case "Step key":
      return stepKey(SAMPLE_JOB, "fix", 1);
    default:
      return null;
  }
}

describe("canon: code matches CANON.md", () => {
  it("matches every table in both directions", () => {
    expect(canonDifferences(canonText)).toEqual([]);
  });

  it("reports exactly a changed limit row", () => {
    const changed = canonText.replace("`TRIES_MAX` | 3 |", "`TRIES_MAX` | 4 |");
    expect(changed).not.toBe(canonText);
    expect(canonDifferences(changed)).toEqual(['limits: "TRIES_MAX" is 4 in the doc and 3 in code']);
  });

  it("reports exactly a removed row", () => {
    const removed = canonText.replace(
      "| `desk` | **Night Desk** | Plain code | Open pull requests, write the report | Approve anything |\n",
      "",
    );
    expect(removed).not.toBe(canonText);
    expect(canonDifferences(removed)).toEqual(['crew: code has "desk" but the doc has no row for it']);
  });

  it("reports exactly an added row", () => {
    const added = canonText.replace(
      "every job through that file still works |\n",
      "every job through that file still works |\n| `hotfix` | **Hotfix** | Made up for the test |\n",
    );
    expect(added).not.toBe(canonText);
    expect(canonDifferences(added)).toEqual(['outcomes: doc row "hotfix" is not in code']);
  });
});

describe("canon code", () => {
  it("names an outcome by id and refuses unknown ids", () => {
    expect(outcomeName("opened_up")).toBe("Opened up");
    expect(outcomeName("cleaned")).toBe("Cleaned");
    expect(() => outcomeName("nope" as Outcome)).toThrow(/nope/);
  });

  it("builds a night id from the local date", () => {
    expect(nightId(new Date(2026, 11, 23), "actual")).toBe("2026-12-23-actual");
  });

  it("knows a job id from something else", () => {
    expect(isJobId("budget-set-amount")).toBe(true);
    expect(isJobId("budget-set")).toBe(false);
    expect(isJobId("Budget-Set-Amount")).toBe(false);
    expect(isJobId("budget--set-amount")).toBe(false);
    expect(isJobId("-budget-set-amount")).toBe(false);
    expect(isJobId("budget-set-amount-")).toBe(false);
  });

  it("builds the branch, session and step names of section 7", () => {
    expect(branchName(SAMPLE_JOB)).toBe("noctule/budget-set-amount");
    expect(sessionName(SAMPLE_NIGHT, SAMPLE_JOB, 1)).toBe("noctule.2026-12-23-actual.budget-set-amount.t1");
    expect(stepKey(SAMPLE_JOB, "fix", 2)).toBe("budget-set-amount/fix#2");
  });

  it("accepts every try up to TRIES_MAX and refuses outside it, a bad job id or a bad step", () => {
    expect(() => sessionName(SAMPLE_NIGHT, SAMPLE_JOB, LIMITS.TRIES_MAX)).not.toThrow();
    for (const bad of [0, LIMITS.TRIES_MAX + 1]) {
      expect(() => sessionName(SAMPLE_NIGHT, SAMPLE_JOB, bad)).toThrow(/try/);
      expect(() => stepKey(SAMPLE_JOB, "fix", bad)).toThrow(/try/);
    }
    for (const bad of ["Budget Set", "budget"]) {
      expect(() => branchName(bad)).toThrow(/job id/);
      expect(() => sessionName(SAMPLE_NIGHT, bad, 1)).toThrow(/job id/);
      expect(() => stepKey(bad, "fix", 1)).toThrow(/job id/);
    }
    expect(() => stepKey(SAMPLE_JOB, "re-run", 1)).not.toThrow();
    for (const bad of ["Fix", "fix_1", "fix step"]) {
      expect(() => stepKey(SAMPLE_JOB, bad, 1)).toThrow(/step/);
    }
  });
});

describe("markdown helpers", () => {
  it("splits sections and reads their tables", () => {
    const text = [
      "# T",
      "",
      "## A",
      "",
      "| x | y |",
      "|---|---|",
      "| 1 | 2 |",
      "",
      "## B",
      "no table",
      "",
    ].join("\n");
    const sections = splitSections(text);
    expect([...sections.keys()]).toEqual(["T", "A", "B"]);
    expect(parseTables(sections.get("A") ?? "")).toEqual([{ header: ["x", "y"], rows: [["1", "2"]] }]);
    expect(parseTables(sections.get("B") ?? "")).toEqual([]);
  });

  it("skips lines that look like a table but have no separator row", () => {
    expect(parseTables("| a | b |\n| 1 | 2 |")).toEqual([]);
  });

  it("reads a table with no body rows", () => {
    expect(parseTables("| a |\n|---|")).toEqual([{ header: ["a"], rows: [] }]);
  });

  it("strips markdown and picks backticked words", () => {
    expect(cleanCell("`EAR_KEYS` / `EAR_TURNS`")).toBe("EAR_KEYS / EAR_TURNS");
    expect(backticked("`queued` → `seen`")).toEqual(["queued", "seen"]);
  });
});
