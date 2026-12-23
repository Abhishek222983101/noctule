// Tests for the Ear's reentry (src/senses/ear/box/reenter.ts) with real
// headless Chromium: the click the reentry makes must be invisible to the
// page, must leave the focus where it was, and must leave nothing behind.
import { type Browser, chromium, type Page } from "playwright";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reenter } from "../src/senses/ear/box/reenter.ts";

// The viewport's last corner holds a link and a button, so the reentry's
// click would hit them and navigate if the shield were not there. The page
// counts clicks and focus events, and shows which element has the focus.
const PAGE = `<!doctype html>
<html>
<head><title>reenter</title></head>
<body>
  <input id="field" value="75.00">
  <a id="corner-link" href="/elsewhere" style="position:fixed;right:0;bottom:0;padding:8px">corner link</a>
  <button id="corner-button" style="position:fixed;right:0;bottom:0;padding:8px;z-index:2">corner button</button>
  <script>
    window.clicks = 0;
    window.focusEvents = 0;
    // The corner link and the corner button count their own clicks and focus
    // events: what the reentry's click does to them is what must stay hidden.
    for (const id of ["corner-link", "corner-button"]) {
      const el = document.getElementById(id);
      el.addEventListener("click", () => { window.clicks += 1; });
      for (const type of ["focusin", "focusout", "focus", "blur"]) {
        el.addEventListener(type, () => { window.focusEvents += 1; });
      }
    }
  </script>
</body>
</html>`;

let browser: Browser | undefined;
let page: Page | undefined;
let address = "";

beforeEach(async () => {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 400, height: 300 } });
  page = await context.newPage();
  await page.setContent(PAGE);
  address = page.url();
});

afterEach(async () => {
  await browser?.close();
  browser = undefined;
  page = undefined;
});

// The element the page has the focus on.
const focused = async (): Promise<string | null> =>
  page?.evaluate("document.activeElement && document.activeElement.id") ?? null;

describe("the Ear's reentry", () => {
  it("click the corner without the page noticing, and hand the focus back", async () => {
    if (page === undefined) throw new Error("no page");
    await page.focus("#field");
    // The initial focus counted as an event; the reentry must add none.
    await page.evaluate("window.clicks = 0; window.focusEvents = 0;");
    await reenter(page);
    expect(await page.evaluate("window.clicks")).toBe(0);
    expect(await page.evaluate("window.focusEvents")).toBe(0);
    expect(page.url()).toBe(address);
    expect(await focused()).toBe("field");
    // The shield is gone: a normal click is counted and the focus moves.
    await page.click("#corner-button");
    expect(await page.evaluate("window.clicks")).toBe(1);
  });

  it("leave no shield behind when the click throws", async () => {
    if (page === undefined) throw new Error("no page");
    await page.focus("#field");
    await page.evaluate("window.clicks = 0; window.focusEvents = 0;");
    const mouse = page.mouse;
    (page as unknown as { mouse: unknown }).mouse = {
      click: async () => {
        throw new Error("the mouse is gone");
      },
    };
    await expect(reenter(page)).rejects.toThrow("the mouse is gone");
    (page as unknown as { mouse: unknown }).mouse = mouse;
    // The shield came out with the click's failure: a normal click counts.
    await page.click("#corner-button");
    expect(await page.evaluate("window.clicks")).toBe(1);
  });

  it("refuse when the page has no focused element to bring back", async () => {
    if (page === undefined) throw new Error("no page");
    await page.evaluate("document.activeElement.blur()");
    await expect(reenter(page)).rejects.toThrow("no focused element");
  });
});
