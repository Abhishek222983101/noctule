// An app the night runs jobs against: one app.json in the app's folder,
// checked when it is read, all problems at once, like a job card. A relative
// profile path is read from that folder.

import { readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import type { BenchSettings } from "../bench/bench.ts";
import type { MouseStep } from "./card.ts";

export type AppShortcut = { key: string; does: string };

// What a driver with no saved profile opens first: the app's welcome page,
// then the mouse steps that lead to the app itself.
export type FreshStart = { start: string; ready: { text: string }; prepare: MouseStep[] };

export type App = {
  id: string;
  name: string;
  url: string;
  profile?: string;
  channel?: "chrome";
  shortcuts: AppShortcut[];
  edit: string[];
  checks: string[][];
  // How Tirion runs one test file, with <file> where its path goes. An app
  // that names it lets nobody run the whole suite inside a repair: that costs
  // minutes and memory, and the Referee runs it afterwards anyway.
  oneTest?: string;
  // How this app does things, in the order of every repair: its own controls,
  // names, tests. About the app, never about one job.
  guide?: string[];
  // The bench of an app that is also changed; an app that is only looked at
  // has none.
  bench?: BenchSettings;
  // The welcome page a driver starts from when no profile is saved.
  fresh?: FreshStart;
};

const FIELDS = [
  "id",
  "name",
  "url",
  "profile",
  "channel",
  "shortcuts",
  "edit",
  "checks",
  "oneTest",
  "guide",
  "bench",
  "fresh",
] as const;

const BENCH_FIELDS = ["folder", "start", "serves", "root", "ready", "proof", "env"] as const;

// One lower-case word, or words joined by single hyphens. This is not a job
// id: an app name is short ("till"), a job id needs at least three words.
const ID_RULE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Object = Record<string, unknown>;

function isObject(value: unknown): value is Object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function urlAt(value: unknown, problems: string[]): void {
  if (!isText(value)) {
    problems.push("url is missing or empty");
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    problems.push(`url (${JSON.stringify(value)}) is not a URL`);
    return;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    problems.push("url must use http or https");
  }
}

function shortcutAt(value: unknown, path: string, problems: string[]): void {
  if (!isObject(value)) {
    problems.push(`${path} is not an object`);
    return;
  }
  for (const key of Object.keys(value)) {
    if (key !== "key" && key !== "does") problems.push(`${path}.${key} is not a field of a shortcut`);
  }
  if (!isText(value.key)) problems.push(`${path}.key is missing or empty`);
  if (!isText(value.does)) problems.push(`${path}.does is missing or empty`);
}

// A list of paths Hands may edit. Empty strings would let a fence pass with
// nowhere named, so each entry must be text.
function editAt(value: unknown, problems: string[]): void {
  if (!Array.isArray(value)) {
    problems.push("edit is missing or not a list");
    return;
  }
  value.forEach((entry, index) => {
    if (!isText(entry)) problems.push(`edit[${index}] is missing or empty`);
  });
}

// Checks to run per job, in groups. The outer list may be empty (an app with
// no checks of its own); a group inside it may not, it would check nothing.
function checksAt(value: unknown, problems: string[]): void {
  if (!Array.isArray(value)) {
    problems.push("checks is missing or not a list");
    return;
  }
  value.forEach((group, index) => {
    if (!Array.isArray(group)) {
      problems.push(`checks[${index}] is not a list`);
      return;
    }
    if (group.length === 0) {
      problems.push(`checks[${index}] is empty`);
      return;
    }
    group.forEach((word, wordAt) => {
      if (!isText(word)) problems.push(`checks[${index}][${wordAt}] is missing or empty`);
    });
  });
}

// The optional bench of an app. Every field in it is checked, all problems
// at once, like the rest of the app. folder and root resolve from the folder
// of app.json, like a profile. An env name that smells like a credential is
// refused here, before a server could inherit it.
function benchAt(value: unknown, problems: string[]): void {
  if (value === undefined) return;
  if (!isObject(value)) {
    problems.push("bench is not an object");
    return;
  }
  for (const key of Object.keys(value)) {
    if (!(BENCH_FIELDS as readonly string[]).includes(key)) {
      problems.push(`bench.${key} is not a field of a bench`);
    }
  }
  if (!isText(value.folder)) problems.push("bench.folder is missing or empty");
  if (!isText(value.root)) problems.push("bench.root is missing or empty");
  if (!isText(value.ready)) problems.push("bench.ready is missing or empty");
  if (!isText(value.proof)) {
    problems.push("bench.proof is missing or empty");
  } else if (isAbsolute(value.proof)) {
    problems.push(`bench.proof (${value.proof}) is not a path relative to root`);
  }
  if (!Array.isArray(value.start)) {
    problems.push("bench.start is missing or not a list of words");
  } else if (value.start.length === 0) {
    problems.push("bench.start is empty");
  } else {
    value.start.forEach((word, index) => {
      if (!isText(word)) problems.push(`bench.start[${index}] is missing or empty`);
    });
  }
  if (value.serves !== "vite" && value.serves !== "plain") {
    problems.push('bench.serves must be "vite" or "plain"');
  }
  if (value.env !== undefined) {
    if (!isObject(value.env)) {
      problems.push("bench.env is not an object");
    } else {
      for (const name of Object.keys(value.env)) {
        if (!isText(value.env[name])) problems.push(`bench.env.${name} is missing or empty`);
        if (/(TOKEN|KEY|SECRET)/.test(name.toUpperCase())) {
          problems.push(`bench.env.${name} may not hold a name with TOKEN, KEY or SECRET`);
        }
      }
    }
  }
}

// One step of a fresh start's prepare, the same shape a job card's steps
// have: exactly one of click, type or press, with non-empty text.
function freshStepAt(entry: unknown, path: string, problems: string[]): void {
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
  if (key !== "click" && key !== "type" && key !== "press") {
    problems.push(`${path}.${key} is not one of click, type, press`);
    return;
  }
  if (!isText(entry[key])) problems.push(`${path}.${key} is missing or empty`);
}

// The optional fresh start of an app. start is a path on the app's own site,
// opened against the app's url, so it may also be a whole URL; it is not a
// folder path and is not resolved from app.json's folder. An empty prepare
// would never leave the welcome page, so it must hold at least one step.
function freshAt(value: unknown, problems: string[]): void {
  if (value === undefined) return;
  if (!isObject(value)) {
    problems.push("fresh is not an object");
    return;
  }
  for (const key of Object.keys(value)) {
    if (key !== "start" && key !== "ready" && key !== "prepare") {
      problems.push(`fresh.${key} is not a field of a fresh start`);
    }
  }
  if (!isText(value.start)) problems.push("fresh.start is missing or empty");
  if (!isObject(value.ready)) {
    problems.push("fresh.ready is missing or not an object");
  } else {
    for (const key of Object.keys(value.ready)) {
      if (key !== "text") problems.push(`fresh.ready.${key} is not a field of ready`);
    }
    if (!isText(value.ready.text)) problems.push("fresh.ready.text is missing or empty");
  }
  if (!Array.isArray(value.prepare)) {
    problems.push("fresh.prepare is missing or not a list");
  } else if (value.prepare.length === 0) {
    problems.push("fresh.prepare is empty");
  } else {
    value.prepare.forEach((entry, index) => {
      freshStepAt(entry, `fresh.prepare[${index}]`, problems);
    });
  }
}

export function parseApp(value: unknown, where: string, folder: string): App {
  if (!isObject(value)) {
    throw new Error(`${where}: an app is an object, not ${JSON.stringify(value)}`);
  }
  const problems: string[] = [];
  for (const key of Object.keys(value)) {
    if (!(FIELDS as readonly string[]).includes(key)) {
      problems.push(`${key} is not a field of an app`);
    }
  }
  if (typeof value.id !== "string" || !ID_RULE.test(value.id)) {
    problems.push("id is not an app id; an app id is lower-case words joined by single hyphens");
  }
  if (!isText(value.name)) problems.push("name is missing or empty");
  urlAt(value.url, problems);
  if (value.profile !== undefined && !isText(value.profile)) problems.push("profile is missing or empty");
  if (value.channel !== undefined && value.channel !== "chrome") {
    problems.push('channel must be "chrome"');
  }
  if (!Array.isArray(value.shortcuts)) {
    problems.push("shortcuts is missing or not a list");
  } else {
    value.shortcuts.forEach((entry, index) => {
      shortcutAt(entry, `shortcuts[${index}]`, problems);
    });
  }
  editAt(value.edit, problems);
  checksAt(value.checks, problems);
  if (value.oneTest !== undefined && !(isText(value.oneTest) && value.oneTest.includes("<file"))) {
    problems.push("oneTest must be a command with <file> in it, or <file and where from>");
  }
  if (
    value.guide !== undefined &&
    !(Array.isArray(value.guide) && value.guide.length > 0 && value.guide.every(isText))
  ) {
    problems.push("guide must be a list of sentences");
  }
  benchAt(value.bench, problems);
  freshAt(value.fresh, problems);
  if (problems.length > 0) {
    throw new Error(`${where}: ${problems.join("; ")}`);
  }
  const app = value as unknown as App;
  if (app.profile !== undefined) {
    app.profile = resolve(folder, app.profile);
  }
  if (app.bench !== undefined) {
    app.bench.folder = resolve(folder, app.bench.folder);
    app.bench.root = resolve(folder, app.bench.root);
  }
  return app;
}

export function loadApp(folder: string): App {
  const file = join(folder, "app.json");
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch (error) {
    throw new Error(`${file}: cannot be read (${(error as Error).message})`);
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    throw new Error(`${file}: is not JSON (${(error as Error).message})`);
  }
  return parseApp(value, file, folder);
}
