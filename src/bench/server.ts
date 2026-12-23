// The dev server's life on the bench: it is started in its own process group,
// it inherits as little of our environment as it needs (it runs code an agent
// wrote, so it must never see our tokens), and stopping it takes the whole
// group with it. See docs/02-architecture/SYSTEM-ARCHITECTURE.md §8.

import { type ChildProcess, spawn } from "node:child_process";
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
const STOP_POLL_MS = 50;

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

// Signals the whole process group; a lone child pid would leave its children.
export function stopGroup(server: RunningServer, signal: NodeJS.Signals): void {
  const pid = server.child.pid;
  if (pid === undefined) return;
  try {
    process.kill(-pid, signal);
  } catch {
    // The group is already gone.
  }
}

// True while any member of the group answers signal 0.
export function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

async function groupGone(pid: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (groupAlive(pid) && Date.now() < deadline) await sleep(STOP_POLL_MS);
  return !groupAlive(pid);
}

// Nobody of the group may live after this: SIGTERM first, SIGKILL for what
// ignores it, and a fault when even that leaves a member.
export async function stopServer(server: RunningServer): Promise<void> {
  const pid = server.child.pid;
  if (pid === undefined) return;
  stopGroup(server, "SIGTERM");
  if (await groupGone(pid, EXIT_GRACE_MS)) return;
  stopGroup(server, "SIGKILL");
  if (await groupGone(pid, EXIT_GRACE_MS)) return;
  throw new BenchFault(`the server's process group ${pid} is still alive after SIGKILL`);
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
