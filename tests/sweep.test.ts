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
import { sweep } from "../src/senses/job.ts";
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

  it("a treegrid whose rows hold drag buttons: the row is arrived at, Enter opens it", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span>
          <div role="treegrid" aria-label="Accounts">
            <div role="row" tabindex="0" id="ally"><span data-testid="text">Ally Savings</span><button>Drag Ally Savings</button></div>
            <div role="row" tabindex="0" id="hsbc"><span data-testid="text">HSBC</span><button>Drag HSBC</button></div>
          </div>
          <span data-testid="done" hidden>Opened</span>
          <script>
            const rows = [document.getElementById("ally"), document.getElementById("hsbc")];
            document.querySelector('[role=treegrid]').addEventListener("keydown", (event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                const at = rows.indexOf(document.activeElement);
                if (at >= 0) rows[(at + 1) % rows.length].focus();
              }
            });
            for (const row of rows) {
              row.addEventListener("keydown", (event) => {
                if (event.key === "Enter") document.querySelector('[data-testid=done]').hidden = false;
              });
            }
          </script>
        </body>`,
      },
      (page) =>
        sweep(
          page,
          card("text(Ally Savings)", ["Ally Savings"], { screen: "/page", shows: "done" }),
          [],
          SMALL_LIMITS,
        ),
    );
    expect(result.result).toBe("finished");
    expect(result.route?.at(-1)).toBe("Enter");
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
  }, 60_000);
});

// A table the way large apps build one: one Tab stop, Enter goes in, Tab moves
// through the cells, Escape comes out, and only Space ticks a row.
const TABLE = (named: boolean) => `<body><span>READY</span><button>Before</button>
  <button data-testid="bulk" hidden>1 picked</button>
  <div data-testid="table" tabindex="0">
    ${["Tea", "Oat milk"]
      .map(
        (name) => `<div data-testid="row"><span data-testid="item-name">${name}</span>
          <div data-testid="tick" tabindex="0"${named ? ` role="checkbox" aria-label="Pick ${name}"` : ""}></div>
          <div data-testid="word" tabindex="0">${name}</div></div>`,
      )
      .join("")}
  </div><button>After</button><span data-testid="done" hidden>Done</span>
  <script>
    const table = document.querySelector("[data-testid=table]");
    const cells = [...table.querySelectorAll("[tabindex]")];
    const bulk = document.querySelector("[data-testid=bulk]");
    let inside = false;
    table.addEventListener("keydown", (event) => {
      const at = cells.indexOf(document.activeElement);
      if (!inside) {
        if (event.key === "Enter") { inside = true; cells[0].focus(); }
        if (event.key === "Tab") { event.preventDefault(); (event.shiftKey ? document.querySelector("button") : document.querySelector("[data-testid=table] + button")).focus(); }
        return;
      }
      if (event.key === "Escape") { inside = false; table.focus(); }
      if (event.key === "Tab" || event.key === "Enter") { event.preventDefault(); cells[Math.min(at + 1, cells.length - 1)].focus(); }
      if (event.key === " " && at === 2) { event.preventDefault(); bulk.hidden = false; }
    });
    bulk.addEventListener("click", () => { document.querySelector("[data-testid=done]").hidden = false; });
  </script></body>`;

describe("a table that is one Tab stop", () => {
  const ROOM: WalkLimits = { tabs: 20, arrows: 2 };
  const job = (): JobCard => ({
    ...card("row(Oat milk) > tick", ["Oat milk"], { screen: "/page", shows: "done" }),
    mouse: [{ click: "row(Oat milk) > tick" }, { click: "bulk" }],
  });

  it("is gone into with Enter, left with Escape, and the job is finished", async () => {
    const result = await inSweep({ "/page": TABLE(true) }, (page) => sweep(page, job(), [], ROOM));
    expect(result.result).toBe("finished");
    expect(result.route?.slice(0, 5)).toEqual(["Tab x 2", "Enter", "Tab x 2", "Space", "Escape"]);
    // The Enter that goes in is part of the way: the walk arrives after it.
    expect(result.arriveAt).toBe(2);
    expect(result.later?.at(-1)?.name).toBe("1 picked");
  });

  it("a cell with no name is reached and silent, never called unreachable", async () => {
    const result = await inSweep({ "/page": TABLE(false) }, (page) => sweep(page, job(), [], ROOM));
    expect(result.result).toBe("reached_but_silent");
  });

  it("the words of a cell turned into a field are still arrived at, and its value is heard", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span><div data-testid="row"><div tabindex="0" id="cell"><span data-testid="price">2.10</span></div></div>
          <span data-testid="done" hidden>Done</span>
          <script>document.getElementById("cell").addEventListener("focus", (event) => {
            const cell = event.target; cell.removeAttribute("tabindex"); cell.innerHTML = '<input value="2.10">';
            cell.firstChild.focus();
            cell.firstChild.addEventListener("keydown", (key) => { if (key.key === "Enter") document.querySelector("[data-testid=done]").hidden = false; });
          });</script></body>`,
      },
      (page) => sweep(page, card("price", ["2.10"], { screen: "/page", shows: "done" }), [], ROOM),
    );
    expect(result.result).toBe("finished");
  });

  it("what only Shift+Tab stops at is reached from the end of the page", async () => {
    const result = await inSweep(
      {
        "/page": `<body><span>READY</span><button>First</button><button data-testid="go">Go</button><button>Last</button>
          <span data-testid="done" hidden>Done</span>
          <script>
            const [first, go, last] = document.querySelectorAll("button");
            first.addEventListener("keydown", (event) => { if (event.key === "Tab" && !event.shiftKey) { event.preventDefault(); last.focus(); } });
            go.addEventListener("click", () => { document.querySelector("[data-testid=done]").hidden = false; });
          </script></body>`,
      },
      (page) => sweep(page, card("go", ["Go"], { screen: "/page", shows: "done" }), [], ROOM),
    );
    expect(result.result).toBe("finished");
    expect(result.route).toEqual(["Shift+Tab x 2", "Enter"]);
  });
});
