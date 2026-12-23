// What a person sees of the log: nothing twice, and one count for the steps a
// restarted night did not repeat. The file keeps every line.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { openLog } from "../src/log/log.ts";
import { printing } from "../src/log/print.ts";

it("prints each sentence once and counts the reused steps; the file keeps all", () => {
  const folder = mkdtempSync(join(tmpdir(), "noctule-print-"));
  const seen: string[] = [];
  const log = printing(openLog(join(folder, "night.jsonl")), (line) => seen.push(line));
  log.say("night", "step.reused", "a");
  log.say("night", "step.reused", "b");
  log.say("desk", "step.done", "Night Desk: merged.");
  log.say("desk", "pr.merged", "Night Desk: merged.");
  log.say("night", "step.reused", "c");
  expect(log.read()).toHaveLength(5);
  log.close();
  rmSync(folder, { recursive: true, force: true });
  expect(seen).toEqual([
    "      2 steps were already done; none is repeated.",
    expect.stringMatching(/^\d\d:\d\d Night Desk: merged.$/),
    "      1 step was already done; none is repeated.",
  ]);
});
