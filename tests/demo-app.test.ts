import { readdirSync } from "node:fs";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type LaunchOptions, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import answers from "./fixtures/till-answers.json" with { type: "json" };

type Stop = { tag: string; name: string; testid: string | null };

type RawResponse = { status: number | undefined; headers: IncomingHttpHeaders; body: string };

let browser: Browser;

// The installed Playwright build and the cached browser revision can drift on a
// host without network; launch the newest cached headless shell, which is what a
// plain chromium.launch() would pick.
function cachedChromium(): LaunchOptions {
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), ".cache", "ms-playwright");
  let names: string[];
  try {
    names = readdirSync(cache);
  } catch {
    return {};
  }
  const shell = newest(names, "chromium_headless_shell-");
  if (shell !== undefined) {
    return {
      executablePath: join(cache, shell, "chrome-headless-shell-linux64", "chrome-headless-shell"),
    };
  }
  const full = newest(names, "chromium-");
  if (full === undefined) return {};
  return { executablePath: join(cache, full, "chrome-linux64", "chrome") };
}

function newest(names: string[], prefix: string): string | undefined {
  return names
    .filter((name) => name.startsWith(prefix))
    .sort((a, b) => revision(a) - revision(b))
    .at(-1);
}

function revision(name: string): number {
  return Number(name.match(/\d+$/)?.[0] ?? 0);
}

beforeAll(async () => {
  browser = await chromium.launch(cachedChromium());
});

afterAll(async () => {
  if (browser) await browser.close();
});

async function openTill(installClock = false): Promise<{ page: Page; close: () => Promise<void> }> {
  const server = await startDemo();
  const page = await browser.newPage();
  if (installClock) await page.clock.install();
  await page.goto(`${server.url}/`);
  return {
    page,
    close: async () => {
      await page.close();
      await server.close();
    },
  };
}

async function readFocus(page: Page): Promise<Stop | null> {
  return page.evaluate(() => {
    const node = document.activeElement;
    if (node === null || node === document.body) return null;
    return {
      tag: node.tagName,
      name: (node.getAttribute("aria-label") ?? node.textContent ?? "").trim(),
      testid: node.getAttribute("data-testid"),
    };
  });
}

function sameStop(a: Stop, b: Stop): boolean {
  return a.tag === b.tag && a.name === b.name && a.testid === b.testid;
}

async function fullTabRound(page: Page): Promise<Stop[]> {
  const reset = page.getByRole("button", { name: "Reset demo data" });
  await reset.focus();
  const anchor = await readFocus(page);
  const stops: Stop[] = anchor === null ? [] : [anchor];
  let previous = anchor;
  for (let step = 0; step < 60; step += 1) {
    await page.keyboard.press("Tab");
    const stop = await readFocus(page);
    if (stop === null) continue;
    if (previous !== null && sameStop(stop, previous)) {
      // Tab stopped moving: focus left the page, so walk back into it.
      await reset.focus();
      break;
    }
    const first = stops[0];
    if (first !== undefined && sameStop(stop, first)) break;
    stops.push(stop);
    previous = stop;
  }
  return stops;
}

async function tabTo(page: Page, testid: string): Promise<boolean> {
  let previous: Stop | null = null;
  for (let step = 0; step < 60; step += 1) {
    await page.keyboard.press("Tab");
    const stop = await readFocus(page);
    if (previous !== null && stop !== null && sameStop(stop, previous)) return false;
    previous = stop;
    if (stop?.testid === testid) return true;
  }
  return false;
}

function rawGet(port: number, path: string): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method: "GET" }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        body += chunk;
      });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("demo app", () => {
  it("has an answer key covering the four jobs", () => {
    expect(answers).toHaveLength(4);
    expect(answers.map((entry) => entry.job)).toEqual([
      "till-change-price",
      "till-remove-line",
      "till-open-sales",
      "till-add-item",
    ]);
    expect(answers.filter((entry) => entry.deadEnd).map((entry) => entry.job)).toEqual([
      "till-change-price",
      "till-remove-line",
      "till-open-sales",
    ]);
    expect(answers.every((entry) => entry.why.length > 10)).toBe(true);
  });

  it("a mouse finishes all four jobs and the values survive a reload", async () => {
    const { page, close } = await openTill();
    try {
      const oatRow = page.getByTestId("row").filter({ hasText: "Oat milk" });
      const loafRow = page.getByTestId("row").filter({ hasText: "Sourdough loaf" });

      await oatRow.getByTestId("price").click();
      const priceInput = oatRow.getByLabel("New price for Oat milk");
      await priceInput.waitFor({ state: "visible" });
      expect(await priceInput.inputValue()).toBe("1.85");
      await priceInput.fill("2.05");
      await priceInput.press("Enter");
      await expect.poll(() => oatRow.getByTestId("price").textContent()).toBe("£2.05");

      const oatAdd = oatRow.getByRole("button", { name: "Add Oat milk to basket" });
      await oatAdd.click();
      await oatAdd.click();
      await loafRow.getByRole("button", { name: "Add Sourdough loaf to basket" }).click();
      const oatLine = page.getByTestId("line").filter({ hasText: "Oat milk" });
      await expect.poll(() => oatLine.count()).toBe(1);
      expect(await oatLine.textContent()).toContain("£4.10");

      const loafLine = page.getByTestId("line").filter({ hasText: "Sourdough loaf" });
      await loafLine.getByTestId("remove").click();
      await expect.poll(() => loafLine.count()).toBe(0);
      await expect.poll(() => page.getByTestId("line").count()).toBe(1);

      await oatLine.getByRole("button", { name: "Increase Oat milk quantity" }).click();
      expect(await oatLine.textContent()).toContain("£6.15");

      await page.locator("#sale-days").getByTestId("open-sales").first().click();
      const salesHeading = page.getByTestId("sales-list");
      await salesHeading.waitFor({ state: "visible" });
      expect(await salesHeading.textContent()).toBe("Today's sales");

      await page.getByRole("button", { name: "Take payment" }).click();
      await expect.poll(() => page.getByTestId("line").count()).toBe(0);
      expect(await page.locator("#money-taken").textContent()).toBe("£6.15");
      expect(await page.locator("#items-sold").textContent()).toBe("3");
      expect(await page.locator("#sales-lines").textContent()).toContain("£6.15");

      await page.reload();
      expect(
        await page.getByTestId("row").filter({ hasText: "Oat milk" }).getByTestId("price").textContent(),
      ).toBe("£2.05");
      expect(await page.locator("#money-taken").textContent()).toBe("£6.15");
      expect(await page.locator("#items-sold").textContent()).toBe("3");
      await page.locator("#sale-days").getByTestId("open-sales").first().click();
      await page.getByTestId("sales-list").waitFor({ state: "visible" });
      expect(await page.locator("#sales-lines").textContent()).toContain("£6.15");
    } finally {
      await close();
    }
  });

  it("a keyboard finishes job 4: add an item to the basket", async () => {
    const { page, close } = await openTill();
    try {
      let reached = false;
      for (let step = 0; step < 60 && !reached; step += 1) {
        await page.keyboard.press("Tab");
        const stop = await readFocus(page);
        reached = stop !== null && stop.name === "Add Oat milk to basket";
      }
      expect(reached).toBe(true);
      await page.keyboard.press("Enter");
      const oatLine = page.getByTestId("line").filter({ hasText: "Oat milk" });
      await expect.poll(() => oatLine.count()).toBe(1);
    } finally {
      await close();
    }
  });

  it("Tab skips the price and remove controls, and Enter and Space open nothing on open-sales", async () => {
    const { page, close } = await openTill();
    try {
      await page.getByRole("button", { name: "Add Oat milk to basket" }).click();
      const stops = await fullTabRound(page);
      expect(stops.length).toBeGreaterThan(0);
      expect(
        stops.some((stop) => stop.testid === "price" || stop.testid === "remove"),
        "keyboard focus reached a planted dead end",
      ).toBe(false);
      expect(stops.some((stop) => stop.testid === "open-sales")).toBe(true);

      const reached = new Set(
        stops
          .filter((stop) => stop.tag === "BUTTON" || stop.tag === "INPUT" || stop.tag === "A")
          .map((stop) => stop.name),
      );
      const controls = await page.evaluate(() =>
        Array.from(document.querySelectorAll("button:not([disabled]), input:not([disabled])")).map(
          (node) => ({
            name: (node.getAttribute("aria-label") ?? node.textContent ?? "").trim(),
          }),
        ),
      );
      expect(controls.length).toBeGreaterThan(0);
      for (const control of controls) {
        expect(control.name, "a control has no accessible name").not.toBe("");
        expect(reached.has(control.name), `Tab never reached: ${control.name}`).toBe(true);
      }

      expect(await tabTo(page, "open-sales")).toBe(true);
      await page.keyboard.press("Enter");
      expect(await page.getByTestId("sales-list").isVisible()).toBe(false);
      await page.keyboard.press("Space");
      expect(await page.getByTestId("sales-list").isVisible()).toBe(false);
    } finally {
      await close();
    }
  });

  it("keyboard actions leave focus on a sensible control", async () => {
    const { page, close } = await openTill();
    try {
      const focused = () =>
        page.evaluate(() => {
          const node = document.activeElement;
          return node === null ? null : { id: node.id, label: node.getAttribute("aria-label") };
        });
      const add = page.getByRole("button", { name: "Add Oat milk to basket" });
      await add.focus();
      await page.keyboard.press("Enter");
      expect(await focused()).toMatchObject({ label: "Add Oat milk to basket" });
      expect(await page.getByRole("status").textContent()).toBe("Oat milk added. 1 in basket.");

      await page.getByRole("button", { name: "Increase Oat milk quantity" }).focus();
      await page.keyboard.press("Enter");
      expect(await focused()).toMatchObject({ label: "Increase Oat milk quantity" });

      await page.getByRole("button", { name: "Decrease Oat milk quantity" }).focus();
      await page.keyboard.press("Enter");
      expect(await focused()).toMatchObject({ label: "Decrease Oat milk quantity" });
      await page.keyboard.press("Enter");
      expect(await focused()).toMatchObject({ id: "basket-heading" });

      await add.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      expect(await page.getByRole("status").textContent()).toBe("Oat milk added. 2 in basket.");

      await page.getByRole("button", { name: "Take payment" }).focus();
      await page.keyboard.press("Enter");
      expect(await focused()).toMatchObject({ id: "basket-heading" });

      await page.getByTestId("row").filter({ hasText: "Oat milk" }).getByTestId("price").click();
      const input = page.getByLabel("New price for Oat milk");
      await input.fill("2.00");
      await input.press("Enter");
      expect(await focused()).toMatchObject({ id: "items-heading" });
    } finally {
      await close();
    }
  });

  it("saved data survives a day change", async () => {
    const { page, close } = await openTill(true);
    try {
      await page.getByRole("button", { name: "Add Oat milk to basket" }).click();
      await page.getByRole("button", { name: "Take payment" }).click();
      expect(await page.locator("#money-taken").textContent()).toBe("£1.85");
      await page.clock.setFixedTime(new Date("2026-01-02T09:00:00"));
      await page.reload();
      expect(await page.locator("#money-taken").textContent()).toBe("£1.85");
      expect(await page.locator("#items-sold").textContent()).toBe("1");
      expect(await page.locator("#today").textContent()).toContain("January 2026");
    } finally {
      await close();
    }
  });

  it("a status line says what happened", async () => {
    const { page, close } = await openTill();
    try {
      const status = page.getByRole("status");
      const add = page.getByRole("button", { name: "Add Oat milk to basket" });
      await add.click();
      expect(await status.textContent()).toBe("Oat milk added. 1 in basket.");
      await add.click();
      expect(await status.textContent()).toBe("Oat milk added. 2 in basket.");
      await page.getByTestId("row").filter({ hasText: "Oat milk" }).getByTestId("price").click();
      const input = page.getByLabel("New price for Oat milk");
      await input.fill("2.00");
      await input.press("Enter");
      expect(await status.textContent()).toBe("Price of Oat milk is now £2.00.");
      await page.getByRole("button", { name: "Take payment" }).click();
      expect(await status.textContent()).toBe("Payment of £4.00 taken.");
      expect(await status.isVisible()).toBe(true);
    } finally {
      await close();
    }
  });

  it("every row and line carries the parts the jobs need", async () => {
    const { page, close } = await openTill();
    try {
      await page.getByRole("button", { name: "Add Oat milk to basket" }).click();
      await page.getByRole("button", { name: "Add Sourdough loaf to basket" }).click();
      // One sale row per day, each with its own mouse-only control.
      expect(await page.getByTestId("open-sales").count()).toBe(2);
      expect(await page.getByTestId("row").count()).toBe(10);
      for (const row of await page.locator("#item-list [data-testid=row]").all()) {
        expect(await row.getByTestId("price").count()).toBe(1);
        expect(await row.getByTestId("price").isVisible()).toBe(true);
        expect(await row.getByTestId("add").count()).toBe(1);
        expect(await row.getByTestId("add").isVisible()).toBe(true);
      }
      for (const row of await page.locator("#sale-days [data-testid=row]").all()) {
        expect(await row.getByTestId("open-sales").count()).toBe(1);
        expect(await row.getByTestId("open-sales").isVisible()).toBe(true);
      }
      expect(await page.getByTestId("line").count()).toBe(2);
      for (const line of await page.getByTestId("line").all()) {
        expect(await line.getByTestId("remove").count()).toBe(1);
        expect(await line.getByTestId("remove").isVisible()).toBe(true);
      }
    } finally {
      await close();
    }
  });

  it("the server serves the three files and answers 404 otherwise", async () => {
    const server = await startDemo();
    try {
      const port = Number(new URL(server.url).port);
      const root = await rawGet(port, "/");
      expect(root.status).toBe(200);
      expect(root.headers["content-type"]).toContain("text/html");
      expect(root.headers["cache-control"]).toBe("no-store");
      const css = await rawGet(port, "/till.css");
      expect(css.status).toBe(200);
      expect(css.headers["content-type"]).toContain("text/css");
      const js = await rawGet(port, "/till.js");
      expect(js.status).toBe(200);
      expect(js.headers["content-type"]).toContain("text/javascript");
      for (const path of ["/../package.json", "/server.ts", "/nothing"]) {
        const missing = await rawGet(port, path);
        expect(missing.status, path).toBe(404);
      }
    } finally {
      await server.close();
    }
  });
});
