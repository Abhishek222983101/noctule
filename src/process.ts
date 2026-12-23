// Process identity, read once here so no module keeps its own copy.
// Field 22 of /proc/<pid>/stat, the start time in clock ticks, tells a recycled
// process id from the process the id was taken for.
import { readFileSync } from "node:fs";

// Field 22 of /proc/<pid>/stat as a string, or null without /proc or a
// readable field. The fields after the command name in parentheses start at
// field 3, so field 22 is index 19 after the closing parenthesis.
export function startTicks(pid: number): string | null {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = stat
      .slice(stat.lastIndexOf(")") + 1)
      .trim()
      .split(" ");
    const field = fields[19];
    return field === undefined || field === "" ? null : field;
  } catch {
    return null;
  }
}

// A process is alive when its current start ticks still equal the recorded
// ones; a recycled pid counts as gone. Without both values, signal 0 decides.
export function isAlive(pid: number, start: string | null): boolean {
  const now = startTicks(pid);
  if (now !== null && start !== null && start !== "") return now === start;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}
