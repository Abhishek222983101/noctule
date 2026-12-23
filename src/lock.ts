// The file lock the night log and the bench share: one fs-safe lock file per
// holder, a live lock refused, a stale one taken over. The lock content is a
// process id plus its start ticks, so a recycled pid never counts as alive.
import { randomUUID } from "node:crypto";
import { linkSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { isAlive, startTicks } from "./process.ts";

interface LockHolder {
  pid: number;
  start: string | null;
}

function uniqueName(lockPath: string, suffix: string): string {
  return `${lockPath}.${process.pid}.${randomUUID().slice(0, 8)}.${suffix}`;
}

// Takes the lock or throws while a live holder stays alive; a lock whose holder
// is gone is taken over.
export function acquireLock(lockPath: string): void {
  const tempPath = uniqueName(lockPath, "tmp");
  try {
    takeLock(lockPath, tempPath);
  } finally {
    rmSync(tempPath, { force: true });
  }
}

function takeLock(lockPath: string, tempPath: string): void {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    writeFileSync(tempPath, holderText());
    try {
      linkSync(tempPath, lockPath);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (lockIsLive(lockPath)) {
        throw new Error(
          `another writer holds ${lockPath} (pid ${lockPid(lockPath)}); a live lock is never taken over`,
        );
      }
      stealStaleLock(lockPath);
    }
  }
  throw new Error(`could not take ${lockPath} after fifty attempts`);
}

// A stale lock is renamed to a unique name and only deleted when it is still
// the stale one; otherwise it is linked back and the next attempt decides.
function stealStaleLock(lockPath: string): void {
  const seen = readHolder(lockPath);
  const aside = uniqueName(lockPath, "stale");
  try {
    renameSync(lockPath, aside);
  } catch {
    return; // another process moved it first; the next attempt decides
  }
  if (sameHolder(readHolder(aside), seen)) {
    unlinkSync(aside);
    return;
  }
  try {
    linkSync(aside, lockPath);
  } catch {
    // The lock name has a new owner already; nothing to put back.
  }
  rmSync(aside, { force: true });
}

function sameHolder(a: LockHolder | null, b: LockHolder | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// The lock content is written to a private temp file first and then linked
// into place: the link fails with EEXIST when another process was faster, so
// no reader ever sees a half-written lock.
function holderText(): string {
  return JSON.stringify({ pid: process.pid, start: startTicks(process.pid) });
}

function readHolder(lockPath: string): LockHolder | null {
  try {
    const value: unknown = JSON.parse(readFileSync(lockPath, "utf8"));
    if (typeof value !== "object" || value === null) return null;
    const { pid, start } = value as { pid?: unknown; start?: unknown };
    if (typeof pid !== "number") return null;
    return { pid, start: typeof start === "string" ? start : null };
  } catch {
    return null; // empty or unreadable: nobody has finished writing it
  }
}

export function lockIsLive(lockPath: string): boolean {
  const holder = readHolder(lockPath);
  if (holder === null) return false; // unreadable or empty: stale
  return isAlive(holder.pid, holder.start);
}

function lockPid(lockPath: string): string {
  const holder = readHolder(lockPath);
  return holder === null ? "unknown" : String(holder.pid);
}

// Removes the lock; a lock already gone is not an error.
export function releaseLock(lockPath: string): void {
  try {
    unlinkSync(lockPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
