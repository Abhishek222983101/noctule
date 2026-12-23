// An app the night runs jobs against: one app.json in the app's folder,
// checked when it is read, all problems at once, like a job card. A relative
// profile path is read from that folder.

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export type AppShortcut = { key: string; does: string };

export type App = {
  id: string;
  name: string;
  url: string;
  profile?: string;
  channel?: "chrome";
  shortcuts: AppShortcut[];
  edit: string[];
  checks: string[][];
};

const FIELDS = ["id", "name", "url", "profile", "channel", "shortcuts", "edit", "checks"] as const;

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
  if (problems.length > 0) {
    throw new Error(`${where}: ${problems.join("; ")}`);
  }
  const app = value as unknown as App;
  if (app.profile !== undefined) {
    app.profile = resolve(folder, app.profile);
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
