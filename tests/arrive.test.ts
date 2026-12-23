// Tests for the Ear's shared arrival (src/senses/ear/arrive.ts) with real
// headless Chromium: a small server shows a welcome page until its button is
// pressed, which is recorded in localStorage, and the tree listener reaches
// the app only through it. Every test gets a fresh temporary folder for its
// record file, and the site, listener and folder are cleaned up.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openBrowser } from "../src/bench/browser.ts";
import type { FreshStart } from "../src/jobs/app.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import { arrive } from "../src/senses/ear/arrive.ts";
import type { Listener } from "../src/senses/ear/listener.ts";
import { openTree } from "../src/senses/ear/tree.ts";
import { startSite } from "./helpers/site.ts";

const READY = "READY";

// The app the welcome page leads to. It echoes what localStorage says about
// the entry, so a finished rule can prove the button was pressed.
const APP_PAGE = `<!doctype html>
<html>
<head><title>app</title></head>
<body>
  <span>${READY}</span>
  <p id="entered">none</p>
  <script>
    document.getElementById("entered").textContent = localStorage.getItem("entered") ?? "none";
  </script>
</body>
</html>`;

// The welcome page. With "navigate" the button leaves the page for the app;
// with "reveal" it only uncovers the app where it stands.
function welcomePage(exit: "navigate" | "reveal"): string {
  const leave =
    exit === "navigate" ? 'location.href = "/app";' : 'document.getElementById("app").hidden = false;';
  const uncovered = exit === "reveal" ? `<section id="app" hidden><span>${READY}</span></section>` : "";
  return `<!doctype html>
<html>
<head><title>welcome</title></head>
<body>
  <h1>WELCOME</h1>
  <button id="demo">Try the demo</button>
  ${uncovered}
  <script>
    document.getElementById("demo").addEventListener("click", () => {
      localStorage.setItem("entered", "entered");
      ${leave}
    });
  </script>
</body>
</html>`;
}

// A card that is not already done when the listener arrives: the echo says
// "none" and the rule never holds, before or after. What it finds is the
// echo, so a run that pressed the button finds "entered", not "none".
function screenCard(): JobCard {
  return parseCard(
    {
      id: "arrive-screen-test",
      goal: "reach the app through the welcome page",
      start: "/app",
      ready: { text: READY },
      mouse: [{ click: "text(READY)" }],
      target: "text(READY)",
      mustHear: ["entry"],
      finished: { screen: "/app", shows: "text(entered)", equals: "never" },
    },
    "test",
  );
}

const FRESH: FreshStart = {
  start: "/",
  ready: { text: "WELCOME" },
  prepare: [{ click: "text(Try the demo)" }],
};

type TreeOptions = {
  card: JobCard;
  fresh?: FreshStart;
  profile?: string;
};

// Opens the tree listener on the site's app page and cleans everything up.
async function withTree<T>(
  site: { origin: string },
  options: TreeOptions,
  run: (listener: Listener) => Promise<T>,
): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), "noctule-arrive-"));
  let listener: Listener | undefined;
  try {
    listener = await openTree({
      url: `${site.origin}/app`,
      ready: READY,
      prepare: [],
      card: options.card,
      profile: options.profile,
      fresh: options.fresh,
      record: join(folder, "record.jsonl"),
    });
    return await run(listener);
  } finally {
    if (listener !== undefined) await listener.close();
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("the Ear's arrival", () => {
  it("a fresh start goes through the welcome page, which then navigates away", async () => {
    const site = await startSite({ "/": welcomePage("navigate"), "/app": APP_PAGE });
    try {
      await withTree(site, { card: screenCard(), fresh: FRESH }, async (listener) => {
        // The echo reads "entered" only because the button was pressed and
        // localStorage says so; the rule itself never holds.
        expect(await listener.finished()).toEqual({ ok: false, found: "entered" });
      });
    } finally {
      await site.close();
    }
  });

  it("a fresh start is left when the ready text appears, even at the same address", async () => {
    const site = await startSite({ "/": welcomePage("reveal"), "/app": APP_PAGE });
    try {
      await withTree(site, { card: screenCard(), fresh: FRESH }, async (listener) => {
        expect(await listener.finished()).toEqual({ ok: false, found: "entered" });
      });
    } finally {
      await site.close();
    }
  });

  it("with a saved profile the fresh start is ignored: the welcome page is never opened", async () => {
    let welcomeHits = 0;
    const site = await startSite({
      "/": () => {
        welcomeHits += 1;
        return welcomePage("navigate");
      },
      "/app": APP_PAGE,
    });
    const folder = mkdtempSync(join(tmpdir(), "noctule-arrive-"));
    try {
      await withTree(site, { card: screenCard(), fresh: FRESH, profile: folder }, async () => {
        expect(welcomeHits).toBe(0);
      });
    } finally {
      await site.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("an address the start page changed by itself is not the click's doing", async () => {
    // The page moves its own address as it loads, before any step runs; the
    // button only uncovers the ready text 300 ms later. The wait must take
    // its address after the welcome text showed, and then hold out for what
    // the click does, or the app is opened before it was entered.
    const moving = `<!doctype html>
<html>
<head><title>welcome</title></head>
<body>
  <h1>WELCOME</h1>
  <button id="demo">Try the demo</button>
  <section id="app" hidden><span>${READY}</span></section>
  <script>
    history.replaceState(null, "", "/moved");
    document.getElementById("demo").addEventListener("click", () => {
      setTimeout(() => {
        localStorage.setItem("entered", "entered");
        document.getElementById("app").hidden = false;
      }, 300);
    });
  </script>
</body>
</html>`;
    const site = await startSite({ "/": moving, "/app": APP_PAGE });
    try {
      await withTree(site, { card: screenCard(), fresh: FRESH }, async (listener) => {
        expect(await listener.finished()).toEqual({ ok: false, found: "entered" });
      });
    } finally {
      await site.close();
    }
  });

  it("refuses to start when the job is already done after the arrival", async () => {
    const site = await startSite({ "/": welcomePage("navigate"), "/app": APP_PAGE });
    try {
      await withTree(
        site,
        {
          card: parseCard(
            {
              id: "arrive-done-test",
              goal: "already done",
              start: "/app",
              ready: { text: READY },
              mouse: [{ click: "text(READY)" }],
              target: "text(READY)",
              mustHear: ["entry"],
              finished: { there: "text(READY)", after: "reload" },
            },
            "test",
          ),
          fresh: FRESH,
        },
        async () => undefined,
      );
      throw new Error("the listener should have refused to start");
    } catch (error) {
      expect((error as Error).message).toContain("already finished before anyone started");
    } finally {
      await site.close();
    }
  });

  it("a welcome page that is never left is an error, not a pass", async () => {
    const stuck = `<!doctype html>
<html>
<head><title>welcome</title></head>
<body>
  <h1>WELCOME</h1>
  <button id="demo">Try the demo</button>
</body>
</html>`;
    const site = await startSite({ "/": stuck, "/app": APP_PAGE });
    const bench = await openBrowser();
    try {
      const base = { url: `${site.origin}/app`, ready: READY, prepare: [], card: screenCard() };
      // Without a fresh start the card's page is opened as today.
      await arrive(bench.page, base);
      // With one, a page that never leaves is an error within the wait.
      await expect(arrive(bench.page, { ...base, fresh: FRESH, moveMs: 400 })).rejects.toThrow(
        /stayed on .* and the ready text "READY" never showed/,
      );
    } finally {
      await bench.close();
      await site.close();
    }
  });
});
