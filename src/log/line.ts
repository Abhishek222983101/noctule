// One night-log line: its shape, its exact text on disk and its hash
// (DATA-MODEL §2). Everything that names a single line lives here, so log.ts
// and verify.ts never import each other.
import { createHash } from "node:crypto";
import type { CrewId } from "../canon.ts";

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
  "step.failed",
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

export const ZERO_HASH = "0".repeat(64);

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

// The canon fixes field types: ids are strings, times are numbers. A known
// optional field with the wrong type is an edit, not an unknown field.
export function firstBadField(line: LogLine): string {
  if (line.job !== undefined && typeof line.job !== "string") return "job";
  if (line.ref !== undefined && typeof line.ref !== "string") return "ref";
  if (line.ms !== undefined && typeof line.ms !== "number") return "ms";
  return "";
}

export function fieldTypesOk(line: LogLine): boolean {
  return firstBadField(line) === "";
}

// The line without hash, keys in the fixed order of DATA-MODEL §2, absent keys
// left out.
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

// The exact text we write for a line, hash included: one JSON object, one key
// order, no other spacing.
export function lineText(line: LogLine): string {
  return JSON.stringify({ ...ordered(line), hash: line.hash });
}

export function hashLine(line: LogLine): string {
  return createHash("sha256")
    .update(JSON.stringify(ordered(line)))
    .digest("hex");
}
