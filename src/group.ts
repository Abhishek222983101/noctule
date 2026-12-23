// The process group half of running someone else's code: a server or a check
// is started detached, so a time limit or a shutdown can take the whole group
// — yarn, vitest and their workers — and not only the first process. SIGTERM
// first, SIGKILL when the grace runs out. Shared by src/bench/server.ts and
// src/referee/ownTests.ts.

const STOP_POLL_MS = 50;

const sleep = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Signals the whole group; a lone child pid would leave its children.
export function stopGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    // The group is already gone.
  }
}

// True while any member of the group answers signal 0.
function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

// Waits until every member of the group is gone, or the time runs out.
export async function groupGone(pid: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (groupAlive(pid) && Date.now() < deadline) await sleep(STOP_POLL_MS);
  return !groupAlive(pid);
}
