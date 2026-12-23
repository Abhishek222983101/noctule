// The mouse half of a job card: click, type and press, in order. A click
// happens with a real mouse at the centre of the element and must match
// exactly one visible thing; typing and keys go to what has focus, which the
// click before it has chosen. runMouse is no faster than a person: it waits
// for a thing to be drawn, rests the mouse on it, and pauses after every
// step, because keys or a reload right after a click can lose the work.

import type { Locator, Page } from "playwright";
import { find, parseAddress } from "./address.ts";
import type { MouseStep } from "./card.ts";
import { LAST_GAP_MS, rest, STEP_GAP_MS, TYPE_GAP_MS } from "./keys.ts";

// A person's mouse rests on a thing before it clicks: on some pages the box is
// only drawn while the mouse is over the row, and the hover may redraw it.
const HOVER_SETTLE_MS = 150;
// How often the click's address is asked again while the page draws it.
const APPEAR_POLL_MS = 100;

// How long runMouse may wait, with the defaults slow enough for the real
// app; tests pass their own to stay fast.
export type StepPace = {
  appearMs: number;
  typeGapMs: number;
  stepGapMs: number;
  lastStepGapMs: number;
};

const DEFAULT_PACE: StepPace = {
  appearMs: 5_000,
  typeGapMs: TYPE_GAP_MS,
  stepGapMs: STEP_GAP_MS,
  lastStepGapMs: LAST_GAP_MS,
};

// Exactly one visible thing, waited for up to limitMs (polling, because the
// page may still be drawing it), or an error that carries the step's number,
// the address and the last count. With no time to wait this is one look.
async function findOne(page: Page, number: number, click: string, limitMs: number): Promise<Locator> {
  const deadline = Date.now() + limitMs;
  for (;;) {
    try {
      return await find(page, parseAddress(click));
    } catch (error) {
      if (Date.now() >= deadline) {
        throw new Error(`step ${number} ("${click}"): ${(error as Error).message}`, { cause: error });
      }
      await rest(APPEAR_POLL_MS);
    }
  }
}

export async function runMouse(page: Page, steps: MouseStep[], pace: Partial<StepPace> = {}): Promise<void> {
  const speed = { ...DEFAULT_PACE, ...pace };
  let number = 0;
  for (const step of steps) {
    number += 1;
    if ("click" in step) {
      const before = await findOne(page, number, step.click, speed.appearMs);
      await before.hover();
      await page.waitForTimeout(HOVER_SETTLE_MS);
      // The hover may redraw the box: take it again, with no second wait.
      const box = await findOne(page, number, step.click, 0);
      await box.click();
    } else if ("type" in step) {
      await page.keyboard.type(step.type, { delay: speed.typeGapMs });
    } else {
      await page.keyboard.press(step.press);
    }
    await rest(number === steps.length ? speed.lastStepGapMs : speed.stepGapMs);
  }
}
