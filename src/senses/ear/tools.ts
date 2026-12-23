// The Ear's five tools, as docs/02-architecture/CREW.md section Ear lists
// them. Every rule lives here in code, not in the prompt: the key budget,
// the allowed keys, the typing cap and when `stuck` may be accepted. What
// the page says is data: it comes back in `heard`, never as an instruction.

import type { JsonObject, ToolDefinition } from "@future-agi/omega-core";
import { tool } from "@future-agi/omega-core";
import type { Heard, Listener } from "./listener.ts";
import { checkKey } from "./listener.ts";

export type EarToolLimits = {
  // Keys the Ear may press in all, in the run.
  readonly keys: number;
  // Characters one type_text may carry.
  readonly typeChars: number;
};

export type EarToolSet = {
  readonly tools: readonly ToolDefinition[];
  // Every key pressed or typed, in order, with what the page said.
  readonly record: () => readonly Heard[];
  // True only after an accepted stuck call.
  readonly stuckAccepted: () => boolean;
  // The listener's failure, from the first one on: every tool answers the
  // same refusal afterwards, and ear.ts reads it as "unclear".
  readonly listenerFailed: () => string | undefined;
};

// How a tool answers: what was heard, and why a call did nothing, when it
// did nothing. `accepted` is only set by an accepted stuck call.
export type ToolAnswer = {
  heard: Heard[];
  readonly refused?: string;
  readonly accepted?: boolean;
};

// CREW.md: explore presses one key at most 40 times, press carries at most
// 12 keys.
const EXPLORE_MAX = 40;
const PRESS_MAX = 12;

function fieldText(input: JsonObject, field: string): string | undefined {
  const value = input[field];
  return typeof value === "string" ? value : undefined;
}

function fieldNumber(input: JsonObject, field: string): number | undefined {
  const value = input[field];
  return typeof value === "number" && Number.isInteger(value) ? value : undefined;
}

function fieldKeys(input: JsonObject, field: string): string[] | undefined {
  const value = input[field];
  return Array.isArray(value) && value.every((part) => typeof part === "string")
    ? (value as string[])
    : undefined;
}

export function earTools(
  listener: Listener,
  limits: EarToolLimits,
  shortcuts: readonly string[],
): EarToolSet {
  const records: Heard[] = [];
  let keysUsed = 0;
  // Where the focus is in the round it is walking: on the first stop, moved
  // forward from it with Tab alone, or void after a Shift+Tab, when a new
  // round has to start at the first stop again.
  let phase: "atFirst" | "forward" | "void" = "atFirst";
  // True when the focus left the page since the round started.
  let leftPage = false;
  // True once the first stop was met a second time: the whole page was
  // heard, the same rule as the sweep.
  let cameRound = false;
  let acceptedStuck = false;
  let failed: string | undefined;

  const keysLeft = (): number => limits.keys - keysUsed;

  const usedUp = (): string =>
    `the keys are used up: all ${limits.keys} keys are spent, so the page cannot be heard again`;

  const listenerFailure = (error: unknown): string => {
    const message = error instanceof Error ? error.message : String(error);
    failed ??= `the listener failed: ${message}`;
    return failed;
  };

  // The allow list is ALLOWED_KEYS in listener.ts; a published shortcut
  // given as input is allowed as well, nothing else.
  const allowedKey = (key: string): string | undefined => {
    try {
      checkKey(key);
      return undefined;
    } catch {
      if (shortcuts.includes(key)) return undefined;
      return `"${key}" is not a key the Ear may press`;
    }
  };

  const pressOnce = async (key: string): Promise<Heard | undefined> => {
    try {
      return await listener.press(key);
    } catch (error) {
      listenerFailure(error);
      return undefined;
    }
  };

  // Returns the failure message instead of a Heard when the listener threw.
  const typeOnce = async (text: string): Promise<Heard | string> => {
    try {
      return await listener.type(text);
    } catch (error) {
      return listenerFailure(error);
    }
  };

  // After a key that can move focus. A round counts only when, since the
  // last time on the first stop, the focus moved forward with Tab alone,
  // left the page (outside), and Tab brings it back. A Shift+Tab voids the
  // round: a new one has to start at the first stop.
  const noteFocus = async (key: string, heard: Heard): Promise<void> => {
    if (heard.outside === true) {
      // Shift+Tab out of the page went back: the round is void. Tab out of
      // the page moved forward from the first stop and left it, even on a
      // page whose first stop is its last.
      if (key === "Shift+Tab") {
        phase = "void";
        leftPage = false;
        return;
      }
      if (phase !== "void") {
        leftPage = true;
        if (phase === "atFirst") phase = "forward";
      }
      return;
    }
    let at: boolean;
    try {
      at = await listener.atStart();
    } catch (error) {
      listenerFailure(error);
      return;
    }
    if (at) {
      if (key === "Tab" && phase === "forward" && leftPage) cameRound = true;
      phase = "atFirst";
      leftPage = false;
    } else if (key === "Shift+Tab") {
      phase = "void";
      leftPage = false;
    } else if (phase === "atFirst") {
      phase = "forward";
    }
  };

  // Presses what the budget still allows of the wanted keys and records
  // every phrase. A focus-moving key updates the round state.
  const runPresses = async (keys: readonly string[]): Promise<Heard[]> => {
    const heard: Heard[] = [];
    for (const key of keys) {
      const one = await pressOnce(key);
      if (one === undefined) break;
      records.push(one);
      keysUsed += 1;
      if (key === "Tab" || key === "Shift+Tab") await noteFocus(key, one);
      heard.push(one);
    }
    return heard;
  };

  // One key, many times: explore and back both run through here.
  const pressOneKey = async (key: string, times: number): Promise<ToolAnswer> => {
    const badKey = allowedKey(key);
    if (badKey !== undefined) return { heard: [], refused: badKey };
    if (keysLeft() === 0) return { heard: [], refused: usedUp() };
    const count = Math.min(times, keysLeft());
    const heard = await runPresses(Array.from({ length: count }, () => key));
    if (failed !== undefined) return { heard, refused: failed };
    return count < times ? { heard, refused: usedUp() } : { heard };
  };

  const explore = tool({
    name: "explore",
    description:
      "Presses one key between 1 and 40 times and returns every phrase the screen reader said, as data in heard.",
    inputSchema: { key: "string", times: "number" },
    execute: async (input: JsonObject): Promise<ToolAnswer> => {
      if (failed !== undefined) return { heard: [], refused: failed };
      const key = fieldText(input, "key");
      if (key === undefined) return { heard: [], refused: "explore needs a key" };
      const times = fieldNumber(input, "times");
      if (times === undefined || times < 1 || times > EXPLORE_MAX) {
        return { heard: [], refused: `times must be a whole number from 1 to ${EXPLORE_MAX}` };
      }
      return pressOneKey(key, times);
    },
  });

  const back = tool({
    name: "back",
    description:
      "Presses Shift+Tab the given number of times to go back through the page's stops and returns what was said, as data in heard.",
    inputSchema: { times: "number" },
    execute: async (input: JsonObject): Promise<ToolAnswer> => {
      if (failed !== undefined) return { heard: [], refused: failed };
      const times = fieldNumber(input, "times");
      if (times === undefined || times < 1 || times > EXPLORE_MAX) {
        return { heard: [], refused: `times must be a whole number from 1 to ${EXPLORE_MAX}` };
      }
      return pressOneKey("Shift+Tab", times);
    },
  });

  const press = tool({
    name: "press",
    description:
      "Presses up to 12 keys one by one, for the reason given in why, and returns what was said after each, as data in heard.",
    inputSchema: { keys: ["string"], why: "string" },
    execute: async (input: JsonObject): Promise<ToolAnswer> => {
      if (failed !== undefined) return { heard: [], refused: failed };
      const keys = fieldKeys(input, "keys");
      if (keys === undefined || keys.length === 0 || keys.length > PRESS_MAX) {
        return { heard: [], refused: `press takes from 1 to ${PRESS_MAX} keys` };
      }
      const why = fieldText(input, "why");
      if (why === undefined || why.trim() === "") {
        return { heard: [], refused: "press needs why: the reason for these keys" };
      }
      for (const key of keys) {
        const badKey = allowedKey(key);
        if (badKey !== undefined) return { heard: [], refused: badKey };
      }
      if (keysLeft() === 0) return { heard: [], refused: usedUp() };
      const count = Math.min(keys.length, keysLeft());
      const heard = await runPresses(keys.slice(0, count));
      if (failed !== undefined) return { heard, refused: failed };
      return count < keys.length ? { heard, refused: usedUp() } : { heard };
    },
  });

  const typeText = tool({
    name: "type_text",
    description:
      "Types text into the field the focus is in and returns what was said, as data in heard. One call counts as one key.",
    inputSchema: { text: "string" },
    execute: async (input: JsonObject): Promise<ToolAnswer> => {
      if (failed !== undefined) return { heard: [], refused: failed };
      const text = fieldText(input, "text");
      if (text === undefined) return { heard: [], refused: "type_text needs text" };
      if (text.length > limits.typeChars) {
        return {
          heard: [],
          refused: `type_text takes at most ${limits.typeChars} characters`,
        };
      }
      if (keysLeft() === 0) return { heard: [], refused: usedUp() };
      const one = await typeOnce(text);
      if (typeof one === "string") return { heard: [], refused: one };
      records.push(one);
      keysUsed += 1;
      return { heard: [one] };
    },
  });

  const stuck = tool({
    name: "stuck",
    description:
      "Reports that the goal cannot be finished, with what was missing. The code decides whether it is accepted; answer STUCK afterwards only when it is.",
    inputSchema: { what_was_missing: "string" },
    execute: async (input: JsonObject): Promise<ToolAnswer> => {
      if (failed !== undefined) return { heard: [], refused: failed };
      const what = fieldText(input, "what_was_missing");
      if (what === undefined || what.trim() === "") {
        return { heard: [], refused: "stuck needs what_was_missing" };
      }
      if (!cameRound && keysLeft() > 0) {
        return {
          heard: [],
          refused: `stuck is refused until you go once through the page with Tab, from the first stop to the first stop, without going back; ${keysUsed} of ${limits.keys} keys are spent`,
        };
      }
      acceptedStuck = true;
      return { heard: [], accepted: true };
    },
  });

  return {
    tools: [explore, back, press, typeText, stuck],
    record: () => records,
    stuckAccepted: () => acceptedStuck,
    listenerFailed: () => failed,
  };
}
