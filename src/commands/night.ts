// noctule night: start the night, or carry on the one that was cut off
// (SYSTEM-ARCHITECTURE §14, §18). The doctor comes first; anything missing
// stops the start. A night without its night.ended line is carried on with
// its own settings, unless --new is given. A fault is not an end: it is
// written down and the next start carries on.
// Exit 0 the night ended, 1 it could not run, 2 asked wrongly, 3 stopped.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { type BenchSettings, openBench } from "../bench/bench.ts";
import { clearLeftLocks, restoreMissing, runGit } from "../bench/git.ts";
import { nightId } from "../canon.ts";
import { type DoctorOptions, doctor, type Finding } from "../doctor.ts";
import { findOrphan, stopOrphan } from "../hands/orphan.ts";
import { type App, loadApp } from "../jobs/app.ts";
import { type JobCard, loadCards } from "../jobs/card.ts";
import { type NightLog, openLog } from "../log/log.ts";
import { printing } from "../log/print.ts";
import { type Awake, keepAwake } from "../night/awake.ts";
import { loadConfig } from "../night/config.ts";
import { runNight } from "../night/driver.ts";
import { openDurable } from "../night/durable.ts";
import { cutOff, endTime, type NightSettings, newNightFolder, unfinishedNight } from "../night/folder.ts";
import type { NightConfig, Place } from "../night/place.ts";
import { realParts } from "../night/real.ts";
import { sweepOldBoxes } from "../senses/ear/orca.ts";
import { findingLines, REPO_ROOT, readSettings, resolveApp } from "./doctor.ts";
import { type Options, readOptions } from "./options.ts";

type Out = (line: string) => void;
type Env = Record<string, string | undefined>;

const HOURS = 7;
// What a carried-on night already knows; only a new one takes these.
const OWN_SETTINGS = ["--jobs", "--base", "--until", "--hours"] as const;

// Everything outside this file, each replaceable for the tests.
export type NightDeps = {
  root?: string;
  check?: (options: DoctorOptions) => Promise<Finding[]>;
  runNight?: typeof runNight;
  openBench?: typeof openBench | undefined;
  blockSleep?: () => Awake | null;
  sweepBoxes?: () => Promise<void>;
  stopOrphans?: (folder: string) => Promise<void>;
  githubToken?: () => Promise<string | undefined>;
  now?: () => Date;
  env?: Env;
  marks?: boolean;
};

// A reason not to run: one sentence for the person, and the exit code.
class NotTonight extends Error {
  readonly code: 1 | 2;
  constructor(code: 1 | 2, message: string) {
    super(message);
    this.code = code;
  }
}

type Tonight = {
  app: App;
  appFolder: string;
  bench: NonNullable<App["bench"]>;
  config: NightConfig;
  cards: JobCard[];
  cut: CutNight | null;
};

type OpenNight = { folder: string; settings: NightSettings; carriedOn: boolean };

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// Runs a read that may fail and turns its error into a reason with a code.
function orNot<T>(code: 1 | 2, read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw new NotTonight(code, words(error));
  }
}

function askedOf(argv: readonly string[]): Options {
  const asked = readOptions(argv, {
    command: "night",
    values: ["--app", ...OWN_SETTINGS],
    switches: ["--new"],
  });
  if ("problem" in asked) throw new NotTonight(2, asked.problem);
  const hours = asked.values.get("--hours");
  if (hours !== undefined && !(Number(hours) > 0 && Number.isFinite(Number(hours)))) {
    throw new NotTonight(2, "--hours needs a number of hours, like --hours 7.");
  }
  return asked;
}

async function askTheDoctor(
  root: string,
  appFolder: string,
  carryingOn: boolean,
  out: Out,
  deps: NightDeps,
): Promise<void> {
  const read = readSettings(root);
  const findings = await (deps.check ?? doctor)({
    app: appFolder,
    carryingOn,
    ...("because" in read ? { settingsBecause: read.because } : { settings: read.settings }),
  });
  for (const line of findingLines(findings, deps.marks ?? process.stdout.isTTY === true)) out(line);
  const missing = findings.filter((finding) => finding.state === "missing").length;
  if (missing > 0) {
    throw new NotTonight(1, `not ready: ${missing} ${missing === 1 ? "thing" : "things"} to fix first.`);
  }
}

type CutNight = NonNullable<ReturnType<typeof unfinishedNight>>;

// The cut-off night to carry on: the one on the base that was named, else the
// one on the usual base. --new wants none.
function nightLeftOpen(asked: Options, root: string, app: string, usual: string): CutNight | null {
  if (asked.switches.has("--new")) return null;
  const runs = join(root, "runs");
  const named = asked.values.get("--base");
  const own = named === undefined ? null : unfinishedNight(runs, app, named);
  return own ?? unfinishedNight(runs, app, usual);
}

function pickCards(cards: JobCard[], wanted: string | undefined): JobCard[] {
  if (wanted === undefined) return cards;
  const ids = wanted
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "");
  const unknown = ids.filter((id) => !cards.some((card) => card.id === id));
  if (ids.length === 0 || unknown.length > 0) {
    const known = cards.map((card) => card.id).join(", ");
    throw new NotTonight(2, `no job named "${unknown.join(", ")}"; the app's jobs are ${known}.`);
  }
  return cards.filter((card) => ids.includes(card.id));
}

async function tonight(asked: Options, root: string, out: Out, deps: NightDeps): Promise<Tonight> {
  const name = asked.values.get("--app");
  if (name === undefined) throw new NotTonight(2, "it needs an app: noctule night --app <app>.");
  const found = resolveApp(name, root);
  if ("problem" in found) throw new NotTonight(2, found.problem);
  const app = orNot(2, () => loadApp(found.folder));
  const usual = readSettings(root);
  const base = "because" in usual ? "" : usual.settings.base;
  const cut = nightLeftOpen(asked, root, app.id, base ?? "");
  await askTheDoctor(root, found.folder, cut !== null, out, deps);
  if (app.bench === undefined) {
    throw new NotTonight(1, "app.json has no bench, so nothing can be fixed; add bench to app.json.");
  }
  const config = orNot(1, () => loadConfig(join(root, "noctule.config.json")));
  const cards = orNot(1, () => loadCards(join(found.folder, "jobs")));
  return {
    app,
    appFolder: found.folder,
    bench: app.bench,
    config,
    cards: pickCards(cards, asked.values.get("--jobs")),
    cut,
  };
}

// The keys the night hands to its parts, and nothing else of the environment.
// SonarQube's token is optional; a model without a key or no GitHub is not.
async function keysOf(config: NightConfig, deps: NightDeps): Promise<Env> {
  const env = deps.env ?? process.env;
  const keys: Env = {};
  for (const [who, model] of Object.entries(config.models)) {
    const key = env[model.keyEnv] ?? "";
    if (key === "") throw new Error(`the environment has no ${model.keyEnv}, so the ${who} model has no key`);
    keys[model.keyEnv] = key;
  }
  const github = env.GITHUB_TOKEN || (await (deps.githubToken ?? tokenOfGh)());
  if (!github) {
    throw new Error("no GITHUB_TOKEN in the environment, and gh has none, so nothing can be pushed");
  }
  keys.GITHUB_TOKEN = github;
  if (env.SONAR_TOKEN) keys.SONAR_TOKEN = env.SONAR_TOKEN;
  return keys;
}

async function tokenOfGh(): Promise<string | undefined> {
  try {
    return (await promisify(execFile)("gh", ["auth", "token"])).stdout.trim() || undefined;
  } catch {
    return undefined; // no gh, or not signed in
  }
}

async function commitOf(folder: string, base: string): Promise<string> {
  try {
    return (await runGit(folder, ["rev-parse", base])).trim();
  } catch (error) {
    throw new Error(`the base branch ${base} cannot be read: ${words(error)}`);
  }
}

// The night to work on: the one that was cut off, or a new one on disk.
async function openNight(input: Tonight, asked: Options, runs: string, now: Date): Promise<OpenNight> {
  const { cut } = input;
  if (cut !== null) {
    // Naming the night's own base only says which night is meant.
    const changes = (option: string): boolean =>
      asked.values.has(option) && !(option === "--base" && asked.values.get(option) === cut.settings.base);
    if (OWN_SETTINGS.some(changes)) {
      throw new NotTonight(
        2,
        `${cut.folder} is carried on with its own settings; run it without ${OWN_SETTINGS.join(", ")}, or start another with --new.`,
      );
    }
    return { ...cut, carriedOn: true };
  }
  const until = orNot(2, () =>
    endTime(asked.values.get("--until"), Number(asked.values.get("--hours") ?? HOURS), now),
  );
  const base = asked.values.get("--base") ?? input.config.base;
  const settings: NightSettings = {
    app: input.app.id,
    base,
    until: until.toISOString(),
    jobs: input.cards.map((card) => card.id),
    start: await commitOf(input.bench.folder, base),
    started: now.toISOString(),
  };
  const folder = newNightFolder(runs, nightId(now, input.app.id));
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "night.json"), `${JSON.stringify(settings, null, 2)}\n`);
  return { folder, settings, carriedOn: false };
}

// The night's own cards, in the order of the app's folder.
function cardsOf(night: OpenNight, cards: readonly JobCard[]): JobCard[] {
  const missing = night.settings.jobs.filter((id) => !cards.some((card) => card.id === id));
  if (missing.length > 0) {
    throw new Error(`the night's job "${missing.join(", ")}" is not in the app's jobs folder`);
  }
  return cards.filter((card) => night.settings.jobs.includes(card.id));
}

// The Tirion groups a cut left behind: every pid file in the night's state.
async function stopOrphansOf(folder: string): Promise<void> {
  const state = join(folder, "state");
  if (!existsSync(state)) return;
  for (const name of readdirSync(state).filter((one) => one.endsWith(".pid.json"))) {
    const file = join(state, name);
    const orphan = findOrphan(file);
    if (orphan !== null) await stopOrphan(orphan, file);
  }
}

// Clears what the cut left running and says where the night goes on. A Tirion
// that still writes and can't be stopped keeps the night from starting.
async function carryOn(
  folder: string,
  bench: BenchSettings,
  log: NightLog,
  deps: NightDeps,
): Promise<string> {
  try {
    await (deps.stopOrphans ?? stopOrphansOf)(folder);
  } catch (error) {
    throw new Error(`a program the cut left running could not be stopped: ${words(error)}`);
  }
  await clearLeftLocks(bench.folder);
  // Only the file the bench needs to start: anything else missing may be
  // Tirion's own work.
  const proof = relative(bench.folder, join(bench.root, bench.proof));
  if (!proof.startsWith("..")) await restoreMissing(bench.folder, [proof]);
  // A box that can't be cleared is refused later, by the Ear that needs it.
  await (deps.sweepBoxes ?? (() => sweepOldBoxes(undefined)))().catch(() => undefined);
  const cut = cutOff(join(folder, "night.jsonl"));
  const where = cut === null ? "" : ` at ${cut.at} during ${cut.job}: ${cut.say}`;
  log.say("night", "night.resumed", cut === null ? "cut off. Carrying on." : `cut off${where} Carrying on.`);
  return `the cut${where}`;
}

// The first signal closes everything and ends; the next start carries on. A
// second one ends at once.
function onStop(close: () => Promise<void>): { off: () => void } {
  let stopping = false;
  const stop = (): void => {
    if (stopping) process.exit(3);
    stopping = true;
    void close().finally(() => process.exit(3));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  return {
    off: () => {
      process.removeListener("SIGINT", stop);
      process.removeListener("SIGTERM", stop);
    },
  };
}

// Runs the night. What it opens is put on `closing` at once, so that whatever
// happens next, everything open is closed, last one first.
async function work(input: Tonight, asked: Options, root: string, out: Out, deps: NightDeps): Promise<void> {
  const now = deps.now ?? (() => new Date());
  const closing: (() => unknown)[] = [];
  const closeAll = async (): Promise<void> => {
    for (const close of closing.splice(0).reverse()) {
      try {
        await close();
      } catch {
        // The rest is closed all the same.
      }
    }
  };
  let log: NightLog | undefined;
  try {
    const awake = (deps.blockSleep ?? keepAwake)();
    closing.push(() => awake?.stop());
    // The bench holds the app folder's lock: it refuses a second night before
    // that one can touch a night folder.
    const bench = await (deps.openBench ?? openBench)({ url: input.app.url, bench: input.bench }, {});
    closing.push(() => bench.close());
    const keys = await keysOf(input.config, deps);
    const night = await openNight(input, asked, join(root, "runs"), now());
    const cards = cardsOf(night, input.cards);
    const until = new Date(night.settings.until);
    if (Number.isNaN(until.getTime())) {
      throw new Error(`the saved end time "${night.settings.until}" is not a time`);
    }
    // A log whose chain is broken is refused here, before anything runs.
    const opened = printing(openLog(join(night.folder, "night.jsonl"), now), out);
    log = opened;
    closing.push(() => opened.close());
    const resumedFrom = night.carriedOn ? await carryOn(night.folder, input.bench, opened, deps) : undefined;
    const place: Place = {
      app: input.app,
      appFolder: input.appFolder,
      work: input.bench.folder,
      night: night.folder,
      config: { ...input.config, base: night.settings.base },
      env: keys,
    };
    const durable = openDurable({ stateDir: join(night.folder, "state"), log: opened, now });
    const parts = realParts(place, bench, { log: opened, durable, now });
    closing.push(() => parts.end());
    const signals = onStop(closeAll);
    closing.push(signals.off);
    await (deps.runNight ?? runNight)({
      cards,
      parts,
      durable,
      log: opened,
      now,
      until,
      pause: (ms) => new Promise((done) => setTimeout(done, ms)),
      ...(resumedFrom === undefined ? {} : { resumedFrom }),
    });
  } catch (error) {
    // Written while the log is still open, and never as night.ended.
    if (!(error instanceof NotTonight))
      log?.say("night", "step.failed", `the night stopped: ${words(error)}`);
    throw error;
  } finally {
    await closeAll();
  }
}

export async function run(argv: string[], out: Out, deps: NightDeps = {}): Promise<number> {
  const root = deps.root ?? REPO_ROOT;
  try {
    const asked = askedOf(argv);
    await work(await tonight(asked, root, out, deps), asked, root, out, deps);
    return 0;
  } catch (error) {
    const said = words(error);
    out(said.startsWith("noctule night") ? said : `noctule night: ${said}`);
    return error instanceof NotTonight ? error.code : 1;
  }
}
