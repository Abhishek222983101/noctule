// Part 4.2, check 5: looks_same (docs/02-architecture/CHECKS.md §5). The
// Referee pictures the page at the commit before and at the fix, from the same
// starting data and with nothing focused. Between the two commits at most
// 0.05% of the pixels may differ, and no patch larger than 12 x 12 px may
// change more than half of its pixels: a new icon is a change even when it is
// under the share limit. Two pictures at the same commit come first: a page
// that already differs against itself is not steady, and an unsteady page is
// "unclear", never failed or passed. Focusing the control may then change only
// the control's box and 6 px around it, which is its focus ring.
// The bench proves which code the server serves; this file runs no git.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pixelmatch from "pixelmatch";
import type { Page } from "playwright";
import { PNG } from "pngjs";
import type { Bench } from "../bench/bench.ts";
import { openBrowser, openPage } from "../bench/browser.ts";
import type { Address } from "../jobs/address.ts";
import type { MouseStep } from "../jobs/card.ts";
import { runMouse } from "../jobs/steps.ts";
import { type Box, comparePictures, shoot } from "../senses/eye.ts";
import { type CheckAnswer, type CheckResult, type CheckState, runCheck } from "./result.ts";

// At most 0.05% of the pixels may differ between the two commits.
const MAX_SHARE = 0.0005;
// A focus ring may reach this far outside the control's box.
const FOCUS_MARGIN_PX = 6;
// A patch larger than this area is judged on its own, not only on the share.
const PATCH_AREA_PX = 12 * 12;

export type LooksSameInput = {
  // The starting page of the job, as the bench serves the checked-out app.
  url: string;
  ready: { text: string };
  prepare?: MouseStep[];
  // The control whose focus ring may change.
  control: Address;
  profile?: string;
  channel?: "chrome";
  // The bench that proves which code the server serves, opened by the caller,
  // and the two commits to picture.
  bench: Bench;
  before: string;
  fix: string;
  // Where the pictures are saved.
  shots: string;
};

type Compare = ReturnType<typeof comparePictures>;
type Patch = { box: Box; changed: number };

// Thousands separators, placed by counting digits; the look-ahead regex this
// replaced backtracks, and counting cannot.
const count = (n: number): string => {
  const digits = n.toString();
  const minus = digits.startsWith("-");
  const body = minus ? digits.slice(1) : digits;
  let out = "";
  for (let i = 0; i < body.length; i += 1) {
    if (i > 0 && (body.length - i) % 3 === 0) out += ",";
    out += body.charAt(i);
  }
  return minus ? `-${out}` : out;
};
const short = (commit: string): string => commit.slice(0, 10);

// A full sha and the short form the caller may have passed name the same commit.
const sameCommit = (a: string, b: string): boolean => a === b || a.startsWith(b) || b.startsWith(a);

const answer = (state: CheckState, sentence: string, evidence: string[]): CheckAnswer => ({
  state,
  sentence,
  evidence,
});

function biggest(boxes: Box[]): Box | undefined {
  return boxes.reduce<Box | undefined>(
    (best, box) => (best === undefined || box.width * box.height > best.width * best.height ? box : best),
    undefined,
  );
}

const patchWords = (box: Box): string =>
  `, the biggest patch at x ${box.x}, y ${box.y}, ${box.width} x ${box.height} px`;

// What was measured, whether the check passes or fails on the share.
function measured(result: Compare, total: number): string {
  if (result.different === 0) return "Not one pixel changed.";
  const big = biggest(result.boxes);
  return `${count(result.different)} of ${count(total)} pixels changed${big === undefined ? "" : patchWords(big)}. The limit is 0.05%.`;
}

// One byte per pixel, 1 inside the boxes the comparison must overlook: the
// rule the Eye applies to its comparisons, built here because the Eye keeps
// its own private.
function ignoredPixels(boxes: Box[], width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (const box of boxes) {
    for (let y = Math.max(0, box.y); y < Math.min(height, box.y + box.height); y += 1) {
      for (let x = Math.max(0, box.x); x < Math.min(width, box.x + box.width); x += 1) {
        mask[y * width + x] = 1;
      }
    }
  }
  return mask;
}

// The counted differences as a mask: opaque where the pictures differ,
// transparent where they agree or where the boxes overlook them.
function diffMask(first: PNG, second: PNG, ignore: Box[]): Uint8Array {
  const mask = new Uint8Array(first.width * first.height * 4);
  pixelmatch(first.data, second.data, mask, first.width, first.height, {
    diffMask: true,
    ...(ignore.length === 0 ? {} : { ignoreMask: ignoredPixels(ignore, first.width, first.height) }),
  });
  return mask;
}

// The second picture with the counted differences painted red, so a person
// sees at one glance where the page moved.
function saveMarked(second: PNG, mask: Uint8Array, out: string): void {
  for (let at = 0; at < second.width * second.height; at += 1) {
    if (mask[at * 4 + 3] === 255) {
      second.data[at * 4] = 255;
      second.data[at * 4 + 1] = 0;
      second.data[at * 4 + 2] = 0;
      second.data[at * 4 + 3] = 255;
    }
  }
  const marked = new PNG({ width: second.width, height: second.height });
  marked.data = second.data;
  writeFileSync(out, PNG.sync.write(marked));
}

const withMargin = (box: Box, margin: number): Box => ({
  x: box.x - margin,
  y: box.y - margin,
  width: box.width + 2 * margin,
  height: box.height + 2 * margin,
});

// The box of whatever has focus, so the ring may change inside it and 6 px
// around it. Round the rectangle outward, onto whole pixels.
async function focusedBox(page: Page): Promise<Box> {
  const box = await page.evaluate((): Box | null => {
    // A control may be a drawing, so any element counts. The page itself does
    // not: its box would overlook every change there is.
    const el = document.activeElement;
    if (el === null || el === document.body || el === document.documentElement) return null;
    const r = el.getBoundingClientRect();
    return {
      x: Math.floor(r.x),
      y: Math.floor(r.y),
      width: Math.ceil(r.x + r.width) - Math.floor(r.x),
      height: Math.ceil(r.y + r.height) - Math.floor(r.y),
    };
  });
  if (box === null) throw new Error("nothing has focus, so the ring cannot be measured");
  return box;
}

// A patch larger than a 12 x 12 px one, more than half of whose pixels
// changed: a small but visible change, below the share limit and still a fail.
function overSizedPatch(result: Compare, mask: Uint8Array, width: number): Patch | undefined {
  for (const box of result.boxes) {
    if (box.width * box.height <= PATCH_AREA_PX) continue;
    let changed = 0;
    for (let y = box.y; y < box.y + box.height; y += 1) {
      for (let x = box.x; x < box.x + box.width; x += 1) {
        if (mask[(y * width + x) * 4 + 3] === 255) changed += 1;
      }
    }
    if (changed * 2 > box.width * box.height) return { box, changed };
  }
  return undefined;
}

const patchSentence = (patch: Patch): string => {
  const area = patch.box.width * patch.box.height;
  return `A patch of ${patch.box.width} x ${patch.box.height} px at x ${patch.box.x}, y ${patch.box.y} has ${count(patch.changed)} of ${count(area)} pixels changed, which is too visible even under the 0.05% limit.`;
};

async function judge(input: LooksSameInput): Promise<CheckAnswer> {
  // The pictures of the fix are taken where the bench stands; anywhere else
  // would compare the wrong code.
  const standing = await input.bench.current();
  if (!sameCommit(standing.commit, input.fix)) {
    return answer(
      "unclear",
      `the bench stands at ${short(standing.commit)}, not at the fix ${short(input.fix)}, so its pictures are not of the fix`,
      [],
    );
  }
  mkdirSync(input.shots, { recursive: true });
  const browser = await openBrowser({
    ...(input.profile === undefined ? {} : { profile: input.profile }),
    ...(input.channel === undefined ? {} : { channel: input.channel }),
  });
  try {
    return await compareCommits(input, browser.page);
  } finally {
    await browser.close();
  }
}

async function compareCommits(input: LooksSameInput, page: Page): Promise<CheckAnswer> {
  // One mark per load, so the browser cannot serve an earlier commit from its
  // cache while the bench switches between the two commits.
  let loads = 0;
  const load = async (): Promise<void> => {
    loads += 1;
    const mark = `looks_same=${loads}`;
    await openPage(page, `${input.url}${input.url.includes("?") ? "&" : "?"}${mark}`, input.ready);
    if (input.prepare !== undefined) await runMouse(page, input.prepare);
  };
  // A page that is open while the bench switches gets the change pushed into it
  // by the dev server, and that can hold up our next load for half a minute.
  // So the page is left before every switch, there and back.
  const leave = async (): Promise<void> => {
    await page.goto("about:blank");
  };
  const after = join(input.shots, "after.png");
  const steady = join(input.shots, "steady.png");
  // The stability pair first, at the commit the fix is judged at: an animated
  // page differs against itself, which is "unclear", never failed or passed.
  await load();
  await shoot(page, after);
  await load();
  await shoot(page, steady);
  const againstItself = comparePictures(after, steady);
  if (againstItself.different > 0) {
    return answer(
      "unclear",
      `The page is not steady: two pictures at the same commit already differ by ${count(againstItself.different)} px.`,
      [after, steady],
    );
  }
  const before = join(input.shots, "before.png");
  await leave();
  const unchecked = await input.bench.at(input.before, async (seen) => {
    if (seen.unchecked.length > 0) return seen.unchecked;
    await load();
    await shoot(page, before);
    await leave();
    return seen.unchecked;
  });
  if (unchecked.length > 0) {
    return answer(
      "unclear",
      `the server could not be proven to serve the commit before the fix; these files were left unchecked: ${unchecked.join(", ")}`,
      [after, steady],
    );
  }
  const plain = comparePictures(before, after);
  const first = PNG.sync.read(readFileSync(before));
  const second = PNG.sync.read(readFileSync(after));
  if (first.width !== second.width || first.height !== second.height) {
    return answer(
      "failed",
      `The pictures are different sizes (${first.width} x ${first.height} against ${second.width} x ${second.height}), so the page itself changed shape.`,
      [before, after],
    );
  }
  const total = first.width * first.height;
  const marked = join(input.shots, "differences.png");
  const mask = diffMask(first, second, []);
  if (plain.share > MAX_SHARE) {
    saveMarked(second, mask, marked);
    return answer("failed", measured(plain, total), [before, after, marked]);
  }
  const patch = overSizedPatch(plain, mask, first.width);
  if (patch !== undefined) {
    saveMarked(second, mask, marked);
    return answer("failed", patchSentence(patch), [before, after, marked]);
  }
  // Focusing the control at the fix commit: only the ring inside the
  // control's box and 6 px around it may appear.
  const afterFocus = join(input.shots, "after-focus.png");
  await load();
  await shoot(page, afterFocus, { focus: input.control });
  const ring = withMargin(await focusedBox(page), FOCUS_MARGIN_PX);
  const focused = comparePictures(after, afterFocus, { ignore: [ring] });
  if (focused.different > 0) {
    const focusSecond = PNG.sync.read(readFileSync(afterFocus));
    saveMarked(focusSecond, diffMask(first, focusSecond, [ring]), marked);
    const big = biggest(focused.boxes);
    return answer(
      "failed",
      `With focus on the control, ${count(focused.different)} of ${count(total)} pixels changed outside the ring${big === undefined ? "" : patchWords(big)}.`,
      [after, afterFocus, marked],
    );
  }
  return answer("passed", measured(plain, total), [before, after, afterFocus]);
}

export function looksSame(input: LooksSameInput): Promise<CheckResult> {
  return runCheck("looks_same", () => judge(input));
}
