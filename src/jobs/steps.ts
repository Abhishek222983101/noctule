// The mouse half of a job card: click, type and press, in order. A click
// happens with a real mouse at the centre of the element and must match
// exactly one visible thing; typing and keys go to what has focus, which the
// click before it has chosen.

import type { Locator, Page } from "playwright";
import { find, parseAddress } from "./address.ts";
import type { MouseStep } from "./card.ts";

export async function runMouse(page: Page, steps: MouseStep[]): Promise<void> {
  let number = 0;
  for (const step of steps) {
    number += 1;
    if ("click" in step) {
      const address = parseAddress(step.click);
      let found: Locator;
      try {
        found = await find(page, address);
      } catch (error) {
        throw new Error(`step ${number} ("${step.click}"): ${(error as Error).message}`, { cause: error });
      }
      await found.click();
    } else if ("type" in step) {
      await page.keyboard.type(step.type);
    } else {
      await page.keyboard.press(step.press);
    }
  }
}
