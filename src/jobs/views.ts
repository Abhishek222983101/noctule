// Who may see what of a job card, and the same job for its hidden variation.

import { type Address, type AddressStep, addressText, parseAddress } from "./address.ts";
import type { Finished, JobCard, MouseStep } from "./card.ts";

export type BlindCard = Pick<JobCard, "id" | "goal" | "start">;
export type HandsCard = Pick<JobCard, "id" | "goal" | "start" | "target" | "mustHear" | "finished">;

// What the Ear may see: no hint about how, and nothing about the variation.
export function blindCard(card: JobCard): BlindCard {
  return { id: card.id, goal: card.goal, start: card.start };
}

// What Tirion may see: how to do the job, still nothing about the variation.
export function handsCard(card: JobCard): HandsCard {
  return {
    id: card.id,
    goal: card.goal,
    start: card.start,
    target: card.target,
    mustHear: card.mustHear,
    finished: card.finished,
  };
}

function typedValue(steps: MouseStep[]): string | undefined {
  for (const step of steps) {
    if ("type" in step) return step.type;
  }
  return undefined;
}

function firstName(address: Address): string | undefined {
  const step = address.find((part) => part.kind === "name");
  if (step === undefined || step.kind !== "name") return undefined;
  return step.name;
}

// Replaces from with to as whole words, or the whole text when whole is set:
// "Gift" must never be replaced inside "Gift cards", nor "1" inside "100".
function swapWords(text: string, from: string, to: string, whole = false): string {
  const fromWords = from.split(" ");
  const words = text.split(" ");
  const out: string[] = [];
  let replaced = false;
  for (let at = 0; at < words.length; ) {
    const run = words.slice(at, at + fromWords.length);
    const match = run.length === fromWords.length && run.every((word, index) => word === fromWords[index]);
    if (match && (!whole || words.length === fromWords.length)) {
      out.push(to);
      at += fromWords.length;
      replaced = true;
    } else {
      out.push(words[at] ?? "");
      at += 1;
    }
  }
  return replaced ? out.join(" ") : text;
}

// In an address, only the first name step (the row) changes when it is exactly
// the name; a longer name like "Gift cards" stays whole. Later, only text(...)
// and button(...) may repeat the row name, and they change with it.
function swapAddress(text: string, from: string, to: string): string | undefined {
  let steps: Address;
  try {
    steps = parseAddress(text);
  } catch {
    return undefined;
  }
  let replaced = false;
  const out = steps.map((step, at): AddressStep => {
    if (step.kind !== "name" || step.name !== from) return step;
    if (at > 0 && step.role !== "text" && step.role !== "button") return step;
    replaced = true;
    return { kind: "name", role: step.role, name: to };
  });
  return replaced ? addressText(out) : text;
}

// A match in prose must not cut a name the Ear must hear: "Gift" stays when
// "Gift cards" is a longer name in the same card.
function extendsHeard(words: string[], at: number, fromWords: string[], mustHear: string[]): boolean {
  return mustHear.some((heard) => {
    const heardWords = heard.split(" ");
    return (
      heardWords.length > fromWords.length && heardWords.every((word, index) => words[at + index] === word)
    );
  });
}

function swapProse(text: string, from: string, to: string, mustHear: string[]): string {
  const fromWords = from.split(" ");
  const words = text.split(" ");
  const out: string[] = [];
  let replaced = false;
  for (let at = 0; at < words.length; ) {
    const run = words.slice(at, at + fromWords.length);
    const match =
      run.length === fromWords.length &&
      run.every((word, index) => word === fromWords[index]) &&
      !extendsHeard(words, at, fromWords, mustHear);
    if (match) {
      out.push(to);
      at += fromWords.length;
      replaced = true;
    } else {
      out.push(words[at] ?? "");
      at += 1;
    }
  }
  return replaced ? out.join(" ") : text;
}

// Other words everywhere in the card, all at once, each only as a whole: "Nov"
// stays inside "November" and "3" inside "35". The id and the file stay.
function otherWords(card: JobCard, words: Record<string, string>): JobCard {
  const used = new Set<string>();
  const from = Object.keys(words).sort((a, b) => b.length - a.length);
  const plain = from.map((word) => word.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"));
  const any = new RegExp(`(?<![\\w.,])(?:${plain.join("|")})(?![\\w]|[.,]\\d)`, "g");
  const swap = (value: unknown): unknown => {
    if (typeof value === "string") {
      return value.replace(any, (word) => {
        used.add(word);
        return words[word] ?? word;
      });
    }
    if (Array.isArray(value)) return value.map(swap);
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, swap(part)]));
  };
  const { id, cause, by, variation: _hidden, ...said } = card;
  const varied = swap(said) as Omit<JobCard, "id">;
  const idle = from.filter((word) => !used.has(word));
  if (idle.length > 0) throw new Error(`${id}: the card does not say ${idle.join(", ")}`);
  return { id, ...varied, ...(cause === undefined ? {} : { cause }), ...(by === undefined ? {} : { by }) };
}

// The same job for the hidden row and value: the row name is swapped in goal,
// target, prepare, mouse, finished and mustHear; the typed value and the
// expected value are replaced. Nothing may be changed silently: with no
// variation, or a variation that changes nothing, this throws.
export function variationCard(card: JobCard): JobCard {
  const variation = card.variation;
  if (variation === undefined) throw new Error(`${card.id}: the card has no variation`);
  if (variation.words !== undefined || variation.prepare !== undefined) {
    const varied = otherWords(card, variation.words ?? {});
    return variation.prepare === undefined ? varied : { ...varied, prepare: variation.prepare };
  }
  const from = firstName(parseAddress(card.target));
  const to = variation.row;
  let changed = false;
  const note = (before: string, after: string): string => {
    if (after !== before) changed = true;
    return after;
  };
  // An address first; prose by whole words when it is not one.
  const swapText = (text: string): string => {
    if (from !== undefined && to !== undefined) {
      const swapped = swapAddress(text, from, to);
      if (swapped !== undefined) return note(text, swapped);
      return note(text, swapWords(text, from, to));
    }
    return text;
  };
  // The goal says the typed value out loud, so it is swapped there too, as
  // whole words: "1" must never grow inside "100".
  const swapGoal = (text: string): string => {
    let goal = text;
    if (from !== undefined && to !== undefined) {
      goal = note(text, swapProse(text, from, to, card.mustHear));
    }
    const typed = typedValue(card.mouse);
    if (variation.value !== undefined && typed !== undefined && typed !== variation.value) {
      goal = note(goal, swapWords(goal, typed, variation.value));
    }
    return goal;
  };
  const swapEquals = (text: string): string => {
    if (variation.equals === undefined || text === variation.equals) return text;
    changed = true;
    return variation.equals;
  };
  const swapStep = (step: MouseStep): MouseStep => {
    if ("click" in step) return { click: swapText(step.click) };
    if ("type" in step) {
      if (variation.value !== undefined && step.type !== variation.value) {
        changed = true;
        return { type: variation.value };
      }
      return { type: swapText(step.type) };
    }
    return { press: swapText(step.press) };
  };
  const swapFinished = (finished: Finished): Finished => {
    if ("read" in finished) {
      return {
        read: swapText(finished.read),
        equals: swapEquals(finished.equals),
        after: "reload",
      };
    }
    if ("there" in finished) return { there: swapText(finished.there), after: "reload" };
    if ("gone" in finished) return { gone: swapText(finished.gone), after: "reload" };
    const screen = { screen: finished.screen, shows: swapText(finished.shows) };
    if (finished.equals === undefined) return screen;
    return { ...screen, equals: swapEquals(finished.equals) };
  };
  const swapHeard = (word: string): string => {
    if (from === undefined || to === undefined) return word;
    return note(word, swapWords(word, from, to, true));
  };
  const varied: JobCard = {
    id: card.id,
    goal: swapGoal(card.goal),
    start: card.start,
    ready: card.ready,
    mouse: card.mouse.map(swapStep),
    target: swapText(card.target),
    mustHear: card.mustHear.map(swapHeard),
    finished: swapFinished(card.finished),
  };
  if (card.prepare !== undefined) varied.prepare = card.prepare.map(swapStep);
  if (card.cause !== undefined) varied.cause = card.cause;
  if (card.by !== undefined) varied.by = card.by;
  if (!changed) throw new Error(`${card.id}: the variation changes nothing`);
  return varied;
}
