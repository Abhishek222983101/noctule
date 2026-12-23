// noctule night: start the night, or carry on the one that was cut off
// (SYSTEM-ARCHITECTURE §14, §18). The doctor's findings come first: anything
// missing stops the start. A night of the same app and base without a
// night.ended line is carried on, even from yesterday, with the settings in
// its night.json; --new never carries on, and a new night never writes into
// an old folder. The lock is the app's working-copy lock, taken after the
// doctor; sleep is blocked with systemd-inhibit or caffeinate for as long as
// the night runs, through a child that dies when this process dies. Every log
// line is printed as it is written: time, who, sentence. A fault is not an
// end: the night stops with a step.failed line and can be carried on. Exit 0
// the night ended, 1 it could not start, 2 it was asked wrongly, 3 it was
// stopped.
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Bench } from "../bench/bench.ts";
import { openBench } from "../bench/bench.ts";
import { runGit } from "../bench/git.ts";
import { nightId } from "../canon.ts";
import { type DoctorOptions, doctor, type Finding } from "../doctor.ts";
import { findOrphan, stopOrphan } from "../hands/orphan.ts";
import type { App } from "../jobs/app.ts";
import { loadApp } from "../jobs/app.ts";
import { type JobCard, loadCards } from "../jobs/card.ts";
import { type NightLog, openLog } from "../log/log.ts";
import { loadConfig } from "../night/config.ts";
import { runNight } from "../night/driver.ts";
import { openDurable } from "../night/durable.ts";
import type { NightParts } from "../night/parts.ts";
import type { NightConfig, Place } from "../night/place.ts";
import { realParts } from "../night/real.ts";
import { sweepOldBoxes } from "../senses/ear/orca.ts";
import { unknownOption } from "./args.ts";
import { findingLines, REPO_ROOT, readSettings, resolveApp } from "./doctor.ts";

type Out = (line: string) => void;

// One night's settings, read back on a carry-on: they never change midway.
export type NightSettings = {
  app: string;
  base: string;
  until: string;
  jobs: string[];
  start: string;
  started: string;
};

export type NightDeps = {
  root?: string;
  // The doctor's checks and the tokens and the sleep blocker and the bench,
  // each replaceable for the tests; the night runs the real ones.
  check?: (options: DoctorOptions) => Promise<Finding[]>;
  runNight?: typeof runNight;
  // undefined means the real bench, so a test can drop its fake.
  openBench?: typeof openBench | undefined;
  blockSleep?: () => { stop(): void } | null;
  sweepBoxes?: () => Promise<void>;
  stopOrphans?: (folder: string) => Promise<void>;
  githubToken?: () => Promise<string | undefined>;
  now?: () => Date;
  env?: Record<string, string | undefined>;
  marks?: boolean;
};

const optionsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// A night's settings file; unreadable or wrong-shaped is no night at all.
export function readNight(file: string): NightSettings | null {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const seen = value as Record<string, unknown>;
  const text = (field: string): string | null =>
    typeof seen[field] === "string" && (seen[field] as string) !== "" ? (seen[field] as string) : null;
  const app = text("app");
  const base = text("base");
  const until = text("until");
  const start = text("start");
  if (app === null || base === null || until === null || start === null) return null;
  const jobs = Array.isArray(seen.jobs)
    ? seen.jobs.filter((job): job is string => typeof job === "string")
    : [];
  return { app, base, until, jobs, start, started: text("started") ?? "" };
}

// True when the log holds its night.ended line: that night is over.
export function hadEnded(logFile: string): boolean {
  let text: string;
  try {
    text = readFileSync(logFile, "utf8");
  } catch {
    return false; // no log: no ended line either
  }
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    try {
      if ((JSON.parse(line) as { did?: unknown }).did === "night.ended") return true;
    } catch {
      // A torn line is not an ended line.
    }
  }
  return false;
}

// The newest night of this app and base that never ended; null when none.
export function findCarriedOn(runs: string, app: string, base: string): string | null {
  let names: string[];
  try {
    names = readdirSync(runs, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.endsWith(`-${app}`))
      .map((entry) => entry.name)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  } catch {
    return null; // no runs folder yet
  }
  for (let at = names.length - 1; at >= 0; at -= 1) {
    const folder = join(runs, names[at] as string);
    const saved = readNight(join(folder, "night.json"));
    if (saved === null || saved.app !== app || saved.base !== base) continue;
    if (hadEnded(join(folder, "night.jsonl"))) continue;
    return folder;
  }
  return null;
}

// A new night never writes into an old folder: the night id, then -2, -3...
export function newNightFolder(runs: string, id: string): string {
  for (let at = 1; ; at += 1) {
    const name = at === 1 ? id : `${id}-${at}`;
    if (!existsSync(join(runs, name))) return join(runs, name);
  }
}

// --until HH:MM is today's clock time, or tomorrow's when it is past; else
// --hours from now.
export function untilDate(untilText: string | undefined, hours: number, now: Date): Date {
  if (untilText === undefined) return new Date(now.getTime() + hours * 3_600_000);
  const found = /^(\d{1,2}):(\d{2})$/.exec(untilText.trim());
  const at = found === null ? null : { h: Number(found[1]), m: Number(found[2]) };
  if (at === null || at.h > 23 || at.m > 59) {
    throw new Error(`--until "${untilText}" is not a clock time like 23:00`);
  }
  const target = new Date(now);
  target.setHours(at.h, at.m, 0, 0);
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
  return target;
}

// Sleep is blocked while the night runs: systemd-inhibit on Linux, caffeinate
// on macOS, as a child that watches our process id, so a killed night leaves
// no blocker behind. Neither tool here is no blocker, not an error.
export function blockSleep(): { stop(): void } | null {
  const mine = String(process.pid);
  const tries: [string, string[]][] = [
    [
      "systemd-inhibit",
      ["--what", "sleep:idle", "--why", "the night runs", "tail", `--pid=${mine}`, "-f", "/dev/null"],
    ],
    ["caffeinate", ["-i", "-s", "-w", mine]],
  ];
  for (const [file, args] of tries) {
    let child: ReturnType<typeof spawn> | null = null;
    try {
      child = spawn(file, args, { stdio: "ignore" });
    } catch {
      continue;
    }
    let dead = false;
    child.on("error", () => {
      dead = true;
    });
    return {
      stop: () => {
        if (!dead) child.kill("SIGTERM");
      },
    };
  }
  return null;
}

// GITHUB_TOKEN from the environment, else what gh itself holds.
async function tokenOf(deps: NightDeps): Promise<string | undefined> {
  const env = deps.env ?? process.env;
  const own = env.GITHUB_TOKEN;
  if (own !== undefined && own !== "") return own;
  if (deps.githubToken !== undefined) return deps.githubToken();
  try {
    const said = await promisify(execFile)("gh", ["auth", "token"]);
    const token = said.stdout.trim();
    return token === "" ? undefined : token;
  } catch {
    return undefined;
  }
}

// The orphaned Tirion groups of one night: every pid file in its state folder.
async function stopOrphansOf(folder: string): Promise<void> {
  const state = join(folder, "state");
  if (!existsSync(state)) return;
  for (const name of readdirSync(state)) {
    if (!name.endsWith(".pid.json")) continue;
    const file = join(state, name);
    const orphan = findOrphan(file);
    if (orphan !== null) await stopOrphan(orphan, file);
  }
}

type Started = { at: string; job: string; say: string };

// The cut, from the log's own fields: the last step.started that never got
// its step.done, step.failed or step.reused back. What is left on disk is
// that step's job and sentence, and the clock time it started.
export function cutOff(logFile: string): Started | null {
  let text: string;
  try {
    text = readFileSync(logFile, "utf8");
  } catch {
    return null;
  }
  const started: { at: string; job: string; say: string }[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    let row: { t?: unknown; job?: unknown; did?: unknown; say?: unknown };
    try {
      row = JSON.parse(line) as typeof row;
    } catch {
      continue; // a torn line is not a step line
    }
    const did = typeof row.did === "string" ? row.did : "";
    const job = typeof row.job === "string" ? row.job : "";
    if (did === "step.started") {
      started.push({
        at: typeof row.t === "string" ? row.t.slice(11, 16) : "",
        job,
        say: typeof row.say === "string" ? row.say : "",
      });
    } else if (did === "step.done" || did === "step.failed" || did === "step.reused") {
      const done = started.findIndex((step) => step.job === job);
      if (done !== -1) started.splice(done, 1);
    }
  }
  return started.length === 0 ? null : (started.at(-1) ?? null);
}

// Every line the night writes is printed as it is written: time, who, sentence.
export function printing(log: NightLog, out: Out): NightLog {
  return {
    say: (who, did, sentence, extra) => {
      const line = log.say(who, did, sentence, extra);
      out(`${line.t.slice(11, 19)} ${line.who} ${line.say}`);
      return line;
    },
    read: () => log.read(),
    close: () => log.close(),
  };
}

export async function run(argv: string[], out: Out, deps: NightDeps = {}): Promise<number> {
  const now = deps.now ?? ((): Date => new Date());
  const root = deps.root ?? REPO_ROOT;
  const known = ["--app", "--until", "--hours", "--jobs", "--base", "--new"];
  let app: string | undefined;
  let untilText: string | undefined;
  let hours: number | undefined;
  let jobsFilter: string[] | undefined;
  let baseArg: string | undefined;
  let fresh = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] as string;
    const value = argv[index + 1];
    if (
      argument === "--app" ||
      argument === "--until" ||
      argument === "--hours" ||
      argument === "--jobs" ||
      argument === "--base"
    ) {
      if (value === undefined) {
        out(`noctule night: ${argument} needs a value; see --help.`);
        return 2;
      }
      if (argument === "--app") app = value;
      else if (argument === "--until") untilText = value;
      else if (argument === "--hours") {
        const count = Number(value);
        if (!Number.isFinite(count) || count <= 0) {
          out("noctule night: --hours needs a number of hours, like --hours 7.");
          return 2;
        }
        hours = count;
      } else if (argument === "--jobs") {
        jobsFilter = value
          .split(",")
          .map((word) => word.trim())
          .filter((word) => word !== "");
      } else baseArg = value;
      index += 1;
      continue;
    }
    if (argument === "--new") {
      fresh = true;
      continue;
    }
    if (argument.startsWith("--")) {
      out(unknownOption(argument, known, "night"));
      return 2;
    }
    out(`noctule night: unexpected argument "${argument}"; see --help.`);
    return 2;
  }
  if (app === undefined) {
    out("noctule night needs an app: noctule night --app <app>.");
    return 2;
  }

  const found = resolveApp(app, root);
  if ("problem" in found) {
    out(`noctule night: ${found.problem}`);
    return 2;
  }
  const appFolder = found.folder;
  let appJson: App;
  try {
    appJson = loadApp(appFolder);
  } catch (error) {
    out(`noctule night: ${optionsOf(error)}`);
    return 2;
  }

  // The doctor's findings first; anything missing stops the start. Our own
  // lock is taken after the doctor, so it never names itself.
  const checks: DoctorOptions = {};
  const doctorSettings = readSettings(root);
  if ("because" in doctorSettings) checks.settingsBecause = doctorSettings.because;
  else checks.settings = doctorSettings.settings;
  checks.app = appFolder;
  const findings = await (deps.check ?? doctor)(checks);
  const marks = deps.marks ?? process.stdout.isTTY === true;
  for (const line of findingLines(findings, marks)) out(line);
  const missing = findings.filter((finding) => finding.state === "missing");
  if (missing.length > 0) {
    out(`not ready: ${missing.length} ${missing.length === 1 ? "thing" : "things"} to fix first.`);
    return 1;
  }
  if (appJson.bench === undefined) {
    out("noctule night: app.json has no bench, so nothing can be fixed; add bench to app.json.");
    return 1;
  }

  let config: NightConfig;
  try {
    config = loadConfig(join(root, "noctule.config.json"));
  } catch (error) {
    out(`noctule night: ${optionsOf(error)}`);
    return 1;
  }
  let cards: JobCard[];
  try {
    cards = loadCards(join(appFolder, "jobs"));
  } catch (error) {
    out(`noctule night: ${optionsOf(error)}`);
    return 1;
  }
  if (jobsFilter !== undefined) {
    const unknown = jobsFilter.filter((id) => !cards.some((card) => card.id === id));
    if (unknown.length > 0) {
      out(
        `noctule night: no job named "${unknown.join(", ")}"; the app's jobs are ${cards.map((card) => card.id).join(", ")}.`,
      );
      return 2;
    }
    cards = cards.filter((card) => jobsFilter.includes(card.id));
  }

  // The bench is opened right after the doctor and the settings, before a
  // night folder is made or carried on: it is its own lock that refuses a
  // second start while one runs, and bench.close() releases it again.
  const blocker = deps.blockSleep !== undefined ? deps.blockSleep() : blockSleep();
  let bench: Bench | null = null;
  let parts: NightParts | null = null;
  let log: NightLog | null = null;
  let code = 0;
  let onSignal: (() => void) | null = null;
  try {
    bench = await (deps.openBench ?? openBench)({ url: appJson.url, bench: appJson.bench }, {});

    // SONAR_TOKEN is optional; a missing model key or GitHub token is not.
    const env = deps.env ?? process.env;
    for (const [who, choice] of [
      ["hands", config.models.hands],
      ["handsStrong", config.models.handsStrong],
      ["ear", config.models.ear],
    ] as const) {
      if (env[choice.keyEnv] === undefined || env[choice.keyEnv] === "") {
        throw new Error(`the environment has no ${choice.keyEnv}, so the ${who} model has no key`);
      }
    }
    const token = await tokenOf(deps);
    if (token === undefined) {
      throw new Error("no GITHUB_TOKEN in the environment, and gh has none, so nothing can be pushed");
    }

    // The night's folder: carried on with its own settings, or made new.
    const runs = join(root, "runs");
    // A carried-on night keeps its own base, so the search is by the config's
    // base; --base belongs to a new night and is a conflict on a carry-on.
    const carried = fresh ? null : findCarriedOn(runs, appJson.id, config.base);
    let nightFolder: string;
    let saved: NightSettings | null;
    if (carried !== null) {
      nightFolder = carried;
      saved = readNight(join(carried, "night.json")) as NightSettings;
      if (
        jobsFilter !== undefined ||
        baseArg !== undefined ||
        untilText !== undefined ||
        hours !== undefined
      ) {
        out(
          `noctule night: ${nightFolder} is carried on with its own settings; run it without --jobs, --base, --until or --hours.`,
        );
        return 2;
      }
    } else {
      nightFolder = newNightFolder(runs, nightId(now(), appJson.id));
      saved = null;
    }
    mkdirSync(nightFolder, { recursive: true });

    let settings: NightSettings;
    let until: Date;
    if (saved !== null) {
      settings = saved;
      until = new Date(saved.until);
      if (Number.isNaN(until.getTime())) throw new Error(`the saved end time "${saved.until}" is not a time`);
      const missingCards = saved.jobs.filter((id) => !cards.some((card) => card.id === id));
      if (missingCards.length > 0) {
        throw new Error(`the night's job "${missingCards.join(", ")}" is not in the app's jobs folder`);
      }
      cards = cards.filter((card) => saved.jobs.includes(card.id));
    } else {
      until = untilDate(untilText, hours ?? 7, now());
      const base = baseArg ?? config.base;
      let start: string;
      try {
        start = (await runGit(appJson.bench.folder, ["rev-parse", base])).trim();
      } catch (error) {
        throw new Error(`the base branch ${base} cannot be read: ${optionsOf(error)}`);
      }
      settings = {
        app: appJson.id,
        base,
        until: until.toISOString(),
        jobs: cards.map((card) => card.id),
        start,
        started: now().toISOString(),
      };
      writeFileSync(join(nightFolder, "night.json"), `${JSON.stringify(settings, null, 2)}\n`);
    }

    const logFile = join(nightFolder, "night.jsonl");
    // A broken chain is refused here, before anything else runs.
    log = printing(openLog(logFile, now), out);

    let resumedFrom: string | undefined;
    if (saved !== null) {
      // Before anything else: the orphans of the cut are stopped. A Tirion
      // that still lives and writes must stop, or the night must not start.
      try {
        await (deps.stopOrphans ?? stopOrphansOf)(nightFolder);
      } catch (error) {
        throw new Error(`an orphan of the cut could not be stopped: ${optionsOf(error)}`);
      }
      try {
        // A live Ear of another night is not ours to stop; the part that
        // needs a box refuses one and says so.
        await (deps.sweepBoxes ?? ((): Promise<void> => sweepOldBoxes(undefined)))();
      } catch {
        // The Ear's own open refuses a box it cannot use.
      }
      const cut = cutOff(logFile);
      resumedFrom = cut === null ? "the cut" : `the cut at ${cut.at} during ${cut.job}: ${cut.say}`;
      log.say(
        "night",
        "night.resumed",
        cut === null
          ? "cut off. Carrying on."
          : `cut off at ${cut.at} during ${cut.job}: ${cut.say} Carrying on.`,
      );
    }

    // The parts run against the night's own base, not the config's.
    const place: Place = {
      app: appJson,
      appFolder,
      work: appJson.bench.folder,
      night: nightFolder,
      config: { ...config, base: settings.base },
      env: {
        GITHUB_TOKEN: token,
        ...(env.SONAR_TOKEN === undefined ? {} : { SONAR_TOKEN: env.SONAR_TOKEN }),
      },
    };
    for (const choice of [config.models.hands, config.models.handsStrong, config.models.ear]) {
      place.env[choice.keyEnv] = env[choice.keyEnv];
    }
    const durable = openDurable({ stateDir: join(nightFolder, "state"), log, now });
    parts = realParts(place, bench, { log, durable, now });
    const made = parts;
    // The first SIGINT or SIGTERM stops the children and ends the run; the
    // next start carries on. A second one ends at once.
    let stopping = false;
    onSignal = (): void => {
      if (stopping) process.exit(3);
      stopping = true;
      void (async (): Promise<void> => {
        try {
          await made.end();
        } catch {
          // Everything that could be closed is closed.
        }
        blocker?.stop();
        process.exit(3);
      })();
    };
    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);
    await (deps.runNight ?? runNight)({
      cards,
      parts,
      durable,
      log,
      now,
      until,
      ...(resumedFrom === undefined ? {} : { resumedFrom }),
    });
  } catch (error) {
    // A fault is not an end: nothing is written into night.ended, and the
    // next start carries this night on. A refusal before the log exists is
    // only printed, and nothing was written.
    out(`noctule night: ${optionsOf(error)}`);
    log?.say("night", "step.failed", `the night stopped: ${optionsOf(error)}`);
    code = 1;
  } finally {
    if (parts !== null) {
      try {
        await parts.end();
      } catch {
        // Closed all the same.
      }
    }
    try {
      // end() closed it already when the parts were built; a lone bench is
      // closed here, and its close releases the lock.
      await bench?.close();
    } catch {
      // Closed all the same.
    }
    blocker?.stop();
    if (onSignal !== null) {
      process.removeListener("SIGINT", onSignal);
      process.removeListener("SIGTERM", onSignal);
    }
    try {
      log?.close();
    } catch {
      // Closed all the same.
    }
  }
  return code;
}
