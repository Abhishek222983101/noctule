// Part 4.1, check 1: heard (docs/02-architecture/CHECKS.md §1). Can the job be
// finished by keyboard, and does the listener say what the control is? The
// sweep runs three times, each from untouched starting data on its own fresh
// page, and all three must finish with the same route. Then the route is
// replayed once with the listener the input names (Orca, or the tree driver).
// Orca's Firefox is not the sweep's Chromium: it has a few other stops, so a
// group of the same navigation key is pressed until the phrase fits, at least
// once and at most count x 1.5 + 20. The last group before the first work key
// fits when every word of mustHear is in the phrase and a role a person can
// act on — the words alone are enough when the sweep's own role at the control
// is a row, option, treeitem, gridcell or listitem, which Orca names without a
// role. The other groups fit when the name the sweep heard at their stop is in
// the phrase, or the count is pressed; a group with no name gets the count.
// After the work keys the listener's finished() must say yes: that is the
// proof, on the listener's own page. failed: never reached, dead, silent, the
// runs found different ways, or by ear the job did not finish. unclear: ten
// keys in a row with nothing said at all, or the listener died twice (opened
// again once).

import { join } from "node:path";
import { LIMITS } from "../canon.ts";
import type { AppShortcut } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import type { Heard, Listener, OpenListener, OpenOptions } from "../senses/ear/listener.ts";
import { type SweepResult, sweep } from "../senses/job.ts";
import type { Stop } from "../senses/sweep.ts";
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
  // What the caller passes on to the listener's own open: the profile, and
  // whether it gets fresh starting data (a field of OpenOptions on another
  // branch).
  listenerOptions?: Partial<OpenOptions>;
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

// One thing of a list: Orca says its name and no role, so the sweep's own
// role at the control stands in for one.
const ITEM_ROLES = ["row", "option", "treeitem", "gridcell", "listitem", "list item"] as const;

// Ten keys in a row with nothing said at all.
const TEN_SILENT = 10;

// The route's steps, with a group of the same navigation key kept as one.
type Step =
  | { kind: "type"; text: string }
  | { kind: "press"; key: string; count: number }
  | { kind: "nav"; key: string; count: number };

function routeSteps(route: string[]): Step[] {
  const steps: Step[] = [];
  for (const entry of route) {
    const typed = /^"(.*)"$/s.exec(entry);
    if (typed !== null) {
      steps.push({ kind: "type", text: typed[1] ?? "" });
      continue;
    }
    const repeat = /^(\S+) x (\d+)$/.exec(entry);
    if (repeat !== null) {
      const count = Number(repeat[2]);
      if (!Number.isInteger(count) || count < 1) {
        throw new Error(`the route says "${entry}"; a repeat is "Key x n" with n a whole number from 1`);
      }
      const key = repeat[1] ?? "";
      steps.push(NAVIGATION.has(key) ? { kind: "nav", key, count } : { kind: "press", key, count });
      continue;
    }
    if (/^\S+$/.test(entry)) {
      // One navigation key alone is still the way there, never the work.
      steps.push({ kind: NAVIGATION.has(entry) ? "nav" : "press", key: entry, count: 1 });
      continue;
    }
    throw new Error(`the route says "${entry}", and that is not a key, a "Key x n" repeat or "text"`);
  }
  return steps;
}

// Which press lands the focus on the control: the last navigation group
// before the first step that does the job's work; with no work step, the last
// navigation group there is.
function arrivalStep(steps: Step[]): number {
  const firstWork = steps.findIndex((step) => step.kind !== "nav");
  let at = -1;
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (step === undefined || step.kind !== "nav") continue;
    if (firstWork !== -1 && i >= firstWork) break;
    at = i;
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

// What the phrase at the control is missing, for the sentence a person reads.
function controlSentence(card: JobCard, phrase: string): string {
  if (phrase === "") {
    return "The control does not say what a person must hear: nothing was said when focus landed on it.";
  }
  const lower = phrase.toLowerCase();
  const missing = card.mustHear.filter((word) => !lower.includes(word.toLowerCase()));
  const role = ACTION_ROLES.find((one) => namesRole(lower, one));
  const parts = [`at the control it said "${phrase}"`];
  if (missing.length > 0) parts.push(`it does not say ${missing.join(", ")}`);
  if (role === undefined) parts.push("it names no role a person can act on");
  return `The control does not say what a person must hear: ${parts.join("; ")}.`;
}

// Ten keys in a row said nothing: the replay stops, and the check is unclear.
class SilentTen extends Error {
  constructor() {
    super("ten keys in a row said nothing at all");
  }
}

// The fit of a navigation group. The last group before the first work key
// fits when every word of mustHear is in the phrase and a role a person can
// act on — or, for one thing of a list, the words alone. Another group fits
// when the sweep's name for its stop is in the phrase; with no name there is
// nothing to fit, and the count is pressed.
function groupFit(
  card: JobCard,
  last: Stop | undefined,
  isArrival: boolean,
): ((phrase: string) => boolean) | null {
  if (!isArrival) {
    const name = last === undefined ? "" : last.name;
    if (name === "") return null;
    const wanted = name.toLowerCase();
    return (phrase) => phrase.toLowerCase().includes(wanted);
  }
  const itemRole = (ITEM_ROLES as readonly string[]).includes((last?.role ?? "").toLowerCase());
  return (phrase) => {
    const lower = phrase.toLowerCase();
    return (
      card.mustHear.every((word) => lower.includes(word.toLowerCase())) &&
      (ACTION_ROLES.some((role) => namesRole(lower, role)) || itemRole)
    );
  };
}

// The route replayed once with the listener: every phrase written down, the
// groups pressed until they fit, then finished() and the phrase at the
// control judged. The sweep's own stops name the groups' destinations.
async function listen(
  input: HeardInput,
  route: string[],
  first: SweepResult,
  record: string,
  lines: string[],
): Promise<CheckAnswer> {
  const listener: Listener = await input.listener({
    ...input.listenerOptions,
    url: input.url,
    ready: input.card.ready.text,
    prepare: input.card.prepare ?? [],
    card: input.card,
    record,
  });
  try {
    const steps = routeSteps(route);
    const stops = [...first.heard.filter((stop) => stop.key !== "start"), ...(first.later ?? [])];
    let at = 0;
    // Enter that goes into a table belongs to the way, not to the job.
    const arrival = first.arriveAt ?? arrivalStep(steps);
    const isWay = (index: number): boolean => first.arriveAt !== undefined && index <= first.arriveAt;
    let silent = 0;
    let arrivalPhrase: string | null = null;
    let refused: string | null = null;

    const hearOne = async (what: Heard): Promise<string> => {
      lines.push(`${what.key} said "${what.said}"`);
      if (what.said === "") silent += 1;
      else silent = 0;
      if (silent >= TEN_SILENT) throw new SilentTen();
      return what.said;
    };

    for (const [index, step] of steps.entries()) {
      if (step.kind === "type") {
        await hearOne(await listener.type(step.text));
        continue;
      }
      if (step.kind === "press" && !isWay(index)) {
        for (let n = 0; n < step.count; n += 1) {
          if (stops[at]?.key === step.key) at += 1;
          await hearOne(await listener.press(step.key));
        }
        continue;
      }
      // A group of the same navigation key: the stops the sweep heard for it,
      // in order; the group's destination is its last stop.
      const run: Stop[] = [];
      while (at < stops.length && stops[at]?.key === step.key) {
        const stop = stops[at];
        if (stop !== undefined) run.push(stop);
        at += 1;
      }
      const cap = Math.ceil(step.count * 1.5) + 20;
      const fits = groupFit(input.card, run.at(-1), index === arrival);
      const limit = fits === null || step.kind === "press" ? step.count : cap;
      let pressed = 0;
      let phrase = "";
      while (pressed < limit) {
        phrase = await hearOne(await listener.press(step.key));
        pressed += 1;
        if (fits?.(phrase)) break;
      }
      if (index === arrival) {
        arrivalPhrase = phrase;
        if (!fits?.(phrase)) refused = controlSentence(input.card, phrase);
      }
    }

    // The proof, on the listener's own page: the job must finish by ear too.
    const done = await listener.finished();
    lines.push(
      `finished() said ${done.ok ? "yes" : "no"}${done.found === "" ? "" : `, found "${done.found}"`}`,
    );
    const file = saveEvidence(input.shots, "heard", lines);
    if (!done.ok) {
      return answer(
        "failed",
        done.found === ""
          ? "By ear the job did not finish."
          : `By ear the job did not finish: it read "${done.found}".`,
        [file, record],
      );
    }
    if (refused !== null) return answer("failed", refused, [file, record]);
    // No place in the route was the control: nothing was compared, so nothing passes.
    if (arrivalPhrase === null) {
      return answer("unclear", "What was said at the control was never compared.", [file, record]);
    }
    const repeats = input.repeats ?? LIMITS.REPEATS;
    const driver = listener.driver === "tree" ? "the simulated tree listener" : "Orca";
    return answer(
      "passed",
      `${repeats} of ${repeats} sweeps finished with the same route, and ${driver} heard "${arrivalPhrase}" at the control.`,
      [file, record],
    );
  } finally {
    await listener.close();
  }
}

export async function heard(input: HeardInput): Promise<CheckResult> {
  return runCheck("heard", async () => {
    const repeats = input.repeats ?? LIMITS.REPEATS;
    const lines: string[] = [];
    let route: string[] | null = null;
    let first: SweepResult | null = null;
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
      if (first === null) first = walked;
      route = found;
    }
    if (route === null || first === null) {
      return answer("unclear", "No sweep brought a route, so there is nothing to replay.", []);
    }
    lines.push("The route replayed with the listener:");
    const record = join(input.shots, "heard-record.jsonl");
    try {
      return await listen(input, route, first, record, lines);
    } catch (error) {
      if (error instanceof SilentTen) {
        return answer(
          "unclear",
          "Ten keys in a row said nothing at all, so it is not known what a person would hear.",
          [saveEvidence(input.shots, "heard", lines), record],
        );
      }
      // The listener died once: opened again, from its own fresh page.
      lines.push(`The listener died (${describe(error)}); it was opened again.`);
      try {
        return await listen(input, route, first, record, lines);
      } catch (second) {
        if (second instanceof SilentTen) {
          return answer(
            "unclear",
            "Ten keys in a row said nothing at all, so it is not known what a person would hear.",
            [saveEvidence(input.shots, "heard", lines), record],
          );
        }
        return answer("unclear", `The listener died twice (it was opened again once): ${describe(second)}`, [
          saveEvidence(input.shots, "heard", lines),
          record,
        ]);
      }
    }
  });
}
