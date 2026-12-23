// Part 4.1, check 4: red_without (docs/02-architecture/CHECKS.md §4). The fix
// must be what does the job, so the bench goes to the commit before it and the
// same sweep must not finish there. Finished there is failed: the job already
// worked, so this was never a dead end. A walk that never went all the way
// round proves nothing either way and is "unclear", not red. When the check is
// done the bench must be back on the commit it started on.

import type { Page } from "playwright";
import type { Bench } from "../bench/bench.ts";
import type { AppShortcut } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import { openAgain, type SweepResult, sweep } from "../senses/job.ts";
import { SWEEP_LIMITS, type WalkLimits } from "../senses/sweep.ts";
import { type CheckAnswer, type CheckResult, type CheckState, runCheck, saveEvidence } from "./result.ts";

export type RedWithoutInput = {
  card: JobCard;
  // The page the checks run on, opened on the bench's url.
  page: Page;
  url: string;
  // The bench the caller opened, and the commit before the fix.
  bench: Bench;
  before: string;
  // The app's published shortcuts, which the sweep may try there too.
  shortcuts: AppShortcut[];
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

// What the sweep's answer at the commit before the fix means for the change.
export function redVerdict(walked: SweepResult): CheckAnswer {
  if (walked.result === "finished") {
    return answer("failed", "The job already worked before the change.", []);
  }
  if (walked.result === "unclear") {
    return answer("unclear", `Without the fix the walk could not be decided: ${walked.sentence}`, []);
  }
  if (walked.result === "never_reached" && !walked.fullRound) {
    return answer(
      "unclear",
      "Without the fix the walk never went all the way round the page, so it is not certain that no key reaches the control.",
      [],
    );
  }
  if (walked.result === "never_reached") {
    return answer("passed", "Without the fix no key reaches the control, all the way round the page.", []);
  }
  if (walked.result === "reached_but_silent") {
    return answer(
      "passed",
      `Without the fix the control is reached but says nothing: ${walked.sentence}`,
      [],
    );
  }
  return answer("passed", `Without the fix the job does not finish: ${walked.sentence}`, []);
}

function evidenceLines(walked: SweepResult, unchecked: string[]): string[] {
  const lines = [
    `Without the fix, the sweep said ${walked.result}.`,
    walked.sentence,
    `The walk pressed Tab ${walked.tabs} times and the arrows ${walked.arrows} times.`,
  ];
  if (unchecked.length > 0) {
    lines.push(`Files the bench could not prove fresh: ${unchecked.join(", ")}.`);
  }
  return lines;
}

export async function redWithout(input: RedWithoutInput): Promise<CheckResult> {
  return runCheck("red_without", async () => {
    const on = await input.bench.current();
    const verdict = await input.bench.at(input.before, async (seen) => {
      await openAgain(input.page, input.url, input.card);
      const walked = await sweep(input.page, input.card, input.shortcuts, input.limits ?? SWEEP_LIMITS);
      const file = saveEvidence(input.shots, "red_without", evidenceLines(walked, seen.unchecked));
      return { ...redVerdict(walked), evidence: [file] };
    });
    // at() promises to go back; the check does not leave until it has seen it.
    const back = await input.bench.current();
    if (back.commit !== on.commit) {
      return answer(
        "unclear",
        "The bench did not come back to the commit it started on, so the result cannot be trusted.",
        [],
      );
    }
    return verdict;
  });
}
