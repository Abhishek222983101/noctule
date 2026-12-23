// Part 4.1, check 3: variation (docs/02-architecture/CHECKS.md §3). Does the
// fix also work for a case nobody told Tirion about? The sweep runs once on
// variationCard(card), from untouched starting data on its own fresh page.
// What failed is never shown to Tirion: the send-back says "It works for one
// row but not for others." and nothing more; the row, the value and the
// sweep's own words go only into the evidence file. A card without a
// variation is "unclear", never passed.

import type { Page } from "playwright";
import type { AppShortcut } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import { variationCard } from "../jobs/views.ts";
import { type SweepResult, sweep } from "../senses/job.ts";
import { SWEEP_LIMITS, type WalkLimits } from "../senses/sweep.ts";
import { type CheckAnswer, type CheckResult, type CheckState, runCheck, saveEvidence } from "./result.ts";

export type VariationInput = {
  card: JobCard;
  shortcuts: AppShortcut[];
  // Opens one fresh page on untouched starting data, ready text waited for.
  // The varied card's prepare is run by the sweep itself.
  open: () => Promise<{ page: Page; close: () => Promise<void> }>;
  // The job's folder, where the evidence file is written.
  shots: string;
  // Only tests set this; a real run sweeps with the sweep's own limits.
  limits?: WalkLimits;
};

const answer = (state: CheckState, sentence: string, evidence: string[]): CheckAnswer => ({
  state,
  sentence,
  evidence,
});

function evidenceLines(varied: JobCard, walked: SweepResult): string[] {
  return [
    `The variation was the job for: ${varied.goal}`,
    `Target: ${varied.target}`,
    `The sweep said ${walked.result}. ${walked.sentence}`,
    `The walk pressed Tab ${walked.tabs} times and the arrows ${walked.arrows} times.`,
  ];
}

export async function variation(input: VariationInput): Promise<CheckResult> {
  return runCheck("variation", async () => {
    let varied: JobCard;
    try {
      varied = variationCard(input.card);
    } catch {
      return answer(
        "unclear",
        "The card has no variation, so it cannot be checked for a case nobody named.",
        [],
      );
    }
    const opened = await input.open();
    let walked: SweepResult;
    try {
      walked = await sweep(opened.page, varied, input.shortcuts, input.limits ?? SWEEP_LIMITS);
    } finally {
      await opened.close();
    }
    const file = saveEvidence(input.shots, "variation", evidenceLines(varied, walked));
    if (walked.result === "finished") {
      return answer("passed", "The job also works for a case nobody named.", [file]);
    }
    if (walked.result === "unclear") {
      return answer(
        "unclear",
        "It is not known whether the job works for a case nobody named: the walk could not be decided.",
        [file],
      );
    }
    return answer("failed", "It works for one row but not for others.", [file]);
  });
}
