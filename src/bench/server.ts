// The dev server's life on the bench: it is started in its own process group,
// it inherits as little of our environment as it needs (it runs code an agent
// wrote, so it must never see our tokens), and stopping it takes the whole
// group with it. See docs/02-architecture/SYSTEM-ARCHITECTURE.md §8.

import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { groupGone, stopGroup } from "../group.ts";
import { isAlive, startTicks } from "../process.ts";
import { BenchFault } from "./browser.ts";
import { pageText } from "./fresh.ts";

export type ServerSettings = {
  folder: string;
  start: string[];
  env?: Record<string, string>;
};

export type RunningServer = { child: ChildProcess };

const POLL_MS = 250;
const EXIT_GRACE_MS = 2_000;

// The only names the server inherits from us; bench.env adds what it names.
const PASSTHROUGH = ["PATH", "HOME", "LANG", "TERM"] as const;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function serverEnv(extra: Record<string, string> | undefined): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const name of PASSTHROUGH) {
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  const nodeEnv = process.env.NODE_ENV;
  if (nodeEnv !== undefined) env.NODE_ENV = nodeEnv;
  return { ...env, ...extra };
}

export function startServer(settings: ServerSettings): RunningServer {
  const command = settings.start[0];
  if (command === undefined) throw new Error("bench.start must name a command");
  const child = spawn(command, settings.start.slice(1), {
    cwd: settings.folder,
    detached: true, // the server runs in its own process group
    stdio: "ignore",
    env: serverEnv(settings.env),
  });
  child.unref();
  return { child };
}

// Nobody of the group may live after this: SIGTERM first, SIGKILL for what
// ignores it, and a fault when even that leaves a member.
export async function stopServer(server: RunningServer): Promise<void> {
  if (server.child.pid !== undefined) await stopServerGroup(server.child.pid);
}

async function stopServerGroup(pid: number): Promise<void> {
  stopGroup(pid, "SIGTERM");
  if (await groupGone(pid, EXIT_GRACE_MS)) return;
  stopGroup(pid, "SIGKILL");
  if (await groupGone(pid, EXIT_GRACE_MS)) return;
  throw new BenchFault(`the server's process group ${pid} is still alive after SIGKILL`);
}

// Which server is ours, kept beside the folder's lock: a process that was
// killed can't stop its server, so the next one to hold the lock does.
export function rememberServer(file: string, server: RunningServer): void {
  const pid = server.child.pid;
  if (pid === undefined) return;
  writeFileSync(file, `${JSON.stringify({ pid, start: startTicks(pid) })}\n`);
}

export function forgetServer(file: string): void {
  rmSync(file, { force: true });
}

// Stops the server a cut left running, if it still is that very process: the
// start time tells it from a stranger that got its number.
export async function stopLeftServer(file: string): Promise<void> {
  let left: { pid?: unknown; start?: unknown };
  try {
    left = JSON.parse(readFileSync(file, "utf8")) as typeof left;
  } catch {
    return; // none was written down, or only half of it
  }
  const { pid, start } = left;
  if (typeof pid === "number" && pid > 1 && typeof start === "string" && isAlive(pid, start)) {
    await stopServerGroup(pid);
  }
  forgetServer(file);
}

export async function waitReady(url: string, ready: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const text = await pageText(url);
    if (text?.includes(ready)) return;
    if (Date.now() >= deadline) {
      throw new BenchFault(`the server on ${url} never showed "${ready}" within ${timeoutMs} ms`);
    }
    await sleep(Math.max(25, Math.min(POLL_MS, Math.floor(timeoutMs / 4))));
  }
}

// A port nobody uses, given by the system.
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      probe.close(() => (port > 0 ? resolve(port) : reject(new Error("no free port was reported"))));
    });
  });
}
