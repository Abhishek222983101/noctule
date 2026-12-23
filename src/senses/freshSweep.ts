// One job walked by keyboard in a browser of its own, on untouched data.
import { openBrowser, openPage } from "../bench/browser.ts";
import type { App } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import { type SweepResult, sweep } from "./job.ts";
import { SWEEP_LIMITS } from "./sweep.ts";

export async function freshSweep(
  url: string,
  card: JobCard,
  shortcuts: App["shortcuts"] = [],
): Promise<SweepResult> {
  const browser = await openBrowser();
  try {
    await openPage(browser.page, new URL(card.start, url).toString(), card.ready);
    return await sweep(browser.page, card, shortcuts, SWEEP_LIMITS);
  } finally {
    await browser.close();
  }
}
