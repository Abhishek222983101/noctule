// Finding and stopping an orphaned Tirion process group after our own sudden
// death. The pid file was written by launch.ts: { pid, start, session }, where
// start is field 22 of /proc/<pid>/stat, so a recycled pid is never mistaken
// for the process it was taken for.

import { readdirSync, readFileSync, unlinkSync } from "node:fs";
import { isAlive } from "../process.ts";

export type Orphan = { pid: number; start: string; session: string };

// The three fields of /proc/<pid>/stat that matter here. The command name in
// parentheses may hold spaces and brackets, so everything up to the last ")"
// is skipped; state, ppid and pgrp follow from field 3 on.
export function parseStat(stat: string): { state: string; ppid: number; pgrp: number } | null {
  const close = stat.lastIndexOf(")");
  if (close === -1) return null;
  const fields = stat
    .slice(close + 1)
    .trim()
    .split(" ")
    .filter((field) => field !== "");
  const state = fields[0];
  const ppid = Number(fields[1]);
  const pgrp = Number(fields[2]);
  if (state === undefined || !Number.isInteger(ppid) || !Number.isInteger(pgrp)) return null;
  return { state, ppid, pgrp };
}

function statOf(pid: number): { state: string; ppid: number; pgrp: number } | null {
  try {
    return parseStat(readFileSync(`/proc/${pid}/stat`, "utf8"));
  } catch {
    return null;
  }
}

function readRecord(pidFile: string): Orphan | null {
  try {
    const record = JSON.parse(readFileSync(pidFile, "utf8")) as Partial<Orphan>;
    const { pid, start, session } = record;
    // Pid 1 or less is refused: a signal to the group of 1 would reach every
    // process of the user.
    if (!Number.isInteger(pid) || (pid ?? 0) < 2) return null;
    if (typeof start !== "string" || start === "") return null;
    if (typeof session !== "string" || session === "") return null;
    return { pid: pid as number, start, session };
  } catch {
    return null;
  }
}

// A leader that is a zombie is not alive: it only waits for its parent to reap
// it, and it can no longer hold a command.
function leaderAlive(pid: number, start: string): boolean {
  if (!isAlive(pid, start)) return false;
  return statOf(pid)?.state !== "Z";
}

// One argument of /proc/<pid>/cmdline, the argument list separated by nulls.
function cmdlineHas(pid: number, argument: string): boolean {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").includes(argument);
  } catch {
    return false;
  }
}

// Proof that a group is ours when its leader is gone: a living member of it
// carries the session id as an argument. Zombies and strangers do not count.
function groupMemberWithArg(pgrp: number, argument: string): number | null {
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    const stat = statOf(pid);
    if (stat === null || stat.state === "Z" || stat.pgrp !== pgrp) continue;
    if (cmdlineHas(pid, argument)) return pid;
  }
  return null;
}

// A process still waited for by a live run is one of our descendants, not an
// orphan. Walking the parent chain up to init shows whose it is.
function isOurDescendant(pid: number): boolean {
  let current = pid;
  for (let depth = 0; depth < 128; depth += 1) {
    const stat = statOf(current);
    if (stat === null) return false;
    if (stat.ppid === process.pid) return true;
    if (stat.ppid <= 1) return false;
    current = stat.ppid;
  }
  return false;
}

// An orphan only when the record is one of ours: the leader still alive under
// its recorded start time and not one of our own children being waited for, or,
// with the leader gone, a living group member that carries the session id as an
// argument. Anything else nobody signals.
export function findOrphan(pidFile: string): Orphan | null {
  const record = readRecord(pidFile);
  if (record === null) return null;
  if (record.pid === process.pid) return null;
  if (leaderAlive(record.pid, record.start)) {
    return isOurDescendant(record.pid) ? null : record;
  }
  // The leader is gone; the command and its shells may live on in the group.
  return groupMemberWithArg(record.pid, record.session) === null ? null : record;
}

function forget(pidFile: string | undefined): void {
  if (pidFile === undefined) return;
  try {
    unlinkSync(pidFile);
  } catch {
    // Already gone is fine; the next start would find no orphan either way.
  }
}

// A group is empty when no live process in /proc still belongs to it; zombies
// count as gone, their exit only waits for a parent to reap it.
function groupAlive(pgrp: number): boolean {
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    const stat = statOf(Number(entry));
    if (stat !== null && stat.state !== "Z" && stat.pgrp === pgrp) return true;
  }
  return false;
}

async function waitGroupGone(pgrp: number, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!groupAlive(pgrp)) {
      // The group must stay empty across a settle gap: a command still being
      // forked by the launcher would be missed by a single scan.
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (!groupAlive(pgrp)) return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return !groupAlive(pgrp);
}

// The group can end by itself between the check and the signal; ESRCH is that
// success, not an error.
function signalGroup(pgrp: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pgrp, signal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}

// SIGTERM to the whole group, a 5 s wait, then SIGKILL, then proof that nobody
// is left. It only signals a group proved ours: the leader alive under its
// start time, or a living member that carries the session id as an argument.
export async function stopOrphan(orphan: Orphan, pidFile?: string): Promise<void> {
  // A group of 1 would be every process of the user, and 0 is nobody: refuse.
  if (orphan.pid < 2) {
    forget(pidFile);
    return;
  }
  const ours =
    leaderAlive(orphan.pid, orphan.start) || groupMemberWithArg(orphan.pid, orphan.session) !== null;
  if (!ours) {
    forget(pidFile);
    return;
  }
  if (orphan.pid === process.pid) {
    throw new Error(`refusing to signal our own process group ${orphan.pid}`);
  }
  const self = statOf(process.pid);
  if (self !== null && self.pgrp === orphan.pid) {
    throw new Error(`refusing to signal our own process group ${orphan.pid}`);
  }
  signalGroup(orphan.pid, "SIGTERM");
  if (!(await waitGroupGone(orphan.pid, 5000))) {
    signalGroup(orphan.pid, "SIGKILL");
    if (!(await waitGroupGone(orphan.pid, 2000))) {
      throw new Error(`process group ${orphan.pid} still has live processes after SIGKILL`);
    }
  }
  forget(pidFile);
}
