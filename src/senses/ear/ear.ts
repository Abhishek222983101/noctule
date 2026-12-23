// The Ear's run: one listener, one agent through Omega, and a verdict read
// from code, never from the agent's answer. docs/02-architecture/CREW.md
// section Ear; the recording is DATA-MODEL.md section 3.

import type { Message, ModelProvider } from "@future-agi/omega-core";
import { runAgent } from "@future-agi/omega-core";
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
};

// The instructions that worked in the trial, CREW.md section Ear. The rules
// live in the tools' code, not here.
const INSTRUCTIONS =
  "You use a computer by keyboard and screen reader only. You cannot see the screen. " +
  "You only know what is spoken. Try to finish the goal the way a patient, skilled person would. " +
  "A button with no name tells you nothing. When it is done, answer DONE and the evidence you heard. " +
  "If there is no way, call stuck first; when it is accepted, answer STUCK and say in one or two " +
  "plain sentences what you heard and what was missing. Never guess that something worked.";

// Characters one type_text may carry.
const TYPE_CHARS = 200;

const SAYS_DONE = /\bDONE\b/;
const SAYS_STUCK = /\bSTUCK\b/;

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
};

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
  const prompt = earPrompt(args.card);
  const set: EarToolSet = earTools(
    args.listener,
    { keys: LIMITS.EAR_KEYS, typeChars: TYPE_CHARS },
    args.shortcuts,
  );
  let claim = "";
  let turns = 0;
  let tokens = 0;
  // Whether any run claimed DONE or STUCK, from the first one on.
  let claimedDone = false;
  let claimedStuck = false;

  // One run of the agent. The finished check runs only when the claim or an
  // accepted stuck call can settle the outcome, so the listener stays alive
  // for a run once more from the start.
  const attempt = async (): Promise<Attempt> => {
    const run = await runAgent(
      { name: "Ear", model: args.provider.id, instructions: INSTRUCTIONS, tools: set.tools },
      prompt,
      { providers: [args.provider], maxTurns: LIMITS.EAR_TURNS },
    );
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
    let outcome = await attempt();
    if (outcome.result === "gave_up") {
      outcome = await attempt();
      if (outcome.result === "gave_up" && !outcome.settled) {
        // The job may still be done, whatever the agent said.
        const ok = await args.finished();
        outcome = { result: ok ? "finished" : "gave_up", settled: true };
      }
    }
    let result: EarVerdict = outcome.result === "gave_up" ? "unclear" : outcome.result;
    // A listener that failed is trusted for nothing, whatever the agent says.
    const failed = set.listenerFailed();
    if (failed !== undefined) result = "unclear";
    const agreed =
      (result === "finished" && SAYS_DONE.test(claim)) ||
      (result === "stuck" && SAYS_STUCK.test(claim)) ||
      (result === "unclear" && !claimedDone && !claimedStuck);
    const record = set.record();
    return {
      result,
      claim,
      agreed,
      why: plainReason(undefined, failed),
      keys: record.length,
      phrases: record.map((one) => one.said),
      turns,
      tokens,
      ms: Date.now() - started,
      driver: args.listener.driver,
    };
  } catch (error) {
    // An error of the provider or the listener is never a pass and never
    // stuck.
    return {
      result: "unclear",
      claim,
      agreed: false,
      why: plainReason(error, set.listenerFailed()),
      keys: set.record().length,
      phrases: set.record().map((one) => one.said),
      turns,
      tokens,
      ms: Date.now() - started,
      driver: args.listener.driver,
    };
  }
}
