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
  // One plain sentence about where the focus is, when something happened the
  // agent cannot otherwise know. A note only tells what any listener could
  // know: never whether the job is done or where a target is.
  readonly note?: string;
};

// CREW.md: explore presses one key at most 40 times, press carries at most
// 12 keys.
const EXPLORE_MAX = 40;
const PRESS_MAX = 12;
// Tab presses after the focus left the page, at most, before the tool gives
// up on walking it back in. The keys count in the budget either way.
const RETURN_MAX = 15;
// Arrow presses that said the same or nothing in a row before an explore
// stops: the key does nothing more here.
const STALL_REPEATS = 3;
// The keys the stall rule watches: the arrows are what moves inside lists
// and tables, where three identical answers mean the end of what they hold.
const ARROW_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;

// The notes that say where the focus went. They only tell what any listener
// could know, never whether the job is done or where a target is.
const LEFT_END_NOTE = "You left the end of the page and are at its first stop again.";
const LEFT_TOP_NOTE = "You were at the top of the page. You are at its first stop.";
const STALL_NOTE = "This key does nothing more here.";

// The note when the walk with Tab came round: the whole page was heard.
const roundNote = (stops: number): string =>
  `You have heard the whole page by Tab, ${stops} stops. ` +
  "Lists and tables may have more inside, with the arrow keys. " +
  "If nothing you heard fits the goal, call stuck.";

// The note when Tab did not bring the focus back inside the cap.
const noReturnNote = (keysSpent: boolean): string =>
  `The page did not come back within ${RETURN_MAX} Tab presses${keysSpent ? ", and the keys are spent" : ""}.`;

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
  // Where the walk stands: fresh on the first stop, walking forward through
  // the page, or void, when it starts anew at the first stop.
  let phase: "fresh" | "walking" | "void" = "fresh";
  // The position in the walk: 0 on the first stop, one more for every Tab,
  // one less for every Shift+Tab. Going back and forward inside the page
  // keeps the round, so the position when Tab leaves the end is the number
  // of different stops the round heard, not the count of presses.
  let position = 0;
  // True when a Tab has left the page's end since the walk started.
  let leftEnd = false;
  // True when the last Tab or Shift+Tab ended outside the page: a Shift+Tab
  // that comes in from there lands on the end of the page, not its start.
  let lastOutside = false;
  // True once the first stop was met a second time: the whole page was
  // heard, the same rule as the sweep.
  let cameRound = false;
  let acceptedStuck = false;
  let failed: string | undefined;
  // The number of stops in the round that just came round, kept until its
  // note is read.
  let roundCompleteStops = 0;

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

  // After a key that can move focus. A round counts when the walk started on
  // the first stop, went forward to the end, and a Tab brings the focus back
  // to the first stop. Going back and forward inside the page keeps it; the
  // round is void when the focus comes into the page by Shift+Tab (that is
  // the end of the page, not its start) or leaves by Shift+Tab at the top,
  // and then it starts anew at the first stop. Returns what atStart said, or
  // undefined when the listener failed.
  const noteFocus = async (key: string, heard: Heard): Promise<boolean | undefined> => {
    if (heard.outside === true) {
      if (key === "Tab") {
        position += 1;
        if (phase !== "void") {
          // The first press that leaves the end is one past the page's last
          // stop: its position is the number of stops the round heard.
          if (!leftEnd) roundCompleteStops = position;
          leftEnd = true;
          if (phase === "fresh") phase = "walking";
        }
      } else {
        // Shift+Tab out at the top: the round is void.
        phase = "void";
        position = 0;
        leftEnd = false;
      }
      lastOutside = true;
      return undefined;
    }
    let at: boolean;
    try {
      at = await listener.atStart();
    } catch (error) {
      listenerFailure(error);
      return undefined;
    }
    if (at) {
      if (key === "Tab" && phase === "walking" && leftEnd) cameRound = true;
      phase = "fresh";
      position = 0;
      leftEnd = false;
    } else if (key === "Shift+Tab" && lastOutside) {
      // Coming into the page by Shift+Tab: the round is void.
      phase = "void";
      position = 0;
      leftEnd = false;
    } else if (key === "Tab") {
      position += 1;
      if (phase === "fresh") phase = "walking";
    } else {
      // Shift+Tab back inside the page: going back keeps the round.
      position -= 1;
    }
    lastOutside = false;
    return at;
  };

  // After the focus left the page: presses Tab alone, at most RETURN_MAX
  // times, until it is back on the page's first stop. These presses count in
  // the budget and are recorded, but are not in heard. Returns the note for
  // the answer, or undefined when the listener failed.
  const tabBackIntoPage = async (leave: "end" | "top"): Promise<string | undefined> => {
    for (let n = 0; n < RETURN_MAX; n += 1) {
      if (keysLeft() === 0) return "The page did not come back: the keys ran out first.";
      const one = await pressOnce("Tab");
      if (one === undefined) return undefined;
      records.push(one);
      keysUsed += 1;
      if (one.outside === true) continue;
      const wasRound = cameRound;
      const at = await noteFocus("Tab", one);
      if (!wasRound && cameRound) {
        return roundNote(roundCompleteStops);
      }
      if (at === true) return leave === "end" ? LEFT_END_NOTE : LEFT_TOP_NOTE;
    }
    return noReturnNote(keysLeft() === 0);
  };

  // Presses the wanted keys in order and records every phrase. A
  // focus-moving key updates the round state. A Tab or Shift+Tab that leaves
  // the page stops the call: the rest is dropped and Tab alone walks the
  // focus back in, and a round that comes round stops the call at once. When
  // arrowStall is true, an arrow key that said the same or nothing three
  // times in a row stops the call.
  const runKeys = async (
    keys: readonly string[],
    arrowStall: boolean,
  ): Promise<{ heard: Heard[]; note?: string }> => {
    const heard: Heard[] = [];
    let lastSaid: string | undefined;
    let stall = 0;
    for (const key of keys) {
      const one = await pressOnce(key);
      if (one === undefined) break;
      records.push(one);
      keysUsed += 1;
      heard.push(one);
      if (key !== "Tab" && key !== "Shift+Tab") {
        if (arrowStall && (ARROW_KEYS as readonly string[]).includes(key)) {
          // Three presses in a row: this one and the two before it said the
          // same, or said nothing.
          if (one.said === "" || one.said === lastSaid) stall += 1;
          else stall = 1;
          lastSaid = one.said;
          if (stall >= STALL_REPEATS) return { heard, note: STALL_NOTE };
        }
        continue;
      }
      if (one.outside === true) {
        // The leaving press still updates the round state.
        await noteFocus(key, one);
        const note = await tabBackIntoPage(key === "Tab" ? "end" : "top");
        return note === undefined ? { heard } : { heard, note };
      }
      const wasRound = cameRound;
      await noteFocus(key, one);
      if (!wasRound && cameRound) {
        return { heard, note: roundNote(roundCompleteStops) };
      }
    }
    return { heard };
  };

  // One key, many times: explore and back both run through here.
  const pressOneKey = async (key: string, times: number, arrowStall: boolean): Promise<ToolAnswer> => {
    const badKey = allowedKey(key);
    if (badKey !== undefined) return { heard: [], refused: badKey };
    if (keysLeft() === 0) return { heard: [], refused: usedUp() };
    const count = Math.min(times, keysLeft());
    const ran = await runKeys(
      Array.from({ length: count }, () => key),
      arrowStall,
    );
    if (failed !== undefined) return { heard: ran.heard, refused: failed };
    if (ran.note !== undefined) return { heard: ran.heard, note: ran.note };
    return count < times ? { heard: ran.heard, refused: usedUp() } : { heard: ran.heard };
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
      return pressOneKey(key, times, (ARROW_KEYS as readonly string[]).includes(key));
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
      // Back walks like explore: a Shift+Tab at the top leaves the page, and
      // the tool walks the focus back to the first stop with LEFT_TOP_NOTE.
      return pressOneKey("Shift+Tab", times, false);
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
      const ran = await runKeys(keys.slice(0, count), false);
      if (failed !== undefined) return { heard: ran.heard, refused: failed };
      if (ran.note !== undefined) return { heard: ran.heard, note: ran.note };
      return count < keys.length ? { heard: ran.heard, refused: usedUp() } : { heard: ran.heard };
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
          refused: `stuck is refused until you go once through the page with Tab, from the first stop to the first stop; ${keysUsed} of ${limits.keys} keys are spent`,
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
