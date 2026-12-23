// The one place that decides whether a job is finished. The Eye, the sweep
// and the Referee all ask it, so the answer is the same everywhere. A rule
// that says "reload" is checked against the page brought back fresh: a box
// can look changed and never be stored.

import type { Locator, Page } from "playwright";
import { NotReady, openPage } from "../bench/browser.ts";
import { addressText, find, parseAddress, resolve } from "./address.ts";
import type { Finished, JobCard } from "./card.ts";

export type FinishedResult = { ok: boolean; found: string; sentence: string };

// How long finished() waits: how long a value or screen may take to be ok,
// and how long the page may take to come back after the reload. The defaults
// are 5,000 ms and the bench's own ready limit; tests that only need a "no"
// pass short ones.
export type Waits = { okMs?: number; readyMs?: number };

type ThereRule = { there: string; after: "reload" };
type GoneRule = { gone: string; after: "reload" };
type ReadRule = Extract<Finished, { read: string }>;
type ScreenRule = Extract<Finished, { screen: string }>;

const OK_WAIT_MS = 5_000;
const OK_POLL_MS = 100;
// A list can be drawn after the ready text: gone must hold for a moment.
const GONE_STILL_MS = 500;

const sleep = (ms: number) => new Promise<void>((settle) => setTimeout(settle, ms));

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function isCurrencySign(char: string): boolean {
  return /\p{Sc}/u.test(char);
}

// A value counts as the expected one when it is equal, or ends with it right
// after a space or a currency sign. So "Budgeted 100.00" and "£2.10" hold
// "100.00", while "1100.00" and "1 100.00" do not: a digit before the gap
// makes it a thousands sign, not the start of the value.
export function textMatches(seen: string, expected: string): boolean {
  const want = collapse(expected);
  if (seen === want) return true;
  if (!seen.endsWith(want)) return false;
  const at = seen.length - want.length;
  const before = seen.charAt(at - 1);
  if (before === " " || before === "\u00a0") {
    return !/\d/.test(seen.charAt(at - 2));
  }
  return isCurrencySign(before);
}

// The value of one element: an entry's value, or the text a person sees, with
// white space collapsed.
async function elementValue(locator: Locator): Promise<string> {
  const tag = await locator.evaluate((node) => node.tagName.toLowerCase());
  if (tag === "input" || tag === "textarea" || tag === "select") {
    return collapse(await locator.inputValue());
  }
  return collapse(await seenText(locator));
}

// The text a person sees of one element: its text nodes whose element, and
// parents up to this element, hide nothing. Text hidden only for screen
// readers does not count, so a value that stands only in hidden text is not
// read. Collapsed by the caller.
async function seenText(locator: Locator): Promise<string> {
  return locator.evaluate(
    /* v8 ignore start -- the reading runs inside the browser, which Node's coverage cannot see; tests/finished.test.ts exercises it for real. */
    (element) => {
      // True when this element keeps what is inside it from a person: the ways
      // an sr-only label hides itself (a box of one pixel or less with overflow
      // hidden, or clipped away), and the plain ways to hide.
      const hidesContent = (node: Element): boolean => {
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
          return true;
        }
        const box = node.getBoundingClientRect();
        if (
          box.width <= 1 &&
          box.height <= 1 &&
          style.overflowX === "hidden" &&
          style.overflowY === "hidden"
        ) {
          return true;
        }
        const clip = style.clip;
        if (
          clip.startsWith("rect(") &&
          clip
            .slice(5, -1)
            .split(/[\s,]+/)
            .every((side) => Number.parseFloat(side) === 0)
        ) {
          return true;
        }
        const path = style.clipPath;
        if (path.startsWith("inset(")) {
          return path
            .slice(6, -1)
            .trim()
            .split(/\s+/)
            .every((side) => Number.parseFloat(side) >= 50);
        }
        return false;
      };
      let seen = "";
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        let parent: Element | null = node.parentElement;
        let hidden = false;
        while (parent !== null) {
          if (hidesContent(parent)) {
            hidden = true;
            break;
          }
          if (parent === element) break;
          parent = parent.parentElement;
        }
        if (!hidden) seen += node.nodeValue ?? "";
      }
      return seen;
    },
    /* v8 ignore stop */
  );
}

function howManyMatches(count: number): string {
  return count === 0 ? "no match" : `${count} ${count === 1 ? "match" : "matches"}`;
}

async function visibleCount(page: Page, address: ReturnType<typeof parseAddress>): Promise<number> {
  return resolve(page, address).filter({ visible: true }).count();
}

async function thereFinished(page: Page, rule: ThereRule): Promise<FinishedResult> {
  const address = parseAddress(rule.there);
  const count = await visibleCount(page, address);
  const named = `"${addressText(address)}"`;
  const found = howManyMatches(count);
  if (count === 0) return { ok: false, found, sentence: `${named} is not there after the reload.` };
  return { ok: true, found, sentence: `${named} is still there after the reload.` };
}

// One look at a gone rule, with no staying asked of it.
async function goneAnswer(page: Page, rule: GoneRule): Promise<FinishedResult> {
  const address = parseAddress(rule.gone);
  const named = `"${addressText(address)}"`;
  const count = await visibleCount(page, address);
  if (count !== 0) {
    const found = howManyMatches(count);
    return { ok: false, found, sentence: `${named} is still there (${found}) after the reload.` };
  }
  return { ok: true, found: "no match", sentence: `${named} is gone after the reload.` };
}

async function goneFinished(page: Page, rule: GoneRule): Promise<FinishedResult> {
  const first = await goneAnswer(page, rule);
  if (!first.ok) return first;
  // It must stay gone: a list can be drawn after the ready text.
  await sleep(GONE_STILL_MS);
  const again = await visibleCount(page, parseAddress(rule.gone));
  if (again !== 0) {
    const found = howManyMatches(again);
    return {
      ok: false,
      found,
      sentence: `"${addressText(parseAddress(rule.gone))}" came back after the reload.`,
    };
  }
  return first;
}

async function readFinished(page: Page, rule: ReadRule): Promise<FinishedResult> {
  const address = parseAddress(rule.read);
  const locator = resolve(page, address).filter({ visible: true });
  const count = await locator.count();
  if (count === 0) {
    return {
      ok: false,
      found: "",
      sentence: `"${addressText(address)}" is not on the page after the reload.`,
    };
  }
  if (count > 1) {
    // Two matches is an Error, not a guess.
    await find(page, address);
  }
  const seen = await elementValue(locator);
  if (textMatches(seen, rule.equals)) {
    return { ok: true, found: seen, sentence: `"${seen}" is still there after the reload.` };
  }
  return { ok: false, found: seen, sentence: `after the reload it reads "${seen}", not "${rule.equals}".` };
}

async function screenFinished(page: Page, rule: ScreenRule): Promise<FinishedResult> {
  const path = new URL(page.url()).pathname;
  // A path that ends with "/" names a beginning; otherwise it must be exact.
  const onScreen = rule.screen.endsWith("/") ? path.startsWith(rule.screen) : path === rule.screen;
  if (!onScreen) {
    return { ok: false, found: path, sentence: `the screen is "${path}", not "${rule.screen}".` };
  }
  const shows = parseAddress(rule.shows);
  const locator = resolve(page, shows).filter({ visible: true });
  const visible = await locator.count();
  const named = `"${addressText(shows)}"`;
  if (visible === 0) {
    return {
      ok: false,
      found: path,
      sentence: `the screen is "${rule.screen}" but ${named} is not visible.`,
    };
  }
  if (rule.equals !== undefined) {
    const seen = await elementValue(locator.first());
    if (!textMatches(seen, rule.equals)) {
      return {
        ok: false,
        found: seen,
        sentence: `${named} reads "${seen}", not "${rule.equals}".`,
      };
    }
  }
  return { ok: true, found: path, sentence: `the screen is "${rule.screen}" and ${named} is visible.` };
}

export async function finished(
  page: Page,
  card: JobCard,
  url: string,
  waits: Waits = {},
): Promise<FinishedResult> {
  const rule = card.finished;
  if (!("screen" in rule)) {
    // Every other kind says after "reload": bring the page back fresh and
    // wait for its ready text again. A page that never comes back is not a
    // success of any kind.
    try {
      await openPage(page, url, card.ready, waits.readyMs);
    } catch (error) {
      if (!(error instanceof NotReady)) throw error;
      return {
        ok: false,
        found: "",
        sentence: `the ready text "${card.ready.text}" never came back after the reload.`,
      };
    }
  }
  // A screen or a value can need a moment: ask again every 100 ms until it
  // is ok, and only then say no.
  const limit = waits.okMs ?? OK_WAIT_MS;
  if ("read" in rule) return untilOk(() => readFinished(page, rule), limit);
  if ("there" in rule) return thereFinished(page, rule);
  if ("gone" in rule) return goneFinished(page, rule);
  return untilOk(() => screenFinished(page, rule), limit);
}

async function untilOk(attempt: () => Promise<FinishedResult>, limitMs: number): Promise<FinishedResult> {
  const deadline = Date.now() + limitMs;
  let last = await attempt();
  while (!last.ok && Date.now() < deadline) {
    await sleep(OK_POLL_MS);
    last = await attempt();
  }
  return last;
}

// Is the job already done on the page as it stands now? One look, no reload,
// no waiting. A card whose work has already been done proves nothing.
export async function alreadyDone(page: Page, card: JobCard): Promise<boolean> {
  const rule = card.finished;
  if ("read" in rule) return (await readFinished(page, rule)).ok;
  if ("there" in rule) return (await thereFinished(page, rule)).ok;
  if ("gone" in rule) return (await goneAnswer(page, rule)).ok;
  return (await screenFinished(page, rule)).ok;
}
