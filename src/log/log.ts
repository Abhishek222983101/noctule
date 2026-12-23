// The night log: one fsynced, hash-chained JSON line per event (DATA-MODEL §2).
// A writer holds <file>.lock; a live lock is refused, a stale one taken over.
import {
  closeSync,
  existsSync,
  fsyncSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname } from "node:path";
import { CREW } from "../canon.ts";
import { withoutHome } from "../homePath.ts";
import { acquireLock, releaseLock } from "../lock.ts";
import { DID, type Did, hashLine, isLogLine, type LogLine, lineText, type Who, ZERO_HASH } from "./line.ts";

// The line's own names stay exported from here for callers of openLog.
export { DID, type Did, hashLine, isLogLine, type LogLine, lineText, type Who, ZERO_HASH } from "./line.ts";

import { type ChainProblem, verifyChain } from "./verify.ts";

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

// A cut last line is what a power cut leaves: remove the whole line, keep the
// removed text in <file>.torn, and let the log resume after it. The removed
// text and a line break are appended and fsynced first; only then is the log
// shortened with ftruncate, so a power cut in between cannot lose the night.
// Lengths are counted on a Buffer: a newline byte never sits inside a UTF-8
// character, so a cut in the middle of one cannot shift the length.
function cutTorn(file: string): { text: string; bytes: number } {
  const raw = readFileSync(file);
  // The kept text ends at the newline before the last line: a last line that
  // ends with its own newline is still the line to cut.
  const endsWithNewline = raw.length > 0 && raw[raw.length - 1] === 0x0a;
  const cut = endsWithNewline ? raw.lastIndexOf("\n", raw.length - 2) : raw.lastIndexOf("\n");
  const keptLength = cut + 1;
  const tornPath = `${file}.torn`;
  const tornFd = openSync(tornPath, "a");
  try {
    writeFileSync(tornFd, Buffer.concat([raw.subarray(keptLength), Buffer.from("\n")]));
    fsyncSync(tornFd);
  } finally {
    closeSync(tornFd);
  }
  const logFd = openSync(file, "r+");
  try {
    ftruncateSync(logFd, keptLength);
    fsyncSync(logFd);
  } finally {
    closeSync(logFd);
  }
  const kept = keptLength === 0 ? "" : raw.subarray(0, keptLength).toString("utf8");
  return { text: kept, bytes: raw.length - keptLength };
}

interface LogState {
  file: string;
  lockPath: string;
  now: () => Date;
  lines: LogLine[];
  lastN: number;
  lastHash: string;
  fd: number | null;
  broken: string | null;
  closed: boolean;
  folderSynced: boolean;
}

const defaultNow = (): Date => new Date();

export function openLog(file: string, now: () => Date = defaultNow): NightLog {
  mkdirSync(dirname(file), { recursive: true });
  const lockPath = `${file}.lock`;
  acquireLock(lockPath);
  try {
    return makeLog(file, now, lockPath);
  } catch (error) {
    releaseLock(lockPath);
    throw error;
  }
}

function makeLog(file: string, now: () => Date, lockPath: string): NightLog {
  const state: LogState = {
    file,
    lockPath,
    now,
    lines: [],
    lastN: 0,
    lastHash: ZERO_HASH,
    fd: null,
    broken: null,
    closed: false,
    folderSynced: false,
  };
  const tornBytes = settleExisting(state);
  if (tornBytes !== null) {
    writeLine(state, "night", "night.resumed", resumeSentence(file, tornBytes), {});
  }
  return nightLog(state);
}

// Verifies an existing file before continuing: a broken chain throws, a torn
// last line is cut and its bytes reported.
function settleExisting(state: LogState): number | null {
  if (!existsSync(state.file)) return null;
  const text = readFileSync(state.file, "utf8");
  const result = verifyChain(text);
  const fatal = result.problems.find((problem) => problem.what !== "torn");
  if (fatal !== undefined) throw new Error(refuseMessage(state.file, fatal));
  const torn = result.problems.find((problem) => problem.what === "torn");
  if (torn === undefined) {
    adopt(state, text);
    return null;
  }
  const cut = cutTorn(state.file);
  adopt(state, cut.text);
  return cut.bytes;
}

function refuseMessage(file: string, fatal: ChainProblem): string {
  return `${file}: ${fatal.sentence} (line ${fatal.line}, ${fatal.what}); refusing to continue a log whose chain is broken`;
}

function resumeSentence(file: string, bytes: number): string {
  return `Night: a half-written line of ${bytes} bytes was removed and kept in ${basename(file)}.torn.`;
}

function adopt(state: LogState, text: string): void {
  state.lines = parseLines(text);
  const tail = state.lines.at(-1);
  if (tail !== undefined) {
    state.lastN = tail.n;
    state.lastHash = tail.hash;
  }
}

function nightLog(state: LogState): NightLog {
  return {
    say: (who, did, sentence, extra = {}): LogLine => {
      if (state.closed) throw new Error("the log is closed; open it again to write");
      return writeLine(state, who, did, sentence, extra);
    },
    read: (): LogLine[] => state.lines.map((line) => ({ ...line })),
    close: (): void => {
      if (state.closed) return;
      state.closed = true;
      closeHandle(state);
      releaseLock(state.lockPath);
    },
  };
}

function writeLine(state: LogState, who: Who, did: Did, sentence: string, extra: SayExtra): LogLine {
  refuseIfBroken(state);
  checkWho(who);
  checkDid(did);
  checkSentence(sentence);
  // An error can carry a path of this computer: it never gets into a line.
  const line = buildLine(state, who, did, withoutHome(sentence), extra);
  persist(state, `${lineText(line)}\n`);
  remember(state, line);
  return { ...line };
}

function refuseIfBroken(state: LogState): void {
  if (state.broken !== null) {
    throw new Error(`the log refuses further lines after a failed write: ${state.broken}`);
  }
}

function buildLine(state: LogState, who: Who, did: Did, sentence: string, extra: SayExtra): LogLine {
  const line: LogLine = {
    n: state.lastN + 1,
    t: state.now().toISOString(),
    who,
    did,
    say: sentence,
    prev: state.lastHash,
    hash: "",
  };
  if (extra.job !== undefined) line.job = extra.job;
  if (extra.ref !== undefined) line.ref = extra.ref;
  if (extra.ms !== undefined) line.ms = extra.ms;
  line.hash = hashLine(line);
  return line;
}

// One open handle for the log's whole life; writeFileSync writes all of the
// text, then the file is fsynced, and the folder once so a new file survives.
function persist(state: LogState, text: string): void {
  try {
    if (state.fd === null) state.fd = openSync(state.file, "a");
    writeFileSync(state.fd, text);
    fsyncSync(state.fd);
    fsyncFolderOnce(state);
  } catch (error) {
    state.broken = error instanceof Error ? error.message : String(error);
    throw new Error(`writing ${state.file} failed: ${state.broken}`);
  }
}

function fsyncFolderOnce(state: LogState): void {
  if (state.folderSynced) return;
  state.folderSynced = true;
  fsyncFolder(dirname(state.file));
}

function fsyncFolder(folder: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(folder, "r");
    fsyncSync(fd);
  } catch {
    // Some systems refuse to fsync a folder; the file itself is already safe.
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function remember(state: LogState, line: LogLine): void {
  state.lines.push(line);
  state.lastN = line.n;
  state.lastHash = line.hash;
}

function closeHandle(state: LogState): void {
  if (state.fd === null) return;
  const fd = state.fd;
  state.fd = null;
  try {
    closeSync(fd);
  } catch {
    // Already closed by the system; nothing left to do.
  }
}
