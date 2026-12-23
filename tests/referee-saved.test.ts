// Tests for src/referee/saved.ts on the demo till: the bench serves a copy in
// its own git repository (tests/helpers/till-repo.ts) in a fresh temporary
// folder, every test brings its own bench and browser, and both are closed.
// A pass is seen with the route the sweep really found on the fix branch; a
// fail must name the old value; a page that never comes back is unclear.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { type Bench, openBench } from "../src/bench/bench.ts";
import { type BenchBrowser, openBrowser, openPage } from "../src/bench/browser.ts";
import { git } from "../src/bench/git.ts";
import { loadApp } from "../src/jobs/app.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import { saved } from "../src/referee/saved.ts";
import { sweep } from "../src/senses/job.ts";
import type { WalkLimits } from "../src/senses/sweep.ts";
import { makeTillRepo, type TillRepo } from "./helpers/till-repo.ts";

const PRICE_CARD: JobCard = parseCard(
  JSON.parse(readFileSync(new URL("../demo-app/jobs/till-change-price.json", import.meta.url), "utf8")),
  "demo-app/jobs/till-change-price.json",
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
  const dir = mkdtempSync(join(tmpdir(), "noctule-saved-shots-"));
  dirs.push(dir);
  return dir;
}

async function openTill(repo: TillRepo, branch: string | null): Promise<BenchBrowser> {
  if (branch !== null) await git(repo.dir, ["switch", branch]);
  const app = loadApp(repo.dir);
  if (app.bench === undefined) throw new Error("the demo app.json has no bench");
  const bench = await openBench(
    { url: app.url, bench: app.bench },
    { readyTimeoutMs: 5_000, freshTimeoutMs: 400 },
  );
  benches.push(bench);
  const browser = await openBrowser();
  browsers.push(browser);
  await openPage(browser.page, app.url, { text: "Oat milk" }, 5_000);
  return browser;
}

it("the real fix is saved: three replays from a fresh page hold", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const browser = await openTill(repo, "fix");
  // The route is the one the sweep really found, as a night would bring it.
  const walked = await sweep(browser.page, PRICE_CARD, [], DEMO_LIMITS);
  expect(walked.result).toBe("finished");
  const route = walked.route;
  if (route === undefined) throw new Error("a finished sweep has no route");

  const result = await saved({ card: PRICE_CARD, route, page: browser.page, shots });
  expect(result.check).toBe("saved");
  expect(result.state).toBe("passed");
  expect(result.sentence).toContain("3 of 3");
  const evidence = result.evidence[0] ?? "";
  expect(existsSync(evidence)).toBe(true);
  expect(readFileSync(evidence, "utf8")).toContain("Replay 3 of 3");
}, 40_000);

it("without the fix the old value is still there: failed, naming it", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const browser = await openTill(repo, null);
  // The route the fix needs lands on other controls on the unfixed till, and
  // the price is never touched: after the reload it still reads £1.85.
  const route = ["Tab x 2", "Enter", "Control+a", '"2.10"', "Enter"];

  const result = await saved({
    card: PRICE_CARD,
    route,
    page: browser.page,
    shots,
    repeats: 3,
    waits: { okMs: 500, readyMs: 2_000 },
  });
  expect(result.check).toBe("saved");
  expect(result.state).toBe("failed");
  expect(result.sentence).toContain("£1.85");
  // One replay that fails is enough; the rest are not run.
  const evidence = readFileSync(result.evidence[0] ?? "", "utf8");
  expect(evidence).toContain("Replay 1 of 3");
  expect(evidence).not.toContain("Replay 2 of 3");
}, 30_000);

it("a page that does not come back is unclear, never failed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const browser = await openTill(repo, null);
  // The ready text only shows while the basket is empty, and the route fills
  // it: after the reload the text is gone and the page never comes back.
  const card: JobCard = {
    ...PRICE_CARD,
    ready: { text: "Basket is empty." },
    finished: { there: "line(Oat milk)", after: "reload" },
  };
  const route = ["Tab x 2", "Enter"];

  const result = await saved({
    card,
    route,
    page: browser.page,
    shots,
    repeats: 3,
    waits: { okMs: 500, readyMs: 1_000 },
  });
  expect(result.check).toBe("saved");
  expect(result.state).toBe("unclear");
  expect(result.sentence).toContain("did not come back");
}, 30_000);
