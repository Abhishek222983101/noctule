// The seal of a night's log, tested in the browser the way src/log/line.ts makes it: a fingerprint is worked out over the line
// without its own fingerprint, and the line before it is part of that.
import type { LogLine } from "../../../src/log/line.ts";

export type Entry = { raw: string; line: LogLine };

export const read = (text: string): Entry[] =>
  text
    .split("\n")
    .filter((raw) => raw !== "")
    .map((raw) => ({ raw, line: JSON.parse(raw) as LogLine }));

const sha = async (text: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** The first line that does not fit, or -1. */
export const firstBroken = async (entries: Entry[]): Promise<number> => {
  let before = "0".repeat(64);
  for (const [at, { raw, line }] of entries.entries()) {
    const own = await sha(raw.replace(/,"hash":"[0-9a-f]{64}"\}$/, "}"));
    if (line.prev !== before || own !== line.hash || line.n !== at + 1) return at;
    before = line.hash;
  }
  return -1;
};
