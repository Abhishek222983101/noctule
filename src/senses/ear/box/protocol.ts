// The Ear's box protocol: the shapes of the requests and answers that cross
// the container's stdin and stdout, and the pure pieces of the request
// handling. Everything here runs without Orca and is tested directly
// (tests/ear-orca.test.ts); inside.ts only adds the browser and Orca.

import type { FreshStart } from "../../../jobs/app.ts";
import type { JobCard, MouseStep } from "../../../jobs/card.ts";
import { checkKey } from "../listener.ts";

export type BoxRequest =
  | {
      id: number;
      name: "open";
      url: string;
      ready: string;
      prepare: MouseStep[];
      card: JobCard;
      fresh?: FreshStart;
    }
  | { id: number; name: "press"; key: string }
  | { id: number; name: "type"; text: string }
  | { id: number; name: "atStart" }
  | { id: number; name: "finished" }
  | { id: number; name: "close" };

// A request is either read, or refused with its id when there was one.
export type Parsed = { request: BoxRequest } | { id: number | null; error: string };

export type BoxAnswer =
  | { id: number; ok: true; said?: string; at?: boolean; done?: boolean; found?: string; outside?: boolean }
  | { id: number; ok: false; error: string };

const REQUEST_NAMES = ["open", "press", "type", "atStart", "finished", "close"] as const;
type RequestName = (typeof REQUEST_NAMES)[number];

type Object = Record<string, unknown>;

function isObject(value: unknown): value is Object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

// One line of the box's stdin: a request, or a refusal with the id it carried.
export function parseRequest(line: string): Parsed {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return { id: null, error: "the box reads one JSON request per line, and that was not JSON" };
  }
  if (!isObject(value)) return { id: null, error: "a request is an object" };
  const id = value.id;
  if (typeof id !== "number" || !Number.isInteger(id) || id < 0) {
    return { id: null, error: "a request carries an integer id" };
  }
  const name = value.name;
  if (typeof name !== "string" || !(REQUEST_NAMES as readonly string[]).includes(name)) {
    return { id, error: `a request is one of ${REQUEST_NAMES.join(", ")}` };
  }
  const kind = name as RequestName;
  switch (kind) {
    case "open": {
      const { url, ready, prepare, card, fresh } = value;
      if (!isText(url) || !isText(ready) || !Array.isArray(prepare) || !isObject(card)) {
        return { id, error: "an open request carries url, ready, prepare and card" };
      }
      // fresh is the app.json field, already checked there; the box only
      // refuses a shape it cannot use.
      if (
        fresh !== undefined &&
        (!isObject(fresh) ||
          !isText(fresh.start) ||
          !isObject(fresh.ready) ||
          !isText(fresh.ready.text) ||
          !Array.isArray(fresh.prepare))
      ) {
        return { id, error: "a fresh start carries start, ready.text and prepare" };
      }
      return {
        request: {
          id,
          name: "open",
          url,
          ready,
          prepare: prepare as MouseStep[],
          card: card as unknown as JobCard,
          ...(fresh === undefined ? {} : { fresh: fresh as unknown as FreshStart }),
        },
      };
    }
    case "press": {
      const { key } = value;
      if (!isText(key)) return { id, error: "a press request carries a key" };
      try {
        checkKey(key);
      } catch (error) {
        return { id, error: error instanceof Error ? error.message : String(error) };
      }
      return { request: { id, name: "press", key } };
    }
    case "type": {
      const { text } = value;
      if (!isText(text)) return { id, error: "a type request carries text" };
      return { request: { id, name: "type", text } };
    }
    case "atStart":
      return { request: { id, name: "atStart" } };
    case "finished":
      return { request: { id, name: "finished" } };
    case "close":
      return { request: { id, name: "close" } };
  }
}

// Other programs in the container write to the same stdout, so every answer
// line of the box starts with this mark; the rest of its stdout is noise.
export const ANSWER_MARK = "@noctule ";

export function answerLine(answer: BoxAnswer): string {
  return `${ANSWER_MARK}${JSON.stringify(answer)}`;
}

// One line of the box's stdout: with the mark, its answer; without it, noise
// the listener skips; with the mark but no valid answer in it, undefined,
// which is an error for the caller.
export type ParsedAnswer = { answer: BoxAnswer } | { noise: true } | undefined;

export function parseAnswer(line: string): ParsedAnswer {
  if (!line.startsWith(ANSWER_MARK)) return { noise: true };
  let value: unknown;
  try {
    value = JSON.parse(line.slice(ANSWER_MARK.length));
  } catch {
    return undefined;
  }
  if (!isObject(value)) return undefined;
  const { id, ok } = value;
  if (typeof id !== "number" || !Number.isInteger(id) || typeof ok !== "boolean") return undefined;
  if (ok === false) {
    if (!isText(value.error)) return undefined;
    return { answer: { id, ok: false, error: value.error } };
  }
  const answer: Extract<BoxAnswer, { ok: true }> = { id, ok: true };
  for (const [field, raw] of Object.entries(value)) {
    if (field === "id" || field === "ok" || raw === undefined) continue;
    if ((field === "said" || field === "found") && isText(raw)) {
      answer[field === "said" ? "said" : "found"] = raw;
      continue;
    }
    if ((field === "at" || field === "done" || field === "outside") && typeof raw === "boolean") {
      answer[field === "at" ? "at" : field === "done" ? "done" : "outside"] = raw;
      continue;
    }
    return undefined; // a field the protocol does not know
  }
  return { answer };
}

// Orca speaks the key it pressed before the page's answer, e.g.
// "tab. Rename budget. button"; strip that prefix for the pressed key, as
// often as it is repeated.
const KEY_WORDS: Record<string, string> = { Enter: "return", Escape: "escape", Space: "space", Tab: "tab" };

export function stripKeyPrefix(key: string, phrase: string): string {
  const word = KEY_WORDS[key] ?? key.toLowerCase();
  let said = phrase;
  for (;;) {
    const head = `${word}. `;
    if (!said.startsWith(head)) return said;
    said = said.slice(head.length);
  }
}
