// Tests for the walk of src/senses/sweep.ts with real headless Chromium: can
// Tab (and the arrows inside widgets) reach the thing the card points at? Each
// test gets its own site and its own browser, and cleans both up.
import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import type { JobCard } from "../src/jobs/card.ts";
import { SWEEP_LIMITS, walk } from "../src/senses/sweep.ts";
import { type Route, startSite } from "./helpers/site.ts";

// The pages here need only a few stops, so the limits stay small; the limits
// are a parameter, and the real ones are the sweep's own.
const LIMIT = { tabs: 30, arrows: 4 };

// walk() only reads the target and the id of a card; the rest is filler.
function card(target: string): JobCard {
  return {
    id: "walk-test",
    goal: "walk test",
    start: "/page",
    ready: { text: "READY" },
    mouse: [],
    target,
    mustHear: [],
    finished: { read: "value", equals: "value", after: "reload" },
  };
}

async function inWalk<T>(routes: Record<string, Route>, run: (page: Page) => Promise<T>): Promise<T> {
  const site = await startSite(routes);
  const browser = await openBrowser();
  try {
    await openPage(browser.page, `${site.origin}/page`, { text: "READY" });
    return await run(browser.page);
  } finally {
    await browser.close();
    await site.close();
  }
}

describe("walk", () => {
  it("plain Tab reaches a button", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span><input aria-label="Item"><button>Pay</button></body>`,
      },
      (page) => walk(page, card("button(Pay)"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(true);
    expect(result.fullRound).toBe(false);
    expect(result.heard[0]?.key).toBe("start");
    const last = result.heard[result.heard.length - 1];
    expect(last?.key).toBe("Tab");
    expect(last?.name).toBe("Pay");
    expect(last?.role).toBe("button");
  });

  it("focus already on the target arrives before any key", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span><div data-testid="row"><span data-testid="item-name">Oat milk</span><input data-testid="price" value="2.10" autofocus></div></body>`,
      },
      (page) => walk(page, card("row(Oat milk) > price"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(true);
    expect(result.heard).toHaveLength(1);
    expect(result.heard[0]?.key).toBe("start");
  });

  it("the smallest focusable thing around the target arrives", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <div data-testid="row" tabindex="0"><span data-testid="item-name">Oat milk</span><span data-testid="price" tabindex="-1">2.10</span></div>
          <div data-testid="row"><span data-testid="item-name">Tea</span><input data-testid="price" value="1.00"></div>
        </body>`,
      },
      (page) => walk(page, card("row(Oat milk) > price"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(true);
    // The first Tab lands on the row itself, which holds the price and no
    // other row: that is arrival, not a stop to walk past.
    expect(result.heard).toHaveLength(2);
    expect(result.heard[1]?.name).toContain("Oat milk");
    expect(result.heard[1]?.role).toBe("generic");
  });

  it("arrows walk inside a listbox to an item Tab cannot name", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <ul role="listbox" aria-label="Items">
            <li role="option" data-testid="line" tabindex="-1">Tea</li>
            <li role="option" data-testid="line" tabindex="0">Oat milk</li>
            <li role="option" data-testid="line" tabindex="-1">Bread</li>
          </ul>
          <script>
            const box = document.querySelector('[role=listbox]');
            box.addEventListener('keydown', (event) => {
              if (event.key !== 'ArrowDown') return;
              event.preventDefault();
              const options = [...box.querySelectorAll('[role=option]')];
              const at = options.indexOf(document.activeElement);
              options[Math.min(at + 1, options.length - 1)].focus();
            });
          </script>
        </body>`,
      },
      (page) => walk(page, card("line(Bread)"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(true);
    const last = result.heard[result.heard.length - 1];
    expect(last?.key).toBe("ArrowDown");
    expect(last?.name).toBe("Bread");
    expect(last?.role).toBe("option");
  });

  it("aria-activedescendant counts as focus and the arrows move it", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <ul role="listbox" tabindex="0" aria-activedescendant="opt1" aria-label="Items">
            <li role="option" id="opt1" data-testid="line">Tea</li>
            <li role="option" id="opt2" data-testid="line">Oat milk</li>
            <li role="option" id="opt3" data-testid="line">Bread</li>
          </ul>
          <script>
            const box = document.querySelector('[role=listbox]');
            box.addEventListener('keydown', (event) => {
              if (event.key !== 'ArrowDown') return;
              event.preventDefault();
              const options = [...box.querySelectorAll('[role=option]')];
              const at = options.findIndex((one) => one.id === box.getAttribute('aria-activedescendant'));
              box.setAttribute('aria-activedescendant', options[Math.min(at + 1, options.length - 1)].id);
            });
          </script>
        </body>`,
      },
      (page) => walk(page, card("line(Bread)"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(true);
    const last = result.heard[result.heard.length - 1];
    expect(last?.key).toBe("ArrowDown");
    expect(last?.name).toBe("Bread");
  });

  it("a wrapper that also holds another row is too big and is walked past", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <div tabindex="0">
            <div data-testid="row"><span data-testid="item-name">Oat milk</span><span data-testid="price" tabindex="-1">2.10</span></div>
            <div data-testid="row"><span data-testid="item-name">Tea</span><span data-testid="price" tabindex="-1">1.00</span></div>
          </div>
        </body>`,
      },
      (page) => walk(page, card("row(Oat milk) > price"), SWEEP_LIMITS),
    );
    // Only the big wrapper is focusable, and it never counts as arrival; the
    // walk ends the round without hanging.
    expect(result.reached).toBe(false);
    expect(result.fullRound).toBe(true);
  });

  it("a focus trap ends the walk all the way round, without hanging", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span><button id="a">One</button><button id="b">Two</button>
          <script>
            document.addEventListener('keydown', (event) => {
              if (event.key !== 'Tab') return;
              event.preventDefault();
              const other = document.activeElement.id === 'a' ? document.getElementById('b') : document.getElementById('a');
              other.focus();
            });
          </script>
        </body>`,
      },
      // Nothing the trap can reach is the target, and the trap cycles for
      // ever, so the walk has to end by itself.
      (page) => walk(page, card("text(READY)"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(false);
    expect(result.fullRound).toBe(true);
    // The trap cycles through the first stop Tab landed on, so it is a round,
    // not a trap.
    expect(result.trap).toBe(false);
  });

  it("a loop that never meets the first stop is a trap", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span><button id="a">One</button><button id="b">Two</button><button id="c">Three</button>
          <script>
            const nextOf = { "": "a", a: "c", b: "c", c: "b" };
            document.addEventListener("keydown", (event) => {
              if (event.key !== "Tab") return;
              event.preventDefault();
              const next = nextOf[document.activeElement.id] ?? "c";
              document.getElementById(next).focus();
            });
          </script>
        </body>`,
      },
      (page) => walk(page, card("text(READY)"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(false);
    expect(result.fullRound).toBe(true);
    expect(result.trap).toBe(true);
  });

  it("a page that re-creates its list on every focus ends at the limit, no round", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span><div id="list"></div>
          <script>
            let busy = false;
            function render() {
              const list = document.getElementById("list");
              list.textContent = "";
              for (let n = 0; n < 6; n++) {
                const button = document.createElement("button");
                button.textContent = "Item " + (n + 1);
                list.appendChild(button);
              }
            }
            render();
            document.addEventListener("focusin", () => {
              if (busy) return;
              busy = true;
              const at = [...document.querySelectorAll("button")].indexOf(document.activeElement);
              render();
              const fresh = document.querySelectorAll("button");
              if (at >= 0 && fresh[at]) fresh[at].focus();
              busy = false;
            });
          </script>
        </body>`,
      },
      (page) => walk(page, card("text(READY)"), LIMIT),
    );
    expect(result.reached).toBe(false);
    expect(result.fullRound).toBe(false);
    expect(result.trap).toBe(false);
    expect(result.heard).toHaveLength(31);
  });

  it("native radio buttons: the arrows reach the other radios of the group", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <form>
            <label>Small <input type="radio" name="size" value="small"></label>
            <label>Medium <input type="radio" name="size" value="medium"></label>
            <label>Large <input type="radio" name="size" value="large"></label>
          </form>
        </body>`,
      },
      (page) => walk(page, card("text(Medium)"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(true);
    const last = result.heard[result.heard.length - 1];
    expect(last?.key).toBe("ArrowDown");
    expect(last?.name).toBe("Medium");
    expect(last?.role).toBe("radio");
  });

  it("a container that scrolls by itself is not the thing around the target", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <div tabindex="0" style="height: 40px; overflow: auto;">
            <span data-testid="item-name">Oat milk</span>
            <span data-testid="price" tabindex="-1">2.10</span>
            <p style="height: 200px;">filler that makes it scroll</p>
          </div>
        </body>`,
      },
      (page) => walk(page, card("price"), SWEEP_LIMITS),
    );
    expect(result.reached).toBe(false);
    expect(result.fullRound).toBe(true);
  });

  it("a page with 500 stops goes on: fullRound is false at the limit", async () => {
    const buttons = Array.from({ length: 500 }, (_, n) => `<button>Stop ${n + 1}</button>`).join("");
    const result = await inWalk({ "/page": `<body><span>READY</span>${buttons}</body>` }, (page) =>
      // A limit the page's 500 stops run past.
      walk(page, card("button(Stop 500)"), { tabs: 50, arrows: 4 }),
    );
    expect(result.reached).toBe(false);
    expect(result.fullRound).toBe(false);
    // Start, then one stop per Tab up to the limit; the page holds more stops
    // than the limit allows, so no round is ever seen.
    expect(result.heard).toHaveLength(51);
    expect(result.heard[50]?.name).toBe("Stop 50");
  });

  it("a treegrid row is arrived at even though it holds a drag button", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <div role="treegrid" aria-label="Accounts">
            <div role="row" tabindex="0"><span data-testid="text">Ally Savings</span><button>Drag Ally Savings</button></div>
            <div role="row" tabindex="0"><span data-testid="text">HSBC</span><button>Drag HSBC</button></div>
          </div>
        </body>`,
      },
      (page) => walk(page, card("text(Ally Savings)"), LIMIT),
    );
    expect(result.reached).toBe(true);
    expect(result.heard).toHaveLength(2);
    expect(result.heard[1]?.role).toBe("row");
    expect(result.heard[1]?.name).toContain("Ally Savings");
  });

  it("a big row group around the target stays not arrived", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <div role="rowgroup" tabindex="0">
            <div role="row" tabindex="0"><span data-testid="text">Ally Savings</span></div>
            <div role="row" tabindex="0"><span data-testid="text">HSBC</span></div>
          </div>
        </body>`,
      },
      (page) => walk(page, card("text(Ally Savings)"), LIMIT),
    );
    // The group is walked past; the row itself is the arrival.
    expect(result.reached).toBe(true);
    expect(result.heard).toHaveLength(3);
  });

  it("an arrow direction stops at what it already met", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span>
          <div role="treegrid" aria-label="Accounts">
            <div role="row" tabindex="0" id="r1"><span>Ally Savings</span><button id="b1">Drag Ally Savings</button></div>
            <div role="row" tabindex="0" id="r2"><span>HSBC</span><button id="b2">Drag HSBC</button></div>
          </div>
          <script>
            const rows = [document.getElementById("r1"), document.getElementById("r2")];
            const buttons = [document.getElementById("b1"), document.getElementById("b2")];
            document.querySelector('[role=treegrid]').addEventListener("keydown", (event) => {
              const at = rows.indexOf(document.activeElement);
              const bat = buttons.indexOf(document.activeElement);
              if (event.key === "ArrowDown") {
                event.preventDefault();
                if (at >= 0) rows[(at + 1) % rows.length].focus();
                else if (bat >= 0) rows[bat].focus();
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                if (at >= 0) buttons[at].focus();
                else if (bat >= 0) rows[bat].focus();
              }
            });
          </script>
        </body>`,
      },
      (page) => walk(page, card("text(READY)"), LIMIT),
    );
    // ArrowDown meets both rows and comes back; ArrowRight meets the row and
    // its button and comes back. Before the fix this page burned all 40 and
    // 40 presses.
    const arrows = result.heard.filter((stop) => stop.key.startsWith("Arrow"));
    expect(arrows).toHaveLength(4);
    expect(result.reached).toBe(false);
    expect(result.fullRound).toBe(true);
  });

  it("the walk adds no attribute to the page", async () => {
    const result = await inWalk(
      {
        "/page": `<body><span>READY</span><button>Go</button>
          <script>
            window.__mutations = [];
            new MutationObserver((records) => {
              for (const record of records) {
                if (record.type === 'attributes') window.__mutations.push(record.target.nodeName + ':' + record.attributeName);
              }
            }).observe(document, { attributes: true, subtree: true });
          </script>
        </body>`,
      },
      async (page) => {
        const walked = await walk(page, card("button(Go)"), SWEEP_LIMITS);
        expect(walked.reached).toBe(true);
        return page.evaluate(() => (window as unknown as { __mutations: string[] }).__mutations);
      },
    );
    expect(result).toEqual([]);
  });
});
