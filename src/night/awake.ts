// Keeps the computer awake while the night runs: systemd-inhibit on Linux,
// caffeinate on macOS. The child watches our process id, so a killed night
// leaves no blocker behind. A computer with neither runs without one.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

export type Awake = { stop(): void };

const BLOCKERS: readonly { tool: string; args: (pid: string) => string[] }[] = [
  {
    tool: "systemd-inhibit",
    args: (pid) => [
      "--what=sleep:idle",
      "--who=noctule",
      "--why=the night runs",
      "tail",
      `--pid=${pid}`,
      "-f",
      "/dev/null",
    ],
  },
  { tool: "caffeinate", args: (pid) => ["-i", "-s", "-w", pid] },
];

const installed = (tool: string, path: string): boolean =>
  path.split(delimiter).some((folder) => folder !== "" && existsSync(join(folder, tool)));

export function keepAwake(path: string = process.env.PATH ?? ""): Awake | null {
  const found = BLOCKERS.find((one) => installed(one.tool, path));
  if (found === undefined) return null;
  const child = spawn(found.tool, found.args(String(process.pid)), { stdio: "ignore" });
  let gone = false;
  child.on("error", () => {
    gone = true;
  });
  return {
    stop: () => {
      if (!gone) child.kill("SIGTERM");
    },
  };
}
