// Part 2.3, first half: the walk. Can any key get from where the page opens to
// the thing the mouse would click? Plain Tab, and the arrows inside widgets
// that take them. What the walk hears decides; never a name we guessed. Doing
// the job, the app's published shortcuts and replay come in the second half.

import type { CDPSession, Page } from "playwright";
import { LIMITS } from "../canon.ts";
import { parseAddress, resolve } from "../jobs/address.ts";
import type { JobCard } from "../jobs/card.ts";
import { aim, type Focus, install, NOTHING, read, spoken, uninstall } from "./focus.ts";

// value: what a field holds. A listener says it after the name.
export type Stop = { i: number; key: string; name: string; role: string; value?: string };

export type WalkResult = {
  reached: boolean;
  fullRound: boolean;
  // True when the walk was ended by a loop that never met the first stop.
  trap: boolean;
  heard: Stop[];
  tabs: number;
  arrows: number;
  ms: number;
};

// back: the round is walked with Shift+Tab, from the end of the page.
export type WalkLimits = { tabs: number; arrows: number; back?: boolean };

export const SWEEP_LIMITS: WalkLimits = { tabs: LIMITS.SWEEP_TABS, arrows: 40 };

const ARROW_KEYS = ["ArrowDown", "ArrowRight"] as const;

// Reads one stop and writes it down. The name and role come from the
// accessibility tree; a stop on nothing has nothing to say.
async function hear(page: Page, cdp: CDPSession, i: number, key: string, heard: Stop[]): Promise<Focus> {
  const focus = await read(page);
  if (focus === null) throw new Error("the page was replaced while the walk was on it");
  const said = focus.id === NOTHING ? { name: "", role: "" } : await spoken(cdp);
  const value = "value" in said && said.value !== undefined && said.value !== "" ? { value: said.value } : {};
  heard.push({ i, key, name: said.name, role: said.role, ...value });
  return focus;
}

type Roamed = { i: number; arrived: boolean; focus: Focus; arrows: number };

// The arrows inside one widget: ArrowDown, then ArrowRight, each until focus
// leaves the widget or lands on something this direction already met — a
// direction that bounces between two stops would otherwise burn all its
// presses. The arrows are walked once per widget; afterwards Tab carries on
// from where they left off.
async function roam(
  page: Page,
  cdp: CDPSession,
  widget: number,
  entry: Focus,
  arrows: number,
  heard: Stop[],
  i: number,
): Promise<Roamed> {
  let focus = entry;
  let at = i;
  let pressed = 0;
  for (const key of ARROW_KEYS) {
    const met = new Set<number>([focus.id]);
    for (let n = 0; n < arrows; n += 1) {
      await page.keyboard.press(key);
      at += 1;
      pressed += 1;
      focus = await hear(page, cdp, at, key, heard);
      if (focus.arrived) return { i: at, arrived: true, focus, arrows: pressed };
      if (focus.widget !== widget || met.has(focus.id)) break;
      met.add(focus.id);
    }
  }
  return { i: at, arrived: false, focus, arrows: pressed };
}

export async function walk(page: Page, card: JobCard, limits: WalkLimits): Promise<WalkResult> {
  const started = Date.now();
  const heard: Stop[] = [];
  let reached = false;
  let fullRound = false;
  let trap = false;
  let tabs = 0;
  let arrows = 0;
  const cdp = await page.context().newCDPSession(page);
  const step = limits.back === true ? "Shift+Tab" : "Tab";
  await install(page);
  try {
    const target = await resolve(page, parseAddress(card.target)).elementHandle();
    if (target === null) {
      throw new Error(`the target "${card.target}" of ${card.id} is not on the page`);
    }
    await aim(page, target);
    const tried = new Set<number>();
    const entered = new Set<number>();
    // How many Tab stops landed on each identity, and the identity of the
    // first stop Tab ever landed on. Meeting that first stop again is a
    // completed round. A stop that has come three times without the first one
    // again is a loop that never meets it: a trap. Losing focus in between is
    // only written down and ends nothing.
    const landings = new Map<number, number>();
    let firstTab: number | null = null;
    let i = 0;
    let key = "start";
    for (;;) {
      const focus = await hear(page, cdp, i, key, heard);
      if (focus.arrived) {
        reached = true;
        break;
      }
      // A stop on nothing is only written down: focus dropped for a moment,
      // and a page whose tab order ends may pass through nothing every round.
      if (key === step && focus.id !== NOTHING) {
        if (firstTab === null) firstTab = focus.id;
        const landed = (landings.get(focus.id) ?? 0) + 1;
        landings.set(focus.id, landed);
        if (focus.id === firstTab && landed >= 2) {
          fullRound = true;
          break;
        }
        if (landed >= 3) {
          fullRound = true;
          trap = true;
          break;
        }
      }
      if (focus.widget !== null && !tried.has(focus.widget)) {
        tried.add(focus.widget);
        const roamed = await roam(page, cdp, focus.widget, focus, limits.arrows, heard, i);
        i = roamed.i;
        arrows += roamed.arrows;
        if (roamed.arrived) {
          reached = true;
          break;
        }
      }
      // A table can be one Tab stop with its rows passed over: Enter goes in,
      // and Tab then moves through the cells. Tried once per container, and not
      // where the walk starts: that is a table just left. When
      // Enter moves nothing it is no way in, and not part of the way.
      if (key !== "start" && focus.enter && !entered.has(focus.id)) {
        entered.add(focus.id);
        await page.keyboard.press("Enter");
        const inside = await read(page);
        if (inside === null) throw new Error("the page was replaced while the walk was on it");
        if (inside.id !== focus.id) {
          i += 1;
          key = "Enter";
          continue;
        }
      }
      if (tabs >= limits.tabs) break;
      await page.keyboard.press(step);
      tabs += 1;
      i += 1;
      key = step;
    }
  } finally {
    await uninstall(page);
  }
  return { reached, fullRound, trap, heard, tabs, arrows, ms: Date.now() - started };
}
