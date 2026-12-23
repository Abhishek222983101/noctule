// Part 4.1, check 4: red_without (docs/02-architecture/CHECKS.md §4). The fix
// must be what does the job, so the bench goes to the commit before it and the
// same sweep must not finish there, from untouched starting data: the sweep
// opens its own fresh page. Finished there is failed: the job already worked,
// so this was never a dead end. A walk that never went all the way round proves
// nothing either way and is "unclear", not red, and so is a sweep the bench
// could not prove ran on that commit's code. When the check is done the bench
// must be back on the commit it started on.

import type { Page } from "playwright";
import type { Bench } from "../bench/bench.ts";
import type { AppShortcut } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import { type SweepResult, sweep } from "../senses/job.ts";
import { SWEEP_LIMITS, type WalkLimits } from "../senses/sweep.ts";
import { type CheckAnswer, type CheckResult, type CheckState, runCheck, saveEvidence } from "./result.ts";

export type RedWithoutInput = {
  card: JobCard;
  // Opens one fresh page on untouched starting data, ready text waited for.
  // The card's prepare is run by the sweep itself, and nothing else runs it.
  open: () => Promise<{ page: Page; close: () => Promise<void> }>;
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

// Files the bench serves but could not prove fresh make any answer
// untrustworthy: the sweep may have run against old code.
export function unprovenAnswer(unchecked: string[]): CheckAnswer | null {
  if (unchecked.length === 0) return null;
  return answer(
    "unclear",
    `The bench could not prove the code it serves is the commit before the fix (${unchecked.join(", ")} left unchecked), so the result cannot be trusted.`,
    [],
  );
}

function evidenceLines(walked: SweepResult): string[] {
  return [
    `Without the fix, the sweep said ${walked.result}.`,
    walked.sentence,
    `The walk pressed Tab ${walked.tabs} times and the arrows ${walked.arrows} times.`,
  ];
}

export async function redWithout(input: RedWithoutInput): Promise<CheckResult> {
  return runCheck("red_without", async () => {
    const on = await input.bench.current();
    const verdict = await input.bench.at(input.before, async (seen) => {
      const unproven = unprovenAnswer(seen.unchecked);
      if (unproven !== null) {
        const file = saveEvidence(input.shots, "red_without", [
          "The check did not run: files the bench could not prove fresh.",
          `Unchecked: ${seen.unchecked.join(", ")}.`,
        ]);
        return { ...unproven, evidence: [file] };
      }
      const opened = await input.open();
      let walked: SweepResult;
      try {
        walked = await sweep(opened.page, input.card, input.shortcuts, input.limits ?? SWEEP_LIMITS);
      } finally {
        await opened.close();
      }
      const file = saveEvidence(input.shots, "red_without", evidenceLines(walked));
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
