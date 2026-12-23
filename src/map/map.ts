// Part 2.6, first half: for one screen, which parts a mouse can press, and
// which component made each one. The second half comes later: one example of
// each group really clicked (point 3), the tour that decides what is lit
// (point 4), and the dark order the night works in (point 5). The screen is
// opened the way the bench opens everything: a fresh browser, the ready text
// waited for, then the prepare steps, so every screen starts from the same
// state.

import type { CDPSession, Page } from "playwright";
import { openBrowser, openPage } from "../bench/browser.ts";
import type { App } from "../jobs/app.ts";
import type { MouseStep } from "../jobs/card.ts";
import { runMouse } from "../jobs/steps.ts";
import type { Box } from "../senses/eye.ts";
import { collect, install, keepInnermost, type Pressable, uninstall } from "./page.ts";

export type Screen = { path: string; ready: { text: string }; prepare?: MouseStep[] };

// Caps for the second half: how many group examples are clicked and how far
// the tour goes before it gives up. The first half reads none of them yet.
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
    // Nothing is lit and nothing has been tried before the second half runs.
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

// Points 1 and 2: the parts of the page as it stands, in document order. Every
// part starts unlit and untried; the second half of this module fills both in.
export async function findParts(page: Page): Promise<Part[]> {
  const cdp = await page.context().newCDPSession(page);
  await install(page);
  try {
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
  } finally {
    await uninstall(page);
  }
}

// A part counts dark when the keyboard never reached it and its click does
// something: that is a dead end. "no" does nothing, so it is not dark, and
// "not_tried" is never dark either.
function darkOf(part: Part): number {
  return part.lit || part.does !== "yes" ? 0 : 1;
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

// The map of one screen. The second half of this module will click one example
// of each group on a fresh copy of the page (point 3) and tour the page with
// the sweep's code (point 4); until then nothing is lit and nothing is tried,
// and the caps are not read yet.
export async function mapScreen(app: App, screen: Screen, _limits: MapLimits): Promise<ScreenMap> {
  const browser = await openBrowser({
    ...(app.profile === undefined ? {} : { profile: app.profile }),
    ...(app.channel === undefined ? {} : { channel: app.channel }),
  });
  try {
    const page = browser.page;
    await openPage(page, new URL(screen.path, app.url).toString(), screen.ready);
    if (screen.prepare !== undefined) await runMouse(page, screen.prepare);
    const parts = await findParts(page);
    return {
      screen,
      at: new Date().toISOString(),
      parts,
      groups: groupsOf(parts),
      lit: 0,
      dark: 0,
      tabs: 0,
      arrows: 0,
      fullRound: false,
    };
  } finally {
    await browser.close();
  }
}
