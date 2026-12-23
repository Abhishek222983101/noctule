// One shared arrival for both Ear drivers, with or without a saved profile:
// open the card's page and make sure nobody arrives at work already done. An
// app with a fresh start is reached through its welcome page first: the
// driver opens it, does the mouse steps that leave it, waits for the app to
// appear, and only then opens the card's page as today. The box uses this
// too; the repository's src is mounted in the container, so its imports hold
// there.

import type { Page } from "playwright";
import { openPage } from "../../bench/browser.ts";
import type { FreshStart } from "../../jobs/app.ts";
import type { JobCard, MouseStep } from "../../jobs/card.ts";
import { alreadyDone } from "../../jobs/finished.ts";
import { runMouse } from "../../jobs/steps.ts";

// How long the page may take to leave the welcome page, one way or the
// other, and how often that is looked at.
const MOVE_WAIT_MS = 60_000;
const MOVE_POLL_MS = 100;

export type ArriveOptions = {
  url: string;
  ready: string;
  prepare: MouseStep[];
  card: JobCard;
  fresh?: FreshStart | undefined;
  // The wait for a page; 25 s unless a slower driver says otherwise.
  waitMs?: number | undefined;
  // The wait for the welcome page to be left; 60 s unless a test shortens it.
  moveMs?: number | undefined;
};

// The welcome page is left when its address is no longer shown, or when the
// card's ready text has appeared on it: one click may open the app at the
// same address, one may only uncover it.
async function waitForMove(page: Page, startUrl: string, readyText: string, moveMs: number): Promise<void> {
  const deadline = Date.now() + moveMs;
  for (;;) {
    if (page.url() !== startUrl) return;
    if (
      await page
        .getByText(readyText, { exact: true })
        .first()
        .isVisible()
        .catch(() => false)
    )
      return;
    if (Date.now() >= deadline) {
      throw new Error(
        `the page stayed on ${startUrl} and the ready text "${readyText}" never showed within ${Math.round(moveMs / 1000)} s`,
      );
    }
    await sleep(MOVE_POLL_MS);
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function arrive(page: Page, options: ArriveOptions): Promise<void> {
  const fresh = options.fresh;
  if (fresh !== undefined) {
    // A path on the app's own site, or a whole URL the app named itself.
    const startUrl = new URL(fresh.start, options.url).toString();
    await openPage(page, startUrl, { text: fresh.ready.text }, options.waitMs);
    // The app may change its address by itself while the welcome page loads,
    // before any step has run; what counts is leaving after the steps, so
    // the address the steps start from is read here, not the start path.
    const welcomeUrl = page.url();
    await runMouse(page, fresh.prepare);
    await waitForMove(page, welcomeUrl, options.ready, options.moveMs ?? MOVE_WAIT_MS);
  }
  await openPage(page, options.url, { text: options.ready }, options.waitMs);
  await runMouse(page, options.prepare);
  // A card whose work is already done proves nothing.
  if (await alreadyDone(page, options.card)) {
    throw new Error("already finished before anyone started");
  }
}
