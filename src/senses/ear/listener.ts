// The Ear's shared half: what any listener does, whatever drives it.
// docs/02-architecture/MODULES.md section 9.6. The drivers (tree, and later
// the Orca box) sit behind the OpenListener interface; nothing here knows
// how speech or the accessibility tree is produced.

import { appendFile, readFile } from "node:fs/promises";
import type { Page } from "playwright";
import type { Finished, MouseStep } from "../../jobs/card.ts";

// What one key or one typing said, in order. Every Heard is appended to the
// record file as one JSON line before press or type returns. outside is set
// when the page itself has no focus after the key: the box asks the page
// with document.hasFocus(), and the tree driver says it when a Tab lands on
// nothing, past the page's last stop.
export type Heard = {
  i: number;
  key: string;
  said: string;
  ms: number;
  driver: "orca" | "tree";
  outside?: boolean;
};

// Reads the page and answers whether the job is finished. The real one lives
// in src/jobs/finished.ts; tests give a small one of their own.
export type FinishedCheck = (page: Page) => Promise<{ ok: boolean; found: string }>;

export type Listener = {
  readonly driver: Heard["driver"];
  press(key: string): Promise<Heard>;
  type(text: string): Promise<Heard>;
  // Is focus back on the first stop of the page?
  atStart(): Promise<boolean>;
  // Reloads first when the rule says so, then reads.
  finished(rule: Finished): Promise<{ ok: boolean; found: string }>;
  close(): Promise<void>;
};

export type OpenOptions = {
  url: string;
  ready: string;
  prepare: MouseStep[];
  profile?: string;
  record: string;
};

export type OpenListener = (options: OpenOptions) => Promise<Listener>;

const FIXED_KEYS = [
  "Tab",
  "Shift+Tab",
  "Enter",
  "Space",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Control+a",
  "Backspace",
  "Delete",
] as const;

// The keys the Ear may ever press: the fixed names and single letters and
// digits. Anything else is refused before it can reach the screen reader.
export const ALLOWED_KEYS: readonly string[] = [
  ...FIXED_KEYS,
  ..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
  ..."0123456789",
];

// Throws for anything outside ALLOWED_KEYS; returns the key unchanged.
export function checkKey(key: string): string {
  if (!(ALLOWED_KEYS as readonly string[]).includes(key)) {
    throw new Error(`"${key}" is not a key the Ear may press`);
  }
  return key;
}

// Appends one JSON line to the record file and returns the Heard with its
// place in that file. Counting the lines keeps i true even when a later run
// appends to the same record file.
export async function appendHeard(record: string, heard: Omit<Heard, "i">): Promise<Heard> {
  const lines = await readFile(record, "utf8")
    .then((text) => text.split("\n").filter((line) => line.trim() !== "").length)
    .catch(() => 0);
  const numbered: Heard = { ...heard, i: lines };
  await appendFile(record, `${JSON.stringify(numbered)}\n`);
  return numbered;
}
