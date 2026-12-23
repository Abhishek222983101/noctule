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
import type { FreshStart } from "../../../jobs/app.ts";
import type { JobCard, MouseStep } from "../../../jobs/card.ts";
import { finished } from "../../../jobs/finished.ts";
import { arrive } from "../arrive.ts";
import { checkKey, focusIsOutside } from "../listener.ts";
import { answerLine, parseRequest, stripKeyPrefix } from "./protocol.ts";
import { reenter } from "./reenter.ts";

/* v8 ignore start -- the box runs in its container: the protocol around it is
   tested with a fake docker (tests/ear-orca.test.ts) and the real box is our
   proof, run by hand with tests/orca.real.ts. */

// The box opens a development server through Firefox: pages take longer than
// the bench's 25 s to load, and so does the reload inside finished().
const WAIT_MS = 60_000;

type BoxState = {
  browser: Browser | undefined;
  page: Page | undefined;
  url: string;
  ready: string;
  card: JobCard | undefined;
  // The element the first Tab reached, kept as a handle; the page is never
  // touched to find it, and there is none before that first Tab.
  firstStop: ElementHandle<Element> | undefined;
  // True when the last Tab or Shift+Tab ended outside the page: Firefox
  // stops moving the focus once it went out and came back, so the press
  // that is inside again needs the reentry.
  leftOutside: boolean;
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

async function openBox(
  state: BoxState,
  url: string,
  ready: string,
  prepare: MouseStep[],
  card: JobCard,
  fresh: FreshStart | undefined,
): Promise<void> {
  // Orca reads the window on xvfb: never headless.
  const browser = await firefox.launch({ headless: false });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
    const page = await context.newPage();
    // The shared arrival: a fresh start's welcome page when there is one, the
    // card's page, the prepare steps, and the already-done check.
    await arrive(page, { url, ready, prepare, card, fresh, waitMs: WAIT_MS });
    await orca.start({ capture: "initial" });
    await page.bringToFront();
    state.browser = browser;
    state.page = page;
    state.url = url;
    state.ready = ready;
    state.card = card;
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
    // The focus may have left the page to Firefox's own buttons, past the
    // last stop; the first stop is only remembered inside the page.
    outside = (key === "Tab" || key === "Shift+Tab") && (await focusIsOutside(page));
    if (key === "Tab" && state.firstStop === undefined && !outside) {
      state.firstStop = await focusedHandle(page);
    }
    if (key === "Tab" || key === "Shift+Tab") {
      // Back inside after a press that ended outside: Firefox would not move
      // the focus any more. One invisible click in the page and the focus
      // again brings it back; a failing one is an error, so the press
      // refuses instead of a deaf listener being trusted.
      if (!outside && state.leftOutside) await reenter(page);
      state.leftOutside = outside;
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

// The job card decides with src/jobs/finished.ts; the answer carries the
// result the listener passes on. The check may reload the page, so the box
// presses nothing after it that could matter.
async function check(page: Page, card: JobCard, url: string): Promise<Record<string, unknown>> {
  // The reload after a rule that asks for one is waited as long as any page.
  const answer = await finished(page, card, url, { readyMs: WAIT_MS });
  return { done: answer.ok, found: answer.found };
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
  state.leftOutside = false;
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
        await openBox(state, request.url, request.ready, request.prepare, request.card, request.fresh);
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
        const card = state.card;
        if (page === undefined || card === undefined) throw new Error("the box has no page to read");
        await answer(request.id, await check(page, card, state.url));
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

const state: BoxState = {
  browser: undefined,
  page: undefined,
  url: "",
  ready: "",
  card: undefined,
  firstStop: undefined,
  leftOutside: false,
};
const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  void handle(state, line);
});
lines.on("close", () => {
  void stopAndExit(state);
});
