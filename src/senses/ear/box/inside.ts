// The Ear's box, inside: this file runs in the container. It reads one JSON
// request per line on stdin and writes one JSON answer per line on stdout,
// and nothing else may go to stdout. The repository's src is mounted
// read-only at /box/src, so the addresses of the prepare steps are read with
// the repository's own address language. When stdin closes it stops Orca and
// exits. The pure parts of the handling live in protocol.ts.

import { createInterface } from "node:readline";
import { orca } from "@guidepup/guidepup";
import type { Browser, ElementHandle, Page } from "playwright";
import { firefox } from "playwright";
import { find, parseAddress, resolve } from "../../../jobs/address.ts";
import type { Finished, MouseStep } from "../../../jobs/card.ts";
import { checkKey } from "../listener.ts";
import { answerLine, parseRequest, stripKeyPrefix, wantsReload } from "./protocol.ts";

/* v8 ignore start -- the box runs in its container: the protocol around it is
   tested with a fake docker (tests/ear-orca.test.ts) and the real box is our
   proof, run by hand with tests/orca.real.ts. */

type BoxState = {
  browser: Browser | undefined;
  page: Page | undefined;
  ready: string;
  // The element the first Tab reached, kept as a handle; the page is never
  // touched to find it, and there is none before that first Tab.
  firstStop: ElementHandle<Element> | undefined;
};

function write(json: string): Promise<void> {
  return new Promise((done) => {
    process.stdout.write(`${json}\n`, () => done());
  });
}

async function answer(id: number, extra: Record<string, unknown>): Promise<void> {
  await write(answerLine({ id, ok: true, ...extra } as never));
}

async function refuse(id: number, error: string): Promise<void> {
  await write(answerLine({ id, ok: false, error }));
}

// The same mouse steps the tree driver runs; both become src/jobs/steps.ts
// after the merge.
async function runPrepare(page: Page, steps: MouseStep[]): Promise<void> {
  for (const step of steps) {
    if ("click" in step) {
      const locator = await find(page, parseAddress(step.click));
      await locator.click();
    } else if ("type" in step) {
      await page.keyboard.type(step.type);
    } else {
      await page.keyboard.press(step.press);
    }
  }
}

async function openBox(state: BoxState, url: string, ready: string, prepare: MouseStep[]): Promise<void> {
  // Orca reads the window on xvfb: never headless.
  const browser = await firefox.launch({ headless: false });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.getByText(ready, { exact: true }).first().waitFor({ state: "visible" });
    await runPrepare(page, prepare);
    await orca.start({ capture: "initial" });
    await page.bringToFront();
    state.browser = browser;
    state.page = page;
    state.ready = ready;
  } catch (error) {
    await browser.close();
    throw error;
  }
}

// The element the page currently has the focus on, as a handle, or nothing
// when the page itself has the focus. Focus on the body is focus on nothing.
async function focusedHandle(page: Page): Promise<ElementHandle<Element> | undefined> {
  if ((await page.evaluate(HAS_FOCUS)) !== true) return undefined;
  return page.locator(":focus").elementHandle();
}

const HAS_FOCUS = "document.activeElement !== document.body && document.activeElement !== null";

async function pressBox(state: BoxState, key: string): Promise<{ said: string; outside: boolean }> {
  checkKey(key);
  await orca.press(key, { capture: true });
  const phrase = await orca.lastSpokenPhrase();
  const page = state.page;
  let outside = false;
  if (page !== undefined) {
    // The page itself may have lost the focus to Firefox's own buttons,
    // past the last stop; the first stop is only remembered inside the page.
    outside = (await page.evaluate("document.hasFocus()")) !== true;
    if (key === "Tab" && state.firstStop === undefined && !outside) {
      state.firstStop = await focusedHandle(page);
    }
  }
  return { said: stripKeyPrefix(key, phrase), outside };
}

async function typeBox(text: string): Promise<string> {
  await orca.type(text);
  return orca.lastSpokenPhrase();
}

async function atStartBox(state: BoxState): Promise<boolean> {
  const page = state.page;
  const firstStop = state.firstStop;
  if (page === undefined || firstStop === undefined) return false;
  try {
    return (await page.evaluate((focused) => document.activeElement === focused, firstStop)) === true;
  } catch {
    return false; // the element is gone or the page has changed under it
  }
}

// The one place a finished rule is turned into done and found. It is a
// placeholder until src/jobs/finished.ts arrives from its branch; that merge
// replaces this whole function body with a call of its check.
async function check(page: Page, rule: Finished, ready: string): Promise<Record<string, unknown>> {
  if (wantsReload(rule)) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText(ready, { exact: true }).first().waitFor({ state: "visible" });
  }
  if ("screen" in rule) {
    throw new Error("the screen rule is not a check the box can make yet");
  }
  if ("read" in rule) {
    const locator = await find(page, parseAddress(rule.read));
    const read = (await locator.textContent()) ?? "";
    return { done: read === rule.equals, found: read };
  }
  if ("there" in rule) {
    try {
      await find(page, parseAddress(rule.there));
      return { done: true, found: rule.there };
    } catch {
      return { done: false, found: "" };
    }
  }
  const gone = (await resolve(page, parseAddress(rule.gone)).count()) === 0;
  return { done: gone, found: gone ? "" : rule.gone };
}

async function closeBox(state: BoxState): Promise<void> {
  try {
    await orca.stop();
  } catch {
    // A failing stop must not keep the browser open nor the answer back.
  }
  const browser = state.browser;
  state.browser = undefined;
  state.page = undefined;
  state.firstStop = undefined;
  if (browser !== undefined) await browser.close();
}

async function stopAndExit(state: BoxState): Promise<never> {
  try {
    await orca.stop();
  } catch {
    // Orca may be gone already; the exit matters more.
  }
  try {
    await state.browser?.close();
  } catch {
    // The same: leave.
  }
  process.exit(0);
}

async function handle(state: BoxState, line: string): Promise<void> {
  const parsed = parseRequest(line);
  if (!("request" in parsed)) {
    await refuse(parsed.id ?? -1, parsed.error);
    return;
  }
  const request = parsed.request;
  try {
    switch (request.name) {
      case "open":
        await openBox(state, request.url, request.ready, request.prepare);
        await answer(request.id, {});
        return;
      case "press": {
        const heard = await pressBox(state, request.key);
        await answer(request.id, {
          said: heard.said,
          ...(heard.outside ? { outside: true } : {}),
        });
        return;
      }
      case "type":
        await answer(request.id, { said: await typeBox(request.text) });
        return;
      case "atStart":
        await answer(request.id, { at: await atStartBox(state) });
        return;
      case "finished": {
        const page = state.page;
        if (page === undefined) throw new Error("the box has no page to read");
        await answer(request.id, await check(page, request.rule, state.ready));
        return;
      }
      case "close":
        await closeBox(state);
        await answer(request.id, {});
        process.exit(0);
    }
  } catch (error) {
    await refuse(request.id, error instanceof Error ? error.message : String(error));
  }
}

/* v8 ignore stop */

const state: BoxState = { browser: undefined, page: undefined, ready: "", firstStop: undefined };
const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  void handle(state, line);
});
lines.on("close", () => {
  void stopAndExit(state);
});
