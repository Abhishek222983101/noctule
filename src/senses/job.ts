// Part 2.3, second half: the sweep. The walk found the way; now the job is
// done with keys: Enter (Space when Enter changed nothing), then the card's
// own type and press steps, and the app's published shortcuts when Tab never
// arrived. What a person reads comes out as one sentence. No model, no
// opinion: whatever the keys and the finished() rule say.

import type { Page } from "playwright";
import type { AppShortcut } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import { alreadyDone, finished } from "../jobs/finished.ts";
import { LAST_GAP_MS, pressKey, rest, typeText } from "../jobs/keys.ts";
import { runMouse } from "../jobs/steps.ts";
import { type Stop, type WalkLimits, type WalkResult, walk } from "./sweep.ts";

export type SweepResult = {
  result: "finished" | "reached_but_dead" | "reached_but_silent" | "never_reached" | "unclear";
  sentence: string;
  // The keys that did the job, repeats written "Tab x 3" and typed text in
  // double quotes. Only a finished job has one.
  route?: string[];
  heard: Stop[];
  tabs: number;
  arrows: number;
  fullRound: boolean;
  trap: boolean;
  ms: number;
};

// How long a press has to show itself: a DOM change, a focus change or an
// address change within this time means the key did something.
const CHANGED_WAIT_MS = 700;
// A click step after the first is reached by Tab from where we are; so is the
// way on after a shortcut that changed something.
const REACH_TABS = 60;

const sleep = (ms: number) => new Promise<void>((settle) => setTimeout(settle, ms));

type Watch = { dom: boolean; focus: boolean; href: string; observer: MutationObserver };
type WatchHolder = { __noctuleSweep?: Watch };

// Records whether anything changed: the DOM, the focus, or the address.
async function watchChanges(page: Page): Promise<void> {
  await page.evaluate(
    /* v8 ignore start -- the watching happens in the browser, which Node's
       coverage cannot see; the sweep tests exercise it for real. */
    () => {
      const holder = window as unknown as WatchHolder;
      const observer = new MutationObserver(() => {
        const seen = holder.__noctuleSweep;
        if (seen !== undefined) seen.dom = true;
      });
      holder.__noctuleSweep = { dom: false, focus: false, href: location.href, observer };
      observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      document.addEventListener(
        "focusin",
        () => {
          const seen = holder.__noctuleSweep;
          if (seen !== undefined) seen.focus = true;
        },
        true,
      );
    },
    /* v8 ignore stop */
  );
}

async function changesSeen(page: Page): Promise<boolean> {
  return page.evaluate(
    /* v8 ignore start -- see watchChanges. */
    () => {
      const holder = window as unknown as WatchHolder;
      const seen = holder.__noctuleSweep;
      if (seen === undefined) return true; // the page was replaced: something happened
      seen.observer.disconnect();
      delete holder.__noctuleSweep;
      return seen.dom || seen.focus || location.href !== seen.href;
    },
    /* v8 ignore stop */
  );
}

type Primary = "Enter" | "Space";

// The way a mouse click is done with keys. With Enter first: Enter, and Space
// when Enter changed nothing within 700 ms. With Space first: Space alone.
async function activate(page: Page, keys: string[], primary: Primary): Promise<void> {
  if (primary === "Space") {
    await page.keyboard.press("Space");
    keys.push("Space");
    return;
  }
  await watchChanges(page);
  await page.keyboard.press("Enter");
  keys.push("Enter");
  await sleep(CHANGED_WAIT_MS);
  if (!(await changesSeen(page))) {
    await page.keyboard.press("Space");
    keys.push("Space");
  }
}

// Typing goes to what has focus. When the field already holds text, it is
// selected first, so the new text replaces the old. Typed text is written in
// double quotes, so it can be told from a key.
async function typeInto(page: Page, text: string, keys: string[]): Promise<void> {
  const hasText = await page.evaluate(
    /* v8 ignore start -- see watchChanges. */
    () => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value !== "";
      return false;
    },
    /* v8 ignore stop */
  );
  if (hasText) {
    await page.keyboard.press("Control+a");
    keys.push("Control+a");
  }
  await typeText(page, text);
  keys.push(`"${text}"`);
}

// Gets a later click step's element under the focus with Tab alone. The
// presses it took are part of the route, so they come back with it.
async function reach(
  page: Page,
  card: JobCard,
  address: string,
  limits: WalkLimits,
): Promise<WalkResult | null> {
  try {
    return await walk(page, { ...card, target: address }, { tabs: REACH_TABS, arrows: limits.arrows });
  } catch {
    return null;
  }
}

// Repeats are folded: three Tabs in a row are written "Tab x 3".
function compress(keys: string[]): string[] {
  const out: string[] = [];
  for (const key of keys) {
    const last = out[out.length - 1];
    const repeat = last === undefined ? undefined : /^(.*) x (\d+)$/.exec(last);
    if (repeat !== null && repeat !== undefined && repeat[1] === key) {
      out[out.length - 1] = `${key} x ${Number(repeat[2]) + 1}`;
    } else if (last === key) {
      out[out.length - 1] = `${key} x 2`;
    } else {
      out.push(key);
    }
  }
  return out;
}

// The route: a prefix (a shortcut that brought us near), the walk's presses,
// then the job's.
function routeKeys(heard: Stop[], job: string[], prefix: string[] = []): string[] {
  const presses = [...prefix];
  for (const stop of heard) {
    if (stop.key !== "start") presses.push(stop.key);
  }
  presses.push(...job);
  return compress(presses);
}

// The last five things heard, for the sentence a person reads.
function lastHeard(heard: Stop[]): string {
  return heard
    .slice(-5)
    .map((stop) => (stop.name === "" ? "nothing" : `${stop.role} "${stop.name}"`))
    .join(", ");
}

// Does the job with keys now that the walk has arrived. Returns the presses,
// or null when a later step could not be reached.
async function doJobSteps(
  page: Page,
  card: JobCard,
  limits: WalkLimits,
  primary: Primary,
): Promise<string[] | null> {
  const keys: string[] = [];
  let first = true;
  for (const step of card.mouse) {
    const isFirst = first;
    first = false;
    if ("click" in step) {
      if (!isFirst) {
        const attempt = await reach(page, card, step.click, limits);
        if (attempt === null || !attempt.reached) return null;
        for (const stop of attempt.heard) {
          if (stop.key !== "start") keys.push(stop.key);
        }
      }
      // The first click is the one the walk arrived at.
      await activate(page, keys, primary);
    } else if ("type" in step) {
      await typeInto(page, step.type, keys);
    } else {
      await pressKey(page, step.press);
      keys.push(step.press);
    }
  }
  await rest(LAST_GAP_MS);
  return keys;
}

type Verdict = { result: SweepResult; used: Primary };

// One attempt: the steps, then the finished() rule, then the sentence.
async function once(
  page: Page,
  card: JobCard,
  url: string,
  walked: WalkResult,
  limits: WalkLimits,
  started: number,
  primary: Primary,
  prefix: string[],
): Promise<Verdict> {
  const arrived = walked.heard[walked.heard.length - 1];
  const arrivedName = arrived?.name ?? "";
  const keys = await doJobSteps(page, card, limits, primary);
  const outcome =
    keys === null
      ? { ok: false, sentence: "a later step could not be reached by Tab." }
      : await finished(page, card, url);
  const shared = {
    heard: walked.heard,
    tabs: walked.tabs,
    arrows: walked.arrows,
    fullRound: walked.fullRound,
    trap: walked.trap,
    ms: Date.now() - started,
  };
  const at = `Arrived at "${arrivedName}" after ${walked.tabs} Tab presses and ${walked.arrows} arrow presses.`;
  if (outcome.ok) {
    const missing = card.mustHear.filter((word) => !arrivedName.toLowerCase().includes(word.toLowerCase()));
    if (missing.length === 0) {
      return {
        result: {
          result: "finished",
          sentence: `${at} The job finished: ${outcome.sentence}`,
          route: routeKeys(walked.heard, keys ?? [], prefix),
          ...shared,
        },
        used: keys?.includes("Space") ? "Space" : "Enter",
      };
    }
    return {
      result: {
        result: "reached_but_silent",
        sentence: `${at} The job finished, but the card must hear ${card.mustHear.join(", ")}, and what was said was "${arrivedName}".`,
        ...shared,
      },
      used: keys?.includes("Space") ? "Space" : "Enter",
    };
  }
  return {
    result: {
      result: "reached_but_dead",
      sentence: `${at} The job did not finish: ${outcome.sentence}`,
      ...shared,
    },
    used: keys?.includes("Space") ? "Space" : "Enter",
  };
}

// A fresh page brought back to the target the walk can arrive at.
type SetUp = () => Promise<WalkResult>;

// Decides the job from an arrival. A page can change by itself (a clock), so
// "Enter changed something" can lie: before dead is said, the job is done
// once more on a fresh page with the other key.
async function decide(
  page: Page,
  card: JobCard,
  url: string,
  walked: WalkResult,
  limits: WalkLimits,
  started: number,
  prefix: string[],
  setUp: SetUp,
): Promise<SweepResult> {
  const first = await once(page, card, url, walked, limits, started, "Enter", prefix);
  if (first.result.result !== "reached_but_dead") return first.result;
  try {
    const again = await setUp();
    if (!again.reached) return first.result;
    const second = await once(
      page,
      card,
      url,
      again,
      limits,
      started,
      first.used === "Space" ? "Enter" : "Space",
      prefix,
    );
    return second.result.result === "reached_but_dead" ? first.result : second.result;
  } catch {
    return first.result;
  }
}

function plainSetUp(page: Page, card: JobCard, url: string, limits: WalkLimits): SetUp {
  return async () => {
    await openAgain(page, url, card);
    if (card.prepare !== undefined) await runMouse(page, card.prepare);
    return walk(page, card, limits);
  };
}

function shortcutSetUp(page: Page, card: JobCard, url: string, shortcut: AppShortcut): SetUp {
  return async () => {
    await openAgain(page, url, card);
    if (card.prepare !== undefined) await runMouse(page, card.prepare);
    await page.keyboard.press(shortcut.key);
    return walk(page, card, { tabs: REACH_TABS, arrows: 40 });
  };
}

export async function sweep(
  page: Page,
  card: JobCard,
  shortcuts: AppShortcut[],
  limits: WalkLimits,
): Promise<SweepResult> {
  const started = Date.now();
  const url = page.url();
  if (card.prepare !== undefined) await runMouse(page, card.prepare);
  if (await alreadyDone(page, card)) {
    throw new Error("already finished before anyone started");
  }
  const walked = await walk(page, card, limits);
  if (walked.reached) {
    return await decide(page, card, url, walked, limits, started, [], plainSetUp(page, card, url, limits));
  }
  // Tab did not arrive: the app's published shortcuts, each from a fresh
  // page. A shortcut that changed something may only have brought us near:
  // the way on is walked from there, with at most REACH_TABS Tabs. It is
  // never_reached only when no shortcut led anywhere.
  for (const shortcut of shortcuts) {
    await openAgain(page, url, card);
    if (card.prepare !== undefined) await runMouse(page, card.prepare);
    await watchChanges(page);
    await page.keyboard.press(shortcut.key);
    await sleep(CHANGED_WAIT_MS);
    if (!(await changesSeen(page))) continue;
    if (await alreadyDone(page, card)) {
      return {
        result: "finished",
        sentence: `The shortcut ${shortcut.key} (${shortcut.does}) finished the job.`,
        route: [shortcut.key],
        heard: walked.heard,
        tabs: walked.tabs,
        arrows: walked.arrows,
        fullRound: walked.fullRound,
        trap: walked.trap,
        ms: Date.now() - started,
      };
    }
    const fromThere = await walk(page, card, { tabs: REACH_TABS, arrows: limits.arrows });
    if (!fromThere.reached) continue;
    return await decide(
      page,
      card,
      url,
      fromThere,
      limits,
      started,
      [shortcut.key],
      shortcutSetUp(page, card, url, shortcut),
    );
  }
  const round = walked.fullRound
    ? `Pressed Tab ${walked.tabs} times, all the way round.`
    : `Pressed Tab ${walked.tabs} times, and the page goes on.`;
  return {
    // A walk without a full round is not proof that no key can get there.
    result: walked.fullRound ? "never_reached" : "unclear",
    sentence: `${round} ${card.goal} was never offered. Last heard: ${lastHeard(walked.heard)}`,
    heard: walked.heard,
    tabs: walked.tabs,
    arrows: walked.arrows,
    fullRound: walked.fullRound,
    trap: walked.trap,
    ms: Date.now() - started,
  };
}

// A fresh page: the same address, ready again. The prepare steps are the
// caller's, since what has to be set up depends on the way there.
export async function openAgain(page: Page, url: string, card: JobCard): Promise<void> {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.getByText(card.ready.text, { exact: true }).first().waitFor({ state: "visible" });
}
