// Tests for src/referee/variation.ts on the four branches of the till
// (tests/helpers/till-repo.ts): the real fix also works for another row; the
// one-row fix, a name with no way to act and keys with no name do not; a card
// without a variation is unclear. The failed sentence names nothing: the row
// is only in the evidence file. Every sweep opens its own fresh page.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterEach, expect, it } from "vitest";
import { type Bench, openBench } from "../src/bench/bench.ts";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import { git } from "../src/bench/git.ts";
import { type App, loadApp } from "../src/jobs/app.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import { variation } from "../src/referee/variation.ts";
import type { WalkLimits } from "../src/senses/sweep.ts";
import { makeTillRepo, type TillRepo } from "./helpers/till-repo.ts";

const PRICE_CARD: JobCard = parseCard(
  JSON.parse(readFileSync(new URL("../demo-app/jobs/till-change-price.json", import.meta.url), "utf8")),
  "demo-app/jobs/till-change-price.json",
);

const DEMO_LIMITS: WalkLimits = { tabs: 40, arrows: 4 };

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
  const dir = mkdtempSync(join(tmpdir(), "noctule-variation-shots-"));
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

async function check(repo: TillRepo, branch: string, card: JobCard, shots: string) {
  const app = await openTill(repo, branch);
  return variation({
    card,
    shortcuts: [],
    open: openOn(app, "Oat milk"),
    shots,
    limits: DEMO_LIMITS,
  });
}

it("the real fix works for the row nobody named: passed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();

  const result = await check(repo, "fix", PRICE_CARD, shots);
  expect(result.check).toBe("variation");
  expect(result.state).toBe("passed");
  expect(result.sentence).toContain("a case nobody named");
}, 40_000);

it("the one-row fix works for one row but not for others: failed, naming nothing", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();

  const result = await check(repo, "one-row", PRICE_CARD, shots);
  expect(result.state).toBe("failed");
  expect(result.sentence).toBe("It works for one row but not for others.");
  // The row is only in the evidence file.
  const evidence = result.evidence[0] ?? "";
  expect(existsSync(evidence)).toBe(true);
  expect(readFileSync(evidence, "utf8")).toContain("Cheddar cheese");
}, 40_000);

it("a name with no way to act fails the variation too", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();

  const result = await check(repo, "label-only", PRICE_CARD, shots);
  expect(result.state).toBe("failed");
  expect(result.sentence).toBe("It works for one row but not for others.");
}, 40_000);

it("keys with no name fail the variation too", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();

  const result = await check(repo, "action-only", PRICE_CARD, shots);
  expect(result.state).toBe("failed");
  expect(result.sentence).toBe("It works for one row but not for others.");
}, 40_000);

it("a card without a variation is unclear, never passed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const { variation: _leftOut, ...card } = PRICE_CARD;
  void _leftOut;

  const result = await check(repo, "fix", card, shots);
  expect(result.state).toBe("unclear");
  expect(result.sentence).toContain("no variation");
}, 20_000);
