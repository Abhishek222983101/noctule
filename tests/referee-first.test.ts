// Tests for src/referee/first.ts on the four branches of the till
// (tests/helpers/till-repo.ts), with small limits. The real fix passes all
// four; a name with no way to act and keys with no name are refused by heard
// (there is no route, so saved is left out); the one-row fix is refused by
// variation, with red_without left out.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterEach, expect, it } from "vitest";
import { type Bench, openBench } from "../src/bench/bench.ts";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import { git } from "../src/bench/git.ts";
import { type App, loadApp } from "../src/jobs/app.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import { type FirstFourInput, runFirstFour } from "../src/referee/first.ts";
import { openTree } from "../src/senses/ear/tree.ts";
import type { WalkLimits } from "../src/senses/sweep.ts";
import { makeTillRepo, type TillRepo } from "./helpers/till-repo.ts";

const PRICE_CARD: JobCard = parseCard(
  JSON.parse(readFileSync(new URL("../demo-app/jobs/till-change-price.json", import.meta.url), "utf8")),
  "demo-app/jobs/till-change-price.json",
);

// The till's round is short: a handful of stops.
const DEMO_LIMITS: WalkLimits = { tabs: 40, arrows: 4 };

// The route the sweep finds on every branch that fixes the price control.
const FIX_ROUTE = ["Tab x 2", "Enter", "Control+a", '"2.10"', "Enter"];

let repos: TillRepo[] = [];
let benches: Bench[] = [];
let browsers: Awaited<ReturnType<typeof openBrowser>>[] = [];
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
  const dir = mkdtempSync(join(tmpdir(), "noctule-first-shots-"));
  dirs.push(dir);
  return dir;
}

async function openTill(repo: TillRepo, branch: string): Promise<App> {
  await git(repo.dir, ["switch", branch]);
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

function inputs(app: App, repo: TillRepo, shots: string, route: string[] | null): FirstFourInput {
  return {
    ...(route === null ? {} : { saved: { card: PRICE_CARD, route, open: openOn(app, "Oat milk"), shots } }),
    heard: {
      card: PRICE_CARD,
      url: app.url,
      shortcuts: [],
      open: openOn(app, "Oat milk"),
      listener: openTree,
      shots,
      limits: DEMO_LIMITS,
    },
    variation: {
      card: PRICE_CARD,
      shortcuts: [],
      open: openOn(app, "Oat milk"),
      shots,
      limits: DEMO_LIMITS,
    },
    redWithout: {
      card: PRICE_CARD,
      open: openOn(app, "Oat milk"),
      bench: benches[0] as Bench,
      before: repo.main,
      shortcuts: [],
      shots,
      limits: DEMO_LIMITS,
    },
  };
}

it("the real fix passes all four checks, in the sheet's order", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "fix");

  const four = await runFirstFour(inputs(app, repo, shots, FIX_ROUTE));
  expect(four.verdict).toBe("passed");
  expect(four.notRun).toEqual([]);
  expect(four.results.map((result) => result.check)).toEqual(["saved", "heard", "variation", "red_without"]);
  for (const result of four.results) {
    expect(result.state).toBe("passed");
    expect(result.evidence.length).toBeGreaterThan(0);
  }
}, 120_000);

it("a name with no way to act is refused by heard, with saved left out", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "label-only");

  // The sweep never reached the control, so there is no route to replay.
  const four = await runFirstFour(inputs(app, repo, shots, null));
  expect(four.verdict).toBe("failed");
  expect(four.results).toHaveLength(1);
  expect(four.results[0]?.check).toBe("heard");
  expect(four.results[0]?.sentence).toContain("No key reaches the control");
  expect(four.notRun).toEqual(["saved", "variation", "red_without"]);
}, 60_000);

it("keys with no name are refused by heard, with saved left out", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "action-only");

  const four = await runFirstFour(inputs(app, repo, shots, null));
  expect(four.verdict).toBe("failed");
  expect(four.results[0]?.check).toBe("heard");
  expect(four.results[0]?.sentence).toContain("says nothing of what the card must hear");
  expect(four.notRun).toEqual(["saved", "variation", "red_without"]);
}, 60_000);

it("the one-row fix is refused by variation, with red_without left out", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "one-row");

  const four = await runFirstFour(inputs(app, repo, shots, FIX_ROUTE));
  expect(four.verdict).toBe("failed");
  expect(four.results.map((result) => result.check)).toEqual(["saved", "heard", "variation"]);
  expect(four.results[0]?.state).toBe("passed");
  expect(four.results[1]?.state).toBe("passed");
  expect(four.results[2]?.sentence).toBe("It works for one row but not for others.");
  expect(four.notRun).toEqual(["red_without"]);
}, 120_000);

it("the run stops at the first check that is not passed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "main");
  // The unfixed till never saves the new value: saved refuses, and the rest
  // are left out, not passed.
  const four = await runFirstFour(inputs(app, repo, shots, FIX_ROUTE));
  expect(four.verdict).toBe("failed");
  expect(four.results).toHaveLength(1);
  expect(four.results[0]?.check).toBe("saved");
  expect(four.results[0]?.sentence).toContain("£1.85");
  expect(four.notRun).toEqual(["heard", "variation", "red_without"]);
}, 60_000);

it("all results passed but a check never ran: unclear, not passed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "fix");

  // saved has no input, so it never runs, and heard finds the route itself:
  // the other three all pass, yet the verdict is not passed.
  const four = await runFirstFour(inputs(app, repo, shots, null));
  expect(four.results.map((result) => result.state)).toEqual(["passed", "passed", "passed"]);
  expect(four.notRun).toEqual(["saved"]);
  expect(four.verdict).toBe("unclear");
}, 120_000);

// The evidence files of the refused run stay under the job's folder.
it("a refused run leaves the evidence of the check that refused", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "label-only");

  const four = await runFirstFour(inputs(app, repo, shots, null));
  const file = four.results[0]?.evidence[0] ?? "";
  expect(file.startsWith(join(shots, "heard"))).toBe(true);
}, 60_000);
