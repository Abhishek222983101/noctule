// Keys pressed no faster than a person presses them. An app gets a moment to
// answer a key before the next one comes: at full speed a list of names is
// still opening when the next field is typed in, and a job a person can finish
// looks like a dead end.
import type { Page } from "playwright";

export const TYPE_GAP_MS = 30;
export const STEP_GAP_MS = 150;
export const LAST_GAP_MS = 500;
const MOVE_GAP_MS = 20;
const MOVES = /^(?:Shift\+)?(?:Tab|Arrow(?:Up|Down|Left|Right))$/;

export const rest = (ms: number) => new Promise<void>((settle) => setTimeout(settle, ms));

export async function typeText(page: Page, text: string): Promise<void> {
  await page.keyboard.type(text, { delay: TYPE_GAP_MS });
  await rest(STEP_GAP_MS);
}

export async function pressKey(page: Page, key: string): Promise<void> {
  await page.keyboard.press(key);
  await rest(MOVES.test(key) ? MOVE_GAP_MS : STEP_GAP_MS);
}

// A route of single presses; typed text stands in double quotes. The rest at
// the end lets the app save before the page is loaded again.
export async function pressAll(page: Page, presses: string[]): Promise<void> {
  for (const press of presses) {
    const typed = /^"(.*)"$/s.exec(press);
    if (typed === null) await pressKey(page, press);
    else await typeText(page, typed[1] ?? "");
  }
  await rest(LAST_GAP_MS);
}
