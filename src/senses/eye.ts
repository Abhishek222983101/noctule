// Part 2.2: the Eye. A mouse, a camera and the finished() rule: can a person
// who only clicks finish this job? The Eye never reads the code and never
// guesses: whatever goes wrong is "unclear" — a mouse that can't do the job
// means a bad card. Only a fault of the bench itself is thrown on.

import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pixelmatch from "pixelmatch";
import type { Locator, Page } from "playwright";
import { PNG } from "pngjs";
import { isBenchFault, openBrowser, openPage } from "../bench/browser.ts";
import type { Address } from "../jobs/address.ts";
import { resolve } from "../jobs/address.ts";
import type { App } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import { alreadyDone, finished, type Waits } from "../jobs/finished.ts";
import { runMouse } from "../jobs/steps.ts";

export type Box = { x: number; y: number; width: number; height: number };

export type EyeResult = {
  result: "finished" | "unclear";
  sentence: string;
  found: string;
  shots: string[];
  ms: number;
};

const PICTURE_THRESHOLD = 0.1;
// The grid the changed pixels are grouped on: cells of 8 x 8 px, so a focus
// ring can be told from a moved row.
const CELL_PX = 8;

function plain(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])";

// An address may name the words in a control, or the cell around it. Like the
// walk, this takes what can have focus: the thing itself, inside it, around it.
async function focusable(target: Locator): Promise<Locator> {
  const around = target.locator("xpath=ancestor::*").and(target.page().locator(FOCUSABLE)).last();
  for (const one of [
    target.and(target.page().locator(FOCUSABLE)),
    target.locator(FOCUSABLE).first(),
    around,
  ]) {
    if ((await one.count()) > 0) return one;
  }
  return target;
}

// A picture that repeats exactly: nothing moves, nothing blinks, nothing has
// focus unless the caller asks for it.
export async function shoot(page: Page, file: string, options: { focus?: Address } = {}): Promise<void> {
  if (options.focus === undefined) {
    // Blurring would close a menu, dialog or list box that prepare opened;
    // an open thing like that is left alone.
    const active = page.locator(":focus").first();
    if ((await active.count()) > 0) {
      const open = page.locator("[role=menu], [role=dialog], [role=listbox]");
      const inside = active.locator("xpath=ancestor-or-self::*").and(open);
      if ((await inside.count()) === 0) await active.blur();
    }
  } else {
    await (await focusable(resolve(page, options.focus))).focus();
  }
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.screenshot({ path: file, animations: "disabled", caret: "hide" });
}

// One byte per pixel, non-zero inside the boxes the comparison must overlook.
function ignoreMask(boxes: Box[], width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (const box of boxes) {
    const x0 = Math.max(0, box.x);
    const y0 = Math.max(0, box.y);
    const x1 = Math.min(width, box.x + box.width);
    const y1 = Math.min(height, box.y + box.height);
    for (let y = y0; y < y1; y += 1) {
      mask.fill(1, y * width + x0, y * width + x1);
    }
  }
  return mask;
}

type Spot = { x: number; y: number };

// Groups of changed pixels on a grid of 8 x 8 px cells: the cells that hold
// changes are joined by flood fill, then each joined group gets the exact box
// of the changed pixels it holds. One moved row stays one rectangle, and a
// page that changed everywhere stays fast.
function groupBoxes(points: Spot[], width: number, height: number): Box[] {
  const cols = Math.max(1, Math.ceil(width / CELL_PX));
  const rows = Math.max(1, Math.ceil(height / CELL_PX));
  const cellOf = (spot: Spot): number => {
    const column = Math.min(cols - 1, Math.floor(spot.x / CELL_PX));
    const row = Math.min(rows - 1, Math.floor(spot.y / CELL_PX));
    return row * cols + column;
  };
  // 0 empty, 1 marked and unvisited, 2 visited.
  const cells = new Uint8Array(cols * rows);
  const held = new Map<number, Spot[]>();
  for (const spot of points) {
    const cell = cellOf(spot);
    cells[cell] = 1;
    const group = held.get(cell);
    if (group === undefined) held.set(cell, [spot]);
    else group.push(spot);
  }
  const boxes: Box[] = [];
  for (let start = 0; start < cells.length; start += 1) {
    if (cells[start] !== 1) continue;
    const joined: number[] = [];
    const pending = [start];
    cells[start] = 2;
    while (pending.length > 0) {
      const cell = pending.pop();
      if (cell === undefined) continue;
      joined.push(cell);
      const column = cell % cols;
      const row = Math.floor(cell / cols);
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nextColumn = column + dx;
          const nextRow = row + dy;
          if (nextColumn < 0 || nextColumn >= cols || nextRow < 0 || nextRow >= rows) continue;
          const next = nextRow * cols + nextColumn;
          if (cells[next] === 1) {
            cells[next] = 2;
            pending.push(next);
          }
        }
      }
    }
    let box: Box | undefined;
    for (const cell of joined) {
      for (const spot of held.get(cell) ?? []) {
        if (box === undefined) {
          box = { x: spot.x, y: spot.y, width: 1, height: 1 };
          continue;
        }
        const right = Math.max(box.x + box.width, spot.x + 1);
        const bottom = Math.max(box.y + box.height, spot.y + 1);
        box.x = Math.min(box.x, spot.x);
        box.y = Math.min(box.y, spot.y);
        box.width = right - box.x;
        box.height = bottom - box.y;
      }
    }
    if (box !== undefined) boxes.push(box);
  }
  return boxes;
}

// Compares two PNG files pixel by pixel. The share is the share of differing
// pixels; pictures of different size differ everywhere. Each group of changed
// pixels comes back as one rectangle.
export function comparePictures(
  a: string,
  b: string,
  options: { ignore?: Box[] } = {},
): { different: number; share: number; boxes: Box[] } {
  const first = PNG.sync.read(readFileSync(a));
  const second = PNG.sync.read(readFileSync(b));
  const area = first.width * first.height;
  if (first.width !== second.width || first.height !== second.height) {
    return { different: area, share: 1, boxes: [] };
  }
  // The diff is drawn as a mask: unchanged pixels are transparent, changed
  // ones opaque, so the groups read straight out of the alpha channel.
  const diff = new Uint8Array(area * 4);
  const different = pixelmatch(first.data, second.data, diff, first.width, first.height, {
    threshold: PICTURE_THRESHOLD,
    diffMask: true,
    ...(options.ignore === undefined
      ? {}
      : { ignoreMask: ignoreMask(options.ignore, first.width, first.height) }),
  });
  const points: Array<{ x: number; y: number }> = [];
  for (let at = 0; at < area; at += 1) {
    if (diff[at * 4 + 3] === 255) {
      points.push({ x: at % first.width, y: Math.floor(at / first.width) });
    }
  }
  return {
    different,
    share: area === 0 ? 0 : different / area,
    boxes: groupBoxes(points, first.width, first.height),
  };
}

export async function look(
  card: JobCard,
  app: App,
  options: { shots: string; url?: string; waits?: Waits },
): Promise<EyeResult> {
  const started = Date.now();
  const shots: string[] = [];
  const url = options.url ?? new URL(card.start, app.url).toString();
  try {
    mkdirSync(options.shots, { recursive: true });
    const browser = await openBrowser({
      ...(app.profile === undefined ? {} : { profile: app.profile }),
      ...(app.channel === undefined ? {} : { channel: app.channel }),
    });
    try {
      const page = browser.page;
      await openPage(page, url, card.ready);
      if (card.prepare !== undefined) await runMouse(page, card.prepare);
      if (await alreadyDone(page, card)) {
        // The job was already done before anybody started, so passing it
        // would prove nothing.
        return {
          result: "unclear",
          sentence: `${card.id}: already finished before anyone started; the card proves nothing`,
          found: "",
          shots,
          ms: Date.now() - started,
        };
      }
      const before = join(options.shots, "before.png");
      await shoot(page, before);
      shots.push(before);
      await runMouse(page, card.mouse);
      const outcome = await finished(page, card, url, options.waits);
      const after = join(options.shots, "after.png");
      await shoot(page, after);
      shots.push(after);
      return {
        // finished() saying no is the same as anything else going wrong: a
        // mouse that leaves the wrong value behind means a bad card.
        result: outcome.ok ? "finished" : "unclear",
        sentence: outcome.sentence,
        found: outcome.found,
        shots,
        ms: Date.now() - started,
      };
    } finally {
      await browser.close();
    }
  } catch (error) {
    if (isBenchFault(error)) throw error;
    // A mouse that can't do the job means a bad card, not a bad app.
    return {
      result: "unclear",
      sentence: `${card.id}: the job did not finish: ${plain(error)}`,
      found: "",
      shots,
      ms: Date.now() - started,
    };
  }
}
