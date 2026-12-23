// The command the supervisor runs. Arguments: <pid file> <session> -- <command> <args...>.
// It records the identity of its own process (the group's leader, because the
// supervisor starts it as one) before the command spawns, so a killed night
// driver can find the orphan group later. No shell is involved.

import { spawn } from "node:child_process";
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, writeSync } from "node:fs";
import { constants } from "node:os";
import { dirname } from "node:path";
import { startTicks } from "../process.ts";

export type PidFileRecord = { pid: number; start: string; session: string };

// Written to a temporary file first, fsynced, then renamed: a crash mid-write
// must not leave a half record behind.
function writePidFile(path: string, record: PidFileRecord): void {
  const temporary = `${path}.tmp`;
  const fd = openSync(temporary, "w");
  try {
    writeSync(fd, `${JSON.stringify(record)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temporary, path);
}

// The launcher's only output channel is its stderr.
function say(message: string): void {
  process.stderr.write(`${message}\n`);
}

// A command's death by signal comes back as 128 plus its signal number. Node
// reports only signal names it knows, so the table always has the number.
function exitCode(code: number | null, signal: NodeJS.Signals | null): number {
  if (signal !== null) return 128 + constants.signals[signal];
  return code ?? 1;
}

// Returns the exit code instead of exiting, so tests can call it directly.
export async function run(args: string[]): Promise<number> {
  const [pidFile, session, marker, ...command] = args;
  const file = command[0];
  if (
    pidFile === undefined ||
    session === undefined ||
    session === "" ||
    marker !== "--" ||
    file === undefined
  ) {
    say("usage: launch.ts <pid file> <session> -- <command> <args...>");
    return 2;
  }
  const start = startTicks(process.pid);
  if (start === null) {
    say(`no start ticks for pid ${process.pid}`);
    return 2;
  }
  mkdirSync(dirname(pidFile), { recursive: true });
  writePidFile(pidFile, { pid: process.pid, start, session });
  return new Promise<number>((resolve) => {
    const child = spawn(file, command.slice(1), { stdio: "inherit", detached: false });
    child.on("exit", (code, signal) => resolve(exitCode(code, signal)));
    child.on("error", (error: Error) => {
      say(`could not start the command: ${error.message}`);
      resolve(1);
    });
  });
}

// Only when node runs this file directly, not when a test imports it.
if (process.argv[1]?.endsWith("launch.ts")) {
  process.exit(await run(process.argv.slice(2)));
}
