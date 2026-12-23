// One receipt per check (docs/02-architecture/CHECKS.md): the ids and states
// come from the canon, the time is measured here, and every fault that is not
// the bench's own becomes "unclear" — silence or a crash is never a pass.

import { isBenchFault } from "../bench/browser.ts";
import type { CheckId, CheckState } from "../canon.ts";

export type { CheckId, CheckState };

export type CheckResult = {
  check: CheckId;
  state: CheckState;
  sentence: string;
  evidence: string[];
  ms: number;
};

// What one check answers before the receipt's time is measured.
export type CheckAnswer = { state: CheckState; sentence: string; evidence: string[] };

export async function runCheck(
  check: CheckId,
  run: () => CheckAnswer | Promise<CheckAnswer>,
): Promise<CheckResult> {
  const started = Date.now();
  try {
    return { check, ...(await run()), ms: Date.now() - started };
  } catch (error) {
    if (isBenchFault(error)) throw error;
    const why = error instanceof Error ? error.message : String(error);
    return {
      check,
      state: "unclear",
      sentence: `${check}: the check could not run: ${why}`,
      evidence: [],
      ms: Date.now() - started,
    };
  }
}
