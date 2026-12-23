// Part 5.1: durable steps. A finished step answers from disk, nothing runs
// twice, and a cut is healed (SYSTEM-ARCHITECTURE §10, §14). The kill tests
// spawn tests/helpers/durable-child.ts, kill it with SIGKILL and count the
// side effects it left in a file.

import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { type NightLog, openLog } from "../src/log/log.ts";
import { openDurable } from "../src/night/durable.ts";
import { IndeterminateStep, type Step } from "../src/night/types.ts";

const CHILD = fileURLToPath(new URL("./helpers/durable-child.ts", import.meta.url));

let folder: string;

afterEach(() => {
  if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
});

function fresh(): void {
  folder = mkdtempSync(join(tmpdir(), "noctule-durable-test-"));
}

function stateDir(): string {
  return join(folder, "state");
}

function logFile(): string {
  return join(folder, "night.jsonl");
}

function effectsFile(): string {
  return join(folder, "effects.jsonl");
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(condition: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`${what} never happened`);
    await sleep(10);
  }
}

// The kill is settled when the process is gone and its stdio is closed, so
// everything it wrote has been read.
function gone(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.on("close", () => resolve());
    child.on("error", () => resolve());
  });
}

function exitOf(child: ChildProcess): Promise<number | null> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) {
      resolve(child.exitCode);
      return;
    }
    child.on("exit", () => resolve(child.exitCode));
    child.on("error", () => resolve(child.exitCode));
  });
}

// stderr is piped, not ignored, and read from the start: when a child ends
// by itself before the kill, its own words are the diagnosis. A stream that
// is never read may never end, so the text is collected as it arrives.
const stderrText = new WeakMap<ChildProcess, string>();

function spawnChild(mode: string, key: string, repeatable: string): ChildProcess {
  const child = spawn(
    process.execPath,
    [CHILD, stateDir(), effectsFile(), mode, key, repeatable, logFile()],
    {
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  const stream = child.stderr;
  if (stream !== null) {
    let text = "";
    stderrText.set(child, text);
    stream.on("data", (chunk: Buffer) => {
      text += chunk.toString();
      stderrText.set(child, text);
    });
  }
  return child;
}

// Everything the child wrote to stderr, as far as it has arrived.
function stderrSoFar(child: ChildProcess): string {
  return stderrText.get(child) ?? "";
}

// A child that ends by itself before the kill must name what ended it, not
// just fail the signal check.
function expectKilled(child: ChildProcess, stderr: string): void {
  if (child.signalCode !== "SIGKILL") {
    const said = stderr.trim() === "" ? "(nothing)" : stderr.trim();
    throw new Error(
      `the child ended by itself before the kill: exit code ${child.exitCode}, signal ${child.signalCode}, stderr: ${said}`,
    );
  }
}

function resultName(): string | undefined {
  const dir = join(stateDir(), "result");
  if (!existsSync(dir)) return undefined;
  return readdirSync(dir).find((name) => name.endsWith(".json"));
}

interface Effect {
  key: string;
  pid: number;
  resumed: boolean;
}

function readEffects(): Effect[] {
  const text = readFileSync(effectsFile(), "utf8").trim();
  if (text === "") return [];
  return text.split("\n").map((line) => JSON.parse(line) as Effect);
}

function countingStep(counter: { runs: number }, result: unknown = { n: 1 }): Step<unknown> {
  return {
    who: "hands",
    repeatable: true,
    run: async () => {
      counter.runs += 1;
      return result;
    },
    say: (): string => "Hands: made one commit.",
  };
}

function linesOfDid(log: NightLog, did: string): string[] {
  return log
    .read()
    .filter((line) => line.did === did)
    .map((line) => line.say);
}

function escaped(key: string): string {
  return key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("a durable step", () => {
  it("runs once, then answers from disk and says it was reused", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    const counter = { runs: 0 };
    const step: Step<{ commit: string }> = {
      who: "hands",
      repeatable: true,
      run: async () => {
        counter.runs += 1;
        return { commit: "abc" };
      },
      say: (result) => `Hands: made commit ${result.commit}.`,
      ref: () => "jobs/job-x/try-1/diff.patch",
    };

    const result = await durable.once("job-x/fix#1", step);
    expect(result).toEqual({ commit: "abc" });
    expect(counter.runs).toBe(1);
    expect(durable.isDone("job-x/fix#1")).toBe(true);

    expect(await durable.once("job-x/fix#1", step)).toEqual({ commit: "abc" });
    expect(counter.runs).toBe(1);

    const done = log.read().filter((line) => line.did === "step.done");
    expect(done.length).toBe(1);
    expect(done[0]?.say).toBe("Hands: made commit abc.");
    expect(done[0]?.ref).toBe("jobs/job-x/try-1/diff.patch");
    expect(log.read().filter((line) => line.did === "step.started").length).toBe(1);
    const reused = log.read().filter((line) => line.did === "step.reused");
    expect(reused.length).toBe(1);
    expect(reused[0]?.say).toMatch(/^Hands: already done at [0-9][0-9]:[0-9][0-9]\.$/);
    log.close();
  });

  it("names the time the step was first done", async () => {
    fresh();
    const log = openLog(logFile());
    const at = new Date(2026, 11, 23, 2, 14);
    const durable = openDurable({ stateDir: stateDir(), log, now: () => at });
    await durable.once("job-x/fix#1", countingStep({ runs: 0 }));
    await durable.once("job-x/fix#1", countingStep({ runs: 0 }));
    expect(linesOfDid(log, "step.reused")).toEqual(["Hands: already done at 02:14."]);
    log.close();
  });

  it("carries the job on every line, times the step, and peeks silently", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    const counter = { runs: 0 };
    await durable.once("budget-set-amount/fix#1", countingStep(counter));
    await durable.once("budget-set-amount/fix#1", countingStep(counter));
    const lines = log.read();
    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const line of lines) {
      expect(line.job).toBe("budget-set-amount");
    }
    const done = lines.filter((line) => line.did === "step.done");
    expect(typeof done[0]?.ms).toBe("number");
    expect(done[0]?.ms).toBeGreaterThanOrEqual(0);

    // peek answers silently: the result from disk, no new line, nothing run
    expect(durable.peek<{ n: number }>("budget-set-amount/fix#1")).toEqual({ n: 1 });
    expect(durable.peek<{ n: number }>("budget-set-amount/never#1")).toBeUndefined();
    expect(log.read().length).toBe(lines.length);
    // the second once answered from disk, so the step itself ran once
    expect(counter.runs).toBe(1);

    // a key whose part before "/" is not a job id carries no job field
    const bareLog = openLog(join(folder, "bare.jsonl"));
    const bare = openDurable({ stateDir: join(folder, "bare-state"), log: bareLog });
    await bare.once("odd/fix#1", countingStep(counter));
    for (const line of bareLog.read()) {
      expect(line.job).toBeUndefined();
    }
    bareLog.close();
    log.close();
  });

  it("refuses an empty key or a key with a line break", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    await expect(durable.once("", countingStep({ runs: 0 }))).rejects.toThrow(/empty/);
    await expect(durable.once("a\nb", countingStep({ runs: 0 }))).rejects.toThrow(/line break/);
    expect(() => durable.isDone("a\nb")).toThrow();
    log.close();
  });

  it("refuses a result that does not survive JSON", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    const cases: Array<[string, unknown]> = [
      ["job-a/one#1", undefined],
      ["job-a/two#1", () => 1],
      ["job-a/three#1", new Date(0)],
      ["job-a/four#1", Number.NaN],
      ["job-a/five#1", 1n],
    ];
    for (const [key, result] of cases) {
      const bad: Step<unknown> = {
        who: "hands",
        repeatable: true,
        run: async () => result,
        say: (): string => "never said",
      };
      await expect(durable.once(key, bad)).rejects.toThrow(new RegExp(escaped(key)));
      await expect(durable.once(key, bad)).rejects.toThrow(/does not survive JSON/);
      expect(durable.isDone(key)).toBe(false);
    }
    expect(readdirSync(join(stateDir(), "result")).length).toBe(0);
    log.close();
  });

  it("logs a step that throws and throws it on", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    const boom: Step<never> = {
      who: "referee",
      repeatable: true,
      run: async () => {
        throw new Error("boom\nsecond line");
      },
      say: (): string => "never said",
    };
    await expect(durable.once("job-e/fix#1", boom)).rejects.toThrow(/boom/);
    expect(linesOfDid(log, "step.failed")).toEqual(["Referee: boom."]);
    expect(durable.isDone("job-e/fix#1")).toBe(false);

    const silent: Step<never> = {
      who: "night",
      repeatable: true,
      run: async () => {
        throw new Error("");
      },
      say: (): string => "never said",
    };
    await expect(durable.once("job-e/two#1", silent)).rejects.toThrow();
    expect(linesOfDid(log, "step.failed")).toContain("Night: it failed without a message.");

    const wordy: Step<never> = {
      who: "night",
      repeatable: true,
      run: async () => {
        throw new Error(Array.from({ length: 30 }, (_, i) => `word${i}`).join(" "));
      },
      say: (): string => "never said",
    };
    await expect(durable.once("job-e/three#1", wordy)).rejects.toThrow();
    for (const sentence of linesOfDid(log, "step.failed")) {
      expect(sentence.split(/\s+/).length).toBeLessThanOrEqual(25);
    }

    const thrown: Step<never> = {
      who: "night",
      repeatable: true,
      run: async () => {
        throw "just a string";
      },
      say: (): string => "never said",
    };
    await expect(durable.once("job-e/four#1", thrown)).rejects.toThrow(/just a string/);
    expect(linesOfDid(log, "step.failed")).toContain("Night: just a string.");
    log.close();
  });

  it("refuses a broken result file instead of running again", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    const counter = { runs: 0 };
    await durable.once("job-f/fix#1", countingStep(counter));
    expect(counter.runs).toBe(1);
    const file = join(stateDir(), "result", resultName() ?? "");

    writeFileSync(file, "{not json");
    await expect(durable.once("job-f/fix#1", countingStep(counter))).rejects.toThrow(/cannot be read/);
    expect(counter.runs).toBe(1);
    expect(() => durable.isDone("job-f/fix#1")).toThrow();

    writeFileSync(file, "5");
    await expect(durable.once("job-f/fix#1", countingStep(counter))).rejects.toThrow(
      /does not hold a result/,
    );

    writeFileSync(file, JSON.stringify({ key: "job-f/fix#1" }));
    await expect(durable.once("job-f/fix#1", countingStep(counter))).rejects.toThrow(/not shaped/);

    writeFileSync(file, JSON.stringify({ key: "other/one#1", at: new Date().toISOString(), result: {} }));
    await expect(durable.once("job-f/fix#1", countingStep(counter))).rejects.toThrow(/names step/);
    expect(counter.runs).toBe(1);

    writeFileSync(file, JSON.stringify({ key: "job-f/fix#1", at: "not a date", result: { n: 1 } }));
    expect(await durable.once("job-f/fix#1", countingStep(counter))).toEqual({ n: 1 });
    expect(counter.runs).toBe(1);
    expect(linesOfDid(log, "step.reused")).toContain("Hands: already done at ??.");

    // A result file whose step.done line is missing (here: a new night log
    // over the same state): the missing line is written first, then the step
    // is said to be reused.
    const healed = openLog(join(folder, "night-2.jsonl"));
    const second = openDurable({ stateDir: stateDir(), log: healed });
    expect(await second.once("job-f/fix#1", countingStep(counter))).toEqual({ n: 1 });
    expect(counter.runs).toBe(1);
    expect(linesOfDid(healed, "step.done")).toContain("Hands: made one commit.");
    // the state's result file still holds the "not a date" at from above
    expect(linesOfDid(healed, "step.reused")).toContain("Hands: already done at ??.");
    healed.close();
    log.close();
  });

  it("keeps 200 keys apart, whatever characters they hold", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    const counter = { runs: 0 };
    const keys = Array.from({ length: 200 }, (_, i) => {
      const odd = ["a/b", "x y", "ñ", "../../evil", "a.b:c", "...", " "][i % 7];
      return `${odd}/key-${i}#${i}`;
    });
    for (const key of keys) await durable.once(key, countingStep(counter));
    expect(counter.runs).toBe(200);
    expect(readdirSync(join(stateDir(), "result")).length).toBe(200);
    for (const key of keys) {
      expect(durable.isDone(key)).toBe(true);
      expect(await durable.once(key, countingStep(counter))).toEqual({ n: 1 });
    }
    expect(counter.runs).toBe(200);
    log.close();
  }, 120_000);

  it("refuses a started step that is not marked repeatable", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    const started: Step<never> = {
      who: "hands",
      repeatable: true,
      run: async () => {
        throw new Error("boom");
      },
      say: (): string => "never said",
    };
    await expect(durable.once("job-g/fix#1", started)).rejects.toThrow(/boom/);

    const refused: Step<unknown> = {
      who: "hands",
      repeatable: false,
      run: async () => ({ n: 1 }),
      say: (): string => "never said",
    };
    await expect(durable.once("job-g/fix#1", refused)).rejects.toThrow(IndeterminateStep);
    expect(durable.isDone("job-g/fix#1")).toBe(false);
    const failed = linesOfDid(log, "step.failed");
    expect(failed.some((sentence) => sentence.includes("boom"))).toBe(true);
    expect(failed.some((sentence) => sentence.includes("not marked as safe to repeat"))).toBe(true);
    log.close();
  });

  it("starts again over a torn checkpoint without repeating the earlier attempt", async () => {
    fresh();
    const log = openLog(logFile());
    const durable = openDurable({ stateDir: stateDir(), log });
    const counter = { runs: 0 };
    const started: Step<never> = {
      who: "hands",
      repeatable: true,
      run: async () => {
        counter.runs += 1;
        throw new Error("boom");
      },
      say: (): string => "never said",
    };
    await expect(durable.once("job-h/fix#1", started)).rejects.toThrow(/boom/);
    expect(counter.runs).toBe(1);
    expect(readdirSync(join(stateDir(), "checkpoint")).length).toBe(1);
    writeFileSync(
      join(stateDir(), "checkpoint", readdirSync(join(stateDir(), "checkpoint"))[0] ?? ""),
      "{torn",
    );

    const contexts: boolean[] = [];
    const retry: Step<{ n: number }> = {
      who: "hands",
      repeatable: true,
      run: async (context) => {
        counter.runs += 1;
        contexts.push(context.resumed);
        return { n: 1 };
      },
      say: (): string => "Hands: made one commit.",
    };
    expect(await durable.once("job-h/fix#1", retry)).toEqual({ n: 1 });
    expect(counter.runs).toBe(2);
    expect(contexts).toEqual([true]);
    expect(durable.isDone("job-h/fix#1")).toBe(true);
    log.close();
  });

  it("says what was cut off", () => {
    const error = new IndeterminateStep("job-i/fix#1");
    expect(error.key).toBe("job-i/fix#1");
    expect(error.name).toBe("IndeterminateStep");
    expect(error.message).toContain("job-i/fix#1");
  });

  it("resumes a repeatable step killed in the middle", async () => {
    fresh();
    const first = spawnChild("hang", "job-a/fix#1", "yes");
    await waitFor(
      () => existsSync(effectsFile()) && readFileSync(effectsFile(), "utf8").includes("job-a"),
      "the first effect",
    );
    first.kill("SIGKILL");
    await gone(first);
    expectKilled(first, stderrSoFar(first));

    const second = spawnChild("run", "job-a/fix#1", "yes");
    expect(await exitOf(second)).toBe(0);

    const lines = readEffects();
    expect(lines.length).toBe(2);
    expect(lines[0]?.resumed).toBe(false);
    expect(lines[1]?.resumed).toBe(true);

    const third = spawnChild("run", "job-a/fix#1", "yes");
    expect(await exitOf(third)).toBe(0);
    expect(readEffects().length).toBe(2);
  }, 60_000);

  it("heals a cut between the result file and the log line", async () => {
    fresh();
    const first = spawnChild("hang-on-done", "job-b/fix#1", "yes");
    await waitFor(() => resultName() !== undefined, "the result file");
    first.kill("SIGKILL");
    await gone(first);
    expectKilled(first, stderrSoFar(first));

    const early = openLog(logFile());
    expect(early.read().some((line) => line.did === "step.done")).toBe(false);
    expect(early.read().some((line) => line.did === "step.started")).toBe(true);
    early.close();

    const second = spawnChild("run", "job-b/fix#1", "yes");
    expect(await exitOf(second)).toBe(0);
    expect(readEffects().length).toBe(1);

    const late = openLog(logFile());
    expect(late.read().filter((line) => line.did === "step.done").length).toBe(1);
    expect(late.read().filter((line) => line.did === "step.reused").length).toBe(1);
    late.close();
  }, 60_000);

  it("refuses a cut step that is not marked repeatable", async () => {
    fresh();
    const first = spawnChild("hang", "job-c/fix#1", "no");
    await waitFor(
      () => existsSync(effectsFile()) && readFileSync(effectsFile(), "utf8").includes("job-c"),
      "the first effect",
    );
    first.kill("SIGKILL");
    await gone(first);

    const second = spawnChild("run", "job-c/fix#1", "no");
    expect(await exitOf(second)).toBe(2);
    expect(readEffects().length).toBe(1);

    const third = spawnChild("run", "job-c/fix#1", "no");
    expect(await exitOf(third)).toBe(2);
    expect(readEffects().length).toBe(1);

    // Each refused attempt says so once; the refusal is never doubled up with
    // a second line, and the step is never said to be done.
    const log = openLog(logFile());
    const failed = log.read().filter((line) => line.did === "step.failed");
    expect(failed.length).toBe(2);
    expect(new Set(failed.map((line) => line.say)).size).toBe(1);
    expect(log.read().some((line) => line.did === "step.done")).toBe(false);
    log.close();
  }, 60_000);

  it("answers five restarts from disk without running again", async () => {
    fresh();
    const first = spawnChild("run", "job-d/fix#1", "yes");
    expect(await exitOf(first)).toBe(0);
    for (let i = 0; i < 5; i += 1) {
      const again = spawnChild("run", "job-d/fix#1", "yes");
      expect(await exitOf(again)).toBe(0);
    }
    expect(readEffects().length).toBe(1);
    const log = openLog(logFile());
    expect(log.read().filter((line) => line.did === "step.reused").length).toBe(5);
    log.close();
  }, 60_000);

  it("starts again from a torn checkpoint without running a step twice", async () => {
    fresh();
    const first = spawnChild("hang", "job-a/fix#1", "yes");
    await waitFor(
      () => existsSync(effectsFile()) && readFileSync(effectsFile(), "utf8").includes("job-a"),
      "the first effect",
    );
    first.kill("SIGKILL");
    await gone(first);

    const checkpoints = readdirSync(join(stateDir(), "checkpoint"));
    expect(checkpoints.length).toBe(1);
    writeFileSync(join(stateDir(), "checkpoint", checkpoints[0] ?? ""), "{torn");

    const second = spawnChild("run", "job-a/fix#1", "yes");
    expect(await exitOf(second)).toBe(0);
    const lines = readEffects();
    expect(lines.length).toBe(2);
    expect(lines[1]?.resumed).toBe(true);
  }, 60_000);

  it("resumes with the checkpoint's own input", async () => {
    fresh();
    const first = spawnChild("hang", "job-a/fix#1", "yes");
    await waitFor(
      () => existsSync(effectsFile()) && readFileSync(effectsFile(), "utf8").includes("job-a"),
      "the first effect",
    );
    first.kill("SIGKILL");
    await gone(first);

    const checkpointFile = join(
      stateDir(),
      "checkpoint",
      readdirSync(join(stateDir(), "checkpoint"))[0] ?? "",
    );
    const checkpoint = JSON.parse(readFileSync(checkpointFile, "utf8")) as { state?: { input?: unknown } };
    checkpoint.state = { ...checkpoint.state, input: undefined };
    writeFileSync(checkpointFile, JSON.stringify(checkpoint));

    const second = spawnChild("run", "job-a/fix#1", "yes");
    expect(await exitOf(second)).toBe(0);
    expect(readEffects().length).toBe(2);
  }, 60_000);
});
