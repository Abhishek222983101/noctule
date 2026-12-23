// Part 4.1, check 1: heard (docs/02-architecture/CHECKS.md §1). Can the job be
// finished by keyboard, and does the listener say what the control is? The
// sweep runs three times, each from untouched starting data on its own fresh
// page, and all three must finish with the same route. Then the route is
// replayed once with the listener the input names (Orca, or the tree driver):
// the phrase said when focus lands on the control must hold every word of the
// card's mustHear and a role a person can act on. failed: never reached, dead,
// silent, or the runs found different ways. unclear: ten keys in a row with
// nothing said at all, or the listener died twice (opened again once).

import { join } from "node:path";
import { LIMITS } from "../canon.ts";
import type { AppShortcut } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import type { Heard, Listener, OpenListener } from "../senses/ear/listener.ts";
import { type SweepResult, sweep } from "../senses/job.ts";
import { expandKeys } from "../senses/replay.ts";
import { SWEEP_LIMITS, type WalkLimits } from "../senses/sweep.ts";
import { type CheckAnswer, type CheckResult, type CheckState, runCheck, saveEvidence } from "./result.ts";

export type HeardInput = {
  card: JobCard;
  // The url the listener opens; the sweeps' pages come from `open`.
  url: string;
  shortcuts: AppShortcut[];
  // Opens one fresh page on untouched starting data, ready text waited for.
  // The card's prepare is run by the sweep itself, and nothing else runs it.
  open: () => Promise<{ page: import("playwright").Page; close: () => Promise<void> }>;
  // The listener the route is replayed with: Orca, or the tree driver.
  listener: OpenListener;
  profile?: string;
  // The job's folder, where the evidence and the listener's record are written.
  shots: string;
  // Only tests set these; a real run sweeps REPEATS times with the sweep's
  // own limits.
  repeats?: number;
  limits?: WalkLimits;
};

const answer = (state: CheckState, sentence: string, evidence: string[]): CheckAnswer => ({
  state,
  sentence,
  evidence,
});

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// The keys that only move the focus; every other press does the job's work.
const NAVIGATION = new Set([
  "Tab",
  "Shift+Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

// Roles a person can act on, as the listeners say them.
const ACTION_ROLES = [
  "button",
  "entry",
  "text",
  "checkbox",
  "check box",
  "radio",
  "link",
  "menu",
  "combo box",
  "list item",
  "spin button",
  "slider",
  "switch",
  "tab",
] as const;

// Ten keys in a row with nothing said at all.
const TEN_SILENT = 10;

// The route's keys, with typed entries unquoted: what is pressed, in order.
// The typed entries stay quoted in the route itself; only the classification
// wants the bare text.
function routeKeys(route: string[]): string[] {
  return expandKeys(route).map((press) => {
    const typed = /^"(.*)"$/s.exec(press);
    return typed === null ? press : (typed[1] ?? "");
  });
}

// Which press lands the focus on the control: the last moving key before the
// first key that does the job's work; a route without one ends on its last key.
function arrivalIndex(presses: string[]): number {
  const firstWork = presses.findIndex((key) => !NAVIGATION.has(key));
  if (firstWork <= 0) return presses.length - 1;
  let at = -1;
  for (let i = 0; i < firstWork; i += 1) {
    if (NAVIGATION.has(presses[i] ?? "")) at = i;
  }
  return at;
}

// True when the phrase names the role on its own, not inside another word.
function namesRole(phrase: string, role: string): boolean {
  return new RegExp(`(^|[^a-z])${role}([^a-z]|$)`).test(phrase);
}

function sameRoute(one: string[], other: string[]): boolean {
  return one.length === other.length && one.every((key, i) => key === other[i]);
}

function failedSweep(walked: SweepResult): CheckAnswer {
  if (walked.result === "unclear") {
    return answer("unclear", `It is not certain that no key reaches the control: ${walked.sentence}`, []);
  }
  if (walked.result === "never_reached") {
    return answer("failed", `No key reaches the control: ${walked.sentence}`, []);
  }
  if (walked.result === "reached_but_dead") {
    return answer("failed", `The control is reached but no key does the job: ${walked.sentence}`, []);
  }
  return answer("failed", `The control says nothing of what the card must hear: ${walked.sentence}`, []);
}

// The route replayed once with the listener: every phrase written down, then
// the phrase at the control judged against mustHear and the actionable roles.
async function listen(
  input: HeardInput,
  route: string[],
  record: string,
  lines: string[],
): Promise<CheckAnswer> {
  const listener: Listener = await input.listener({
    url: input.url,
    ready: input.card.ready.text,
    prepare: input.card.prepare ?? [],
    card: input.card,
    ...(input.profile === undefined ? {} : { profile: input.profile }),
    record,
  });
  try {
    const entries = expandKeys(route);
    const said: string[] = [];
    let silent = 0;
    for (const entry of entries) {
      const typed = /^"(.*)"$/s.exec(entry);
      const what: Heard = typed === null ? await listener.press(entry) : await listener.type(typed[1] ?? "");
      lines.push(`${what.key} said "${what.said}"`);
      if (what.said === "") silent += 1;
      else silent = 0;
      if (silent >= TEN_SILENT) {
        return answer(
          "unclear",
          "Ten keys in a row said nothing at all, so it is not known what a person would hear.",
          [saveEvidence(input.shots, "heard", lines), record],
        );
      }
      said.push(what.said);
    }
    const repeats = input.repeats ?? LIMITS.REPEATS;
    const phrase = said[arrivalIndex(routeKeys(route))] ?? "";
    const lower = phrase.toLowerCase();
    const missing = input.card.mustHear.filter((word) => !lower.includes(word.toLowerCase()));
    const role = ACTION_ROLES.find((one) => namesRole(lower, one));
    if (missing.length === 0 && role !== undefined) {
      const driver = listener.driver === "tree" ? "the simulated tree listener" : "Orca";
      return answer(
        "passed",
        `${repeats} of ${repeats} sweeps finished with the same route, and ${driver} heard "${phrase}" at the control.`,
        [saveEvidence(input.shots, "heard", lines), record],
      );
    }
    const parts =
      phrase === ""
        ? ["nothing was said when focus landed on the control"]
        : [
            `at the control it said "${phrase}"`,
            ...(missing.length === 0 ? [] : [`it does not say ${missing.join(", ")}`]),
            ...(role === undefined ? ["it names no role a person can act on"] : []),
          ];
    return answer("failed", `The control does not say what a person must hear: ${parts.join("; ")}.`, [
      saveEvidence(input.shots, "heard", lines),
      record,
    ]);
  } finally {
    await listener.close();
  }
}

export async function heard(input: HeardInput): Promise<CheckResult> {
  return runCheck("heard", async () => {
    const repeats = input.repeats ?? LIMITS.REPEATS;
    const lines: string[] = [];
    let route: string[] | null = null;
    for (let n = 1; n <= repeats; n += 1) {
      const opened = await input.open();
      let walked: SweepResult;
      try {
        walked = await sweep(opened.page, input.card, input.shortcuts, input.limits ?? SWEEP_LIMITS);
      } finally {
        await opened.close();
      }
      lines.push(`Sweep ${n} of ${repeats}: ${walked.result}. ${walked.sentence}`);
      if (walked.result !== "finished") {
        return { ...failedSweep(walked), evidence: [saveEvidence(input.shots, "heard", lines)] };
      }
      const found = walked.route;
      if (found === undefined) {
        return {
          ...answer("unclear", "A finished sweep brought no route, so the route cannot be replayed.", []),
          evidence: [saveEvidence(input.shots, "heard", lines)],
        };
      }
      if (route !== null && !sameRoute(route, found)) {
        return {
          ...answer(
            "failed",
            `The ${repeats} sweeps did not find the same way: "${route.join(" ")}" and "${found.join(" ")}".`,
            [],
          ),
          evidence: [saveEvidence(input.shots, "heard", lines)],
        };
      }
      route = found;
    }
    if (route === null) {
      return answer("unclear", "No sweep brought a route, so there is nothing to replay.", []);
    }
    lines.push("The route replayed with the listener:");
    const record = join(input.shots, "heard-record.jsonl");
    try {
      return await listen(input, route, record, lines);
    } catch (first) {
      // The listener died once: opened again, from its own fresh page.
      lines.push(`The listener died (${describe(first)}); it was opened again.`);
      try {
        return await listen(input, route, record, lines);
      } catch (second) {
        return answer("unclear", `The listener died twice (it was opened again once): ${describe(second)}`, [
          saveEvidence(input.shots, "heard", lines),
          record,
        ]);
      }
    }
  });
}
