// The shared option reader: one table per command, one plain sentence per mistake.
import { describe, expect, it } from "vitest";
import { type OptionTable, readOptions } from "../src/commands/options.ts";

const table: OptionTable = {
  command: "hear",
  values: ["--url"],
  switches: ["--orca"],
  words: { max: 1, name: "goal" },
};

describe("readOptions", () => {
  it("sorts values, switches and words, in any order", () => {
    const read = readOptions(["--orca", "Open the list", "--url", "http://x"], table);
    expect(read).toEqual({
      values: new Map([["--url", "http://x"]]),
      switches: new Set(["--orca"]),
      words: ["Open the list"],
    });
  });

  it.each([
    [["--url"], "--url needs a value"],
    [["--urll", "x"], 'nearest known option is "--url"'],
    [["one", "two"], '"two" is one too many'],
  ])("answers %j with one sentence", (argv, said) => {
    expect(readOptions(argv, table)).toEqual({ problem: expect.stringContaining(said) });
  });

  it("a command without words refuses one", () => {
    expect(readOptions(["now"], { command: "night" })).toEqual({
      problem: 'noctule night: unexpected argument "now"; see --help.',
    });
  });
});
