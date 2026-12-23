// Part 5.3e sheet 1: the real parts of the night, joined. Fakes stand in for
// the browser, SonarQube and the disk; every test works in a fresh temporary
// folder and cleans it up.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterEach, describe, expect, it } from "vitest";
import type { Bench } from "../src/bench/bench.ts";
import type { BenchBrowser } from "../src/bench/browser.ts";
import { LIMITS } from "../src/canon.ts";
import type { App } from "../src/jobs/app.ts";
import type { OpenIssue } from "../src/leads/sonar.ts";
import { openLog } from "../src/log/log.ts";
import { openDurable } from "../src/night/durable.ts";
import type { NightConfig, Place } from "../src/night/place.ts";
import { type RealTools, realParts } from "../src/night/real.ts";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function fresh(): { root: string; work: string; night: string } {
  const root = mkdtempSync(join(tmpdir(), "noctule-real-"));
  folders.push(root);
  mkdirSync(join(root, "work"), { recursive: true });
  mkdirSync(join(root, "night"), { recursive: true });
  mkdirSync(join(root, "jobs"), { recursive: true });
  return { root, work: join(root, "work"), night: join(root, "night") };
}

const app = {
  id: "till",
  name: "Till",
  url: "http://127.0.0.1:4173",
  shortcuts: [],
  edit: ["src"],
  checks: [],
} as unknown as App;

const config: NightConfig = {
  repo: "owner/till",
  base: "main",
  sonar: { project: "owner_till", organization: "owner" },
  models: {
    hands: { model: "m", baseUrl: "http://127.0.0.1:1/v1", keyEnv: "NIGHT_TEST_KEY" },
    handsStrong: { model: "m", baseUrl: "http://127.0.0.1:1/v1", keyEnv: "NIGHT_TEST_KEY" },
    ear: { model: "m", baseUrl: "http://127.0.0.1:1/v1", keyEnv: "NIGHT_TEST_KEY" },
  },
};

function place(dirs: { root: string; work: string; night: string }): Place {
  return { app, appFolder: dirs.root, work: dirs.work, night: dirs.night, config, env: {} };
}

let served = 0;
let closed = 0;
function benchFake(throwOnClose = false): Bench {
  served = 0;
  closed = 0;
  return {
    serves: async () => {
      served += 1;
      return { fresh: true, stale: [], unchecked: [] };
    },
    at: async <T>(_commit: string, fn: (seen: { unchecked: string[] }) => T): Promise<T> =>
      fn({ unchecked: [] }),
    current: async () => ({ commit: "a".repeat(40), branch: "main" }),
    close: async () => {
      closed += 1;
      if (throwOnClose) throw new Error("the bench refuses to close");
    },
  } as unknown as Bench;
}

// A git repository with one commit on main, so begin() has a base to stand on.
function gitRepo(folder: string): void {
  const run = (args: string[]): void => {
    execFileSync("git", args, { cwd: folder, stdio: "ignore" });
  };
  run(["init", "-b", "main"]);
  run(["checkout", "-b", "main"]);
  writeFileSync(join(folder, "app.txt"), "till\n");
  run(["add", "."]);
  run(["-c", "user.email=noctule@example.com", "-c", "user.name=Noctule", "commit", "-m", "first"]);
}

const issue = (file: string): OpenIssue => ({
  key: `k-${file}`,
  rule: "typescript:S1234",
  message: "this is wrong",
  severity: "MAJOR",
  type: "CODE_SMELL",
  file,
  line: 7,
  url: "http://sonar.test/issue",
});

describe("realParts", () => {
  it("room says what is short, and when there is room", () => {
    const dirs = fresh();
    const log = openLog(join(dirs.night, "night.jsonl"));
    const short = realParts(place(dirs), benchFake(), {
      log,
      diskFree: () => LIMITS.DISK_MIN - 1,
      memoryFree: () => LIMITS.RAM_MIN - 1,
    });
    expect(short.room().ok).toBe(false);
    expect(short.room().sentence).toContain("disk");
    expect(short.room().sentence).toContain("memory");
    const enough = realParts(place(dirs), benchFake(), {
      log,
      diskFree: () => LIMITS.DISK_MIN,
      memoryFree: () => LIMITS.RAM_MIN,
    });
    expect(enough.room().ok).toBe(true);
    expect(enough.room().sentence.startsWith("room to run")).toBe(true);
    log.close();
  });

  it("begin refuses a dirty tree and opens the bench on the base branch", async () => {
    const dirs = fresh();
    gitRepo(dirs.work);
    const log = openLog(join(dirs.night, "night.jsonl"));
    const bench = benchFake();
    const parts = realParts(place(dirs), bench, { log });
    writeFileSync(join(dirs.work, "leftover.txt"), "unsaved\n");
    await expect(parts.begin()).rejects.toThrow(/not clean/);
    rmSync(join(dirs.work, "leftover.txt"));
    await parts.begin();
    expect(served).toBe(1);
    log.close();
  });

  it("end closes everything and never throws", async () => {
    const dirs = fresh();
    const log = openLog(join(dirs.night, "night.jsonl"));
    const parts = realParts(place(dirs), benchFake(true), { log });
    await expect(parts.end()).resolves.toBeUndefined();
    expect(closed).toBe(1);
  });

  it("the clean-up lane asks only for the app's edit folders", async () => {
    const dirs = fresh();
    const log = openLog(join(dirs.night, "night.jsonl"));
    const asked: string[][] = [];
    const tools: RealTools = {
      log,
      durable: openDurable({ stateDir: join(dirs.night, "state"), log }),
      issues: async (foldersAsked) => {
        asked.push(foldersAsked);
        return [issue("src/till.ts"), issue("docs/readme.md")];
      },
      browser: (async (): Promise<BenchBrowser> =>
        ({
          page: {} as unknown as Page,
          close: async (): Promise<void> => {},
        }) as unknown as BenchBrowser) as never,
    };
    const parts = realParts(place(dirs), benchFake(), tools);
    const clean = parts.clean;
    expect(clean).toBeDefined();
    await clean?.([{ job: "budget-set-amount", route: [] }], new Date(Date.now() + 3_600_000));
    expect(asked).toEqual([["src"]]);
    // The routes cover nothing, so no issue is picked; the night log says so.
    const said = log
      .read()
      .map((line) => line.say)
      .join(" ");
    expect(said).toContain("cleaned 0 issues and left 2 alone");
    log.close();
  });
});
