// verifyChain reads the whole night log as text and reports every break it can
// find. Honest limit: someone who recomputes the whole chain, or cuts lines
// from the end, is not caught by the chain alone. That is why the last hash is
// also committed to git during the night.
import { firstBadField, hashLine, isLogLine, type LogLine, lineText, ZERO_HASH } from "./line.ts";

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

interface ParsedLine {
  raw: string;
  n: number;
  prev: string;
  hash: string;
  line: LogLine;
}

interface Scan {
  lines: (ParsedLine | null)[];
  tornEnd: boolean;
}

interface WalkState {
  n: number;
  prev: string;
}

interface Step {
  problem: ChainProblem | null;
  advance: number;
}

function parse(raw: string): ParsedLine | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isLogLine(value)) return null;
  return { raw, n: value.n, prev: value.prev, hash: value.hash, line: value };
}

function scanLines(text: string): Scan {
  const raw = text.split("\n");
  if (raw[raw.length - 1] === "") raw.pop();
  return { lines: raw.map(parse), tornEnd: text !== "" && !text.endsWith("\n") };
}

function at(scan: Scan, k: number): ParsedLine | null {
  return scan.lines[k] ?? null;
}

function findFit(scan: Scan, from: number, n: number, prev: string): number {
  for (let j = from; j < scan.lines.length; j += 1) {
    const candidate = at(scan, j);
    if (candidate !== null && candidate.n === n && candidate.prev === prev) return j;
  }
  return -1;
}

function missingSentence(from: number, to: number): string {
  return from === to ? `Line ${from} is gone.` : `Lines ${from} to ${to} are gone.`;
}

const step = (problem: ChainProblem): Step => ({ problem, advance: 1 });

function tornStep(i: number): Step {
  return step({
    line: i + 1,
    what: "torn",
    sentence: `Line ${i + 1} is cut off: a power cut leaves the last line unfinished.`,
  });
}

function unreadableProblem(i: number): ChainProblem {
  return { line: i + 1, what: "unreadable", sentence: `Line ${i + 1} is not valid JSON.` };
}

function editedProblem(i: number, reason: string): ChainProblem {
  return { line: i + 1, what: "edited", sentence: `Line ${i + 1} was edited: ${reason}` };
}

// After a problem, trust the next line's own numbers again, so one edit is
// reported once and not for every later line.
function resync(scan: Scan, from: number, walk: WalkState): void {
  const after = at(scan, from);
  if (after !== null) {
    walk.n = after.n;
    walk.prev = after.prev;
  }
}

function skippedStep(problem: ChainProblem, scan: Scan, i: number, walk: WalkState): Step {
  resync(scan, i + 1, walk);
  return step(problem);
}

function continuedStep(problem: ChainProblem, p: ParsedLine, walk: WalkState): Step {
  walk.n = p.n + 1;
  walk.prev = p.hash;
  return step(problem);
}

function fits(p: ParsedLine, walk: WalkState): Step {
  walk.n += 1;
  walk.prev = p.hash;
  return { problem: null, advance: 1 };
}

// Two neighbouring lines swapped: the pair is skipped whole, so the second
// swapped line is not reported a second time.
function neighbourSwapStep(scan: Scan, i: number, p: ParsedLine, walk: WalkState): Step | null {
  const next = at(scan, i + 1);
  if (next === null) return null;
  if (next.n !== walk.n || next.prev !== walk.prev) return null;
  if (p.n !== next.n + 1 || p.prev !== next.hash) return null;
  walk.n = p.n + 1;
  walk.prev = p.hash;
  return {
    problem: { line: i + 1, what: "order", sentence: `Lines ${i + 1} and ${i + 2} are swapped.` },
    advance: 2,
  };
}

function rehashEditedStep(i: number, p: ParsedLine, walk: WalkState): Step {
  const atLine = i === 0 ? 1 : i;
  return continuedStep(
    {
      line: atLine,
      what: "edited",
      sentence: `Line ${atLine} was edited and rehashed: line ${i + 1} still points at the old hash.`,
    },
    p,
    walk,
  );
}

function gapStep(scan: Scan, i: number, p: ParsedLine, walk: WalkState): Step {
  const fit = findFit(scan, i + 1, walk.n, walk.prev);
  if (fit !== -1) {
    resync(scan, i + 1, walk);
    return step({
      line: i + 1,
      what: "order",
      sentence: `Lines ${i + 1} and ${fit + 1} are out of order: line ${i + 1} holds the line numbered ${p.n}.`,
    });
  }
  return continuedStep({ line: i + 1, what: "missing", sentence: missingSentence(walk.n, p.n - 1) }, p, walk);
}

function displacedStep(i: number, p: ParsedLine, walk: WalkState): Step {
  return continuedStep(
    {
      line: i + 1,
      what: "order",
      sentence: `Line ${i + 1} holds the line numbered ${p.n}: lines ${i + 1} and ${p.n} are out of order.`,
    },
    p,
    walk,
  );
}

// One position of the walk: classify the line, record at most one problem for
// it, and move the walk on.
function stepAt(scan: Scan, i: number, last: number, walk: WalkState): Step {
  const p = at(scan, i);
  if (i === last && (scan.tornEnd || p === null)) return tornStep(i);
  if (p === null) return skippedStep(unreadableProblem(i), scan, i, walk);
  const badField = firstBadField(p.line);
  if (badField !== "") {
    return skippedStep(editedProblem(i, `the field ${badField} has the wrong type.`), scan, i, walk);
  }
  if (p.hash !== hashLine(p.line)) {
    return skippedStep(editedProblem(i, "its hash no longer matches its own fields."), scan, i, walk);
  }
  if (p.raw !== lineText(p.line)) {
    return skippedStep(
      editedProblem(i, "the raw text is not the exact text we would write: added keys or other spacing."),
      scan,
      i,
      walk,
    );
  }
  if (p.n === walk.n && p.prev === walk.prev) return fits(p, walk);
  const swap = neighbourSwapStep(scan, i, p, walk);
  if (swap !== null) return swap;
  if (p.n === walk.n) return rehashEditedStep(i, p, walk);
  if (p.n > walk.n) return gapStep(scan, i, p, walk);
  return displacedStep(i, p, walk);
}

export function verifyChain(text: string): ChainResult {
  const scan = scanLines(text);
  const last = scan.lines.length - 1;
  const walk: WalkState = { n: 1, prev: ZERO_HASH };
  const problems: ChainProblem[] = [];
  let i = 0;
  while (i <= last) {
    const result = stepAt(scan, i, last, walk);
    if (result.problem !== null) problems.push(result.problem);
    i += result.advance;
  }
  return { ok: scan.lines.length > 0 && problems.length === 0, lines: scan.lines.length, problems };
}
