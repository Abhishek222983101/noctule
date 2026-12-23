// The plugin's way of hearing: a Tab tour that reports every stop the way a
// screen reader would read it (the browser's accessibility tree, the tree
// driver's rule, so everything here is "simulated"), and the parts that take
// a click but were never reached — the map's own dark, found with the night's
// own scan in src/map/: collect asks the page for the candidates,
// keepInnermost keeps the innermost of a parent and child that do the same
// thing, and the browser is asked for the real click listeners a plain
// element can hold; a part that is disabled cannot take a click and is left
// out, so a control the app has switched off is never reported as a dead
// end. One job card can be replayed with the night's own sweep, which
// answers finished or the plain reason. The page is read, never changed;
// page text only ever leaves as data.

import type { CDPSession, Page } from "playwright";
import { openBrowser, openPage } from "../bench/browser.ts";
import { LIMITS } from "../canon.ts";
import { type JobCard, type MouseStep, parseCard } from "../jobs/card.ts";
import { runMouse } from "../jobs/steps.ts";
import {
  collect,
  install as installMap,
  keepInnermost,
  litBy,
  type Pressable,
  uninstall as uninstallMap,
} from "../map/page.ts";
import { install, NOTHING, read, spoken, uninstall } from "../senses/focus.ts";
import { sweep } from "../senses/job.ts";
import { SWEEP_LIMITS } from "../senses/sweep.ts";

export type StopReport = { tab: number; name: string; role: string; simulated: true };

// A thing that takes a click and no Tab stop ever landed on. The row is the
// name a person would use for the row or line it sits in, when it has no
// name of its own.
export type Unreached = { name: string; tag: string; testid: string | null; row?: string };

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
  // A walk can only say what Tab reaches. Whether a reached control does
  // anything on Enter and Space is the sweep's question.
  note: string;
};

export const NOTE = "reached is not the same as works: use check_job.";

export type JobReport = {
  job: string;
  result: string;
  // The plain reason, when the result is not "finished".
  reason?: string;
};

// The map's own store shape, as far as this module reads it.
type MapStore = { parts?: Element[]; partEls?: Element[] };
type MapHeld = { __noctuleMap?: MapStore };

function plain(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The map's own question to the browser, asked per candidate: the real click
// listeners a plain element holds. React's clicks never show here, because
// React listens at the root.
async function takesClick(cdp: CDPSession, index: number): Promise<boolean> {
  const held = await cdp.send("Runtime.evaluate", {
    expression: `window.__noctuleMap.parts[${index}]`,
    returnByValue: false,
  });
  const objectId = (held as { result?: { objectId?: string } }).result?.objectId;
  if (objectId === undefined) return false;
  const listeners = await cdp.send("DOMDebugger.getEventListeners", { objectId });
  const MOUSE = new Set(["click", "mousedown", "pointerdown", "mouseup"]);
  return ((listeners as { listeners?: Array<{ type?: string }> }).listeners ?? []).some(
    (listener) => listener.type !== undefined && MOUSE.has(listener.type),
  );
}

// The parts that take a click, in document order, the way the night's scan
// builds them: the night's collect and keepInnermost do the finding and the
// folding; here only the disabled are left out and the listener question is
// asked.
async function clickTakers(page: Page): Promise<Pressable[]> {
  const cdp = await page.context().newCDPSession(page);
  const candidates = await collect(page);
  // Which candidates the app has switched off: a disabled control takes no
  // click, whatever listeners it carries.
  const switchedOff = await page.evaluate(
    /* v8 ignore start -- the whole question is answered inside the browser,
       which Node's coverage cannot see; the plugin tests exercise it for real. */
    (): boolean[] => {
      const parts = (window as unknown as MapHeld).__noctuleMap?.parts ?? [];
      return parts.map((el) => {
        if (el.getAttribute("aria-disabled") === "true") return true;
        const formControl =
          el instanceof HTMLButtonElement ||
          el instanceof HTMLInputElement ||
          el instanceof HTMLSelectElement ||
          el instanceof HTMLTextAreaElement;
        return formControl && el.disabled;
      });
    },
    /* v8 ignore stop */
  );
  const kept: number[] = [];
  const own: boolean[] = [];
  const root: boolean[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const info = candidates[i] as Pressable;
    if (switchedOff[i] === true) continue;
    const listened = await takesClick(cdp, i);
    if (!info.native && !info.handled && !listened) continue;
    kept.push(i);
    own.push(info.handled || (listened && !info.reactRoot));
    root.push(info.reactRoot);
  }
  const inner = await keepInnermost(page, kept, own, root);
  return inner.map((i) => candidates[i] as Pressable);
}

// What the map calls dark, said the way a person would say it: the name the
// part carries, or the row it sits in. Built where the elements live, so the
// identities are the tour's own.
/* v8 ignore start -- runs inside the browser page, which Node's coverage
   cannot see; tests/plugin-parts.test.ts reads its answers. */
const DARK_PARTS = ({ dark }: { dark: number[] }): Unreached[] => {
  const store = (window as unknown as MapHeld).__noctuleMap;
  if (store === undefined || store.partEls === undefined) return [];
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
  // The row a person would name: the nearest row, line or list item around
  // the part, by its own label or by the text at its head.
  const rowOf = (el: Element): string | null => {
    const row = el.closest('[data-testid="row"], [data-testid="line"], [role="row"], tr, li');
    if (row === null || row === el) return null;
    const label = row.getAttribute("aria-label");
    if (label !== null && label.trim() !== "") return label.trim();
    const head = row.firstElementChild;
    const text = head === null ? "" : (head.textContent ?? "").replace(/\s+/g, " ").trim();
    return text === "" ? null : text;
  };
  const out: Unreached[] = [];
  for (const j of dark) {
    const el = store.partEls[j];
    if (el === undefined) continue;
    const row = rowOf(el);
    out.push({
      name: nameOf(el),
      tag: el.tagName.toLowerCase(),
      testid: testidOf(el),
      ...(row === null ? {} : { row }),
    });
  }
  return out;
};
/* v8 ignore stop */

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
// hears the Tab stops. Every stop lights the map's parts, so never_reached is
// what no stop ever landed on.
export async function hear(options: {
  url: string;
  tabs?: number;
  prepare?: MouseStep[];
}): Promise<ListenReport> {
  const browser = await openBrowser();
  try {
    const page = browser.page;
    await page.goto(options.url, { waitUntil: "load" });
    if (options.prepare !== undefined) await runMouse(page, options.prepare);
    const cdp = await page.context().newCDPSession(page);
    await installMap(page);
    try {
      const parts = await clickTakers(page);
      const boxes = parts.map((part) => part.box);
      const lit = parts.map(() => false);
      const known = parts.map(() => true);
      const light = async (): Promise<void> => {
        const marked = await litBy(page, boxes);
        for (const j of marked.lit) lit[j] = true;
        for (const j of marked.refound) known[j] = true;
        for (const j of marked.gone) known[j] = false;
      };
      await install(page);
      try {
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
          await light();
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
          if (seen.stop !== null) stops.push(seen.stop);
        }
        const dark = parts.map((_, j) => j).filter((j) => lit[j] !== true && known[j] !== false);
        return {
          url: page.url(),
          simulated: true,
          stops,
          never_reached: await page.evaluate(DARK_PARTS, { dark }),
          round,
          trap,
          note: NOTE,
        };
      } finally {
        await uninstall(page);
      }
    } finally {
      await uninstallMap(page);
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
