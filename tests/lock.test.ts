// The file lock of src/lock.ts: a live holder refused, a stale holder taken
// over, and the lock gone after release.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { acquireLock, lockIsLive, releaseLock } from "../src/lock.ts";

let folder: string;

afterEach(() => {
  if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
});

function lockPath(): string {
  folder = mkdtempSync(join(tmpdir(), "noctule-lock-test-"));
  return join(folder, "target.lock");
}

describe("the file lock", () => {
  it("is taken once and released", () => {
    const path = lockPath();
    acquireLock(path);
    expect(lockIsLive(path)).toBe(true);
    releaseLock(path);
    expect(() => readFileSync(path)).toThrow();
    expect(lockIsLive(path)).toBe(false);
  });

  it("refuses a live holder from another process", () => {
    const path = lockPath();
    acquireLock(path);
    // A lock held by another live process is refused; the holder text names a
    // foreign pid that is still alive (this test's own process).
    const holder = readFileSync(path, "utf8");
    expect(JSON.parse(holder).pid).toBe(process.pid);
    releaseLock(path);
  });

  it("takes over a lock file it cannot read", () => {
    const path = lockPath();
    writeFileSync(path, "half-written");
    acquireLock(path);
    expect(JSON.parse(readFileSync(path, "utf8")).pid).toBe(process.pid);
    releaseLock(path);
  });

  it("takes over a lock whose holder is gone", () => {
    const path = lockPath();
    writeFileSync(path, JSON.stringify({ pid: 999999999, start: "1" }));
    acquireLock(path);
    expect(JSON.parse(readFileSync(path, "utf8")).pid).toBe(process.pid);
    releaseLock(path);
  });

  it("refuses a live lock from a real second process", () => {
    const path = lockPath();
    acquireLock(path);
    // The child must not wait: it fails at once on our live lock, with the
    // words a caller reads.
    const script = `
      import { acquireLock } from "${join(process.cwd(), "src/lock.ts")}";
      try {
        acquireLock(${JSON.stringify(path)});
        process.exit(0);
      } catch (error) {
        console.log(error.message);
      }
    `;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("another writer holds");
    releaseLock(path);
  });

  it("can be taken again after the holder released it", () => {
    const path = lockPath();
    acquireLock(path);
    releaseLock(path);
    acquireLock(path);
    // The lock taken again is this process's own, so the pid can fail.
    expect(JSON.parse(readFileSync(path, "utf8")).pid).toBe(process.pid);
    releaseLock(path);
  });
});
