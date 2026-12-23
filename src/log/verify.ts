// verifyChain reads the whole night log as text and reports every break it can
// find. Honest limit: someone who recomputes the whole chain, or cuts lines
// from the end, is not caught by the chain alone. That is why the last hash is
// also committed to git during the night.
import { hashLine, type LogLine, ZERO_HASH } from "./log.ts";

export type ProblemKind = "edited" | "missing" | "order" | "unreadable" | "torn";

export interface ChainProblem {
  line: number;
  what: ProblemKind;
  sentence: string;
}

export interface ChainResult {
  ok: boolean;
  lines: number;
  problems: ChainProblem[];
}

export function isLogLine(value: unknown): value is LogLine {
  if (typeof value !== "object" || value === null) return false;
  const line = value as Record<string, unknown>;
  return (
    typeof line.n === "number" &&
    Number.isInteger(line.n) &&
    typeof line.t === "string" &&
    typeof line.who === "string" &&
    typeof line.did === "string" &&
    typeof line.say === "string" &&
    typeof line.prev === "string" &&
    typeof line.hash === "string"
  );
}

interface ParsedLine {
  n: number;
  prev: string;
  hash: string;
  line: LogLine;
}

function parse(raw: string): ParsedLine | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isLogLine(value)) return null;
  return { n: value.n, prev: value.prev, hash: value.hash, line: value };
}

function findFit(parsed: (ParsedLine | null)[], from: number, n: number, prev: string): number {
  for (let j = from; j < parsed.length; j += 1) {
    const candidate = parsed[j];
    if (candidate !== null && candidate !== undefined && candidate.n === n && candidate.prev === prev) {
      return j;
    }
  }
  return -1;
}

function missingSentence(from: number, to: number): string {
  return from === to ? `Line ${from} is gone.` : `Lines ${from} to ${to} are gone.`;
}

export function verifyChain(text: string): ChainResult {
  const problems: ChainProblem[] = [];
  const raw = text.split("\n");
  if (raw[raw.length - 1] === "") raw.pop();
  const tornEnd = text !== "" && !text.endsWith("\n");
  const parsed: (ParsedLine | null)[] = raw.map(parse);
  const at = (k: number): ParsedLine | null => parsed[k] ?? null;
  const last = raw.length - 1;
  let expectedN = 1;
  let expectedPrev = ZERO_HASH;
  // After a problem, trust the next line's own numbers again, so one edit is
  // reported once and not for every later line.
  const skip = (from: number): void => {
    const after = at(from);
    if (after !== null) {
      expectedN = after.n;
      expectedPrev = after.prev;
    }
  };
  let i = 0;
  while (i <= last) {
    const p = at(i);
    if (i === last && (tornEnd || p === null)) {
      problems.push({
        line: i + 1,
        what: "torn",
        sentence: `Line ${i + 1} is cut off: a power cut leaves the last line unfinished.`,
      });
      i += 1;
      continue;
    }
    if (p === null) {
      problems.push({ line: i + 1, what: "unreadable", sentence: `Line ${i + 1} is not valid JSON.` });
      skip(i + 1);
      i += 1;
      continue;
    }
    if (p.hash !== hashLine(p.line)) {
      problems.push({
        line: i + 1,
        what: "edited",
        sentence: `Line ${i + 1} was edited: its hash no longer matches its own fields.`,
      });
      skip(i + 1);
      i += 1;
      continue;
    }
    const nOk = p.n === expectedN;
    const prevOk = p.prev === expectedPrev;
    if (nOk && prevOk) {
      expectedN += 1;
      expectedPrev = p.hash;
      i += 1;
      continue;
    }
    const next = at(i + 1);
    if (
      next !== null &&
      next.n === expectedN &&
      next.prev === expectedPrev &&
      p.n === next.n + 1 &&
      p.prev === next.hash
    ) {
      problems.push({ line: i + 1, what: "order", sentence: `Lines ${i + 1} and ${i + 2} are swapped.` });
      expectedN = p.n + 1;
      expectedPrev = p.hash;
      i += 2;
      continue;
    }
    if (nOk && !prevOk) {
      const atLine = i === 0 ? 1 : i;
      problems.push({
        line: atLine,
        what: "edited",
        sentence: `Line ${atLine} was edited and rehashed: line ${i + 1} still points at the old hash.`,
      });
      expectedN = p.n + 1;
      expectedPrev = p.hash;
      i += 1;
      continue;
    }
    if (!nOk && p.n > expectedN) {
      const fit = findFit(parsed, i + 1, expectedN, expectedPrev);
      if (fit !== -1) {
        problems.push({
          line: i + 1,
          what: "order",
          sentence: `Lines ${i + 1} and ${fit + 1} are out of order: line ${i + 1} holds the line numbered ${p.n}.`,
        });
        skip(i + 1);
        i += 1;
        continue;
      }
      problems.push({ line: i + 1, what: "missing", sentence: missingSentence(expectedN, p.n - 1) });
      expectedN = p.n + 1;
      expectedPrev = p.hash;
      i += 1;
      continue;
    }
    problems.push({
      line: i + 1,
      what: "order",
      sentence: `Line ${i + 1} holds the line numbered ${p.n}: lines ${i + 1} and ${p.n} are out of order.`,
    });
    expectedN = p.n + 1;
    expectedPrev = p.hash;
    i += 1;
  }
  return { ok: raw.length > 0 && problems.length === 0, lines: raw.length, problems };
}
