// Tests for src/referee/redWithout.ts on the demo till: the bench serves a
// copy in its own git repository (tests/helpers/till-repo.ts) in a fresh
// temporary folder, and the sweep runs there for real, on a fresh page the
// check opens itself. The price job fails again without the fix; a job that
// already worked without it is refused; unproven code and a walk that never
// went all the way round are unclear, not red.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterEach, expect, it } from "vitest";
import { type Bench, openBench } from "../src/bench/bench.ts";
import { type BenchBrowser, openBrowser, openPage } from "../src/bench/browser.ts";
import { type App, loadApp } from "../src/jobs/app.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import { redVerdict, redWithout, unprovenAnswer } from "../src/referee/redWithout.ts";
import type { SweepResult } from "../src/senses/job.ts";
import type { WalkLimits } from "../src/senses/sweep.ts";
import { makeTillRepo, type TillRepo } from "./helpers/till-repo.ts";

const PRICE_CARD: JobCard = parseCard(
  JSON.parse(readFileSync(new URL("../demo-app/jobs/till-change-price.json", import.meta.url), "utf8")),
  "demo-app/jobs/till-change-price.json",
);
const ADD_CARD: JobCard = parseCard(
  JSON.parse(readFileSync(new URL("../demo-app/jobs/till-add-item.json", import.meta.url), "utf8")),
  "demo-app/jobs/till-add-item.json",
);

// The till's round is short: a handful of stops.
const DEMO_LIMITS: WalkLimits = { tabs: 40, arrows: 4 };

let repos: TillRepo[] = [];
let benches: Bench[] = [];
let browsers: BenchBrowser[] = [];
let dirs: string[] = [];

afterEach(() => {
  for (const browser of browsers) void browser.close().catch(() => {});
  browsers = [];
  for (const bench of benches) void bench.close().catch(() => {});
  benches = [];
  for (const repo of repos) repo.close();
  repos = [];
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

function newShots(): string {
  const dir = mkdtempSync(join(tmpdir(), "noctule-red-shots-"));
  dirs.push(dir);
  return dir;
}

// Opens the bench; the check opens every page itself.
async function openTill(repo: TillRepo): Promise<App> {
  const app = loadApp(repo.dir);
  if (app.bench === undefined) throw new Error("the demo app.json has no bench");
  benches.push(
    await openBench({ url: app.url, bench: app.bench }, { readyTimeoutMs: 5_000, freshTimeoutMs: 400 }),
  );
  return app;
}

function openOn(app: App, ready: string): () => Promise<{ page: Page; close: () => Promise<void> }> {
  return async () => {
    const browser = await openBrowser();
    browsers.push(browser);
    await openPage(browser.page, app.url, { text: ready }, 5_000);
    return { page: browser.page, close: () => browser.close() };
  };
}

it("with the fix taken out the job fails again: passed, and the bench is back", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo);
  const bench = benches[0] as Bench;

  const result = await redWithout({
    card: PRICE_CARD,
    open: openOn(app, "Oat milk"),
    bench,
    before: repo.main,
    shortcuts: [],
    shots,
    limits: DEMO_LIMITS,
  });
  expect(result.check).toBe("red_without");
  expect(result.state).toBe("passed");
  expect(result.sentence).toContain("Without the fix");
  const evidence = result.evidence[0] ?? "";
  expect(existsSync(evidence)).toBe(true);
  expect(readFileSync(evidence, "utf8")).toContain("the sweep said never_reached");
  // The fix itself still holds the checkout after the check.
  expect((await bench.current()).branch).toBe("main");
}, 40_000);

it("a job that already worked before the change: failed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo);

  // Adding an item works on the unfixed till already, so the change can have
  // been no dead end.
  const result = await redWithout({
    card: ADD_CARD,
    open: openOn(app, "Oat milk"),
    bench: benches[0] as Bench,
    before: repo.main,
    shortcuts: [],
    shots,
    limits: DEMO_LIMITS,
  });
  expect(result.state).toBe("failed");
  expect(result.sentence).toContain("already worked before the change");
}, 30_000);

it("code the bench could not prove fresh is unclear, never passed", () => {
  const unproven = unprovenAnswer(["till.js"]);
  expect(unproven?.state).toBe("unclear");
  expect(unproven?.sentence).toContain("till.js");
  expect(unprovenAnswer([])).toBeNull();
});

it("a walk that proves nothing either way is unclear, not red", () => {
  const walked = (result: SweepResult["result"], fullRound: boolean): SweepResult => ({
    result,
    sentence: "the walk said so",
    heard: [],
    tabs: 0,
    arrows: 0,
    fullRound,
    trap: false,
    ms: 0,
  });
  expect(redVerdict(walked("never_reached", false)).state).toBe("unclear");
  expect(redVerdict(walked("unclear", false)).state).toBe("unclear");
  expect(redVerdict(walked("never_reached", true)).state).toBe("passed");
  expect(redVerdict(walked("reached_but_dead", true)).state).toBe("passed");
});
