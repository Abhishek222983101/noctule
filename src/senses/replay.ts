// Part 2.3: replay. A route found once must work again: a fresh page, the
// exact keys of the route, then the finished() rule. expandKeys turns the
// written route ("Tab x 3", '"100"', "Enter") into single presses and
// refuses what it does not know.

import type { Page } from "playwright";
import type { JobCard } from "../jobs/card.ts";
import { finished } from "../jobs/finished.ts";
import { runMouse } from "../jobs/steps.ts";
import { openAgain } from "./job.ts";

// Typed text is one entry in double quotes; a key is one word; a repeat is
// "Key x n" with n a whole number. Anything else is refused.
export function expandKeys(route: string[]): string[] {
  const presses: string[] = [];
  for (const entry of route) {
    if (/^".*"$/s.test(entry)) {
      presses.push(entry);
      continue;
    }
    const repeat = /^(\S+) x (\d+)$/.exec(entry);
    if (repeat !== null) {
      const times = Number(repeat[2]);
      if (!Number.isInteger(times) || times < 1) {
        throw new Error(`the route says "${entry}"; a repeat is "Key x n" with n a whole number from 1`);
      }
      for (let n = 0; n < times; n += 1) presses.push(repeat[1] ?? "");
      continue;
    }
    if (/^\S+$/.test(entry)) {
      presses.push(entry);
      continue;
    }
    throw new Error(`the route says "${entry}", and that is not a key, a "Key x n" repeat or "text"`);
  }
  return presses;
}

// Brings a fresh page up and presses exactly the route's keys, then asks the
// finished() rule. Answers what finished() says.
export async function replay(
  page: Page,
  card: JobCard,
  route: string[],
): Promise<{ ok: boolean; found: string; sentence: string }> {
  const url = page.url();
  await openAgain(page, url, card);
  if (card.prepare !== undefined) await runMouse(page, card.prepare);
  for (const press of expandKeys(route)) {
    const typed = /^"(.*)"$/s.exec(press);
    if (typed !== null) await page.keyboard.type(typed[1] ?? "");
    else await page.keyboard.press(press);
  }
  return finished(page, card, url);
}
