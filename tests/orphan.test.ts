import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run as launch } from "../src/hands/launch.ts";
import { findOrphan, parseStat, stopOrphan } from "../src/hands/orphan.ts";
import { startTicks } from "../src/process.ts";

const LAUNCH = fileURLToPath(new URL("../src/hands/launch.ts", import.meta.url));
const HOLD = fileURLToPath(new URL("./fixtures/hold.js", import.meta.url));
const SESSION = "test-session";

let dir = "";
const children: ChildProcess[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "noctule-orphan-"));
});

function gone(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.on("exit", () => resolve());
    child.on("error", () => resolve());
  });
}

function waitFor(path: string): Promise<void> {
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      if (existsSync(path)) {
        clearInterval(timer);
        resolve();
      }
    }, 10);
  });
}

function killLeader(child: ChildProcess): void {
  const pid = child.pid;
  if (pid === undefined) return;
  process.kill(pid, "SIGKILL");
}

// The kernel needs a moment to turn the killed child into a zombie, and node
// may reap it before the poll looks: either way the leader is no longer a
// live one, so both states end the wait.
async function waitForZombie(child: ChildProcess): Promise<void> {
  const pid = child.pid;
  if (pid === undefined) return;
  const end = Date.now() + 5000;
  while (Date.now() < end) {
    try {
      if (parseStat(readFileSync(`/proc/${pid}/stat`, "utf8"))?.state === "Z") return;
    } catch {
      return; // Reaped already: the leader is gone.
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("the killed launcher never became a zombie");
}

function killGroup(child: ChildProcess): void {
  const pid = child.pid;
  if (pid === undefined) return;
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // Already gone is fine.
  }
}

afterEach(async () => {
  for (const child of children.splice(0)) {
    killGroup(child);
    child.kill("SIGKILL");
    await gone(child);
  }
  rmSync(dir, { recursive: true, force: true });
});

// A launcher of our own, in its own group so its pid is the group's pid, like
// the supervisor runs it. It is still our child, so findOrphan refuses it.
function startLauncher(command: string[]): ChildProcess {
  const child = spawn(
    process.execPath,
    [LAUNCH, join(dir, "pid.json"), SESSION, "--", process.execPath, HOLD, ...command],
    { stdio: "ignore", detached: true },
  );
  children.push(child);
  return child;
}

function recordOf(pidFile: string): { pid: number; start: string; session: string } {
  return JSON.parse(readFileSync(pidFile, "utf8"));
}

// No live process in /proc may still belong to the group; zombies are gone.
function groupEmpty(pgrp: number): boolean {
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const stat = parseStat(readFileSync(`/proc/${entry}/stat`, "utf8"));
      if (stat !== null && stat.state !== "Z" && stat.pgrp === pgrp) return false;
    } catch {
      // Gone mid-scan is fine.
    }
  }
  return true;
}

describe("launch.ts", () => {
  it("writes the pid file before the command does anything", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["touch", marker, "30"]);
    await waitFor(marker);
    const pidFile = join(dir, "pid.json");
    const record = recordOf(pidFile);
    expect(record.pid).toBe(child.pid);
    expect(record.start).toBe(startTicks(record.pid));
    expect(record.session).toBe(SESSION);
    expect(existsSync(`${pidFile}.tmp`)).toBe(false);
  });

  it("passes the command's exit code on", async () => {
    const pidFile = join(dir, "pid.json");
    const code = await launch([pidFile, SESSION, "--", process.execPath, HOLD, "exit", "3"]);
    expect(code).toBe(3);
  });

  it("passes a signal death on as 128 plus the signal number", async () => {
    const pidFile = join(dir, "pid.json");
    const code = await launch([pidFile, SESSION, "--", process.execPath, HOLD, "die"]);
    expect(code).toBe(137);
  });

  it("refuses bad arguments without writing a pid file", async () => {
    const pidFile = join(dir, "pid.json");
    expect(await launch([pidFile])).toBe(2);
    expect(await launch([pidFile, SESSION, "x", "y"])).toBe(2);
    expect(await launch([pidFile, SESSION, "--"])).toBe(2);
    expect(existsSync(pidFile)).toBe(false);
  });

  it("refuses an empty session argument", async () => {
    const pidFile = join(dir, "pid.json");
    expect(await launch([pidFile, "", "--", process.execPath, HOLD, "hold", "1"])).toBe(2);
    expect(existsSync(pidFile)).toBe(false);
  });

  it("writes the pid file and reports a command that cannot start", async () => {
    const pidFile = join(dir, "pid.json");
    expect(await launch([pidFile, SESSION, "--", join(dir, "no-such-command")])).toBe(1);
    expect(existsSync(pidFile)).toBe(true);
  });
});

describe("findOrphan", () => {
  it("reads nothing from a broken pid file", () => {
    writeFileSync(join(dir, "garbage.json"), "{ pid: ");
    expect(findOrphan(join(dir, "garbage.json"))).toBeNull();
    expect(findOrphan(join(dir, "missing.json"))).toBeNull();
    writeFileSync(join(dir, "wrong.json"), '{"pid":-1,"start":"5","session":"s"}');
    expect(findOrphan(join(dir, "wrong.json"))).toBeNull();
    writeFileSync(join(dir, "empty.json"), '{"pid":1,"start":"","session":"s"}');
    expect(findOrphan(join(dir, "empty.json"))).toBeNull();
    writeFileSync(join(dir, "typed.json"), '{"pid":"x","start":"5","session":"s"}');
    expect(findOrphan(join(dir, "typed.json"))).toBeNull();
    writeFileSync(join(dir, "silent.json"), '{"pid":1,"start":"5","session":""}');
    expect(findOrphan(join(dir, "silent.json"))).toBeNull();
  });

  it("refuses a live launcher of our own as an orphan", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["touch", marker, "30"]);
    await waitFor(marker);
    expect(findOrphan(join(dir, "pid.json"))).toBeNull();
    killGroup(child);
    await gone(child);
  });

  it("refuses a pid of 1 or less, without any signal", () => {
    for (const pid of [1, 0, -3]) {
      const pidFile = join(dir, `pid-${pid}.json`);
      writeFileSync(pidFile, JSON.stringify({ pid, start: "5", session: "s" }));
      expect(findOrphan(pidFile)).toBeNull();
    }
  });

  it("reads nothing when the start time differs", () => {
    const pidFile = join(dir, "stale.json");
    writeFileSync(pidFile, '{"pid":1,"start":"999999999999","session":"s"}');
    expect(findOrphan(pidFile)).toBeNull();
  });

  it("finds a live process under its recorded start time that is not ours", () => {
    const parent = process.ppid;
    const pidFile = join(dir, "orphan.json");
    writeFileSync(pidFile, JSON.stringify({ pid: parent, start: startTicks(parent), session: "left-over" }));
    expect(findOrphan(pidFile)).toEqual({
      pid: parent,
      start: startTicks(parent),
      session: "left-over",
    });
  });

  it("finds the group of a killed leader when a member carries the session", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["carry", marker, SESSION, "30"]);
    const pidFile = join(dir, "pid.json");
    await waitFor(marker);
    killLeader(child);
    await waitForZombie(child);
    // The leader is a zombie until we reap it: still not a live leader.
    const record = recordOf(pidFile);
    expect(findOrphan(pidFile)).toEqual(record);
    await gone(child);
    expect(findOrphan(pidFile)).toEqual(record);
  });

  it("finds nothing when a killed leader left no session argument", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["touch", marker, "30"]);
    const pidFile = join(dir, "pid.json");
    await waitFor(marker);
    killLeader(child);
    await gone(child);
    expect(findOrphan(pidFile)).toBeNull();
  });
});

describe("stopOrphan", () => {
  it("stops a group with a grandchild completely and deletes the pid file", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["touch", marker, "30"]);
    const pidFile = join(dir, "pid.json");
    await waitFor(marker);
    const record = recordOf(pidFile);
    const exit = gone(child);
    await stopOrphan(record, pidFile);
    await exit;
    expect(groupEmpty(record.pid)).toBe(true);
    expect(existsSync(pidFile)).toBe(false);
  });

  it("kills a grandchild that ignores SIGTERM after the wait", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["stubborn", marker, "30"]);
    const pidFile = join(dir, "pid.json");
    await waitFor(marker);
    const record = recordOf(pidFile);
    const exit = gone(child);
    const started = Date.now();
    await stopOrphan(record, pidFile);
    expect(Date.now() - started).toBeGreaterThanOrEqual(5000);
    await exit;
    expect(groupEmpty(record.pid)).toBe(true);
  });

  it("stops the group of a killed leader, proved by the session argument", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["carry", marker, SESSION, "30"]);
    const pidFile = join(dir, "pid.json");
    await waitFor(marker);
    const record = recordOf(pidFile);
    killLeader(child);
    await gone(child);
    await stopOrphan(record, pidFile);
    expect(groupEmpty(record.pid)).toBe(true);
    expect(existsSync(pidFile)).toBe(false);
  });

  it("signals nothing when a killed leader left no session argument", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["touch", marker, "30"]);
    const pidFile = join(dir, "pid.json");
    await waitFor(marker);
    const record = recordOf(pidFile);
    killLeader(child);
    await gone(child);
    await stopOrphan(record, pidFile);
    expect(groupEmpty(record.pid)).toBe(false);
    expect(existsSync(pidFile)).toBe(false);
  });

  it("does not throw when the group ended before the check", async () => {
    const marker = join(dir, "started");
    const child = startLauncher(["touch", marker, "30"]);
    const pidFile = join(dir, "pid.json");
    await waitFor(marker);
    const record = recordOf(pidFile);
    killGroup(child);
    await gone(child);
    await stopOrphan(record, pidFile);
    expect(existsSync(pidFile)).toBe(false);
  });

  it("treats a signal with no group left as success, not an error", async () => {
    // A plain child is no group leader, so a signal to its "group" fails with
    // ESRCH and must not be delivered, thrown or counted as a stop.
    const marker = join(dir, "started");
    const child = spawn(process.execPath, [HOLD, "carry", marker, SESSION, "30"]);
    await waitFor(marker);
    const pidFile = join(dir, "pid.json");
    const record = { pid: child.pid ?? 0, start: startTicks(child.pid ?? 0) ?? "", session: SESSION };
    await stopOrphan(record, pidFile);
    expect(child.exitCode).toBeNull();
    expect(child.signalCode).toBeNull();
    expect(existsSync(pidFile)).toBe(false);
    child.kill("SIGKILL");
    await gone(child);
  });

  it("signals nothing when the start time differs", async () => {
    const child = spawn(process.execPath, [HOLD, "hold", "5"]);
    children.push(child);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const pid = child.pid ?? 0;
    const pidFile = join(dir, "reused.json");
    writeFileSync(pidFile, JSON.stringify({ pid, start: "999999999999", session: "s" }));
    expect(findOrphan(pidFile)).toBeNull();
    await stopOrphan({ pid, start: "999999999999", session: "s" }, pidFile);
    expect(child.exitCode).toBeNull();
    expect(child.signalCode).toBeNull();
    expect(existsSync(pidFile)).toBe(false);
  });

  it("refuses the group of pid 1 and signals nothing", async () => {
    const pidFile = join(dir, "init.json");
    // The real start of pid 1, so the refusal is the pid's, not the start's.
    writeFileSync(pidFile, JSON.stringify({ pid: 1, start: startTicks(1) ?? "", session: "s" }));
    await stopOrphan({ pid: 1, start: startTicks(1) ?? "", session: "s" }, pidFile);
    expect(existsSync(pidFile)).toBe(false);
  });

  it("refuses to signal our own process group", async () => {
    await expect(
      stopOrphan({ pid: process.pid, start: startTicks(process.pid) ?? "", session: "s" }),
    ).rejects.toThrow(/own process group/);
  });

  it("refuses to signal the group we ourselves sit in", async () => {
    const self = parseStat(readFileSync("/proc/self/stat", "utf8"));
    const pgrp = self?.pgrp ?? process.pid;
    if (pgrp === process.pid) return;
    await expect(stopOrphan({ pid: pgrp, start: startTicks(pgrp) ?? "", session: SESSION })).rejects.toThrow(
      /own process group/,
    );
  });
});

describe("parseStat", () => {
  it("reads state, ppid and pgrp past a name with spaces and brackets", () => {
    const stat = "1234 (tmux: server [x]) S 1 1234 1234 0 -1";
    expect(parseStat(stat)).toEqual({ state: "S", ppid: 1, pgrp: 1234 });
    expect(parseStat("1234 (a Z b) Z 9 999")).toEqual({ state: "Z", ppid: 9, pgrp: 999 });
    expect(parseStat("no parens here")).toBeNull();
    expect(parseStat("1234 (x) S notanumber 5")).toBeNull();
  });
});
