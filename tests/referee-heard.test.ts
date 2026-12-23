// Tests for src/referee/heard.ts on the four branches of the till
// (tests/helpers/till-repo.ts): the real fix and the one-row fix are heard;
// a name with no way to act is never reached; keys with no name say nothing.
// The unclear paths are the listener dying twice and ten keys in a row with
// nothing said at all. Every sweep opens its own fresh page.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterEach, expect, it } from "vitest";
import { type Bench, openBench } from "../src/bench/bench.ts";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import { type App, loadApp } from "../src/jobs/app.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import { heard } from "../src/referee/heard.ts";
import type { OpenListener } from "../src/senses/ear/listener.ts";
import { openTree } from "../src/senses/ear/tree.ts";
import { sweep } from "../src/senses/job.ts";
import type { WalkLimits } from "../src/senses/sweep.ts";
import { makeTillRepo, type TillRepo } from "./helpers/till-repo.ts";

const PRICE_CARD: JobCard = parseCard(
  JSON.parse(readFileSync(new URL("../demo-app/jobs/till-change-price.json", import.meta.url), "utf8")),
  "demo-app/jobs/till-change-price.json",
);
const REMOVE_CARD: JobCard = parseCard(
  JSON.parse(readFileSync(new URL("../demo-app/jobs/till-remove-line.json", import.meta.url), "utf8")),
  "demo-app/jobs/till-remove-line.json",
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
  const dir = mkdtempSync(join(tmpdir(), "noctule-heard-shots-"));
  dirs.push(dir);
  return dir;
}

async function openTill(repo: TillRepo, branch: string): Promise<App> {
  await gitSwitch(repo, branch);
  const app = loadApp(repo.dir);
  if (app.bench === undefined) throw new Error("the demo app.json has no bench");
  benches.push(
    await openBench({ url: app.url, bench: app.bench }, { readyTimeoutMs: 5_000, freshTimeoutMs: 400 }),
  );
  return app;
}

async function gitSwitch(repo: TillRepo, branch: string): Promise<void> {
  const { git } = await import("../src/bench/git.ts");
  await git(repo.dir, ["switch", branch]);
}

function openOn(app: App, ready: string): () => Promise<{ page: Page; close: () => Promise<void> }> {
  return async () => {
    const browser = await openBrowser();
    browsers.push(browser);
    await openPage(browser.page, app.url, { text: ready }, 5_000);
    return { page: browser.page, close: () => browser.close() };
  };
}

// A listener that opens and then says nothing at all, whatever is pressed.
const silentListener: OpenListener = async () => ({
  driver: "tree",
  press: (key) => Promise.resolve({ i: 0, key, said: "", ms: 1, driver: "tree" }),
  type: (text) => Promise.resolve({ i: 0, key: text, said: "", ms: 1, driver: "tree" }),
  atStart: () => Promise.resolve(false),
  finished: () => Promise.resolve({ ok: false, found: "" }),
  close: () => Promise.resolve(),
});

// A listener that never opens.
const deadListener: OpenListener = () => Promise.reject(new Error("the box is gone"));

it("the real fix is heard: 3 of 3, and the simulated tree listener names the control", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "fix");

  const result = await heard({
    card: PRICE_CARD,
    url: app.url,
    shortcuts: [],
    open: openOn(app, "Oat milk"),
    listener: openTree,
    shots,
  });
  expect(result.check).toBe("heard");
  expect(result.state).toBe("passed");
  expect(result.sentence).toContain("3 of 3");
  expect(result.sentence).toContain("simulated");
  expect(existsSync(result.evidence[0] ?? "")).toBe(true);
}, 60_000);

it("the one-row fix is heard for the row it fixed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "one-row");

  const result = await heard({
    card: PRICE_CARD,
    url: app.url,
    shortcuts: [],
    open: openOn(app, "Oat milk"),
    listener: openTree,
    shots,
    repeats: 1,
  });
  expect(result.state).toBe("passed");
  expect(result.sentence).toContain("1 of 1");
}, 60_000);

it("a name with no way to act is never reached: failed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "label-only");

  const result = await heard({
    card: PRICE_CARD,
    url: app.url,
    shortcuts: [],
    open: openOn(app, "Oat milk"),
    listener: openTree,
    shots,
    repeats: 1,
  });
  expect(result.state).toBe("failed");
  expect(result.sentence).toContain("No key reaches the control");
}, 40_000);

it("keys with no name say nothing of what the card must hear: failed", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "action-only");

  const result = await heard({
    card: PRICE_CARD,
    url: app.url,
    shortcuts: [],
    open: openOn(app, "Oat milk"),
    listener: openTree,
    shots,
    repeats: 1,
  });
  expect(result.state).toBe("failed");
  expect(result.sentence).toContain("says nothing of what the card must hear");
}, 40_000);

it("a listener that dies twice gives unclear, after it was opened again once", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "fix");

  const result = await heard({
    card: PRICE_CARD,
    url: app.url,
    shortcuts: [],
    open: openOn(app, "Oat milk"),
    listener: deadListener,
    shots,
    repeats: 1,
  });
  expect(result.state).toBe("unclear");
  expect(result.sentence).toContain("died twice");
  expect(result.sentence).toContain("the box is gone");
}, 40_000);

it("ten keys in a row with nothing said at all give unclear", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "removable");

  // The remove route is long: more than ten presses, so silence piles up.
  const walked = await withSweep(app);
  expect(walked.result).toBe("finished");

  const result = await heard({
    card: REMOVE_CARD,
    url: app.url,
    shortcuts: [],
    open: openOn(app, "Oat milk"),
    listener: silentListener,
    shots,
    repeats: 1,
  });
  expect(result.state).toBe("unclear");
  expect(result.sentence).toContain("Ten keys in a row");
}, 60_000);

async function withSweep(app: App) {
  const browser = await openBrowser();
  browsers.push(browser);
  await openPage(browser.page, app.url, { text: "Oat milk" }, 5_000);
  return sweep(browser.page, REMOVE_CARD, [], DEMO_LIMITS);
}

// The record file lives with the evidence.
it("the listener's record is written under the job's folder", async () => {
  const repo = await makeTillRepo();
  repos.push(repo);
  const shots = newShots();
  const app = await openTill(repo, "fix");

  const result = await heard({
    card: PRICE_CARD,
    url: app.url,
    shortcuts: [],
    open: openOn(app, "Oat milk"),
    listener: openTree,
    shots,
    repeats: 1,
  });
  expect(result.state).toBe("passed");
  const record = result.evidence[1] ?? "";
  expect(record.startsWith(join(shots, "heard-record"))).toBe(true);
  expect(readFileSync(record, "utf8")).toContain('"driver":"tree"');
}, 60_000);

// The control is the first stop, so the route is one Tab and one Enter.
it.each([
  ["Open the till on Monday. button", "passed", 'heard "Open the till on Monday. button"'],
  ["button", "failed", "it does not say Monday"],
  // A shortcut does the job from anywhere: no control was reached, so none was heard.
  ["by shortcut", "unclear", "never compared"],
])(
  "a way of one single key is still compared: %s",
  async (phrase, state, sentence) => {
    const server = createServer((_, reply) => {
      reply.setHeader("content-type", "text/html");
      reply.end(
        `<h1>Shop</h1><button ${phrase === "by shortcut" ? 'tabindex="-1"' : ""} aria-label="Open the till on Monday" onclick="location='/open'">Open</button><script>addEventListener("keydown", (e) => { if (e.key === "m") location = "/open"; })</script>`,
      );
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const card = parseCard(
      {
        id: "shop-open-monday",
        goal: "Open the till on Monday",
        start: "/",
        ready: { text: "Shop" },
        mouse: [{ click: "button(Open the till on Monday)" }],
        target: "button(Open the till on Monday)",
        mustHear: ["Monday"],
        finished: { screen: "/open", shows: "button(Open the till on Monday)" },
        cause: "index.html",
        by: "hand",
      },
      "a test",
    );
    const speaks: OpenListener = async () => ({
      driver: "orca",
      press: (key) =>
        Promise.resolve({ i: 0, key, said: key === "Tab" ? phrase : "return", ms: 1, driver: "orca" }),
      type: (text) => Promise.resolve({ i: 0, key: text, said: "", ms: 1, driver: "orca" }),
      atStart: () => Promise.resolve(false),
      finished: () => Promise.resolve({ ok: true, found: "/open" }),
      close: () => Promise.resolve(),
    });
    try {
      const result = await heard({
        card,
        url,
        shortcuts: phrase === "by shortcut" ? [{ key: "m", does: "Open the till on Monday" }] : [],
        open: async () => {
          const browser = await openBrowser();
          browsers.push(browser);
          await openPage(browser.page, url, { text: "Shop" }, 5_000);
          return { page: browser.page, close: () => browser.close() };
        },
        listener: speaks,
        shots: newShots(),
        repeats: 1,
      });
      expect(result.sentence).toContain(sentence);
      expect(result.state).toBe(state);
    } finally {
      server.close();
    }
  },
  30_000,
);
