// The verdict of one Tirion turn, decided from code, never from what Tirion
// says. Pure: it takes the supervisor's status, the parsed result file of
// this turn and the counts, and returns result and sentence. The order of
// refusals is the rule table below; the first rule that speaks decides, and
// silence falls through to finished.

import type { SubagentSessionStatus } from "@future-agi/omega-core";

// What Tirion writes with --format result-json; the shape is the measured
// one (tests/fixtures/tirion-result-real.json).
export type TirionResultFile = {
  session_id?: string;
  outcome?: { status?: string; reason?: string };
  incomplete?: { reason?: string };
  exit_code?: number;
  exit_classification?: string;
  stop_reason?: string;
  permissions?: { denied?: number };
  tools?: { calls?: number };
  final_text?: string;
  usage?: {
    turn?: {
      input_tokens?: number;
      output_tokens?: number;
      cached_input_tokens?: number;
      provider_request_attempts?: number;
      estimated_usd_micros?: number | null;
    };
  };
};

export type Judged = {
  result: "finished" | "timed_out" | "limit" | "failed";
  sentence: string;
};

export type JudgeInput = {
  // null: the supervisor could not run the turn at all.
  status: SubagentSessionStatus | null;
  failure: string | null;
  // What launch.ts said when the tirion command itself could not be spawned,
  // else null: then the run never began and no result file can appear.
  startFailure: string | null;
  file: TirionResultFile | null;
  // The result file was written after this turn started.
  writtenHere: boolean;
  // What the session gate refused, or null when the session holds.
  sessionRefusal: string | null;
  maxRequests: number;
  fenceRan: boolean;
};

type Rule = { result: Judged["result"]; speaks: (input: JudgeInput) => string | null };

// In this order: a rule speaks with its sentence when it refuses.
const RULES: Rule[] = [
  {
    result: "failed",
    speaks: (input) =>
      input.status === null || input.failure !== null
        ? `The supervisor could not run Tirion: ${input.failure ?? "unknown error"}`
        : null,
  },
  {
    // launch.ts spawns the tirion command itself; when that spawn fails it
    // says so on stderr and leaves no result file behind.
    result: "failed",
    speaks: (input) =>
      input.startFailure === null ? null : `Tirion could not be started: ${input.startFailure}`,
  },
  {
    result: "timed_out",
    speaks: (input) =>
      input.status === "timed_out" ? "Tirion ran into the time limit; the process group is stopped." : null,
  },
  {
    result: "failed",
    speaks: (input) => (input.status === "cancelled" ? "The run was cancelled before it finished." : null),
  },
  {
    result: "failed",
    speaks: (input) =>
      input.file === null || !input.writtenHere
        ? "Tirion left no readable result of this run, so nothing counts as finished."
        : null,
  },
  { result: "failed", speaks: (input) => input.sessionRefusal },
  {
    result: "failed",
    speaks: (input) => {
      const denied = input.file?.permissions?.denied ?? 0;
      return denied > 0 ? `Tirion was refused ${denied} times by the fail-on-ask permission.` : null;
    },
  },
  {
    result: "failed",
    speaks: (input) => {
      const stop = input.file?.stop_reason ?? "";
      return stop.includes("permission") ? `Tirion stopped on a permission: ${stop}.` : null;
    },
  },
  {
    // Tirion's step limit: the night can give it more steps, it is not broken.
    result: "limit",
    speaks: (input) => {
      const reason = input.file?.outcome?.reason ?? input.file?.incomplete?.reason ?? "";
      return reason === "step_limit" ? "Tirion used its steps up before it finished." : null;
    },
  },
  {
    // Tirion's own time limit: it ended itself with SIGTERM's exit code, while
    // we did not cancel it.
    result: "timed_out",
    speaks: (input) =>
      input.status !== "cancelled" &&
      input.file?.outcome?.status === "cancelled" &&
      input.file?.exit_code === 143
        ? "Tirion ran into its own time limit."
        : null,
  },
  {
    result: "failed",
    speaks: (input) => {
      const outcome = input.file?.outcome?.status ?? "";
      return outcome !== "completed" ? `Tirion's outcome is ${outcome === "" ? "unknown" : outcome}.` : null;
    },
  },
  {
    result: "failed",
    speaks: (input) => {
      const classification = input.file?.exit_classification ?? "";
      return classification !== "success"
        ? `Tirion reported ${classification === "" ? "no classification" : classification}.`
        : null;
    },
  },
  {
    result: "failed",
    speaks: (input) =>
      input.file?.exit_code !== 0 ? `Tirion left exit code ${input.file?.exit_code}.` : null,
  },
  {
    result: "failed",
    speaks: (input) => (input.status !== "succeeded" ? `The supervisor reported ${input.status}.` : null),
  },
  {
    result: "limit",
    speaks: (input) => {
      const requests = input.file?.usage?.turn?.provider_request_attempts ?? 0;
      return requests >= input.maxRequests ? `Tirion used its ${input.maxRequests} model requests.` : null;
    },
  },
  {
    result: "failed",
    speaks: (input) =>
      (input.file?.tools?.calls ?? 0) > 0 && !input.fenceRan
        ? "The fence did not run, so nothing of this turn counts."
        : null,
  },
];

export function judge(input: JudgeInput): Judged {
  for (const rule of RULES) {
    const sentence = rule.speaks(input);
    if (sentence !== null) return { result: rule.result, sentence };
  }
  return { result: "finished", sentence: "Tirion finished and wrote its result." };
}
