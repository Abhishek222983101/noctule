// The plugin's way of hearing: a Tab tour that reports every stop the way a
// screen reader would read it (the browser's accessibility tree, the tree
// driver's rule, so everything here is "simulated"), and the things that react
// to a click but were never reached. One job card can be replayed with the
// night's own sweep, which answers finished or the plain reason. The page is
// read, never changed; page text only ever leaves as data.

import type { CDPSession, Page } from "playwright";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import { LIMITS } from "../src/canon.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import { install, NOTHING, read, spoken, uninstall } from "../src/senses/focus.ts";
import { sweep } from "../src/senses/job.ts";
import { SWEEP_LIMITS } from "../src/senses/sweep.ts";

export type StopReport = { tab: number; name: string; role: string; simulated: true };

// A thing that reacts to a click and no Tab stop ever landed on.
export type Unreached = { name: string; tag: string; testid: string | null };

export type ListenReport = {
  url: string;
  simulated: true;
  stops: StopReport[];
  never_reached: Unreached[];
  // True when the tour came round to its first stop again, so every stop of
  // the page is in the list; false when the Tab budget ran out first.
  round: boolean;
  // True when the tour stopped on a loop that never met the first stop.
  trap: boolean;
};

export type JobReport = {
  job: string;
  result: string;
  // The plain reason, when the result is not "finished".
  reason?: string;
};

type Held = { __noctuleListen?: { reached: Element[] } };

function plain(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The pressables that were never reached: the things a mouse can press (the
// elements a browser lets a click reach, and anything with an onclick
// attribute; invisible and click-through things are out) that no Tab stop
// landed on. The list is built where the elements live, so the identities are
// compared there and the names come from the page.
async function unreached(page: Page): Promise<Unreached[]> {
  return page.evaluate(
    /* v8 ignore start -- the whole question is answered inside the browser,
       which Node's coverage cannot see; the plugin tests exercise it for real. */
    () => {
      const held = (window as unknown as Held).__noctuleListen;
      if (held === undefined) return [];
      const reached = new Set<Element>(held.reached);
      const nameOf = (el: Element): string => {
        const label = el.getAttribute("aria-label");
        if (label !== null && label.trim() !== "") return label.trim();
        if (el instanceof HTMLElement) {
          const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
          if (text !== "") return text;
        }
        const value = (el as HTMLInputElement).value;
        return typeof value === "string" ? value.trim() : "";
      };
      const testidOf = (el: Element): string | null => {
        const named = el.getAttribute("data-testid") ?? el.getAttribute("data-test") ?? el.getAttribute("id");
        return named === null || named === "" ? null : named;
      };
      const out: Unreached[] = [];
      for (const el of document.querySelectorAll("button, a[href], input, select, textarea, [onclick]")) {
        const box = el.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) continue;
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none") {
          continue;
        }
        if (reached.has(el)) continue;
        out.push({ name: nameOf(el), tag: el.tagName.toLowerCase(), testid: testidOf(el) });
      }
      return out;
    },
    /* v8 ignore stop */
  );
}

// One store for the whole visit: the elements a stop landed on, so the
// pressables can be told from the reached ones at the end.
function markReached(): void {
  const held = (window as unknown as Held).__noctuleListen;
  const el = document.activeElement;
  if (
    held !== undefined &&
    el instanceof Element &&
    el !== document.body &&
    el !== document.documentElement
  ) {
    held.reached.push(el);
  }
}

// One Tab press, read the way the walk reads a stop. A stop on nothing has
// none; null when the page was replaced under the tour.
async function step(
  page: Page,
  cdp: CDPSession,
  tab: number,
): Promise<{ id: number; stop: StopReport | null } | null> {
  const focus = await read(page);
  if (focus === null) return null;
  if (focus.id === NOTHING) return { id: focus.id, stop: null };
  const said = await spoken(cdp);
  return { id: focus.id, stop: { tab, name: said.name, role: said.role, simulated: true } };
}

// The tour: Tab until focus comes round to the first stop again, or the
// presses run out; a stop met three times without the first one again is a
// loop that never meets it. The walk's own rule, without a target to arrive
// at and without the arrows, because a person asking what a page sounds like
// hears the Tab stops.
export async function hear(options: { url: string; tabs?: number }): Promise<ListenReport> {
  const browser = await openBrowser();
  try {
    const page = browser.page;
    await page.goto(options.url, { waitUntil: "load" });
    const cdp = await page.context().newCDPSession(page);
    await install(page);
    try {
      await page.evaluate(
        /* v8 ignore start -- see unreached. */
        () => {
          (window as unknown as Held).__noctuleListen = { reached: [] };
        },
        /* v8 ignore stop */
      );
      const stops: StopReport[] = [];
      const landings = new Map<number, number>();
      let firstTab: number | null = null;
      let round = false;
      let trap = false;
      const limit = options.tabs ?? LIMITS.SWEEP_TABS;
      for (let tab = 1; tab <= limit; tab += 1) {
        await page.keyboard.press("Tab");
        const seen = await step(page, cdp, tab);
        if (seen === null) throw new Error("the page was replaced while the tour was on it");
        if (seen.id === NOTHING) continue;
        if (firstTab === null) firstTab = seen.id;
        const landed = (landings.get(seen.id) ?? 0) + 1;
        landings.set(seen.id, landed);
        if (seen.id === firstTab && landed >= 2) {
          round = true;
          break;
        }
        if (landed >= 3) {
          trap = true;
          break;
        }
        if (seen.stop !== null) {
          stops.push(seen.stop);
          await page.evaluate(
            /* v8 ignore start -- see unreached. */
            markReached,
            /* v8 ignore stop */
          );
        }
      }
      return {
        url: page.url(),
        simulated: true,
        stops,
        never_reached: await unreached(page),
        round,
        trap,
      };
    } finally {
      await uninstall(page);
    }
  } finally {
    await browser.close();
  }
}

// One job card, replayed with the night's sweep: finished, or the plain
// reason it is not. A card that cannot be read, a start that cannot be
// resolved and a bench fault are all "unclear" with the reason in words; an
// error is never a pass.
export async function checkJob(options: { job: unknown; url: string }): Promise<JobReport> {
  const job = options.job;
  let name = "job";
  if (typeof job === "object" && job !== null && !Array.isArray(job)) {
    const id = (job as { id?: unknown }).id;
    if (typeof id === "string" && id !== "") name = id;
  }
  let card: JobCard;
  try {
    card = parseCard(job, "check_job");
  } catch (error) {
    return { job: name, result: "unclear", reason: plain(error) };
  }
  let url: string;
  try {
    url = new URL(card.start, options.url).toString();
  } catch {
    return {
      job: card.id,
      result: "unclear",
      reason: `the start address of ${card.id} cannot be resolved against ${options.url}`,
    };
  }
  const browser = await openBrowser();
  try {
    await openPage(browser.page, url, card.ready);
    const result = await sweep(browser.page, card, [], SWEEP_LIMITS);
    if (result.result === "finished") return { job: card.id, result: "finished" };
    return { job: card.id, result: result.result, reason: result.sentence };
  } catch (error) {
    return { job: card.id, result: "unclear", reason: plain(error) };
  } finally {
    await browser.close();
  }
}
