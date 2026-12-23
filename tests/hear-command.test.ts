// noctule hear with a fake listener and a fake agent: what it prints, how it
// ends, and that it never calls a job done on the listener's word alone.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run } from "../src/commands/hear.ts";
import type { EarArgs, EarResult } from "../src/senses/ear/ear.ts";

let root: string;
let closed: number;

beforeEach(() => {
  closed = 0;
  vi.stubEnv("HEAR_TEST_KEY", "key");
  root = mkdtempSync(join(tmpdir(), "noctule-hear-test-"));
  const model = { model: "m", baseUrl: "http://127.0.0.1:1/v1", keyEnv: "HEAR_TEST_KEY" };
  writeFileSync(
    join(root, "noctule.config.json"),
    JSON.stringify({
      repo: "owner/till",
      base: "main",
      sonar: { project: "owner_till", organization: "owner" },
      models: { hands: model, handsStrong: model, ear: model },
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const heard: EarResult = {
  result: "stuck",
  claim: "STUCK: no key opens it",
  agreed: true,
  why: "",
  keys: 2,
  phrases: ["Today, 75.00", "button"],
  turns: 2,
  tokens: 10,
  ms: 5,
  driver: "tree",
};

async function hear(
  argv: string[],
  answer: Partial<EarResult> | Error = {},
): Promise<{ code: number; lines: string[]; asked: EarArgs[] }> {
  const lines: string[] = [];
  const asked: EarArgs[] = [];
  const code = await run(argv, (line) => lines.push(line), {
    root,
    openListener: (async () => ({
      driver: "tree",
      close: async () => {
        closed += 1;
      },
    })) as never,
    listen: async (args) => {
      asked.push(args);
      if (answer instanceof Error) throw answer;
      return { ...heard, ...answer };
    },
  });
  return { code, lines, asked };
}

const ASK = ["Open the sales list", "--url", "http://127.0.0.1:4173"];

describe("noctule hear", () => {
  it("prints every phrase, then that the listener was stuck", async () => {
    const { code, lines, asked } = await hear(ASK);
    expect(code).toBe(0);
    expect(lines.slice(0, 2)).toEqual(["Today, 75.00", "button"]);
    expect(lines[2]).toBe("Stuck (simulated, not a real screen reader): STUCK: no key opens it");
    expect(asked[0]?.card).toMatchObject({ id: "hear-one-open-the-sales-list", goal: "Open the sales list" });
    expect(closed).toBe(1);
  });

  it("says that done is the listener's word, not a check", async () => {
    const { code, lines } = await hear(ASK, {
      result: "unclear",
      claim: "DONE, it said saved",
      driver: "orca",
    });
    expect(code).toBe(0);
    expect(lines.at(-1)).toContain("The listener says it is done (Orca); the page was not checked");
  });

  it("no answer is unclear, with the reason, and never exit 0", async () => {
    expect(await hear(ASK, { result: "unclear", claim: "", why: "its turns ran out" })).toMatchObject({
      code: 1,
      lines: expect.arrayContaining(["Unclear (simulated, not a real screen reader): its turns ran out"]),
    });
    expect((await hear(ASK, { result: "unclear", claim: "" })).lines.at(-1)).toContain("no clear answer");
  });

  it("a fault is said in one line and the listener is closed", async () => {
    const { code, lines } = await hear(ASK, new Error("the model is away"));
    expect(code).toBe(1);
    expect(lines).toEqual(["noctule hear: the model is away"]);
    expect(closed).toBe(1);
  });

  it("asks for what is missing before anything is opened", async () => {
    expect(await hear([])).toMatchObject({ code: 2, lines: [expect.stringContaining("needs a goal")] });
    expect(await hear(["A goal"])).toMatchObject({
      code: 2,
      lines: [expect.stringContaining("needs a page")],
    });
    expect(await hear(["--speed", "1"])).toMatchObject({ code: 2 });
    vi.stubEnv("HEAR_TEST_KEY", "");
    expect(await hear(ASK)).toMatchObject({
      code: 1,
      lines: [expect.stringContaining("no HEAR_TEST_KEY")],
    });
    rmSync(join(root, "noctule.config.json"));
    expect(await hear(ASK)).toMatchObject({
      code: 1,
      lines: [expect.stringContaining("noctule.config.json")],
    });
    expect(closed).toBe(0);
  });

  it("a goal without letters still gets a name", async () => {
    expect((await hear(["???", "--url", "http://x"])).asked[0]?.card.id).toBe("hear-one-goal");
  });
});
