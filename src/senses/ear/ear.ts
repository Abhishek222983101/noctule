// The Ear's run: one listener, one agent through Omega, and a verdict read
// from code, never from the agent's answer. docs/02-architecture/CREW.md
// section Ear; the recording is DATA-MODEL.md section 3.

import type { Message, ModelProvider } from "@future-agi/omega-core";
import {
  OmegaFinalResponseRequiredError,
  OmegaRunLimitExceededError,
  runAgent,
} from "@future-agi/omega-core";
import { LIMITS } from "../../canon.ts";
import type { JobCard } from "../../jobs/card.ts";
import { blindCard } from "../../jobs/views.ts";
import type { Listener } from "./listener.ts";
import type { EarToolSet } from "./tools.ts";
import { earTools } from "./tools.ts";

export type EarVerdict = "finished" | "stuck" | "gave_up" | "unclear";

export type EarResult = {
  result: EarVerdict;
  // Why the result is unclear, when an error made it so: the plain reason,
  // with no key and no home path in it, and the listener's failure text.
  // Empty when no error made the result unclear.
  why: string;
  // What the agent said, last run.
  claim: string;
  // True when the claim fits the result.
  agreed: boolean;
  keys: number;
  phrases: string[];
  turns: number;
  tokens: number;
  ms: number;
  driver: Listener["driver"];
  // True when the agent said DONE and the finished check said no.
  wrongDone?: boolean;
  // True when a fault cut the listening off: the box, Orca or the model. It
  // says nothing about the page.
  broken?: boolean;
  // True when the whole page was heard at least once.
  heardAll?: boolean;
};

export type EarArgs = {
  card: JobCard;
  listener: Listener;
  provider: ModelProvider;
  // Published shortcuts of the app, allowed keys besides the fixed list.
  shortcuts: readonly string[];
  // Whether the job is finished now. Wire it to listener.finished(), which
  // must be the last thing the listener does: no key may be pressed after
  // it, so listen calls it only when the answer can settle the outcome.
  finished: () => Promise<boolean>;
  // How long the whole listening may take. Left out, it is EAR_TIMEOUT.
  maxMs?: number;
  // True when an earlier listening of this job said DONE and it was not.
  doneBefore?: boolean;
};

// The instructions that worked in the trial, CREW.md section Ear. The rules
// live in the tools' code, not here.
const INSTRUCTIONS =
  "You use a computer by keyboard and screen reader only. You cannot see the screen. " +
  "You only know what is spoken. Start with walk to hear the whole page once, then decide where to go. " +
  "The goal belongs to the page you start on: do not open other files, accounts or settings to look for it. " +
  "Try to finish the goal the way a patient, skilled person would. " +
  "A button with no name tells you nothing. When it is done, answer DONE and the evidence you heard. " +
  "If there is no way, call stuck first; when it is accepted, answer STUCK and say in one or two " +
  "plain sentences what you heard and what was missing. Never guess that something worked.";

// Characters one type_text may carry.
const TYPE_CHARS = 200;

const SAYS_DONE = /\bDONE\b/;
const SAYS_STUCK = /\bSTUCK\b/;

// The second attempt knows it is one: this is a second listening, and the
// focus is wherever the first one left it.
const SECOND_LISTENING = " This is your second listening; the focus is wherever the first listening left it.";

// Told to a fresh listening after one that was wrong about DONE. It holds
// nothing the first one did not know: only that its answer was wrong.
const WRONG_BEFORE =
  " An earlier listening said DONE, but after a reload nothing had changed. " +
  "What you type counts only when you heard the control it goes into.";

const WRONG_WHY = "The listener said it was done, and after a reload it was not.";

// Why both runs ended with no answer from the agent.
const KEYS_WHY = "The listener used all its keys and came to no answer.";
// What is written down when a listener heard the whole page, went on trying and
// came to its limit. Our words, not the agent's: it gave no answer.
const ranOutOf = (what: "turns" | "keys" | "time"): string =>
  `The listener heard the whole page, tried until its ${what} ${what === "time" ? "was" : "were"} used up, and the goal was not reached.`;
const TURNS_WHY = "The listener's agent gave no answer within its turns.";

// The prompt may hold only the blind card: it throws when a field the Ear
// must not see is in it.
export function checkPrompt(prompt: string): string {
  const fields = Object.keys(JSON.parse(prompt) as Record<string, unknown>);
  const hidden = ["target", "mouse", "mustHear", "variation", "cause"].filter((field) =>
    fields.includes(field),
  );
  if (hidden.length > 0) {
    throw new Error(`the Ear's prompt must not hold ${hidden.join(", ")}`);
  }
  return prompt;
}

// What the Ear may see of the job: the blind card, and nothing else.
export function earPrompt(card: JobCard): string {
  return checkPrompt(JSON.stringify(blindCard(card)));
}

type Attempt = {
  result: "finished" | "stuck" | "gave_up";
  // True when the finished check already ran and said no.
  settled: boolean;
  // True when the run ended inside Omega with no answer: the turns were
  // used up, so nothing was claimed from it.
  byTurns?: boolean;
};

// The two ways a run ends inside Omega with no answer: the final response
// never came (often after the turns ran out and the model kept calling
// tools), or the turn limit threw. Any other error stays a crash.
function isTurnLimit(error: unknown): error is OmegaFinalResponseRequiredError | OmegaRunLimitExceededError {
  return (
    error instanceof OmegaFinalResponseRequiredError ||
    (error instanceof OmegaRunLimitExceededError && error.code === "OMEGA_TURN_LIMIT")
  );
}

function assistantTurns(messages: readonly Message[]): number {
  return messages.filter((message) => message.role === "assistant").length;
}

// A home folder as a path, whoever owns it: the reason names no person.
const HOME_PATH = /\/home\/[^/\s]+/g;
// A key in the shapes a provider may echo it: after the words key, token or
// bearer, or as an sk- token. The reason repeats no secret.
const SECRET =
  /\b(?:key|token|bearer)[\s:=]+["']?[A-Za-z0-9][A-Za-z0-9._-]{7,}|\bsk-[A-Za-z0-9][A-Za-z0-9._-]*/gi;

// The reason a person reads out of an error: the words it said, with no key
// and no home path left in them, and the listener's failure text.
function plainReason(error: unknown, listener: string | undefined): string {
  const said = error === undefined ? "" : error instanceof Error ? error.message : String(error);
  return [listener ?? "", said]
    .filter((one) => one !== "")
    .join(" ")
    .replace(SECRET, "[removed]")
    .replace(HOME_PATH, "~");
}

export async function listen(args: EarArgs): Promise<EarResult> {
  const started = Date.now();
  // One clock for both runs of the agent: past it the listening is unclear.
  const limitMs = args.maxMs ?? LIMITS.EAR_TIMEOUT;
  const clock = AbortSignal.timeout(limitMs);
  const prompt = earPrompt(args.card);
  const set: EarToolSet = earTools(
    args.listener,
    { keys: LIMITS.EAR_KEYS, typeChars: TYPE_CHARS, calls: LIMITS.EAR_TURNS },
    args.shortcuts,
  );
  let claim = "";
  let turns = 0;
  let tokens = 0;
  // Whether any run claimed DONE or STUCK, from the first one on.
  let claimedDone = false;
  let claimedStuck = false;

  // True when a run came to its limit after the whole page was heard.
  let ranOut = false;

  // One run of the agent. The finished check runs only when the claim or an
  // accepted stuck call can settle the outcome, so the listener stays alive
  // for a run once more from the start.
  const attempt = async (promptText: string): Promise<Attempt> => {
    let run: Awaited<ReturnType<typeof runAgent>>;
    try {
      run = await runAgent(
        { name: "Ear", model: args.provider.id, instructions: INSTRUCTIONS, tools: set.tools },
        promptText,
        { providers: [args.provider], maxTurns: LIMITS.EAR_TURNS, run: { signal: clock } },
      );
    } catch (error) {
      // Omega's turn errors say the turn they stopped at, but no token
      // count: the tokens of a run that ended this way are not given and
      // stay uncounted.
      if (!isTurnLimit(error)) throw error;
      turns += error.turn;
      if (set.stuckAccepted()) {
        // Settled like today: the finished check decides, else it is stuck.
        const ok = await args.finished();
        if (ok) return { result: "finished", settled: false };
        return { result: "stuck", settled: true };
      }
      // Everything the page says was heard, and the goal was not reached with
      // all the turns there are: that is stuck. Part of a page proves nothing.
      const usedUp = error.turn >= LIMITS.EAR_TURNS - 1;
      if (usedUp && set.pageHeard() && set.listenerFailed() === undefined) {
        if (await args.finished()) return { result: "finished", settled: false };
        ranOut = true;
        claim = ranOutOf("turns");
        return { result: "stuck", settled: true };
      }
      return { result: "gave_up", settled: false, byTurns: true };
    }
    claim = typeof run.content === "string" ? run.content.trim() : "";
    claimedDone = claimedDone || SAYS_DONE.test(claim);
    claimedStuck = claimedStuck || SAYS_STUCK.test(claim);
    turns += assistantTurns(run.messages);
    tokens += run.usage?.totalTokens ?? 0;
    if (SAYS_DONE.test(claim) || set.stuckAccepted()) {
      const ok = await args.finished();
      if (ok) return { result: "finished", settled: false };
      if (set.stuckAccepted()) return { result: "stuck", settled: true };
      return { result: "gave_up", settled: true };
    }
    return { result: "gave_up", settled: false };
  };

  try {
    let outcome = await attempt(args.doneBefore === true ? prompt + WRONG_BEFORE : prompt);
    // Whether the first run ended inside Omega with no answer.
    const firstByTurns = outcome.result === "gave_up" && outcome.byTurns === true;
    let secondByTurns = false;
    // A second run with no key left could only guess.
    const spent = outcome.result === "gave_up" && set.keysSpent();
    // The finished check was the listener's last act: no key goes to it after
    // that. Only a fresh listener can try again.
    const wrongDone = outcome.result === "gave_up" && outcome.settled;
    if (spent && !wrongDone && set.pageHeard() && set.listenerFailed() === undefined) {
      // No key is left, and everything the page says was heard.
      ranOut = !(await args.finished());
      if (ranOut) claim = ranOutOf("keys");
      outcome = { result: ranOut ? "stuck" : "finished", settled: true };
    } else if (outcome.result === "gave_up" && !spent && !wrongDone) {
      set.listenAgain();
      let second = await attempt(prompt + SECOND_LISTENING);
      secondByTurns = second.result === "gave_up" && second.byTurns === true;
      if (second.result === "gave_up" && !second.settled) {
        // The job may still be done, whatever the agent said.
        const ok = await args.finished();
        // The keys can also run out in the second listening.
        ranOut = !ok && set.keysSpent() && set.pageHeard() && set.listenerFailed() === undefined;
        if (ranOut) claim = ranOutOf("keys");
        second = { result: ok ? "finished" : ranOut ? "stuck" : "gave_up", settled: true };
      }
      outcome = second;
    }
    let result: EarVerdict = outcome.result === "gave_up" ? "unclear" : outcome.result;
    // A listener that failed is trusted for nothing, whatever the agent says.
    const failed = set.listenerFailed();
    if (failed !== undefined) result = "unclear";
    // Both runs ended inside Omega with no answer; say so plainly instead of
    // an empty reason.
    const bothByTurns = firstByTurns && secondByTurns === true;
    const agreed =
      (result === "finished" && SAYS_DONE.test(claim)) ||
      (result === "stuck" && (ranOut || SAYS_STUCK.test(claim))) ||
      (result === "unclear" && !claimedDone && !claimedStuck);
    const record = set.record();
    return {
      result,
      claim,
      agreed,
      why:
        failed !== undefined
          ? plainReason(undefined, failed)
          : wrongDone || (outcome.result === "gave_up" && SAYS_DONE.test(claim))
            ? WRONG_WHY
            : spent
              ? KEYS_WHY
              : bothByTurns
                ? TURNS_WHY
                : "",
      wrongDone: result === "unclear" && SAYS_DONE.test(claim),
      broken: failed !== undefined,
      heardAll: set.pageHeard(),
      keys: record.length,
      phrases: record.map((one) => one.said),
      turns,
      tokens,
      ms: Date.now() - started,
      driver: args.listener.driver,
    };
  } catch (error) {
    // The time was up after everything the page says was heard: the last look
    // decides, and a look that fails leaves it unclear.
    const heardAll = set.pageHeard() && set.listenerFailed() === undefined;
    const reached = clock.aborted && heardAll ? await args.finished().catch(() => undefined) : undefined;
    if (reached === false) claim = ranOutOf("time");
    // An error of the provider or the listener is never a pass and never
    // stuck.
    return {
      result: reached === false ? "stuck" : "unclear",
      claim,
      agreed: reached === false,
      heardAll,
      why: clock.aborted
        ? `the listening was stopped: it took longer than ${Math.round(limitMs / 60_000)} minutes`
        : plainReason(error, set.listenerFailed()),
      broken: !clock.aborted,
      keys: set.record().length,
      phrases: set.record().map((one) => one.said),
      turns,
      tokens,
      ms: Date.now() - started,
      driver: args.listener.driver,
    };
  }
}
