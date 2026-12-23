// Job cards, DATA-MODEL.md section 1: one JSON file per job, checked by hand.
// What may be seen of a card lives in views.ts.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isJobId } from "../canon.ts";
import { parseAddress } from "./address.ts";

export type MouseStep = { click: string } | { type: string } | { press: string };

// How the night knows the job is done: a value read back after a reload, a
// line that must be there or gone after a reload, or a screen that must show
// something. Addresses are checked with the address language.
export type Finished =
  | { read: string; equals: string; after: "reload" }
  | { there: string; after: "reload" }
  | { gone: string; after: "reload" }
  | { screen: string; shows: string; equals?: string };

// The case nobody told Tirion about. Another row and value of the same table,
// or, for a job that has no table, other words and other first steps: another
// month, another group, the same button on another page. Never both.
export type Variation =
  | { row?: string; value?: string; equals?: string; words?: undefined; prepare?: undefined }
  | {
      words?: Record<string, string>;
      prepare?: MouseStep[];
      row?: undefined;
      value?: undefined;
      equals?: undefined;
    };

export type JobCard = {
  id: string;
  goal: string;
  start: string;
  ready: { text: string };
  mouse: MouseStep[];
  target: string;
  mustHear: string[];
  finished: Finished;
  prepare?: MouseStep[];
  variation?: Variation;
  cause?: string;
  by?: "hand" | "scout";
};

const FIELDS = [
  "id",
  "goal",
  "start",
  "ready",
  "mouse",
  "target",
  "mustHear",
  "finished",
  "prepare",
  "variation",
  "cause",
  "by",
] as const;

const STEP_KEYS = ["click", "type", "press"] as const;
const FINISHED_KEYS = ["read", "equals", "after", "there", "gone", "screen", "shows"] as const;

// Each kind of finished, with the fields it and only it may hold.
const FINISHED_RULES = [
  { head: "read", fields: ["read", "equals", "after"], optional: [] },
  { head: "there", fields: ["there", "after"], optional: [] },
  { head: "gone", fields: ["gone", "after"], optional: [] },
  // With equals, what the screen shows must not only be there: it must say
  // the right thing, or any account's page would look done.
  { head: "screen", fields: ["screen", "shows"], optional: ["equals"] },
] as const;

type Object = Record<string, unknown>;

function isObject(value: unknown): value is Object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

// A step has exactly one of click, type or press, with non-empty text.
function stepAt(entry: unknown, path: string, problems: string[]): void {
  if (!isObject(entry)) {
    problems.push(`${path} is not an object`);
    return;
  }
  const keys = Object.keys(entry);
  if (keys.length !== 1) {
    problems.push(`${path} has ${keys.length} keys; a mouse step has exactly one`);
    return;
  }
  const key = keys[0] ?? "";
  if (!(STEP_KEYS as readonly string[]).includes(key)) {
    problems.push(`${path}.${key} is not one of ${STEP_KEYS.join(", ")}`);
    return;
  }
  if (!isText(entry[key])) problems.push(`${path}.${key} is missing or empty`);
}

// An empty list would make a check pass with nothing checked, so only a list
// that may be empty passes.
function stepsAt(value: unknown, path: string, problems: string[], allowEmpty: boolean): void {
  if (!Array.isArray(value)) {
    problems.push(`${path} is missing or not a list`);
    return;
  }
  if (value.length === 0 && !allowEmpty) {
    problems.push(`${path} is empty`);
    return;
  }
  value.forEach((entry, index) => {
    stepAt(entry, `${path}[${index}]`, problems);
  });
}

// An address field: text that the address language can read.
function addressAt(value: unknown, path: string, problems: string[]): void {
  if (!isText(value)) {
    problems.push(`${path} is missing or empty`);
    return;
  }
  try {
    parseAddress(value);
  } catch {
    problems.push(`${path} (${JSON.stringify(value)}) is not an address`);
  }
}

// One finished field's own value rule.
function finishedField(key: string, value: unknown, problems: string[]): void {
  if (key === "read" || key === "there" || key === "gone" || key === "shows") {
    addressAt(value, `finished.${key}`, problems);
    return;
  }
  if (key === "equals") {
    if (!isText(value)) problems.push("finished.equals is missing or empty");
    return;
  }
  if (key === "after") {
    if (value !== "reload") problems.push('finished.after must be "reload"');
    return;
  }
  if (typeof value !== "string" || !value.startsWith("/")) {
    problems.push('finished.screen must begin with "/"');
  }
}

function finishedAt(value: unknown, problems: string[]): void {
  if (!isObject(value)) {
    problems.push("finished is missing or not an object");
    return;
  }
  const keys = Object.keys(value);
  for (const key of keys) {
    if (!(FINISHED_KEYS as readonly string[]).includes(key)) {
      problems.push(`finished.${key} is not a field of finished`);
    }
  }
  const heads = FINISHED_RULES.filter((rule) => keys.includes(rule.head));
  if (heads.length !== 1) {
    problems.push("finished must have exactly one of read, there, gone or screen");
    return;
  }
  const rule = heads[0];
  if (rule === undefined) return;
  const fields = rule.fields as readonly string[];
  const allowed = [...fields, ...(rule.optional as readonly string[])];
  for (const key of keys) {
    if (!allowed.includes(key)) {
      problems.push(`finished.${key} is not allowed with finished.${rule.head}`);
    }
  }
  for (const field of fields) {
    if (!keys.includes(field)) {
      problems.push(`finished.${field} is missing`);
    } else {
      finishedField(field, value[field], problems);
    }
  }
  for (const field of rule.optional as readonly string[]) {
    if (keys.includes(field)) finishedField(field, value[field], problems);
  }
}

function otherWordsAt(value: Record<string, unknown>, problems: string[]): void {
  for (const key of Object.keys(value)) {
    if (key !== "words" && key !== "prepare") {
      problems.push(`variation.${key} does not go with words or prepare`);
    }
  }
  const { words, prepare } = value;
  if (words !== undefined) {
    const pairs = isObject(words) ? Object.entries(words) : [];
    if (pairs.length === 0 || pairs.some(([from, to]) => !isText(from) || !isText(to) || from === to)) {
      problems.push("variation.words must name other words for words of the card");
    }
  }
  if (prepare !== undefined) stepsAt(prepare, "variation.prepare", problems, false);
}

function variationAt(value: unknown, problems: string[]): void {
  if (!isObject(value)) {
    problems.push("variation is not an object");
    return;
  }
  if ("words" in value || "prepare" in value) {
    otherWordsAt(value, problems);
    return;
  }
  let present = false;
  for (const key of Object.keys(value)) {
    if (key === "row" || key === "value" || key === "equals") {
      present = true;
      if (!isText(value[key])) problems.push(`variation.${key} is missing or empty`);
    } else {
      problems.push(`variation.${key} is not a field of a variation`);
    }
  }
  if (!present) problems.push("variation is empty");
}

export function parseCard(value: unknown, where: string): JobCard {
  if (!isObject(value)) {
    throw new Error(`${where}: a job card is an object, not ${JSON.stringify(value)}`);
  }
  const problems: string[] = [];
  for (const key of Object.keys(value)) {
    if (!(FIELDS as readonly string[]).includes(key)) {
      problems.push(`${key} is not a field of a job card`);
    }
  }
  if (typeof value.id !== "string" || !isJobId(value.id)) {
    problems.push(
      `id is not a job id; a job id is lower-case words joined by single hyphens, at least three words`,
    );
  }
  if (!isText(value.goal)) problems.push("goal is missing or empty");
  if (typeof value.start !== "string" || !value.start.startsWith("/")) {
    problems.push('start must begin with "/"');
  }
  if (!isObject(value.ready)) {
    problems.push("ready is missing or not an object");
  } else {
    for (const key of Object.keys(value.ready)) {
      if (key !== "text") problems.push(`ready.${key} is not a field of ready`);
    }
    if (!isText(value.ready.text)) problems.push("ready.text is missing or empty");
  }
  stepsAt(value.mouse, "mouse", problems, false);
  addressAt(value.target, "target", problems);
  if (!Array.isArray(value.mustHear)) {
    problems.push("mustHear is missing or not a list");
  } else if (value.mustHear.length === 0) {
    problems.push("mustHear is empty");
  } else {
    value.mustHear.forEach((word, index) => {
      if (!isText(word)) problems.push(`mustHear[${index}] is missing or empty`);
    });
  }
  finishedAt(value.finished, problems);
  if (value.prepare !== undefined) stepsAt(value.prepare, "prepare", problems, true);
  if (value.variation !== undefined) variationAt(value.variation, problems);
  if (value.cause !== undefined && !isText(value.cause)) {
    problems.push("cause is missing or empty");
  }
  if (value.by !== undefined && value.by !== "hand" && value.by !== "scout") {
    problems.push('by must be "hand" or "scout"');
  }
  if (problems.length > 0) {
    throw new Error(`${where}: ${problems.join("; ")}`);
  }
  return value as unknown as JobCard;
}

// A jobs folder: one card per file, named <id>.json, sorted by id.
export function loadCards(folder: string): JobCard[] {
  let names: string[];
  try {
    names = readdirSync(folder).filter((name) => name.endsWith(".json"));
  } catch (error) {
    throw new Error(`cannot read the job folder "${folder}": ${String(error)}`);
  }
  const cards: JobCard[] = [];
  for (const name of names) {
    const file = join(folder, name);
    let value: unknown;
    try {
      value = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      throw new Error(`${file} is not JSON`);
    }
    const card = parseCard(value, file);
    if (name !== `${card.id}.json`) {
      throw new Error(`the card in "${name}" has id "${card.id}"; the file must be "${card.id}.json"`);
    }
    cards.push(card);
  }
  if (cards.length === 0) throw new Error(`"${folder}" holds no job cards`);
  const sorted = cards.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (let index = 1; index < sorted.length; index += 1) {
    const before = sorted[index - 1];
    const card = sorted[index];
    if (before !== undefined && card !== undefined && before.id === card.id) {
      throw new Error(`two cards have the id "${card.id}"`);
    }
  }
  return sorted;
}
