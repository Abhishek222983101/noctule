// The night log: one fsynced, hash-chained JSON line per event (DATA-MODEL §2).
// A writer holds <file>.lock; a live lock is refused, a stale one taken over.
import { createHash } from "node:crypto";
import {
  appendFileSync,
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { basename, dirname } from "node:path";
import { CREW, type CrewId } from "../canon.ts";
import { isLogLine, verifyChain } from "./verify.ts";

// Every did from the table in DATA-MODEL §2, in the order of the table.
export const DID = [
  "night.started",
  "night.resumed",
  "night.ended",
  "watch.started",
  "job.started",
  "job.done",
  "step.started",
  "step.done",
  "step.reused",
  "handoff",
  "check.passed",
  "check.failed",
  "check.unclear",
  "gate.passed",
  "gate.refused",
  "fix.sent_back",
  "pr.opened",
  "pr.merged",
  "wait.started",
  "wait.done",
] as const;
export type Did = (typeof DID)[number];
export type Who = CrewId | "night";

export interface LogLine {
  n: number;
  t: string;
  job?: string;
  who: Who;
  did: Did;
  say: string;
  ref?: string;
  ms?: number;
  prev: string;
  hash: string;
}

export interface SayExtra {
  job?: string;
  ref?: string;
  ms?: number;
}

export interface NightLog {
  say(who: Who, did: Did, sentence: string, extra?: SayExtra): LogLine;
  read(): LogLine[];
  close(): void;
}

export const ZERO_HASH = "0".repeat(64);

function ordered(line: LogLine): Record<string, unknown> {
  const out: Record<string, unknown> = { n: line.n, t: line.t };
  if (line.job !== undefined) out.job = line.job;
  out.who = line.who;
  out.did = line.did;
  out.say = line.say;
  if (line.ref !== undefined) out.ref = line.ref;
  if (line.ms !== undefined) out.ms = line.ms;
  out.prev = line.prev;
  return out;
}

export function hashLine(line: LogLine): string {
  return createHash("sha256")
    .update(JSON.stringify(ordered(line)))
    .digest("hex");
}

function checkWho(who: Who): void {
  if (who === "night") return;
  if (!CREW.some((member) => member.id === who)) {
    throw new Error(`"${String(who)}" is not a crew id or "night"`);
  }
}

function checkDid(did: Did): void {
  if (!DID.includes(did)) throw new Error(`"${did}" is not a did from DATA-MODEL §2`);
}

function checkSentence(sentence: string): void {
  if (sentence.trim() === "")
    throw new Error("the sentence is empty; the log is judged on readable sentences");
  if (sentence.includes("\n")) throw new Error("the sentence contains a line break; a log line is one line");
  const words = sentence.split(/\s+/).filter((word) => word !== "");
  if (words.length > 25) throw new Error(`the sentence has ${words.length} words; the limit is 25`);
}

interface LockHolder {
  pid: number;
  start: string | null;
}

// Field 22 of /proc/<pid>/stat, the process start time in clock ticks. The
// fields after the command name in parentheses start at field 3.
function processStartTicks(pid: number): string | null {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = stat
      .slice(stat.lastIndexOf(")") + 1)
      .trim()
      .split(" ");
    const start = fields[19];
    return start === undefined ? null : start;
  } catch {
    return null;
  }
}

function readHolder(lockPath: string): LockHolder | null {
  try {
    const value: unknown = JSON.parse(readFileSync(lockPath, "utf8"));
    if (typeof value !== "object" || value === null) return null;
    const { pid, start } = value as { pid?: unknown; start?: unknown };
    if (typeof pid !== "number") return null;
    return { pid, start: typeof start === "string" ? start : null };
  } catch {
    return null;
  }
}

function lockIsLive(lockPath: string): boolean {
  const holder = readHolder(lockPath);
  if (holder === null) return false; // unreadable lock content: stale
  try {
    process.kill(holder.pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH"; // gone: stale
  }
  const recorded = holder.start;
  const current = processStartTicks(holder.pid);
  if (recorded !== null && current !== null && recorded !== current) return false; // pid reused: stale
  return true;
}

function lockPid(lockPath: string): string {
  const holder = readHolder(lockPath);
  return holder === null ? "unknown" : String(holder.pid);
}

function acquireLock(lockPath: string): void {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    let fd: number;
    try {
      fd = openSync(lockPath, "wx");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (!lockIsLive(lockPath)) {
        unlinkSync(lockPath);
        continue;
      }
      throw new Error(
        `another writer holds ${lockPath} (pid ${lockPid(lockPath)}); a live lock is never taken over`,
      );
    }
    const holder: LockHolder = { pid: process.pid, start: processStartTicks(process.pid) };
    writeSync(fd, JSON.stringify(holder));
    closeSync(fd);
    return;
  }
  throw new Error(`could not take ${lockPath} after ten attempts`);
}

function releaseLock(lockPath: string): void {
  try {
    unlinkSync(lockPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

function parseLines(text: string): LogLine[] {
  if (text === "") return [];
  return text
    .split("\n")
    .filter((raw) => raw !== "")
    .map((raw) => {
      const value: unknown = JSON.parse(raw);
      if (!isLogLine(value)) throw new Error("a verified log line is not shaped like a log line");
      return value;
    });
}

// A cut last line is what a power cut leaves: remove it, keep the removed text
// in <file>.torn, and let the log resume after it.
function cutTorn(file: string): { text: string; bytes: number } {
  const text = readFileSync(file, "utf8");
  const cut = text.lastIndexOf("\n");
  const kept = cut === -1 ? "" : text.slice(0, cut + 1);
  const removed = text.slice(kept.length);
  writeFileSync(file, kept);
  appendFileSync(`${file}.torn`, removed);
  return { text: kept, bytes: Buffer.byteLength(removed, "utf8") };
}

export function openLog(file: string, now: () => Date = (): Date => new Date()): NightLog {
  mkdirSync(dirname(file), { recursive: true });
  const lockPath = `${file}.lock`;
  acquireLock(lockPath);
  let lines: LogLine[] = [];
  let lastN = 0;
  let lastHash = ZERO_HASH;
  let broken: string | null = null;
  let closed = false;

  const writeLine = (who: Who, did: Did, sentence: string, extra: SayExtra): LogLine => {
    if (broken !== null) {
      throw new Error(`the log refuses further lines after a failed write: ${broken}`);
    }
    checkWho(who);
    checkDid(did);
    checkSentence(sentence);
    const line: LogLine = {
      n: lastN + 1,
      t: now().toISOString(),
      who,
      did,
      say: sentence,
      prev: lastHash,
      hash: "",
    };
    if (extra.job !== undefined) line.job = extra.job;
    if (extra.ref !== undefined) line.ref = extra.ref;
    if (extra.ms !== undefined) line.ms = extra.ms;
    line.hash = hashLine(line);
    const text = `${JSON.stringify({ ...ordered(line), hash: line.hash })}\n`;
    let fd: number | undefined;
    try {
      fd = openSync(file, "a");
      writeSync(fd, text);
      fsyncSync(fd);
    } catch (error) {
      broken = error instanceof Error ? error.message : String(error);
      throw new Error(`writing ${file} failed: ${broken}`);
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
    lines.push(line);
    lastN = line.n;
    lastHash = line.hash;
    return { ...line };
  };

  try {
    if (existsSync(file)) {
      const text = readFileSync(file, "utf8");
      const result = verifyChain(text);
      const fatal = result.problems.find((problem) => problem.what !== "torn");
      if (fatal !== undefined) {
        throw new Error(
          `${file}: ${fatal.sentence} (line ${fatal.line}, ${fatal.what}); refusing to continue a log whose chain is broken`,
        );
      }
      const torn = result.problems.find((problem) => problem.what === "torn");
      let kept = text;
      let removedBytes = 0;
      if (torn !== undefined) {
        const cut = cutTorn(file);
        kept = cut.text;
        removedBytes = cut.bytes;
      }
      lines = parseLines(kept);
      const tail = lines.at(-1);
      if (tail !== undefined) {
        lastN = tail.n;
        lastHash = tail.hash;
      }
      if (torn !== undefined) {
        writeLine(
          "night",
          "night.resumed",
          `Night: a half-written line of ${removedBytes} bytes was removed and kept in ${basename(file)}.torn.`,
          {},
        );
      }
    }
  } catch (error) {
    releaseLock(lockPath);
    throw error;
  }

  return {
    say: (who, did, sentence, extra = {}): LogLine => {
      if (closed) throw new Error("the log is closed; open it again to write");
      return writeLine(who, did, sentence, extra);
    },
    read: (): LogLine[] => lines.map((line) => ({ ...line })),
    close: (): void => {
      if (closed) return;
      closed = true;
      releaseLock(lockPath);
    },
  };
}
