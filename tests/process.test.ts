import { type ChildProcess, spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import { isAlive, startTicks } from "../src/process.ts";

function exited(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.on("exit", () => resolve());
    child.on("error", () => resolve());
  });
}

describe("process identity", () => {
  it("reads this process's start ticks from /proc", () => {
    const ticks = startTicks(process.pid);
    expect(ticks).toMatch(/^\d+$/);
    expect(isAlive(process.pid, ticks)).toBe(true);
    expect(isAlive(process.pid, null)).toBe(true);
  });

  it("calls a recycled pid gone by its start time", async () => {
    const dead = spawn(process.execPath, ["-e", "process.exit(0)"]);
    await exited(dead);
    const pid = dead.pid ?? 0;
    expect(startTicks(pid)).toBeNull();
    expect(isAlive(pid, "1")).toBe(false);
    expect(isAlive(process.pid, "999")).toBe(false);
  });
});
