// noctule report and noctule verify on a whole night folder.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run as report } from "../src/commands/report.ts";
import { run as verify } from "../src/commands/verify.ts";
import { COMMIT, makeNightSmall } from "./fixtures/night-small.ts";

let dir: string;
let night: string;
let lines: string[];
const out = (line: string): void => {
  lines.push(line);
};
beforeEach(async () => {
  lines = [];
  dir = mkdtempSync(join(tmpdir(), "noctule-report-command-"));
  night = await makeNightSmall(dir);
});
afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const good = {
  outside: () => ({
    github: { state: async () => ({ merged: true, head: COMMIT }) },
    sonar: { gateFor: async () => ({ state: "passed" as const }) },
  }),
};

describe("noctule report", () => {
  it("writes its four files, names them, and counts the jobs", async () => {
    expect(await report([night], out)).toBe(0);
    expect(lines).toHaveLength(5);
    for (const path of lines.slice(0, 4)) expect(existsSync(path)).toBe(true);
    expect(lines[4]).toContain("3 opened up, 1 fine already, 1 refused, 1 needs a person");
  });

  it("--sonar names the file and what is not in it", async () => {
    expect(await report([night, "--sonar"], out)).toBe(0);
    expect(lines[0]).toContain("dead-ends.sonar.json");
    expect(lines[1]).toContain("1 open dead ends");
    expect(lines.filter((line) => line.startsWith("left out: "))).toHaveLength(5);
  });

  it("asks for a folder, and says when it holds no night", async () => {
    expect(await report([], out)).toBe(2);
    expect(await report([join(dir, "none")], out)).toBe(2);
    expect(await report(["--fast"], out)).toBe(2);
    expect(await report([dir], out)).toBe(1);
    expect(lines.at(-1)).toContain("night.jsonl is missing");
  });
});

describe("noctule verify on a night folder", () => {
  beforeEach(async () => {
    await report([night], () => {});
  });

  it("all good is exit 0", async () => {
    expect(await verify([night], out, good), lines.join("\n")).toBe(0);
    expect(lines.at(-1)).toMatch(/^All \d+ answers are good\.$/);
  });

  it("one changed number, or a lookup nobody could make, is exit 1", async () => {
    expect(await verify([night], out, { outside: () => ({}) })).toBe(1);
    expect(lines.join("\n")).toContain("NO  pull request #123 on GitHub: not checked");
    const file = join(night, "report.json");
    const text = readFileSync(file, "utf8");
    writeFileSync(file, text.replace('"value": "opened_up"', '"value": "refused"'));
    expect(await verify([night], out, good)).toBe(1);
  });

  it("asks GitHub and SonarQube themselves, without a key", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string | URL) => {
      asked.push(String(url));
      return new Response("{}", { status: 404 });
    });
    expect(await verify([night], out)).toBe(1);
    expect(
      asked.some((url) => url.startsWith("https://api.github.com/repos/") && url.endsWith("/pulls/123")),
    ).toBe(true);
    expect(lines.join("\n")).toContain("GitHub has no pull request #123");
  });
});
