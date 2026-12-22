import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { main } from "../src/cli.ts";
import { version } from "../src/version.ts";

const run = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));

function capture(): { lines: string[]; out: (line: string) => void } {
  const lines: string[] = [];
  return { lines, out: (line) => lines.push(line) };
}

describe("noctule cli", () => {
  it("prints the version and returns 0", () => {
    const { lines, out } = capture();
    expect(main(["--version"], out)).toBe(0);
    expect(lines).toEqual([version]);
  });

  it("prints one help line and returns 0 with --help", () => {
    const { lines, out } = capture();
    expect(main(["--help"], out)).toBe(0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("--help");
  });

  it("prints one help line and returns 0 with no argument", () => {
    const { lines, out } = capture();
    expect(main([], out)).toBe(0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("--help");
  });

  it("names an unknown command, points to --help and returns 2", () => {
    const { lines, out } = capture();
    expect(main(["flap"], out)).toBe(2);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("flap");
    expect(lines[0]).toContain("--help");
  });

  it("runs as a real child process with node", async () => {
    const { stdout, stderr } = await run("node", ["src/cli.ts", "--version"], { cwd: root });
    expect(stdout.trim()).toBe("0.1.0");
    expect(stderr).toBe("");
  });
});
