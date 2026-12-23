// Tests for src/senses/job.ts with real headless Chromium: the four demo jobs
// decided by keys alone, then small pages for one behaviour at a time. Every
// test gets its own site or demo server and its own browser, and cleans both
// up. The limits are a parameter, so the small pages stay quick.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import { loadApp } from "../src/jobs/app.ts";
import type { JobCard } from "../src/jobs/card.ts";
import { variationCard } from "../src/jobs/views.ts";
import { openAgain, type SweepResult, sweep } from "../src/senses/job.ts";
import { expandKeys, replay } from "../src/senses/replay.ts";
import type { WalkLimits } from "../src/senses/sweep.ts";
import { type Route, startSite } from "./helpers/site.ts";

const DEMO = fileURLToPath(new URL("../demo-app", import.meta.url));
const JOBS = fileURLToPath(new URL("../demo-app/jobs", import.meta.url));

function demoCard(id: string): JobCard {
  return JSON.parse(readFileSync(`${JOBS}/${id}.json`, "utf8")) as JobCard;
}

const APP = loadApp(DEMO);

// The till's round is short: a handful of stops.
const DEMO_LIMITS: WalkLimits = { tabs: 40, arrows: 4 };

async function withDemo<T>(run: (page: Page) => Promise<T>): Promise<T> {
  const demo = await startDemo();
  const browser = await openBrowser();
  try {
    await openPage(browser.page, new URL("/", demo.url).toString(), { text: "Oat milk" });
    return await run(browser.page);
  } finally {
    await browser.close();
    await demo.close();
  }
}

describe("sweep on the demo till", () => {
  it("adding an item is finished, with the keys it took", async () => {
    const result = await withDemo((page) =>
      sweep(page, demoCard("till-add-item"), APP.shortcuts, DEMO_LIMITS),
    );
    expect(result.result).toBe("finished");
    expect(result.route).toBeDefined();
    expect(result.route?.at(-1)).toBe("Enter");
    expect(result.fullRound).toBe(false);
  });

  it("changing the price is never_reached: the price has no way for keys", async () => {
    const result = await withDemo((page) =>
      sweep(page, demoCard("till-change-price"), APP.shortcuts, DEMO_LIMITS),
    );
    expect(result.result).toBe("never_reached");
    expect(result.fullRound).toBe(true);
    expect(result.sentence).toContain("all the way round");
    expect(result.sentence).toContain("Oat milk");
  });

  it("removing a line is never_reached: the remove cross has no way for keys", async () => {
    const result = await withDemo((page) =>
      sweep(page, demoCard("till-remove-line"), APP.shortcuts, DEMO_LIMITS),
    );
    expect(result.result).toBe("never_reached");
    expect(result.fullRound).toBe(true);
  });

  it("opening the sales list is reached_but_dead: Tab gets there, no key does the job", async () => {
    const result = await withDemo((page) =>
      sweep(page, demoCard("till-open-sales"), APP.shortcuts, DEMO_LIMITS),
    );
    expect(result.result).toBe("reached_but_dead");
    expect(result.sentence).toContain("Open today's sales");
  });
});

// A card with only what sweep() reads.
function card(target: string, mustHear: string[], finished: JobCard["finished"]): JobCard {
  return {
    id: "sweep-test",
    goal: "sweep test",
    start: "/page",
    ready: { text: "READY" },
    mouse: [{ click: target }],
    target,
    mustHear,
    finished,
  };
}

// The small pages walk only a few stops and try a few arrows.
const SMALL_LIMITS: WalkLimits = { tabs: 8, arrows: 2 };

async function inSweep<T>(
  routes: Record<string, Route>,
  run: (page: Page) => Promise<T>,
  ready = "READY",
): Promise<T> {
  const site = await startSite(routes);
  const browser = await openBrowser();
  try {
    await openPage(browser.page, `${site.origin}/page`, { text: ready });
    return await run(browser.page);
  } finally {
    await browser.close();
    await site.close();
  }
}

describe("sweep on small pages", () => {
  it("a job that is already done proves nothing: an error, never a pass", async () => {
    const done = `<body><span>READY</span><span data-testid="done">Done</span></body>`;
    await expect(
      inSweep({ "/page": done }, (page) =>
        sweep(page, card("done", [], { screen: "/page", shows: "done" }), [], SMALL_LIMITS),
      ),
    ).rejects.toThrow("already finished before anyone started");
  });

  it("reached and the job works, but the thing has no name: reached_but_silent", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <div role="button" tabindex="0" data-testid="go"></div>
          <span data-testid="done" hidden>Done</span>
          <script>
            const go = document.querySelector('[data-testid=go]');
            go.addEventListener("keydown", (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                document.querySelector('[data-testid=done]').hidden = false;
              }
            });
          </script>
        </body>`,
      },
      (page) => sweep(page, card("go", ["Go"], { screen: "/page", shows: "done" }), [], SMALL_LIMITS),
    );
    expect(result.result).toBe("reached_but_silent");
    expect(result.sentence).toContain('what was said was ""');
  });

  it("reached and named, but no key does anything: reached_but_dead", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <div role="button" tabindex="0" data-testid="go">Open</div>
          <span data-testid="done" hidden>Done</span>
          <script>
            document.querySelector('[data-testid=go]').addEventListener("click", () => {
              document.querySelector('[data-testid=done]').hidden = false;
            });
          </script>
        </body>`,
      },
      (page) => sweep(page, card("go", ["Open"], { screen: "/page", shows: "done" }), [], SMALL_LIMITS),
    );
    expect(result.result).toBe("reached_but_dead");
  });

  it("a published shortcut finishes the job when Tab cannot get there", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <span data-testid="sales-list" hidden>Today's sales</span>
          <script>
            document.addEventListener("keydown", (event) => {
              if (event.key === "F2") document.querySelector('[data-testid=sales-list]').hidden = false;
            });
          </script>
        </body>`,
      },
      (page) =>
        sweep(
          page,
          card("sales-list", [], { screen: "/page", shows: "sales-list" }),
          [{ key: "F2", does: "open the sales list" }],
          SMALL_LIMITS,
        ),
    );
    expect(result.result).toBe("finished");
    expect(result.route).toEqual(["F2"]);
  });

  it("Space does the job when Enter does nothing", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <div role="button" tabindex="0" data-testid="go">Toggle</div>
          <span data-testid="done" hidden>Done</span>
          <script>
            document.querySelector('[data-testid=go]').addEventListener("keydown", (event) => {
              if (event.key === " ") {
                event.preventDefault();
                document.querySelector('[data-testid=done]').hidden = false;
              }
            });
          </script>
        </body>`,
      },
      (page) => sweep(page, card("go", ["Toggle"], { screen: "/page", shows: "done" }), [], SMALL_LIMITS),
    );
    expect(result.result).toBe("finished");
    // The Enter try is written down too, but Space is what finished it.
    expect(result.route?.at(-1)).toBe("Space");
  });

  it("a later click step that Tab cannot reach leaves the job dead", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <div role="button" tabindex="0" data-testid="go">Open</div>
          <span data-testid="done" hidden>Done</span>
          <script>
            document.querySelector('[data-testid=go]').addEventListener("keydown", (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                document.querySelector('[data-testid=done]').hidden = false;
              }
            });
          </script>
        </body>`,
      },
      (page) =>
        sweep(
          page,
          {
            ...card("go", ["Open"], { screen: "/page", shows: "done" }),
            mouse: [{ click: "go" }, { click: "done" }],
          },
          [],
          SMALL_LIMITS,
        ),
    );
    expect(result.result).toBe("reached_but_dead");
    expect(result.sentence).toContain("could not be reached");
  });
});

describe("expandKeys", () => {
  it("expands repeats into single presses and keeps typed text whole", () => {
    expect(expandKeys(["Tab x 3", "Enter", '"100"'])).toEqual(["Tab", "Tab", "Tab", "Enter", '"100"']);
  });

  it("refuses what it does not know", () => {
    expect(() => expandKeys(["Tab x 0"])).toThrow(/whole number/);
    expect(() => expandKeys(["type the price"])).toThrow(/not a key/);
  });
});

// The review fixes, each on a page that shows exactly that behaviour.
describe("sweep, reviewed", () => {
  it("the Tabs of a later click belong in the route, and the route replays", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <div role="button" tabindex="0" data-testid="one">First</div>
          <div role="button" tabindex="0" data-testid="two">Second</div>
          <span data-testid="done" hidden>Done</span>
          <script>
            for (const one of ["one", "two"]) {
              document.querySelector('[data-testid=' + one + ']').addEventListener("keydown", (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  if (one === "two") document.querySelector('[data-testid=done]').hidden = false;
                }
              });
            }
          </script>
        </body>`,
      },
      async (page) => {
        const walked = await sweep(
          page,
          {
            ...card("one", ["First"], { screen: "/page", shows: "done" }),
            mouse: [{ click: "one" }, { click: "two" }],
          },
          [],
          SMALL_LIMITS,
        );
        expect(walked.result).toBe("finished");
        // The first click's Enter changes nothing here, so Space follows it.
        expect(walked.route?.join(" ")).toBe("Tab Enter Space Tab Enter");
        return replay(
          page,
          {
            ...card("one", ["First"], { screen: "/page", shows: "done" }),
            mouse: [{ click: "one" }, { click: "two" }],
          },
          walked.route ?? [],
        );
      },
    );
    expect(result.ok).toBe(true);
  });

  it("a page that changes by itself: the job is tried once more with Space before dead", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <div role="button" tabindex="0" data-testid="go">Toggle</div>
          <span data-testid="done" hidden>Done</span>
          <span data-testid="clock">0</span>
          <script>
            document.querySelector('[data-testid=go]').addEventListener("keydown", (event) => {
              if (event.key === " ") {
                event.preventDefault();
                document.querySelector('[data-testid=done]').hidden = false;
              }
            });
            let ticks = 0;
            setInterval(() => {
              ticks += 1;
              document.querySelector('[data-testid=clock]').textContent = String(ticks);
            }, 50);
          </script>
        </body>`,
      },
      (page) => sweep(page, card("go", ["Toggle"], { screen: "/page", shows: "done" }), [], SMALL_LIMITS),
    );
    expect(result.result).toBe("finished");
    expect(result.route?.at(-1)).toBe("Space");
  });

  it("a shortcut that only brings us near: the way on is walked from there", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <div role="button" tabindex="0" data-testid="next" hidden>Next</div>
          <span data-testid="done" hidden>Done</span>
          <script>
            document.addEventListener("keydown", (event) => {
              if (event.key === "F2") document.querySelector('[data-testid=next]').hidden = false;
            });
            document.querySelector('[data-testid=next]').addEventListener("keydown", (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                document.querySelector('[data-testid=done]').hidden = false;
              }
            });
          </script>
        </body>`,
      },
      (page) =>
        sweep(
          page,
          card("next", ["Next"], { screen: "/page", shows: "done" }),
          [{ key: "F2", does: "show the next step" }],
          SMALL_LIMITS,
        ),
    );
    expect(result.result).toBe("finished");
    expect(result.route?.at(0)).toBe("F2");
    expect(result.route).toContain("Tab");
  });

  it("typed text is written in double quotes in the route", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <input aria-label="Amount" data-testid="amount" value="">
          <span data-testid="done" hidden></span>
          <script>
            const input = document.querySelector('[data-testid=amount]');
            input.addEventListener("keydown", (event) => {
              if (event.key === "Enter") {
                const done = document.querySelector('[data-testid=done]');
                done.textContent = input.value;
                done.hidden = false;
              }
            });
          </script>
        </body>`,
      },
      (page) =>
        sweep(
          page,
          {
            ...card("amount", ["Amount"], { screen: "/page", shows: "done", equals: "100" }),
            mouse: [{ click: "amount" }, { type: "100" }, { press: "Enter" }],
          },
          [],
          SMALL_LIMITS,
        ),
    );
    expect(result.result).toBe("finished");
    expect(result.route?.at(-2)).toBe('"100"');
  });

  it("a route found on the demo till replays three times", async () => {
    await withDemo(async (page) => {
      const card = demoCard("till-add-item");
      const result = await sweep(page, card, APP.shortcuts, DEMO_LIMITS);
      expect(result.result).toBe("finished");
      const route = result.route ?? [];
      for (let n = 0; n < 3; n += 1) {
        const again = await replay(page, card, route);
        expect(again.ok, again.sentence).toBe(true);
      }
    });
  });
});

// A copy of the demo till with till.js changed by text replacement. The site
// serves the three files the page names; the state is the till's own seed.
const TILL = fileURLToPath(new URL("../demo-app", import.meta.url));

function tillWith(replacements: [string, string][]): Record<string, Route> {
  let js = readFileSync(`${TILL}/till.js`, "utf8");
  for (const [from, to] of replacements) {
    if (!js.includes(from)) throw new Error(`the till changed under the test: "${from}" is not in till.js`);
    js = js.replace(from, to);
  }
  return {
    "/": readFileSync(`${TILL}/index.html`, "utf8"),
    "/till.js": js,
    "/till.css": readFileSync(`${TILL}/till.css`, "utf8"),
  };
}

const CLICK_LINE = '  cell.addEventListener("click", () => openPriceInput(cell, item));';

// The price takes keys: role, tabindex, a name, Enter and Space.
const KEYED_PRICE: [string, string] = [
  CLICK_LINE,
  `  cell.tabIndex = 0;
  cell.setAttribute("role", "button");
  cell.setAttribute("aria-label", "Price of " + item.name);
  cell.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPriceInput(cell, item);
    }
  });
${CLICK_LINE}`,
];

const UNNAMED_PRICE: [string, string] = [
  CLICK_LINE,
  `  cell.tabIndex = 0;
  cell.setAttribute("role", "button");
  cell.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPriceInput(cell, item);
    }
  });
${CLICK_LINE}`,
];

const OAT_ONLY_PRICE: [string, string] = [
  CLICK_LINE,
  `  cell.tabIndex = 0;
  cell.setAttribute("role", "button");
  cell.setAttribute("aria-label", "Price of " + item.name);
  cell.addEventListener("keydown", (event) => {
    if (item.name !== "Oat milk") return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPriceInput(cell, item);
    }
  });
${CLICK_LINE}`,
];

const PRICE_LIMITS: WalkLimits = { tabs: 40, arrows: 4 };

async function onTill<T>(replacements: [string, string][], run: (page: Page) => Promise<T>): Promise<T> {
  // The till copy keeps the demo's own files and its own ready text.
  return inSweep(tillWith(replacements), run, "Oat milk");
}

describe("sweep on a mutated till", () => {
  it("a price with role, tabindex, name and Enter or Space is finished", async () => {
    const result = await onTill([KEYED_PRICE], (page) =>
      sweep(page, demoCard("till-change-price"), APP.shortcuts, PRICE_LIMITS),
    );
    expect(result.result).toBe("finished");
    expect(result.route).toContain('"2.10"');
  });

  it("a price with only a label is still never_reached", async () => {
    const result = await onTill(
      [[CLICK_LINE, `  cell.setAttribute("aria-label", "Price of " + item.name);\n${CLICK_LINE}`]],
      (page) => sweep(page, demoCard("till-change-price"), APP.shortcuts, PRICE_LIMITS),
    );
    expect(result.result).toBe("never_reached");
    expect(result.fullRound).toBe(true);
  });

  it("a price with keys but no name is reached_but_silent", async () => {
    const result = await onTill([UNNAMED_PRICE], (page) =>
      sweep(page, demoCard("till-change-price"), APP.shortcuts, PRICE_LIMITS),
    );
    expect(result.result).toBe("reached_but_silent");
    expect(result.sentence).toContain('what was said was "£2.10"');
  });

  it("only Oat milk repaired: finished for the card, not for its variation", async () => {
    const { own, varied } = await onTill([OAT_ONLY_PRICE], async (page) => {
      const card = demoCard("till-change-price");
      const own = await sweep(page, card, APP.shortcuts, PRICE_LIMITS);
      // A fresh till for the variation, so the card's change is not in it.
      await openAgain(page, page.url(), card);
      const varied: SweepResult = await sweep(page, variationCard(card), APP.shortcuts, PRICE_LIMITS);
      return { own, varied };
    });
    expect(own.result).toBe("finished");
    expect(varied.result).toBe("reached_but_dead");
  });
});
