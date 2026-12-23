// Part 4.1: the first four checks, in the order the sheet gives: saved, then
// heard, then variation, then red_without. Cheap ones first: if saved fails,
// there is no reason to run the rest. The run stops at the first check that
// is not passed; the checks after it are left out, not passed, and named in
// notRun. saved is left out too when no route was found: the sweep never
// finished, so there is nothing to replay, and heard decides instead.

import { type HeardInput, heard } from "./heard.ts";
import { type RedWithoutInput, redWithout } from "./redWithout.ts";
import type { CheckId, CheckResult } from "./result.ts";
import { type SavedInput, saved } from "./saved.ts";
import { type VariationInput, variation } from "./variation.ts";

export type FirstFourInput = {
  // The replay of the route the sweep found; absent when no route was found.
  saved?: SavedInput;
  heard: HeardInput;
  variation: VariationInput;
  redWithout: RedWithoutInput;
};

export type FirstFour = {
  // The checks that ran, in order; the run ends at the first not passed.
  results: CheckResult[];
  // The checks left out: those with nothing to run on, and those not run
  // after the first that did not pass. Left out is not passed.
  notRun: CheckId[];
  // passed only when nothing was left out and every result passed; with all
  // results passed but something in notRun, a check never ran, and that is
  // "unclear", never a pass.
  verdict: "passed" | "failed" | "unclear";
};

export async function runFirstFour(input: FirstFourInput): Promise<FirstFour> {
  const savedInput = input.saved;
  const steps: { id: CheckId; run: (() => Promise<CheckResult>) | null }[] = [
    { id: "saved", run: savedInput === undefined ? null : () => saved(savedInput) },
    { id: "heard", run: () => heard(input.heard) },
    { id: "variation", run: () => variation(input.variation) },
    { id: "red_without", run: () => redWithout(input.redWithout) },
  ];
  const results: CheckResult[] = [];
  const notRun: CheckId[] = [];
  for (const [index, step] of steps.entries()) {
    if (step.run === null) {
      notRun.push(step.id);
      continue;
    }
    const result = await step.run();
    results.push(result);
    if (result.state !== "passed") {
      for (const rest of steps.slice(index + 1)) notRun.push(rest.id);
      return { results, notRun, verdict: result.state };
    }
  }
  // A check that did not run is never a pass: all results passed but something
  // was left out is "unclear".
  return { results, notRun, verdict: notRun.length === 0 ? "passed" : "unclear" };
}
