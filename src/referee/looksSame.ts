// Part 4.2, check 5: looks_same (docs/02-architecture/CHECKS.md §5). The
// Referee pictures the page at the commit before and at the fix, from the same
// starting data and with nothing focused. Between the two commits at most
// 0.05% of the pixels may differ. Two pictures at the same commit come first:
// a page that already differs against itself is not steady, and an unsteady
// page is "unclear", never failed or passed. Focusing the control may then
// change only the control's box and 6 px around it, which is its focus ring.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pixelmatch from "pixelmatch";
import type { Page } from "playwright";
import { PNG } from "pngjs";
import { isBenchFault, openBrowser, openPage } from "../bench/browser.ts";
import { switchTo } from "../bench/git.ts";
import type { Address } from "../jobs/address.ts";
import type { MouseStep } from "../jobs/card.ts";
import { runMouse } from "../jobs/steps.ts";
import { type Box, comparePictures, shoot } from "../senses/eye.ts";

// At most 0.05% of the pixels may differ between the two commits.
const MAX_SHARE = 0.0005;
// A focus ring may reach this far outside the control's box.
const FOCUS_MARGIN_PX = 6;

export type CheckState = "passed" | "failed" | "unclear";

// One receipt per check, as CHECKS.md asks. (The shared receipt file comes
// with the next turns; until then this holds the shape.)
export type CheckReceipt = {
  check: string;
  state: CheckState;
  sentence: string;
  evidence: string[];
  ms: number;
};

export type LooksSameInput = {
  // The starting page of the job, as the bench serves the checked-out app.
  url: string;
  ready: { text: string };
  prepare?: MouseStep[];
  // The control whose focus ring may change.
  control: Address;
  profile?: string;
  channel?: "chrome";
  // The app's repository, and the commit before and the commit at the fix.
  bench: { dir: string; before: string; fix: string };
  // Where the pictures are saved.
  shots: string;
};

type Compare = ReturnType<typeof comparePictures>;
type Done = (state: CheckState, sentence: string, evidence: string[]) => CheckReceipt;

const percent = (share: number): string => `${(share * 100).toFixed(share < 0.01 ? 4 : 2)}%`;

function biggest(boxes: Box[]): Box | undefined {
  return boxes.reduce<Box | undefined>(
    (best, box) => (best === undefined || box.width * box.height > best.width * best.height ? box : best),
    undefined,
  );
}

const patchWords = (box: Box): string =>
  `the biggest patch sits at x ${box.x}, y ${box.y} and is ${box.width} × ${box.height} px`;

function receipt(state: CheckState, sentence: string, evidence: string[], started: number): CheckReceipt {
  return { check: "looks_same", state, sentence, evidence, ms: Date.now() - started };
}

function pngSize(file: string): { width: number; height: number } {
  const head = readFileSync(file).subarray(0, 24);
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

// One byte per pixel, 1 inside the boxes the marked picture must overlook: the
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

// The second picture with the counted differences painted red, so a person
// sees at one glance where the page moved. Differences inside the given boxes
// are left alone, because the check already overlooks them.
function saveMarked(before: string, after: string, out: string, ignore: Box[]): void {
  const first = PNG.sync.read(readFileSync(before));
  const second = PNG.sync.read(readFileSync(after));
  const area = first.width * first.height;
  const diff = new Uint8Array(area * 4);
  pixelmatch(first.data, second.data, diff, first.width, first.height, {
    diffMask: true,
    ...(ignore.length === 0 ? {} : { ignoreMask: ignoredPixels(ignore, first.width, first.height) }),
  });
  for (let at = 0; at < area; at += 1) {
    if (diff[at * 4 + 3] === 255) {
      second.data[at * 4] = 255;
      second.data[at * 4 + 1] = 0;
      second.data[at * 4 + 2] = 0;
      second.data[at * 4 + 3] = 255;
    }
  }
  const marked = new PNG({ width: first.width, height: first.height });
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
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) return null;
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

// A failed comparison: name where and how big, save both pictures and one
// with the differences marked. Sizes only differ when the page changed shape.
function failInPicture(
  input: LooksSameInput,
  result: Compare,
  pair: [string, string],
  ignore: Box[],
  words: (big: Box | undefined) => string,
  done: Done,
): CheckReceipt {
  const [first, second] = pair;
  const a = pngSize(first);
  const b = pngSize(second);
  if (a.width !== b.width || a.height !== b.height) {
    return done(
      "failed",
      `${words(undefined)} The pictures are different sizes (${a.width} × ${a.height} against ${b.width} × ${b.height}), so the page itself changed shape.`,
      pair,
    );
  }
  const marked = join(input.shots, "differences.png");
  saveMarked(first, second, marked, ignore);
  return done("failed", words(biggest(result.boxes)), [first, second, marked]);
}

async function judge(
  input: LooksSameInput,
  page: Page,
  load: (page: Page) => Promise<void>,
  done: Done,
): Promise<CheckReceipt> {
  // The stability pair first, at the commit the fix is judged at: an animated
  // page differs against itself, which is "unclear", never failed or passed.
  await switchTo(input.bench.dir, input.bench.fix);
  const after = join(input.shots, "after.png");
  const steady = join(input.shots, "steady.png");
  await load(page);
  await shoot(page, after);
  await load(page);
  await shoot(page, steady);
  const againstItself = comparePictures(after, steady);
  if (againstItself.different > 0) {
    return done(
      "unclear",
      `The page is not steady: two pictures at the same commit already differ by ${againstItself.different} px (${percent(againstItself.share)}).`,
      [after, steady],
    );
  }
  await switchTo(input.bench.dir, input.bench.before);
  const before = join(input.shots, "before.png");
  await load(page);
  await shoot(page, before);
  const plain = comparePictures(before, after);
  if (plain.share > MAX_SHARE) {
    return failInPicture(
      input,
      plain,
      [before, after],
      [],
      (big) =>
        `The page changed by ${plain.different} px (${percent(plain.share)}).${big === undefined ? "" : ` ${patchWords(big)}.`}`,
      done,
    );
  }
  // Focusing the control at the fix commit: only the ring inside the
  // control's box and 6 px around it may appear.
  await switchTo(input.bench.dir, input.bench.fix);
  const afterFocus = join(input.shots, "after-focus.png");
  await load(page);
  await shoot(page, afterFocus, { focus: input.control });
  const ring = withMargin(await focusedBox(page), FOCUS_MARGIN_PX);
  const focused = comparePictures(after, afterFocus, { ignore: [ring] });
  if (focused.different > 0) {
    return failInPicture(
      input,
      focused,
      [after, afterFocus],
      [ring],
      (big) =>
        `Focusing the control changes ${focused.different} px outside its ring (${percent(focused.share)}).${big === undefined ? "" : ` ${patchWords(big)}.`}`,
      done,
    );
  }
  return done(
    "passed",
    "Nothing moved outside the control and its focus ring; the two commits look the same.",
    [before, after, afterFocus],
  );
}

export async function looksSame(input: LooksSameInput): Promise<CheckReceipt> {
  const started = Date.now();
  const done = (state: CheckState, sentence: string, evidence: string[]): CheckReceipt =>
    receipt(state, sentence, evidence, started);
  // One mark per load, so the browser cannot serve an earlier commit from its
  // cache while the bench switches between the two commits.
  let loads = 0;
  const load = async (page: Page): Promise<void> => {
    loads += 1;
    const mark = `looks_same=${loads}`;
    await openPage(page, `${input.url}${input.url.includes("?") ? "&" : "?"}${mark}`, input.ready);
    if (input.prepare !== undefined) await runMouse(page, input.prepare);
  };
  try {
    mkdirSync(input.shots, { recursive: true });
    const browser = await openBrowser({
      ...(input.profile === undefined ? {} : { profile: input.profile }),
      ...(input.channel === undefined ? {} : { channel: input.channel }),
    });
    try {
      return await judge(input, browser.page, load, done);
    } finally {
      await browser.close();
    }
  } catch (error) {
    if (isBenchFault(error)) throw error;
    return done(
      "unclear",
      `the pictures could not be taken: ${error instanceof Error ? error.message : String(error)}`,
      [],
    );
  }
}
