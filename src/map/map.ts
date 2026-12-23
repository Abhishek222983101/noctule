// Part 2.6: the map of one screen. Points 1 and 2 find the parts a mouse can
// press and the component that made each one; point 3 really clicks one
// example of each group on a fresh copy of the page; point 4 tours the page
// with Tab and the arrows, by the same rules the sweep walks by; point 5 sorts
// the groups by dark count, biggest first. The screen is opened the way the
// bench opens everything: a fresh browser, the ready text waited for, then the
// prepare steps, so every screen starts from the same state.

import type { CDPSession, Page } from "playwright";
import { openBrowser, openPage } from "../bench/browser.ts";
import type { App } from "../jobs/app.ts";
import type { MouseStep } from "../jobs/card.ts";
import { runMouse } from "../jobs/steps.ts";
import type { Box } from "../senses/eye.ts";
import { install as focusInstall, uninstall as focusUninstall, NOTHING, read } from "../senses/focus.ts";
import { collect, install, keepInnermost, litBy, type Pressable, uninstall, watch, watched } from "./page.ts";

export type Screen = { path: string; ready: { text: string }; prepare?: MouseStep[] };

// Caps for the second half: how many group examples are clicked and how far
// the tour goes before it gives up.
export type MapLimits = { clicks: number; tabs: number; arrows: number };

// What one press does. "no" is not dark; "not_tried" is counted separately and
// never dark.
export type Does = "yes" | "no" | "not_tried";

export type Part = {
  id: string;
  box: Box;
  name: string;
  role: string;
  group: string;
  component?: string;
  file?: string;
  example: string;
  lit: boolean;
  does: Does;
  // False when a re-render replaced the part's element and it could not be
  // found again by tag, role, data-testid and box: the part is not known,
  // counted separately, and never dark.
  known?: boolean;
};

export type GroupRow = {
  group: string;
  component?: string;
  file?: string;
  count: number;
  dark: number;
  does: Does;
  example: string;
};

export type ScreenMap = {
  screen: Screen;
  at: string;
  parts: Part[];
  groups: GroupRow[];
  lit: number;
  dark: number;
  // How many parts are not known: their element was replaced by a re-render
  // and could not be found again. Counted separately, never dark.
  unknown: number;
  tabs: number;
  arrows: number;
  fullRound: boolean;
};

// A group is component, file, role and data-testid. Two parts in one group are
// the same thing made twice; the example locator is how its example part is
// found again on a fresh copy of the page.
function groupKey(info: Pressable, role: string): string {
  return [info.component ?? "", info.file ?? "", role, info.testid ?? ""].join("|");
}

function toPart(info: Pressable, said: NameRole, number: number): Part {
  const part: Part = {
    id: `p${number}`,
    box: info.box,
    name: said.name,
    role: said.role,
    group: groupKey(info, said.role),
    example: info.example,
    // Nothing is lit and nothing has been tried before points 3 and 4 run.
    lit: false,
    does: "not_tried",
  };
  if (info.component !== null) part.component = info.component;
  if (info.file !== null) part.file = info.file;
  return part;
}

type NameRole = { name: string; role: string };

const MOUSE_EVENTS = new Set(["click", "mousedown", "pointerdown", "mouseup"]);

// The listener reads go one element at a time: CDP answers for one objectId,
// and React's clicks never show here anyway, because React listens at the root.
async function hasMouseListener(cdp: CDPSession, objectId: string): Promise<boolean> {
  const held = await cdp.send("DOMDebugger.getEventListeners", { objectId });
  return held.listeners.some((listener) => MOUSE_EVENTS.has(listener.type));
}

// The store holds the candidate elements; the array's objectIds come from its
// own properties, one Runtime.getProperties for all of them.
async function partObjectIds(cdp: CDPSession): Promise<string[]> {
  const held = await cdp.send("Runtime.evaluate", {
    expression: "window.__noctuleMap.parts",
    returnByValue: false,
  });
  const objectId = held.result.objectId;
  if (objectId === undefined) {
    throw new Error("the page changed while its pressable elements were read");
  }
  const props = await cdp.send("Runtime.getProperties", { objectId, ownProperties: true });
  const byName = new Map(props.result.map((entry) => [entry.name, entry.value?.objectId]));
  const ids: string[] = [];
  for (let i = 0; ; i += 1) {
    const id = byName.get(String(i));
    if (id === undefined) break;
    ids.push(id);
  }
  return ids;
}

// The name and role come from the browser's accessibility tree over CDP, never
// from a guess made in the page or here. The chain comes root first, so the
// element's own node is the last one; an element the tree has no node for is
// spoken for by nothing, and reads empty.
async function axNameRole(cdp: CDPSession, objectId: string): Promise<NameRole> {
  const tree = await cdp.send("Accessibility.getPartialAXTree", { objectId, fetchRelatives: false });
  const node = tree.nodes.at(-1);
  if (node === undefined) return { name: "", role: "" };
  return {
    name: typeof node.name?.value === "string" ? node.name.value : "",
    role: typeof node.role?.value === "string" ? node.role.value : "",
  };
}

// Points 1 and 2: the parts of the page as it stands, in document order. The
// store stays installed: the tour lights the same elements, and uninstall is
// the caller's job once the tour is done.
async function scan(page: Page): Promise<Part[]> {
  const cdp = await page.context().newCDPSession(page);
  await install(page);
  const candidates = await collect(page);
  const objectIds = await partObjectIds(cdp);
  const kept: number[] = [];
  const own: boolean[] = [];
  const root: boolean[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const info = candidates[i] as Pressable;
    // A React root container's CDP listeners are React's delegation, so they
    // are not its own handler.
    const listened = await hasMouseListener(cdp, objectIds[i] as string);
    if (!info.native && !info.handled && !listened) continue;
    kept.push(i);
    own.push(info.handled || (listened && !info.reactRoot));
    root.push(info.reactRoot);
  }
  const inner = await keepInnermost(page, kept, own, root);
  const parts: Part[] = [];
  for (const i of inner) {
    const info = candidates[i] as Pressable;
    parts.push(toPart(info, await axNameRole(cdp, objectIds[i] as string), parts.length + 1));
  }
  return parts;
}

// A part counts dark when the keyboard never reached it and its click does
// something: that is a dead end. "no" does nothing, so it is not dark,
// "not_tried" is never dark either, and neither is a part that is not known.
export function darkOf(part: Part): number {
  return part.lit || part.does !== "yes" || part.known === false ? 0 : 1;
}

// Point 5: groups sorted by dark count, biggest first, so the fix that opens
// the most doors goes first. Equal dark counts go by size, then by group key,
// so the same screen always reads the same.
export function groupsOf(parts: Part[]): GroupRow[] {
  const rows = new Map<string, GroupRow>();
  for (const part of parts) {
    const held = rows.get(part.group);
    if (held === undefined) {
      const row: GroupRow = {
        group: part.group,
        count: 1,
        dark: darkOf(part),
        does: part.does,
        example: part.example,
      };
      if (part.component !== undefined) row.component = part.component;
      if (part.file !== undefined) row.file = part.file;
      rows.set(part.group, row);
    } else {
      held.count += 1;
      held.dark += darkOf(part);
    }
  }
  return Array.from(rows.values()).sort((a: GroupRow, b: GroupRow) => {
    if (a.dark !== b.dark) return b.dark - a.dark;
    if (a.count !== b.count) return b.count - a.count;
    return a.group.localeCompare(b.group);
  });
}

// The example of each group: its first part in document order.
function examplesOf(parts: Part[]): Array<[string, Part]> {
  const first = new Map<string, Part>();
  for (const part of parts) {
    if (first.has(part.group)) continue;
    first.set(part.group, part);
  }
  return Array.from(first);
}

// How long a click waits for the element to be pressable, and how long a press
// has to show what it does.
const CLICK_MS = 2000;
const DOES_MS = 700;

// Point 3 for one group: a fresh copy of the page, the same prepare, then the
// example part is really clicked. It does something when the DOM changes,
// focus moves into something other than what was pressed, the address changes
// or a dialog opens within the window. A click that leads away from our own
// origin is blocked and reads not_tried, and so does a try that fails.
async function tryExample(app: App, screen: Screen, part: Part): Promise<Does> {
  const browser = await openBrowser({
    ...(app.profile === undefined ? {} : { profile: app.profile }),
    ...(app.channel === undefined ? {} : { channel: app.channel }),
  });
  try {
    const page = browser.page;
    await openPage(page, new URL(screen.path, app.url).toString(), screen.ready);
    if (screen.prepare !== undefined) await runMouse(page, screen.prepare);
    const origin = new URL(page.url()).origin;
    let blocked = false;
    await page.route("**/*", async (route) => {
      if (new URL(route.request().url()).origin !== origin) {
        blocked = true;
        await route.abort();
        return;
      }
      await route.continue();
    });
    await watch(page);
    const dialogsBefore = browser.dialogs.length;
    const before = page.url();
    let clicked = true;
    try {
      await page.locator(part.example).click({ timeout: CLICK_MS });
    } catch {
      clicked = false;
    }
    await page.waitForTimeout(DOES_MS);
    if (blocked) return "not_tried";
    if (page.url() !== before) return "yes";
    if (browser.dialogs.length > dialogsBefore) return "yes";
    const change = await watched(page);
    if (clicked === false) return "not_tried";
    if (change.dom || change.focus) return "yes";
    return "no";
  } finally {
    await browser.close();
  }
}

// One stop of the tour, noted in the page by element: which parts contain what
// holds focus, by the same rule that lights, and each noted part's box measured
// at that same moment, plus the box of what held focus.
export type StopNote = { parts: number[]; boxes: Box[]; stop: Box };

type TourResult = {
  lit: boolean[];
  stops: StopNote[];
  tabs: number;
  arrows: number;
  fullRound: boolean;
};

const ARROW_KEYS = ["ArrowDown", "ArrowRight"] as const;

// Point 4: the tour. Plain Tab, and the arrows inside widgets, with the same
// rules the sweep walks by: focus.ts holds the identity, a widget's arrows are
// walked once, the first stop met again ends a completed round, and a stop met
// three times without the first one is a loop that never meets it. The sweep's
// walk cannot be called for this: it aims at one target and reports names,
// while the tour must light parts, so it walks by the same rules on focus.ts's
// shared machinery.
async function tour(page: Page, parts: Part[], limits: MapLimits): Promise<TourResult> {
  const lit: boolean[] = parts.map(() => false);
  const stops: StopNote[] = [];
  // Parts whose element was replaced and never found again: not known.
  const gone = new Set<number>();
  let tabs = 0;
  let arrows = 0;
  let fullRound = false;
  await focusInstall(page);
  try {
    const tried = new Set<number>();
    const entered = new Set<number>();
    const landings = new Map<number, number>();
    let firstTab: number | null = null;
    let key = "start";
    const boxes = parts.map((part) => part.box);
    const light = async (): Promise<void> => {
      const marked = await litBy(page, boxes);
      if (marked.stop !== null) {
        stops.push({ parts: marked.lit, boxes: marked.boxes, stop: marked.stop });
      }
      for (const j of marked.lit) {
        lit[j] = true;
        gone.delete(j);
      }
      for (const j of marked.refound) gone.delete(j);
      for (const j of marked.gone) gone.add(j);
    };
    for (;;) {
      const focus = await read(page);
      if (focus === null) throw new Error("the page was replaced while the tour was on it");
      await light();
      if (key === "Tab" && focus.id !== NOTHING) {
        if (firstTab === null) firstTab = focus.id;
        const landed = (landings.get(focus.id) ?? 0) + 1;
        landings.set(focus.id, landed);
        if (focus.id === firstTab && landed >= 2) {
          fullRound = true;
          break;
        }
        if (landed >= 3) {
          fullRound = true;
          break;
        }
      }
      if (focus.widget !== null && !tried.has(focus.widget)) {
        tried.add(focus.widget);
        for (const arrow of ARROW_KEYS) {
          let before = focus.id;
          for (let n = 0; n < limits.arrows; n += 1) {
            await page.keyboard.press(arrow);
            arrows += 1;
            const after = await read(page);
            if (after === null) throw new Error("the page was replaced while the tour was on it");
            await light();
            if (after.widget !== focus.widget || after.id === before) break;
            before = after.id;
          }
        }
      }
      // Enter goes into a table that is one Tab stop, as in the walk.
      if (focus.enter && !entered.has(focus.id)) {
        entered.add(focus.id);
        await page.keyboard.press("Enter");
        const inside = await read(page);
        if (inside === null) throw new Error("the page was replaced while the tour was on it");
        if (inside.id !== focus.id) {
          key = "Enter";
          continue;
        }
      }
      if (tabs >= limits.tabs) break;
      await page.keyboard.press("Tab");
      tabs += 1;
      key = "Tab";
    }
  } finally {
    await focusUninstall(page);
  }
  for (const j of gone) {
    const part = parts[j];
    if (part !== undefined && lit[j] !== true) part.known = false;
  }
  return { lit, stops, tabs, arrows, fullRound };
}

// The map must agree with its own tour, by elements and not by the scan's
// boxes: at every stop the page noted, by element, which parts contain what
// holds focus, and measured each noted part's box at that same moment. Every
// part noted at a stop must be lit, every lit part must have been noted at a
// stop at least once, and at that moment what held focus must have overlapped
// the part's measured box. A slip between finding, collapsing and lighting
// shows here, and mapScreen throws instead of drawing a picture from a wrong
// map. Pure, so the tests can shift the numbers on purpose.
export function checkTour(lit: boolean[], stops: StopNote[]): void {
  const overlap = (a: Box, b: Box): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const said = new Set<number>();
  for (const note of stops) {
    note.parts.forEach((part, at) => {
      if (lit[part] !== true) throw new Error("the map doesn't agree with its own tour");
      const box = note.boxes[at];
      if (box === undefined || !overlap(note.stop, box)) {
        throw new Error("the map doesn't agree with its own tour");
      }
      said.add(part);
    });
  }
  for (let j = 0; j < lit.length; j += 1) {
    if (lit[j] === true && !said.has(j)) {
      throw new Error("the map doesn't agree with its own tour");
    }
  }
}

// The map of one screen: points 1 to 5. The example clicks never touch the
// page the map reads, so the tour walks the same page the parts were scanned
// on.
export async function mapScreen(app: App, screen: Screen, limits: MapLimits): Promise<ScreenMap> {
  const browser = await openBrowser({
    ...(app.profile === undefined ? {} : { profile: app.profile }),
    ...(app.channel === undefined ? {} : { channel: app.channel }),
  });
  try {
    const page = browser.page;
    await openPage(page, new URL(screen.path, app.url).toString(), screen.ready);
    if (screen.prepare !== undefined) await runMouse(page, screen.prepare);
    const parts = await scan(page);
    let walked: TourResult = {
      lit: parts.map(() => false),
      stops: [],
      tabs: 0,
      arrows: 0,
      fullRound: false,
    };
    try {
      // Point 3: the examples, in document order, until the click cap is
      // reached; the rest of the groups stay not_tried, never dark.
      let clicks = 0;
      for (const [group, example] of examplesOf(parts)) {
        if (clicks >= limits.clicks) break;
        clicks += 1;
        const does = await tryExample(app, screen, example);
        for (const part of parts) {
          if (part.group === group) part.does = does;
        }
      }
      walked = await tour(page, parts, limits);
    } finally {
      await uninstall(page);
    }
    for (let j = 0; j < parts.length; j += 1) {
      const part = parts[j];
      if (part !== undefined && walked.lit[j] === true) part.lit = true;
    }
    // No picture from a wrong map: the tour and the parts must agree.
    checkTour(walked.lit, walked.stops);
    return {
      screen,
      at: new Date().toISOString(),
      parts,
      groups: groupsOf(parts),
      lit: parts.filter((part) => part.lit).length,
      dark: parts.reduce((sum, part) => sum + darkOf(part), 0),
      unknown: parts.filter((part) => part.known === false).length,
      tabs: walked.tabs,
      arrows: walked.arrows,
      fullRound: walked.fullRound,
    };
  } finally {
    await browser.close();
  }
}
