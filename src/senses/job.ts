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
  // Where in the route the walk arrives, when the walk itself pressed Enter to
  // go into a table: that Enter is part of the way and not the job's work.
  arriveAt?: number;
  // The stops on the way to the later steps, in the route's order.
  later?: Stop[];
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
// A later step can be on the other side of a long table.
const LATER_TABS = 150;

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

// "Space first": Space where the walk arrived, Enter for the steps after it.
// A cell of a table can take Enter to move on and Space to be ticked.
type Primary = "Enter" | "Space" | "Space first";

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

// A table that was gone into keeps Tab to itself: Escape is the way out, as
// it is for a person. Pressed only when the walk went in with Enter, and part
// of the route only when it moved the focus.
async function leaveTable(page: Page, keys: string[]): Promise<void> {
  await page.evaluate(
    /* v8 ignore start -- see watchChanges. */
    () => {
      (window as unknown as { __noctuleAt?: Element | null }).__noctuleAt = document.activeElement;
    },
    /* v8 ignore stop */
  );
  await page.keyboard.press("Escape");
  const moved = await page.evaluate(
    /* v8 ignore start -- see watchChanges. */
    () => {
      const holder = window as unknown as { __noctuleAt?: Element | null };
      const same = holder.__noctuleAt === document.activeElement;
      delete holder.__noctuleAt;
      return !same;
    },
    /* v8 ignore stop */
  );
  if (moved) keys.push("Escape");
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
    return await walk(page, { ...card, target: address }, { tabs: LATER_TABS, arrows: limits.arrows });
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
  return [...compress(presses), ...compress(job)];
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
  wentIn: boolean,
): Promise<{ keys: string[]; later: Stop[] } | null> {
  const keys: string[] = [];
  const later: Stop[] = [];
  let inTable = wentIn;
  let first = true;
  for (const step of card.mouse) {
    const isFirst = first;
    first = false;
    if ("click" in step) {
      if (!isFirst) {
        if (inTable) await leaveTable(page, keys);
        const attempt = await reach(page, card, step.click, limits);
        if (attempt === null || !attempt.reached) return null;
        inTable = attempt.heard.some((stop) => stop.key === "Enter");
        for (const stop of attempt.heard) {
          if (stop.key === "start") continue;
          keys.push(stop.key);
          later.push(stop);
        }
      }
      // The first click is the one the walk arrived at.
      await activate(page, keys, primary === "Space first" ? (isFirst ? "Space" : "Enter") : primary);
    } else if ("type" in step) {
      await typeInto(page, step.type, keys);
    } else {
      await pressKey(page, step.press);
      keys.push(step.press);
    }
  }
  await rest(LAST_GAP_MS);
  return { keys, later };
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
  const did = await doJobSteps(
    page,
    card,
    limits,
    primary,
    walked.heard.some((stop) => stop.key === "Enter"),
  );
  const keys = did?.keys ?? null;
  // A listener says the name and then what the field holds.
  const said = `${arrivedName} ${arrived?.value ?? ""}`.trim();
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
    const missing = card.mustHear.filter((word) => !said.toLowerCase().includes(word.toLowerCase()));
    if (missing.length === 0) {
      return {
        result: {
          result: "finished",
          sentence: `${at} The job finished: ${outcome.sentence}`,
          route: routeKeys(walked.heard, keys ?? [], prefix),
          ...(walked.heard.some((stop) => stop.key === "Enter")
            ? { arriveAt: routeKeys(walked.heard, [], prefix).length - 1 }
            : {}),
          ...(did !== null && did.later.length > 0 ? { later: did.later } : {}),
          ...shared,
        },
        used: keys?.includes("Space") ? "Space" : "Enter",
      };
    }
    return {
      result: {
        result: "reached_but_silent",
        sentence: `${at} The job finished, but the card must hear ${card.mustHear.join(", ")}, and what was said was "${said}".`,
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
    const others: Primary[] = first.used === "Space" ? ["Enter"] : ["Space"];
    if (card.mouse.filter((step) => "click" in step).length > 1) others.push("Space first");
    for (const primary of others) {
      const again = await setUp();
      if (!again.reached) return first.result;
      const next = await once(page, card, url, again, limits, started, primary, prefix);
      if (next.result.result !== "reached_but_dead") return next.result;
    }
    return first.result;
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
  // Tab did not arrive. Some things are passed over on the way down and stopped
  // at on the way up, so the page is walked with Shift+Tab too, afresh.
  const backwards = { ...limits, back: true };
  const upwards = await plainSetUp(page, card, url, backwards)();
  if (upwards.reached) {
    return await decide(
      page,
      card,
      url,
      upwards,
      limits,
      started,
      [],
      plainSetUp(page, card, url, backwards),
    );
  }
  // Neither way arrived: the app's published shortcuts, each from a fresh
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
  const bothRounds = walked.fullRound && upwards.fullRound;
  const round = bothRounds
    ? `Pressed Tab ${walked.tabs} times and Shift+Tab ${upwards.tabs} times, all the way round both ways.`
    : `Pressed Tab ${walked.tabs} times, and the page goes on.`;
  return {
    // A walk without a full round is not proof that no key can get there.
    result: bothRounds ? "never_reached" : "unclear",
    sentence: `${round} ${card.goal} was never offered. Last heard: ${lastHeard(walked.heard)}`,
    heard: walked.heard,
    tabs: walked.tabs,
    arrows: walked.arrows,
    fullRound: bothRounds,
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
