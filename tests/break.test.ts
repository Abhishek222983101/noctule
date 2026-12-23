// noctule break: the real thing once, and the ways it must refuse to praise a
// check.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { type BreakDeps, run } from "../src/commands/break.ts";
import type { SweepResult } from "../src/senses/job.ts";

const JOB = "till-change-price";
const answers = (results: SweepResult["result"][]): BreakDeps => ({
  walk: async () => {
    const result = results.shift() ?? "unclear";
    return { result, sentence: `it was ${result}` } as SweepResult;
  },
});

async function broken(argv: string[], deps?: BreakDeps): Promise<{ code: number; lines: string[] }> {
  const lines: string[] = [];
  const code = await run(argv, (line) => lines.push(line), deps);
  return { code, lines };
}

describe("noctule break", () => {
  it("fix in, out and in: finishes, stops, finishes; the repository stays as it is", {
    timeout: 60_000,
  }, async () => {
    const before = execFileSync("git", ["status", "--porcelain"]).toString();
    const { code, lines } = await broken([JOB]);
    expect(code, lines.join("\n")).toBe(0);
    expect(lines.map((line) => line.split(":")[0])).toEqual([
      "The fix is in",
      "The fix is out",
      "The fix is back",
      `The check of ${JOB} goes red when the fix is gone. Nothing in this repository was changed.`,
    ]);
    expect(execFileSync("git", ["status", "--porcelain"]).toString()).toBe(before);
  });

  it.each<[string, SweepResult["result"][]]>([
    ["still finishes without the fix", ["finished", "finished"]],
    ["cannot tell", ["finished", "unclear"]],
    ["never finishes", ["never_reached"]],
  ])("a check that %s is not a good check", { timeout: 30_000 }, async (_why, results) => {
    const { code, lines } = await broken([JOB], answers(results));
    expect(code).toBe(1);
    expect(lines.at(-1)).toContain("The check proves nothing here.");
  });

  it("names the jobs it knows", async () => {
    for (const argv of [[], ["till-add-item"], ["nothing"]]) {
      const { code, lines } = await broken(argv);
      expect(code).toBe(2);
      expect(lines[0]).toContain("till-change-price, till-open-sales, till-remove-line");
    }
    expect((await broken(["--all"])).code).toBe(2);
  });

  it("a walk that breaks down is said", { timeout: 30_000 }, async () => {
    const walk = async (): Promise<never> => {
      throw new Error("the browser is away");
    };
    expect(await broken([JOB], { walk })).toEqual({ code: 1, lines: ["noctule break: the browser is away"] });
  });
});
