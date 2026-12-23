// The demo night as a whole (noctule demo): run it, carry it on after a cut,
// cut it on purpose, and read from its folder how it ended. What happened is
// read from the folder, never from memory: the process that made it may be
// the one that was killed.
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { clearLeftLocks, restoreMissing } from "../bench/git.ts";
import { type LogLine, openLog } from "../log/log.ts";
import { printing } from "../log/print.ts";
import { verifyChain } from "../log/verify.ts";
import { openOrca } from "../senses/ear/orca.ts";
import { demoParts } from "./demo.ts";
import { runNight } from "./driver.ts";
import { openDurable } from "./durable.ts";
import { cutOff } from "./folder.ts";

const RUNWAY_MS = 2 * 60 * 60_000;
const LOG = "night.jsonl";
const EFFECTS = "effects.jsonl";
const WATCH_MS = 15;

type Out = (line: string) => void;
type Effect = {
  what: string;
  job: string;
  state: string;
  found?: boolean;
  commit?: string;
  trailer?: string;
};

export type DemoResult = {
  ended: boolean;
  openedUp: number;
  fineAlready: number;
  other: number;
  // Acts that happened more than once, named: "merge/till-add-item/<commit>".
  twice: string[];
  chain: "whole" | "broken";
  jobs: string[];
};

function rowsOf<T>(file: string): T[] {
  if (!existsSync(file)) return [];
  const rows: T[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    try {
      rows.push(JSON.parse(line) as T);
    } catch {
      // An empty line, or one the cut tore: it never became a fact.
    }
  }
  return rows;
}

export function happenedTwice(folder: string): string[] {
  const seen = new Set<string>();
  const twice: string[] = [];
  for (const one of rowsOf<Effect>(join(folder, EFFECTS))) {
    if (one.state !== "done" || one.found === true) continue;
    const key = `${one.what}/${one.job}/${one.commit ?? one.trailer ?? ""}`;
    if (seen.has(key)) twice.push(key);
    seen.add(key);
  }
  return twice;
}

export function demoResult(folder: string): DemoResult {
  const file = join(folder, LOG);
  const lines = rowsOf<LogLine>(file);
  const jobs = lines
    .filter((line) => line.did === "job.done")
    .map((line) => `${line.job ?? ""}: ${line.say}`);
  const starting = (words: string): number => jobs.filter((job) => job.includes(`: ${words}: `)).length;
  const openedUp = starting("Opened up");
  const fineAlready = starting("Fine already");
  return {
    ended: lines.some((line) => line.did === "night.ended"),
    openedUp,
    fineAlready,
    other: jobs.length - openedUp - fineAlready,
    twice: happenedTwice(folder),
    chain: existsSync(file) && verifyChain(readFileSync(file, "utf8")).ok ? "whole" : "broken",
    jobs,
  };
}

// The one good end: three opened up, one fine, nothing twice, the log whole.
export function wentWell(result: DemoResult): boolean {
  return (
    result.ended &&
    result.openedUp === 3 &&
    result.fineAlready === 1 &&
    result.other === 0 &&
    result.twice.length === 0 &&
    result.chain === "whole"
  );
}

// Runs the night in this process, or carries on the one in the folder.
export async function demoNight(
  options: { folder: string; slow?: number; orca?: boolean },
  out: Out,
): Promise<void> {
  const folder = resolve(options.folder);
  mkdirSync(folder, { recursive: true });
  const cut = cutOff(join(folder, LOG));
  const log = printing(openLog(join(folder, LOG)), out);
  try {
    if (cut !== null && existsSync(join(folder, "setup.json"))) {
      const till = join(folder, "till");
      await clearLeftLocks(till);
      await restoreMissing(till);
    }
    const { parts, cards } = await demoParts({
      folder,
      night: "demo",
      ...(options.slow === undefined ? {} : { slow: options.slow }),
      ...(options.orca === true ? { listener: openOrca } : {}),
    });
    try {
      await runNight({
        cards,
        parts,
        durable: openDurable({ stateDir: join(folder, "state"), log }),
        log,
        now: () => new Date(),
        until: new Date(Date.now() + RUNWAY_MS),
        ...(cut === null ? {} : { resumedFrom: `the cut at ${cut.at} during ${cut.job}` }),
      });
    } finally {
      await parts.end();
    }
  } finally {
    log.close();
  }
}

// When to cut: asked again and again while the night runs.
export type CutWhen = (folder: string, runningMs: number) => boolean;

// The first moment an act begins: its start line is down, its done line isn't.
export function duringAct(what: string): CutWhen {
  return (folder) => rowsOf<Effect>(join(folder, EFFECTS)).some((one) => one.what === what);
}

export type Run = { cut: boolean; ms: number; code: number | null };

// The night in its own process group. A cut is SIGKILL to the whole group:
// nothing gets the chance to tidy up, as when the plug is pulled.
export async function nightProcess(
  command: { cli: string; folder: string; slow?: number; orca?: boolean; when?: CutWhen },
  out: Out,
): Promise<Run> {
  const { cli, folder, slow, orca, when } = command;
  const args = [cli, "demo", "--folder", folder, ...(slow === undefined ? [] : ["--slow", String(slow)])];
  if (orca === true) args.push("--orca");
  const child: ChildProcess = spawn(process.execPath, args, {
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const started = Date.now();
  let cut = false;
  const kill = (): void => {
    if (child.pid === undefined || child.exitCode !== null) return;
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // It ended by itself in this very moment.
    }
  };
  const watch = setInterval(() => {
    if (cut || when === undefined || !when(folder, Date.now() - started)) return;
    cut = true;
    kill();
  }, WATCH_MS);
  // Whoever stops this process stops the night with it.
  process.once("exit", kill);
  for (const stream of [child.stdout, child.stderr]) {
    if (stream !== null) createInterface({ input: stream }).on("line", out);
  }
  try {
    const code = await new Promise<number | null>((settle, reject) => {
      child.once("error", reject);
      child.once("close", (status) => settle(status));
    });
    return { cut: cut && code === null, ms: Date.now() - started, code };
  } finally {
    clearInterval(watch);
    process.removeListener("exit", kill);
  }
}

// The whole story of a cut night: each cut in turn, then on to the end.
export async function cutNight(
  command: {
    cli: string;
    folder: string;
    slow?: number;
    orca?: boolean;
    cuts: { name: string; when: CutWhen }[];
  },
  out: Out,
): Promise<Run[]> {
  const { cuts, ...night } = command;
  const runs: Run[] = [];
  for (const { name, when } of cuts) {
    const run = await nightProcess({ ...night, when }, out);
    runs.push(run);
    if (!run.cut) return runs;
    out("");
    out(`*** Killed with SIGKILL ${name}. Starting again on the same folder. ***`);
    out("");
  }
  runs.push(await nightProcess(night, out));
  return runs;
}
