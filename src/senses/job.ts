// Part 2.3, second half: the sweep. The walk found the way; now the job is
// done with keys: Enter (Space when Enter changed nothing), then the card's
// own type and press steps, and the app's published shortcuts when Tab never
// arrived. What a person reads comes out as one sentence. No model, no
// opinion: whatever the keys and the finished() rule say.

import type { Page } from "playwright";
import type { AppShortcut } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import { alreadyDone, finished } from "../jobs/finished.ts";
import { runMouse } from "../jobs/steps.ts";
import { type Stop, type WalkLimits, type WalkResult, walk } from "./sweep.ts";

export type SweepResult = {
  result: "finished" | "reached_but_dead" | "reached_but_silent" | "never_reached" | "unclear";
  sentence: string;
  // The keys that finished the job, repeats written "Tab x 3". Only a
  // finished job has one.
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
// A click step after the first is reached by Tab from where we are.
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

// The way a mouse click is done with keys: Enter, and Space when Enter
// changed nothing within 700 ms.
async function activate(page: Page, keys: string[]): Promise<void> {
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
// selected first, so the new text replaces the old.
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
  await page.keyboard.type(text);
  keys.push(text);
}

// Gets a later click step's element under the focus with Tab alone.
async function reach(page: Page, card: JobCard, address: string, limits: WalkLimits): Promise<boolean> {
  try {
    const attempt = await walk(
      page,
      { ...card, target: address },
      { tabs: REACH_TABS, arrows: limits.arrows },
    );
    return attempt.reached;
  } catch {
    return false;
  }
}

// The presses of one walk, last key first repeated, folded into "Key x n".
function fold(into: string[], keys: string[]): void {
  for (const key of keys) {
    const last = into[into.length - 1];
    const repeat = last === undefined ? undefined : /^(.*) x (\d+)$/.exec(last);
    if (repeat !== null && repeat !== undefined && repeat[1] === key) {
      into[into.length - 1] = `${key} x ${Number(repeat[2]) + 1}`;
    } else if (last === key) {
      into[into.length - 1] = `${key} x 2`;
    } else {
      into.push(key);
    }
  }
}

function keysOf(heard: Stop[], job: string[]): string[] {
  const presses: string[] = [];
  for (const stop of heard) {
    if (stop.key !== "start") presses.push(stop.key);
  }
  fold(presses, job);
  return presses;
}

// The last five things heard, for the sentence a person reads.
function lastHeard(heard: Stop[]): string {
  return heard
    .slice(-5)
    .map((stop) => (stop.name === "" ? "nothing" : `${stop.role} "${stop.name}"`))
    .join(", ");
}

// Does the job with keys now that the walk has arrived. Returns the keys
// pressed, or null when a later step could not be reached.
async function doJobSteps(page: Page, card: JobCard, limits: WalkLimits): Promise<string[] | null> {
  const keys: string[] = [];
  let first = true;
  for (const step of card.mouse) {
    const isFirst = first;
    first = false;
    if ("click" in step) {
      if (!isFirst) {
        const gotThere = await reach(page, card, step.click, limits);
        if (!gotThere) return null;
      }
      // The first click is the one the walk arrived at.
      await activate(page, keys);
    } else if ("type" in step) {
      await typeInto(page, step.type, keys);
    } else {
      await page.keyboard.press(step.press);
      keys.push(step.press);
    }
  }
  return keys;
}

async function attemptJob(
  page: Page,
  card: JobCard,
  url: string,
  walked: WalkResult,
  limits: WalkLimits,
  started: number,
): Promise<SweepResult> {
  const arrived = walked.heard[walked.heard.length - 1];
  const arrivedName = arrived?.name ?? "";
  const keys = await doJobSteps(page, card, limits);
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
        result: "finished",
        sentence: `${at} The job finished: ${outcome.sentence}`,
        route: keysOf(walked.heard, keys ?? []),
        ...shared,
      };
    }
    return {
      result: "reached_but_silent",
      sentence: `${at} The job finished, but the card must hear ${card.mustHear.join(", ")}, and what was said was "${arrivedName}".`,
      ...shared,
    };
  }
  return {
    result: "reached_but_dead",
    sentence: `${at} The job did not finish: ${outcome.sentence}`,
    ...shared,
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
  if (walked.reached) return await attemptJob(page, card, url, walked, limits, started);
  // Tab did not arrive: the app's published shortcuts, each from a fresh page.
  for (const shortcut of shortcuts) {
    await openPageAgain(page, url, card);
    if (card.prepare !== undefined) await runMouse(page, card.prepare);
    await page.keyboard.press(shortcut.key);
    const outcome = await finished(page, card, url);
    if (outcome.ok) {
      return {
        result: "finished",
        sentence: `The shortcut ${shortcut.key} (${shortcut.does}) finished the job: ${outcome.sentence}`,
        route: [shortcut.key],
        heard: walked.heard,
        tabs: walked.tabs,
        arrows: walked.arrows,
        fullRound: walked.fullRound,
        trap: walked.trap,
        ms: Date.now() - started,
      };
    }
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

// A fresh page for the next shortcut try: the same address, ready again, with
// the prepare steps done once more.
async function openPageAgain(page: Page, url: string, card: JobCard): Promise<void> {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.getByText(card.ready.text, { exact: true }).first().waitFor({ state: "visible" });
}
