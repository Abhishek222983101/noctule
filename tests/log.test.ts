import { type ChildProcess, execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main } from "../src/cli.ts";
import { type Did, hashLine, type LogLine, openLog, type Who, ZERO_HASH } from "../src/log/log.ts";
import { type ChainProblem, type ChainResult, verifyChain } from "../src/log/verify.ts";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const cliEntry = join(repoRoot, "src", "cli.ts");

const NOW = new Date("2026-12-23T21:11:07.412Z");
const now = (): Date => NOW;

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "noctule-log-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const logFile = (): string => join(dir, "runs", "night.jsonl");

function twelveLines(file: string): void {
  const log = openLog(file, now);
  for (let i = 1; i <= 12; i += 1) {
    log.say("night", "wait.started", `Night: waited one more round for the gate, round ${i}.`);
  }
  log.close();
}

function rawLines(file: string): string[] {
  const raw = readFileSync(file, "utf8").split("\n");
  if (raw[raw.length - 1] === "") raw.pop();
  return raw;
}

function editSay(file: string, n: number, sentence: string, rehash = false): void {
  const raw = rawLines(file);
  const line = JSON.parse(raw[n - 1] ?? "") as LogLine;
  line.say = sentence;
  if (rehash) line.hash = hashLine(line);
  raw[n - 1] = JSON.stringify(line);
  writeFileSync(file, `${raw.join("\n")}\n`);
}

function replaceLine(file: string, n: number, change: (line: LogLine) => LogLine): void {
  const raw = rawLines(file);
  const line = JSON.parse(raw[n - 1] ?? "") as LogLine;
  raw[n - 1] = JSON.stringify(change(line));
  writeFileSync(file, `${raw.join("\n")}\n`);
}

function deleteLines(file: string, ...ns: number[]): void {
  const raw = rawLines(file).filter((_, index) => !ns.includes(index + 1));
  writeFileSync(file, `${raw.join("\n")}\n`);
}

function swapLines(file: string, a: number, b: number): void {
  const raw = rawLines(file);
  const first = raw[a - 1];
  const second = raw[b - 1];
  if (first === undefined || second === undefined) throw new Error("swap out of range");
  raw[a - 1] = second;
  raw[b - 1] = first;
  writeFileSync(file, `${raw.join("\n")}\n`);
}

function singleProblem(result: ChainResult): ChainProblem {
  expect(result.problems).toHaveLength(1);
  const problem = result.problems[0];
  if (problem === undefined) throw new Error("no problem was reported");
  return problem;
}

function capture(): { lines: string[]; out: (line: string) => void } {
  const lines: string[] = [];
  return { lines, out: (line) => lines.push(line) };
}

const logModule = pathToFileURL(fileURLToPath(new URL("../src/log/log.ts", import.meta.url))).href;

function writeChildScript(): string {
  const script = `try {
  const { openLog } = await import(${JSON.stringify(logModule)});
  const mode = process.argv[2];
  const file = process.argv[3];
  if (mode === "refuse") {
    try {
      openLog(file);
      console.log("opened");
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(3);
    }
  } else if (mode === "race") {
    try {
      openLog(file);
      console.log("won");
      // Hold the lock long enough for the loser to see it as live.
      await new Promise((resolve) => setTimeout(resolve, 600));
      process.exit(0);
    } catch (error) {
      console.error("lost");
      process.exit(7);
    }
  } else {
    const log = openLog(file);
    for (let i = 0; i < 400; i += 1) {
      console.log(log.say("night", "wait.started", "Night: waited one more round for the gate.").n);
    }
  }
} catch (error) {
  process.stderr.write("child error " + String(error) + "\\n");
  process.exit(3);
}
`;
  const path = join(dir, "child.ts");
  writeFileSync(path, script);
  return path;
}

interface ChildRun {
  code: number;
  stdout: string;
  stderr: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function exited(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.on("exit", () => resolve());
    child.on("error", () => resolve());
  });
}

async function runChild(script: string, args: string[]): Promise<ChildRun> {
  const child = spawn(process.execPath, [script, ...args], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });
  await Promise.race([exited(child), delay(8000)]);
  await Promise.race([once(child.stdout, "close"), delay(1000)]);
  return { code: Number(child.exitCode ?? -1), stdout, stderr };
}

function waitFor(condition: () => boolean, limitMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = (): void => {
      if (condition()) {
        resolve();
        return;
      }
      if (Date.now() - started > limitMs) {
        reject(new Error("timed out waiting for the child process"));
        return;
      }
      setTimeout(tick, 20);
    };
    tick();
  });
}

describe("a night log", () => {
  it("appends fsynced lines and reads them back", () => {
    const file = logFile();
    const log = openLog(file, now);
    const first = log.say("ear", "step.done", 'Ear: heard "View notes, button" after 62 keys.', {
      job: "budget-set-amount",
      ref: "jobs/budget-set-amount/before/ear.jsonl",
      ms: 141_200,
    });
    const second = log.say("night", "night.started", "Night: the listening watch began on time.");
    expect(log.read()).toEqual([first, second]);
    log.close();

    expect(first.n).toBe(1);
    expect(first.prev).toBe(ZERO_HASH);
    expect(first.hash).toBe(hashLine({ ...first, hash: "" }));
    expect(first.job).toBe("budget-set-amount");
    expect(first.ms).toBe(141_200);
    expect(second.n).toBe(2);
    expect(second.prev).toBe(first.hash);
    expect(second.t).toBe(NOW.toISOString());

    const text = readFileSync(file, "utf8");
    expect(text.endsWith("\n")).toBe(true);
    expect(JSON.parse(text.split("\n")[0] ?? "{}")).toEqual(first);
    expect(verifyChain(text)).toEqual({ ok: true, lines: 2, problems: [] });
  });

  it("refuses sentences that are empty, broken over lines or too long", () => {
    const file = logFile();
    const log = openLog(file, now);
    expect(() => log.say("night", "night.started", "   ")).toThrow(/empty/);
    expect(() => log.say("night", "night.started", "Night: two\nlines.")).toThrow(/line break/);
    expect(() => log.say("night", "night.started", "word ".repeat(26))).toThrow(/26 words/);
    expect(() => log.say("night", "nope.started" as Did, "Night: anything.")).toThrow(/did/);
    expect(() => log.say("ghost" as Who, "night.started", "Ghost: anything.")).toThrow(/crew/);
    expect(log.say("night", "night.started", `${"word ".repeat(24)}word.`).n).toBe(1);
    log.close();
  });

  it("refuses to write after close and after a failed write", () => {
    const file = logFile();
    const log = openLog(file, now);
    log.say("night", "night.started", "Night: the night started on time.");
    log.close();
    log.close();
    expect(() => log.say("night", "night.ended", "Night: the night ended on time.")).toThrow(/closed/);

    const failing = openLog(logFile(), now);
    rmSync(logFile(), { force: true });
    mkdirSync(logFile());
    expect(() => failing.say("night", "night.ended", "Night: the night ended on time.")).toThrow(/failed/);
    expect(() => failing.say("night", "night.ended", "Night: the night ended on time.")).toThrow(/refuses/);
    failing.close();
  });
});

describe("tampering on a real 12-line log", () => {
  it("finds one edited line in the middle, first or last", () => {
    const file = logFile();
    twelveLines(file);
    editSay(file, 6, "A different sentence crept in here.");
    const middle = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([middle.line, middle.what]).toEqual([6, "edited"]);

    rmSync(file);
    twelveLines(file);
    editSay(file, 1, "A different sentence crept in here.");
    const first = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([first.line, first.what]).toEqual([1, "edited"]);

    rmSync(file);
    twelveLines(file);
    editSay(file, 12, "A different sentence crept in here.");
    const last = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([last.line, last.what]).toEqual([12, "edited"]);
  });

  it("finds a line that was edited and rehashed, through the next line's prev", () => {
    const file = logFile();
    twelveLines(file);
    editSay(file, 6, "A different sentence crept in here.", true);
    const problem = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([problem.line, problem.what]).toEqual([6, "edited"]);
  });

  it("finds an added field, changed spacing and a wrong-typed field", () => {
    const file = logFile();
    twelveLines(file);
    replaceLine(file, 6, (line) => ({ ...line, note: "added by a sneaky pen" }));
    const extra = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([extra.line, extra.what]).toEqual([6, "edited"]);

    rmSync(file);
    twelveLines(file);
    const raw = rawLines(file);
    raw[5] = (raw[5] ?? "{}").replace('{"n"', '{ "n"');
    writeFileSync(file, `${raw.join("\n")}\n`);
    const spacing = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([spacing.line, spacing.what]).toEqual([6, "edited"]);

    rmSync(file);
    twelveLines(file);
    replaceLine(file, 6, (line) => {
      const typed = line as unknown as { ms?: unknown };
      typed.ms = "not a number";
      return line;
    });
    const typed = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([typed.line, typed.what]).toEqual([6, "edited"]);
  });

  it("names the line numbers that are gone, one or two in a row", () => {
    const file = logFile();
    twelveLines(file);
    deleteLines(file, 7);
    const one = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([one.line, one.what]).toEqual([7, "missing"]);
    expect(one.sentence).toContain("7");

    rmSync(file);
    twelveLines(file);
    deleteLines(file, 7, 8);
    const two = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([two.line, two.what]).toEqual([7, "missing"]);
    expect(two.sentence).toContain("7");
    expect(two.sentence).toContain("8");
  });

  it("finds two swapped neighbours", () => {
    const file = logFile();
    twelveLines(file);
    swapLines(file, 5, 6);
    const problem = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([problem.line, problem.what]).toEqual([5, "order"]);
  });

  it("names both lines of a distant swap", () => {
    const file = logFile();
    twelveLines(file);
    swapLines(file, 5, 9);
    const result = verifyChain(readFileSync(file, "utf8"));
    expect(result.ok).toBe(false);
    expect(result.problems.length).toBeGreaterThanOrEqual(1);
    const said = result.problems.map((problem) => problem.sentence).join(" ");
    expect(said).toContain("5");
    expect(said).toContain("9");
  });

  it("finds a middle line that is not JSON", () => {
    const file = logFile();
    twelveLines(file);
    const raw = rawLines(file);
    raw[3] = "half a line, no json";
    writeFileSync(file, `${raw.join("\n")}\n`);
    const problem = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([problem.line, problem.what]).toEqual([4, "unreadable"]);
  });

  it("finds a torn last line, with or without valid JSON in it", () => {
    const file = logFile();
    twelveLines(file);
    const tail = readFileSync(file, "utf8");
    writeFileSync(file, `${tail}{"n":13,"t":"2026-12-23T21:12:00.000Z","who":"night"}`);
    let problem = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([problem.line, problem.what]).toEqual([13, "torn"]);

    rmSync(file);
    twelveLines(file);
    writeFileSync(file, `${readFileSync(file, "utf8")}{"n":13,"t":"2026`);
    problem = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([problem.line, problem.what]).toEqual([13, "torn"]);
  });
});

describe("resuming after a power cut", () => {
  it("cuts the torn line, keeps it in <file>.torn and writes night.resumed", () => {
    const file = logFile();
    twelveLines(file);
    writeFileSync(file, `${readFileSync(file, "utf8")}{"n":13,"t":"2026`);
    const log = openLog(file);
    const lines = log.read();
    const next = log.say("night", "night.ended", "Night: the night ended on time.");
    log.close();

    expect(lines).toHaveLength(13);
    const resumed = lines[12];
    expect(resumed?.did).toBe("night.resumed");
    expect(resumed?.say).toContain("17 bytes");
    expect(resumed?.say).toContain("night.jsonl.torn");
    expect(readFileSync(`${file}.torn`, "utf8")).toContain('{"n":13,"t":"2026');
    expect(next.n).toBe(14);
    expect(next.prev).toBe(resumed?.hash);
    expect(verifyChain(readFileSync(file, "utf8")).ok).toBe(true);
  });

  it("cuts a whole torn last line even when it ends with a newline", () => {
    const file = logFile();
    twelveLines(file);
    writeFileSync(file, `${readFileSync(file, "utf8")}{"n":13,"t":"2026\n`);
    const problem = singleProblem(verifyChain(readFileSync(file, "utf8")));
    expect([problem.line, problem.what]).toEqual([13, "torn"]);

    const log = openLog(file);
    const lines = log.read();
    log.close();
    expect(lines).toHaveLength(13);
    expect(lines[12]?.did).toBe("night.resumed");
    expect(readFileSync(`${file}.torn`, "utf8")).toContain('{"n":13,"t":"2026');
    expect(verifyChain(readFileSync(file, "utf8")).ok).toBe(true);
  });

  it("cuts with ftruncate: the kept bytes and the inode are untouched", () => {
    const file = logFile();
    twelveLines(file);
    writeFileSync(file, `${readFileSync(file, "utf8")}{"n":13,"t":"2026`);
    const before = readFileSync(file);
    const keptLength = before.length - 17;
    const inode = statSync(file).ino;

    const log = openLog(file);
    log.close();

    const after = readFileSync(file);
    expect(statSync(file).ino).toBe(inode);
    expect(after.subarray(0, keptLength)).toEqual(before.subarray(0, keptLength));
    expect(readFileSync(`${file}.torn`, "utf8")).toContain('{"n":13,"t":"2026');
  });

  it("repairs a last line cut in the middle of a multi-byte character", () => {
    const file = logFile();
    twelveLines(file);
    const torn = Buffer.from('{"n":13,"say":"r\u00e9",', "utf8").subarray(0, -1);
    writeFileSync(file, Buffer.concat([readFileSync(file), torn]));
    const before = readFileSync(file);
    const keptLength = before.length - torn.length;

    const log = openLog(file);
    const lines = log.read();
    log.close();

    expect(lines).toHaveLength(13);
    expect(lines[12]?.did).toBe("night.resumed");
    expect(lines[12]?.say).toContain(`${torn.length} bytes`);
    const kept = readFileSync(`${file}.torn`);
    expect(kept.subarray(0, torn.length)).toEqual(torn);
    expect(kept.subarray(torn.length, torn.length + 1)).toEqual(Buffer.from("\n"));
    expect(readFileSync(file).subarray(0, keptLength)).toEqual(before.subarray(0, keptLength));
    expect(verifyChain(readFileSync(file, "utf8")).ok).toBe(true);
  });

  it("leaves the log byte for byte unchanged when <file>.torn cannot be written", () => {
    const file = logFile();
    twelveLines(file);
    writeFileSync(file, `${readFileSync(file, "utf8")}{"n":13,"t":"2026`);
    const before = readFileSync(file);
    mkdirSync(`${file}.torn`);

    expect(() => openLog(file)).toThrow();
    expect(() => openLog(file)).toThrow();
    expect(readFileSync(file)).toEqual(before);
    expect(existsSync(`${file}.lock`)).toBe(false);
  });

  it("refuses to open an edited log, naming the line", () => {
    const file = logFile();
    twelveLines(file);
    editSay(file, 6, "A different sentence crept in here.");
    expect(() => openLog(file, now)).toThrow(/Line 6/);
    expect(() => openLog(file, now)).toThrow(/Line 6/);
  });
});

describe("the lock on the log", () => {
  it("refuses a second writer in this process and from a child", async () => {
    const file = logFile();
    const log = openLog(file, now);
    expect(() => openLog(file, now)).toThrow(new RegExp(`pid ${process.pid}`));
    const run = await runChild(writeChildScript(), ["refuse", file]);
    expect(run.code).not.toBe(0);
    expect(run.stderr).toContain(String(process.pid));
    log.close();
  });

  it("takes over a stale lock", async () => {
    const file = logFile();
    mkdirSync(dirname(file), { recursive: true });
    const dead = spawn(process.execPath, ["-e", "process.exit(0)"]);
    await exited(dead);
    writeFileSync(`${file}.lock`, JSON.stringify({ pid: dead.pid, start: "1" }));
    const log = openLog(file, now);
    expect(log.read()).toEqual([]);
    log.close();

    writeFileSync(`${file}.lock`, "not json");
    const second = openLog(file, now);
    second.close();

    writeFileSync(`${file}.lock`, JSON.stringify({ pid: process.pid, start: "999" }));
    const third = openLog(file, now);
    third.close();
  });
});

describe("two writers racing for the lock", () => {
  it("lets exactly one of two real processes win, ten rounds over", async () => {
    const script = writeChildScript();
    for (let round = 0; round < 10; round += 1) {
      const file = join(dir, "runs", `race-${round}.jsonl`);
      const runs = await Promise.all([runChild(script, ["race", file]), runChild(script, ["race", file])]);
      expect(runs.filter((run) => run.code === 0)).toHaveLength(1);
    }
  }, 60_000);
});

describe("a child killed while writing", () => {
  it("leaves a log that opens again and keeps every acknowledged line", async () => {
    const file = logFile();
    const child = spawn(process.execPath, [writeChildScript(), "loop", file], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      out += chunk;
    });
    // Attach the close listener now: the child may die before we wait on it.
    const stdoutClosed = once(child.stdout, "close");
    try {
      await waitFor(() => out.split("\n").filter((line) => line !== "").length >= 20, 5000);
    } finally {
      child.kill("SIGKILL");
      await exited(child);
      await stdoutClosed;
    }
    const acknowledged = out
      .split("\n")
      .filter((line) => line !== "")
      .map(Number);
    expect(acknowledged.length).toBeGreaterThanOrEqual(20);
    const log = openLog(file);
    const inFile = log.read().map((line) => line.n);
    log.close();
    expect(existsSync(`${file}.lock`)).toBe(false);
    for (const n of acknowledged) expect(inFile).toContain(n);
    expect(verifyChain(readFileSync(file, "utf8")).ok).toBe(true);
  });
});

describe("noctule verify", () => {
  it("prints one clean line and returns 0", async () => {
    const file = logFile();
    twelveLines(file);
    const { lines, out } = capture();
    expect(await main(["verify", file], out)).toBe(0);
    expect(lines).toEqual(["12 lines. Nothing was changed."]);
  });

  it("prints one line per problem and returns 1", async () => {
    const file = logFile();
    twelveLines(file);
    editSay(file, 6, "A different sentence crept in here.");
    const { lines, out } = capture();
    expect(await main(["verify", file], out)).toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("line 6");
  });

  it("returns 2 for a missing file or argument", async () => {
    const noArg = capture();
    expect(await main(["verify"], noArg.out)).toBe(2);
    expect(noArg.lines[0]).toContain("verify");
    const noFile = capture();
    expect(await main(["verify", join(dir, "nope.jsonl")], noFile.out)).toBe(2);
    expect(noFile.lines[0]).toContain("nope.jsonl");
  });

  it("lists the command in the help", async () => {
    const { lines, out } = capture();
    expect(await main(["--help"], out)).toBe(0);
    expect(lines[0]).toContain("verify");
  });
});

describe("a real child process", () => {
  it("runs verify through node", async () => {
    const file = logFile();
    twelveLines(file);
    const run = await promisify(execFile)(process.execPath, [cliEntry, "verify", file], { cwd: repoRoot });
    expect(run.stdout.trim()).toBe("12 lines. Nothing was changed.");
    expect(run.stderr).toBe("");
  });
});

describe("a path of this computer", () => {
  it("never gets into a line", () => {
    const log = openLog(logFile(), now);
    const line = log.say("ear", "step.done", "Unclear: no file /home/someone/app/x");
    log.close();
    expect(line.say).toBe("Unclear: no file ~/app/x");
    expect(verifyChain(readFileSync(logFile(), "utf8")).ok).toBe(true);
  });
});
