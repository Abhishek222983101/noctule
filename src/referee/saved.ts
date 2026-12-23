// Part 4.1, check 2: saved (docs/02-architecture/CHECKS.md §2). A box can look
// changed and never be stored, so the route is replayed on a fresh page and the
// value is read back after a reload: the same keys, three times, and all three
// must hold. Every try opens its own page on untouched starting data, works and
// closes, so no try inherits what the last one saved. failed names the old
// value; a page that does not come back is "unclear", never failed or passed.

import type { Page } from "playwright";
import { LIMITS } from "../canon.ts";
import type { JobCard } from "../jobs/card.ts";
import { finished, type Waits } from "../jobs/finished.ts";
import { runMouse } from "../jobs/steps.ts";
import { expandKeys } from "../senses/replay.ts";
import { type CheckAnswer, type CheckResult, type CheckState, runCheck, saveEvidence } from "./result.ts";

export type SavedInput = {
  // The job and the route the sweep found.
  card: JobCard;
  route: string[];
  // Opens one fresh page on untouched starting data: a new copy of the
  // profile with its ready text already waited for. The card's prepare is
  // run here, once per try, and nothing else runs it.
  open: () => Promise<{ page: Page; close: () => Promise<void> }>;
  // The job's folder, where the evidence file is written.
  shots: string;
  // Only tests set these; a real run replays REPEATS times and lets
  // finished() use its own waits.
  repeats?: number;
  waits?: Waits;
};

const answer = (state: CheckState, sentence: string, evidence: string[]): CheckAnswer => ({
  state,
  sentence,
  evidence,
});

// The reload happened and the page is on it again when the ready text shows.
// A page without its ready text never came back, whatever it shows instead.
async function cameBack(page: Page, card: JobCard): Promise<boolean> {
  try {
    return await page.getByText(card.ready.text, { exact: true }).first().isVisible();
  } catch {
    return false;
  }
}

// The route's keys, one press or one typed entry at a time, on what has focus.
async function pressRoute(page: Page, route: string[]): Promise<void> {
  for (const press of expandKeys(route)) {
    const typed = /^"(.*)"$/s.exec(press);
    if (typed !== null) await page.keyboard.type(typed[1] ?? "");
    else await page.keyboard.press(press);
  }
}

export async function saved(input: SavedInput): Promise<CheckResult> {
  return runCheck("saved", async () => {
    const repeats = input.repeats ?? LIMITS.REPEATS;
    const lines = [
      `The route ${input.route.join(" ")} was replayed on a fresh page, up to ${repeats} times.`,
    ];
    let file = "";
    let said = "";
    for (let n = 1; n <= repeats; n += 1) {
      const opened = await input.open();
      try {
        if (input.card.prepare !== undefined) await runMouse(opened.page, input.card.prepare);
        await pressRoute(opened.page, input.route);
        const outcome = await finished(opened.page, input.card, opened.page.url(), input.waits);
        said = outcome.sentence;
        lines.push(`Replay ${n} of ${repeats}: ${outcome.ok ? "held" : "did not hold"}: ${outcome.sentence}`);
        file = saveEvidence(input.shots, "saved", lines);
        if (outcome.ok) continue;
        if (await cameBack(opened.page, input.card)) {
          return answer("failed", `Not saved: ${said}`, [file]);
        }
        return answer(
          "unclear",
          "The page did not come back after the reload, so it is not known whether the value was saved.",
          [file],
        );
      } finally {
        await opened.close();
      }
    }
    return answer("passed", `${repeats} of ${repeats} replays from a fresh page held: ${said}`, [file]);
  });
}
