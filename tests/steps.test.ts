// Tests for src/jobs/steps.ts: click, type and press through the real mouse
// and keyboard, on the demo till and a page with an ambiguous row.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import type { JobCard } from "../src/jobs/card.ts";
import { finished } from "../src/jobs/finished.ts";
import { runMouse } from "../src/jobs/steps.ts";
import { startSite } from "./helpers/site.ts";

const JOBS = fileURLToPath(new URL("../demo-app/jobs", import.meta.url));

function demoCard(id: string): JobCard {
  return JSON.parse(readFileSync(`${JOBS}/${id}.json`, "utf8")) as JobCard;
}

const TILL: JobCard = demoCard("till-change-price");

describe("runMouse on the demo till", () => {
  let url: string;
  let close: () => Promise<void>;

  beforeEach(async () => {
    const demo = await startDemo();
    url = `${demo.url}/`;
    close = demo.close;
  });

  afterEach(async () => {
    await close();
  });

  it("click, type and press finish the job by mouse", async () => {
    const browser = await openBrowser();
    try {
      await openPage(browser.page, url, { text: "Oat milk" });
      await runMouse(browser.page, TILL.mouse);
      const result = await finished(browser.page, TILL, url);
      expect(result.ok).toBe(true);
      expect(result.found).toBe("£2.10");
    } finally {
      await browser.close();
    }
  });

  it("press reaches what has focus: Escape puts the old price back", async () => {
    const browser = await openBrowser();
    try {
      await openPage(browser.page, url, { text: "Oat milk" });
      await runMouse(browser.page, [
        { click: "row(Oat milk) > price" },
        { type: "junk" },
        { press: "Escape" },
      ]);
      const result = await finished(browser.page, TILL, url);
      expect(result.ok).toBe(false);
      expect(result.found).toBe("£1.85");
    } finally {
      await browser.close();
    }
  });

  it("a click that matches nothing throws with the step's number and address", async () => {
    const browser = await openBrowser();
    try {
      await openPage(browser.page, url, { text: "Oat milk" });
      const attempt = runMouse(browser.page, [{ click: "row(No such) > price" }], { appearMs: 200 });
      await expect(attempt).rejects.toThrow(/step 1 .*row\(No such\).*no visible matches/);
    } finally {
      await browser.close();
    }
  });

  it("the step number counts the steps before the failing one", async () => {
    const browser = await openBrowser();
    try {
      await openPage(browser.page, url, { text: "Oat milk" });
      const attempt = runMouse(
        browser.page,
        [{ click: "row(Oat milk) > add" }, { click: "row(No such) > price" }],
        { appearMs: 200 },
      );
      await expect(attempt).rejects.toThrow(/step 2/);
    } finally {
      await browser.close();
    }
  });
});

// The tick box exists only while the mouse is over it, and hovering replaces
// it with a new node: the old one never counts a click, the new one does.
const HOVER_PAGE =
  '<body><div id="count">0</div><div>' +
  '<button type="button" id="tick">Tick</button>' +
  "</div><script>" +
  "  let clicks = 0;" +
  '  const counter = document.getElementById("count");' +
  "  function wire(node, redraws) {" +
  '    node.addEventListener("mouseenter", () => {' +
  "      if (!redraws) return;" +
  '      const next = document.createElement("button");' +
  '      next.type = "button";' +
  '      next.textContent = "Tick";' +
  "      node.replaceWith(next);" +
  "      wire(next, false);" +
  "    });" +
  "    if (!redraws) {" +
  '      node.addEventListener("click", () => {' +
  "        clicks += 1;" +
  "        counter.textContent = String(clicks);" +
  "      });" +
  "    }" +
  "  }" +
  '  wire(document.getElementById("tick"), true);' +
  "</script></body>";

describe("runMouse on a page that redraws the box on hover", () => {
  it("clicks the box the hover drew, and only that one counts", async () => {
    const site = await startSite({ "/hover": HOVER_PAGE });
    const browser = await openBrowser();
    try {
      await openPage(browser.page, `${site.origin}/hover`, { text: "Tick" });
      await runMouse(browser.page, [{ click: "button(Tick)" }]);
      expect(await browser.page.locator("#count").innerText()).toBe("1");
    } finally {
      await browser.close();
      await site.close();
    }
  });
});

describe("the screen rule reads what shows", () => {
  it("takes the new address kinds in shows, like a first-step button", async () => {
    const site = await startSite({
      "/filter": '<body><button type="button">Delete filter</button></body>',
    });
    const browser = await openBrowser();
    try {
      await openPage(browser.page, `${site.origin}/filter`, { text: "Delete filter" });
      const card: JobCard = {
        ...TILL,
        finished: { screen: "/filter", shows: "button(Delete filter)" },
      };
      const result = await finished(browser.page, card, site.origin);
      expect(result.ok).toBe(true);
      expect(result.found).toBe("/filter");
      expect(result.sentence).toContain("button(Delete filter)");
    } finally {
      await browser.close();
      await site.close();
    }
  });
});

// A page that keeps a key pressed too soon after the last one: keys typed
// with no pause between them are dropped, keys with a pause are kept.
const QUICK_PAGE =
  '<body><input id="box" data-testid="box" /><div id="lost">0</div><div id="value"></div><script>' +
  '  const box = document.getElementById("box");' +
  "  let last = 0;" +
  '  box.addEventListener("input", () => {' +
  "    const now = Date.now();" +
  "    if (now - last < 25) {" +
  '      document.getElementById("lost").textContent = String(Number(document.getElementById("lost").textContent) + 1);' +
  '      box.value = "";' +
  "      return;" +
  "    }" +
  "    last = now;" +
  '    document.getElementById("value").textContent = box.value;' +
  "  });" +
  "</script></body>";

// Clicking the first button draws the second one 800 ms later: the next
// click must wait for it instead of saying it is not there.
const LATE_PAGE =
  '<body><div id="count">0</div><button type="button" id="open">Open</button><script>' +
  '  const counter = document.getElementById("count");' +
  '  document.getElementById("open").addEventListener("click", () => {' +
  "    setTimeout(() => {" +
  '      const box = document.createElement("button");' +
  '      box.type = "button";' +
  '      box.textContent = "Shown";' +
  '      box.addEventListener("click", () => {' +
  "        counter.textContent = String(Number(counter.textContent) + 1);" +
  "      });" +
  "      document.body.appendChild(box);" +
  "    }, 800);" +
  "  });" +
  "</script></body>";

describe("runMouse at a person's pace", () => {
  it("waits for a thing the click before it draws", async () => {
    const site = await startSite({ "/late": LATE_PAGE });
    const browser = await openBrowser();
    try {
      await openPage(browser.page, `${site.origin}/late`, { text: "Open" });
      await runMouse(browser.page, [{ click: "button(Open)" }, { click: "button(Shown)" }]);
      expect(await browser.page.locator("#count").innerText()).toBe("1");
    } finally {
      await browser.close();
      await site.close();
    }
  });

  it("types with a pause, so the page keeps every key", async () => {
    const site = await startSite({ "/quick": QUICK_PAGE });
    const browser = await openBrowser();
    try {
      await openPage(browser.page, `${site.origin}/quick`, { text: "" });
      await runMouse(browser.page, [{ click: "box" }, { type: "cheese" }]);
      expect(await browser.page.locator("#value").innerText()).toBe("cheese");
      expect(await browser.page.locator("#lost").innerText()).toBe("0");
    } finally {
      await browser.close();
      await site.close();
    }
  });
});

describe("runMouse on an ambiguous page", () => {
  it("a click that matches two rows throws with both facts, never a guess", async () => {
    const site = await startSite({
      "/rows":
        "<body><ul>" +
        '<li data-testid="row"><span data-testid="item-name">Gift</span><span data-testid="budget">100.00</span></li>' +
        '<li data-testid="row"><span data-testid="item-name">Gift</span><span data-testid="budget">100.00</span></li>' +
        "</ul></body>",
    });
    const browser = await openBrowser();
    try {
      await openPage(browser.page, `${site.origin}/rows`, { text: "Gift" });
      const attempt = runMouse(browser.page, [{ click: "row(Gift) > budget" }], { appearMs: 200 });
      await expect(attempt).rejects.toThrow(/step 1 .*2 visible matches/);
    } finally {
      await browser.close();
      await site.close();
    }
  });
});
