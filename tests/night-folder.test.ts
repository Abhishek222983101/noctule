// The night's folder: which night is carried on, where a new one goes, when it
// ends, and where a cut fell.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keepAwake } from "../src/night/awake.ts";
import { clock, cutOff, endTime, newNightFolder, readNight, unfinishedNight } from "../src/night/folder.ts";

let runs: string;
beforeEach(() => {
  runs = mkdtempSync(join(tmpdir(), "noctule-runs-"));
});
afterEach(() => rmSync(runs, { recursive: true, force: true }));

function night(name: string, over: Record<string, unknown> = {}, log: unknown[] = []): string {
  const folder = join(runs, name);
  mkdirSync(folder);
  const settings = {
    app: "till",
    base: "main",
    until: "2026-01-01T09:00:00.000Z",
    jobs: ["a", 7],
    start: "abc",
    started: `2026-01-01T0${name.length % 10}:00:00.000Z`,
    ...over,
  };
  writeFileSync(join(folder, "night.json"), JSON.stringify(settings));
  writeFileSync(join(folder, "night.jsonl"), log.map((row) => `${JSON.stringify(row)}\n`).join(""));
  return folder;
}

describe("a night's folder", () => {
  it("the newest unfinished night of this app and base is carried on", () => {
    night("1", { started: "2026-01-01T01:00:00.000Z" });
    const wanted = night("2", { started: "2026-01-02T01:00:00.000Z" });
    night("3", { started: "2026-01-03T01:00:00.000Z" }, [{ did: "night.ended" }]);
    night("4", { started: "2026-01-04T01:00:00.000Z", app: "other" });
    night("5", { started: "2026-01-05T01:00:00.000Z", base: "next" });
    mkdirSync(join(runs, "not-a-night"));
    expect(unfinishedNight(runs, "till", "main")?.folder).toBe(wanted);
    expect(unfinishedNight(join(runs, "nowhere"), "till", "main")).toBeNull();
  });

  it("settings that are broken or not whole are no night", () => {
    expect(readNight(night("whole"))?.jobs).toEqual(["a"]);
    expect(readNight(night("no-base", { base: "" }))).toBeNull();
    writeFileSync(join(runs, "whole", "night.json"), "{ torn");
    expect(readNight(join(runs, "whole"))).toBeNull();
  });

  it("a new night takes the next free name", () => {
    expect(newNightFolder(runs, "n")).toBe(join(runs, "n"));
    mkdirSync(join(runs, "n"));
    mkdirSync(join(runs, "n-2"));
    expect(newNightFolder(runs, "n")).toBe(join(runs, "n-3"));
  });

  it("the end is today, tomorrow when that is past, or some hours from now", () => {
    const now = new Date(2026, 0, 1, 22, 30);
    expect(endTime("23:00", 7, now)).toEqual(new Date(2026, 0, 1, 23, 0));
    expect(endTime("7:15", 7, now)).toEqual(new Date(2026, 0, 2, 7, 15));
    expect(endTime(undefined, 2, now)).toEqual(new Date(2026, 0, 2, 0, 30));
    for (const wrong of ["24:00", "12:60", "noon", "7"]) {
      expect(() => endTime(wrong, 7, now)).toThrow("not a clock time");
    }
  });

  it("the cut fell into the last step that never closed, torn line or not", () => {
    const at = "2026-01-01T01:41:00.000Z";
    const folder = night("cut", {}, [
      { t: at, did: "step.started", job: "a", say: "first" },
      { did: "step.done", job: "a" },
      { t: at, did: "step.started", job: "b", say: "second" },
    ]);
    const file = join(folder, "night.jsonl");
    writeFileSync(file, `{"did":"step.do`, { flag: "a" });
    expect(cutOff(file)).toEqual({ at: clock(at), job: "b", say: "second" });
    expect(cutOff(join(runs, "none.jsonl"))).toBeNull();
  });

  it("a computer without a sleep blocker runs without one", () => {
    expect(keepAwake("")).toBeNull();
    expect(keepAwake(runs)).toBeNull();
  });

  it("the sleep blocker is the first tool installed, and stops when told", async () => {
    const mark = join(runs, "awake.txt");
    writeFileSync(join(runs, "caffeinate"), `#!/bin/sh\necho "$@" > ${mark}\nexec sleep 30\n`, {
      mode: 0o755,
    });
    const path = process.env.PATH;
    process.env.PATH = `${runs}:${path}`;
    try {
      const awake = keepAwake(runs);
      expect(awake).not.toBeNull();
      awake?.stop();
    } finally {
      process.env.PATH = path;
    }
  });
});
