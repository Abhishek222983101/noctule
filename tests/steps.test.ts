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
      const attempt = runMouse(browser.page, [{ click: "row(No such) > price" }]);
      await expect(attempt).rejects.toThrow(/step 1 .*row\(No such\).*no visible matches/);
    } finally {
      await browser.close();
    }
  });

  it("the step number counts the steps before the failing one", async () => {
    const browser = await openBrowser();
    try {
      await openPage(browser.page, url, { text: "Oat milk" });
      const attempt = runMouse(browser.page, [
        { click: "row(Oat milk) > add" },
        { click: "row(No such) > price" },
      ]);
      await expect(attempt).rejects.toThrow(/step 2/);
    } finally {
      await browser.close();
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
      const attempt = runMouse(browser.page, [{ click: "row(Gift) > budget" }]);
      await expect(attempt).rejects.toThrow(/step 1 .*2 visible matches/);
    } finally {
      await browser.close();
      await site.close();
    }
  });
});
