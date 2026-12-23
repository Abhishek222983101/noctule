// Part 5.3d: the demo night's parts. The whole crew runs on the small till
// with no key, no model, no Docker and no network: Hands applies a recorded
// patch, the gate answers as a demo stand-in, the listening is the tree
// driver's words taken from the sweep, and every side effect (patch applied,
// commit, push, pull request opened, merge) is appended to effects.jsonl, so
// a kill test can count what happened and nothing happens twice unseen.

import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from "node:fs";
import { freemem } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright";
import { type Bench, openBench } from "../bench/bench.ts";
import { openBrowser, openPage } from "../bench/browser.ts";
import { copyApp } from "../bench/copy.ts";
import { answers, fileIsFresh } from "../bench/fresh.ts";
import { branchOf, commitAll, diff, git } from "../bench/git.ts";
import { freePort } from "../bench/server.ts";
import { branchName, LIMITS, sessionName } from "../canon.ts";
import type { GateResult } from "../gate/sonar.ts";
import { parseAddress } from "../jobs/address.ts";
import { type App, loadApp } from "../jobs/app.ts";
import { type JobCard, type MouseStep, parseCard } from "../jobs/card.ts";
import { mapScreen } from "../map/map.ts";
import { dodges } from "../referee/dodges.ts";
import { heard } from "../referee/heard.ts";
import { looksSame } from "../referee/looksSame.ts";
import { redWithout } from "../referee/redWithout.ts";
import {
  type CheckId,
  type CheckResult,
  type CheckState,
  runCheck,
  saveEvidence,
} from "../referee/result.ts";
import { saved } from "../referee/saved.ts";
import { variation } from "../referee/variation.ts";
import type { OpenListener } from "../senses/ear/listener.ts";
import { openTree } from "../senses/ear/tree.ts";
import { look } from "../senses/eye.ts";
import { sweep } from "../senses/job.ts";
import { replay } from "../senses/replay.ts";
import { type Stop, SWEEP_LIMITS } from "../senses/sweep.ts";
import { type Crew, openCrew } from "./crew.ts";
import type { Checked, Decided, Fixed, Listened, NightParts, Opened, Seen, Swept } from "./parts.ts";
import { tryFolder } from "./place.ts";
import type { StepContext } from "./types.ts";
import { decide, type JudgedResult } from "./verdict.ts";

// The try a commit belongs to, read from its own trailer.
async function tryOf(till: string, commit: string): Promise<number> {
  const message = await git(till, ["log", "-1", "--format=%B", commit]);
  return Number(/^Noctule-Try: \S+\/(\d+)\.\d+$/m.exec(message)?.[1] ?? 1);
}

export type DemoOptions = {
  folder: string;
  night: string;
  slow?: number;
  // Who hears the fixed page: the browser's own words by default, or Orca.
  listener?: OpenListener;
};

const sleep = (ms: number): Promise<void> => new Promise((settle) => setTimeout(settle, ms));

const plain = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const gb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

// The gate's stand-in, named the same way everywhere it is written down: the
// pull request file, the gate answer and the seventh result.
const GATE_WORDS = "demo stand-in, SonarQube was not asked";

// The copy's own app.json: this night's port, and the copy itself as the
// folder the bench serves, so the recorded fixes are the code that runs.
function rewriteApp(folder: string, port: number): App {
  const file = join(folder, "app.json");
  const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  raw.url = `http://127.0.0.1:${port}`;
  raw.edit = ["."];
  const bench = raw.bench;
  if (typeof bench !== "object" || bench === null) throw new Error("app.json has no bench");
  (bench as Record<string, unknown>).start = ["node", "server.ts", String(port)];
  writeFileSync(file, `${JSON.stringify(raw, null, 2)}\n`);
  return loadApp(folder);
}

// What the finished set-up records, written last: a restart reuses the copy,
// the bare repository and the port instead of making them again.
type Setup = { port: number; base: string };

function readSetup(folder: string): Setup {
  const saved = JSON.parse(readFileSync(join(folder, "setup.json"), "utf8")) as Partial<Setup>;
  if (typeof saved.port !== "number" || typeof saved.base !== "string" || saved.base === "") {
    throw new Error(`${join(folder, "setup.json")} does not name a port and a base commit`);
  }
  return { port: saved.port, base: saved.base };
}

// The half-made leftovers of a set-up that never finished; an act could never
// have run without a finished set-up, so none of it is worth keeping.
function clearHalfMade(folder: string): void {
  for (const name of ["till", "origin.git", "sweeps", "ear", "checks", "eye"]) {
    rmSync(join(folder, name), { recursive: true, force: true });
  }
  for (const name of [
    "effects.jsonl",
    "merged.json",
    "verdicts.jsonl",
    "handoffs.jsonl",
    "map-before.json",
    "map-after.json",
    "till.lock",
    "till.server",
    "till.bench-return",
  ]) {
    rmSync(join(folder, name), { force: true });
  }
}

// A port rewrite touches only app.json, wherever the copy stands: a half
// applied patch on a job branch is never swept into the commit.
async function commitPort(till: string): Promise<void> {
  if ((await git(till, ["status", "--porcelain", "app.json"])).trim() === "") return;
  await git(till, ["add", "app.json"]);
  await git(till, ["commit", "-m", "The demo night's port"]);
}

// A pull request of the local bare repository, shaped like GitHub's first.
type PullRecord = {
  number: number;
  title: string;
  state: "open" | "closed";
  url: string;
  head: { ref: string; sha: string };
  base: { ref: string };
  merged: boolean;
  merge_commit_sha: string | null;
  body: string;
  // The gate's stand-in words, the same sentence the seventh result carries.
  gate: string;
};

// One side effect, as the kill tests count it: the "start" line is written
// before the act, the "done" line after it. An act is counted twice only when
// two "done" lines without found: true name the same what, job and commit.
type Effect = {
  at: string;
  what: string;
  job: string;
  state: "start" | "done";
  found?: true;
  commit?: string;
  number?: number;
  trailer?: string;
  branch?: string;
  files?: string[];
  url?: string;
};

function readEffects(file: string): Effect[] {
  if (!existsSync(file)) return [];
  const rows: Effect[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (line.trim() === "") continue;
    try {
      rows.push(JSON.parse(line) as Effect);
    } catch {
      // A line torn by a kill is lost bookkeeping, not a lost act: the acts
      // are looked up on disk.
    }
  }
  return rows;
}

// True when the ref exists in the repository at dir.
async function refExists(dir: string, ref: string): Promise<boolean> {
  try {
    await git(dir, ["rev-parse", "--verify", ref]);
    return true;
  } catch {
    return false;
  }
}

// The first commit on the branch whose message carries the trailer, and the
// files it changed; none when the branch or the commit is missing.
async function commitWithTrailer(
  till: string,
  branch: string,
  trailer: string,
): Promise<{ ok: true; commit: string; files: string[] } | { ok: false }> {
  if (!(await refExists(till, `refs/heads/${branch}`))) return { ok: false };
  const sha = (await git(till, ["log", "--format=%H", "--fixed-strings", "--grep", trailer, branch]))
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line !== "");
  if (sha === undefined) return { ok: false };
  const files = (await git(till, ["show", "--name-only", "--format=", sha]))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return { ok: true, commit: sha, files };
}

function pullFile(bare: string, number: number): string {
  return join(bare, "pulls", `${number}.json`);
}

function readPull(bare: string, number: number): PullRecord | undefined {
  const file = pullFile(bare, number);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as PullRecord;
  } catch {
    return undefined;
  }
}

// The pull request whose head is this commit, or none.
function readPullByHead(bare: string, sha: string): PullRecord | undefined {
  const pulls = join(bare, "pulls");
  if (!existsSync(pulls)) return undefined;
  for (const name of readdirSync(pulls)
    .filter((one) => one.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, "en"))) {
    const pull = readPull(bare, Number(name.replace(/\.json$/, "")));
    if (pull !== undefined && pull.head.sha === sha) return pull;
  }
  return undefined;
}

function nextPullNumber(bare: string): number {
  const pulls = join(bare, "pulls");
  if (!existsSync(pulls)) return 1;
  let highest = 0;
  for (const name of readdirSync(pulls)) {
    const match = /^(\d+)\.json$/.exec(name);
    if (match !== null) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}

export async function demoParts({
  folder,
  night,
  slow,
  listener = openTree,
}: DemoOptions): Promise<{ parts: NightParts; cards: JobCard[] }> {
  const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const demoApp = join(repo, "demo-app");
  const patches = join(demoApp, "patches");
  mkdirSync(folder, { recursive: true });
  const effects = join(folder, "effects.jsonl");
  const marker = join(folder, "setup.json");
  let till: string;
  let bare: string;
  let port: number;
  let app: App;
  if (existsSync(marker)) {
    // The set-up finished before: the copy, the bare repository and the port
    // are reused. A server that still answers on the port is kept only when
    // it is ours and serves this folder, the bench's own leftover rule; a
    // stranger's server makes the copy take a new port instead.
    const setup = readSetup(folder);
    till = join(folder, "till");
    bare = join(folder, "origin.git");
    port = setup.port;
    app = loadApp(till);
    const bench = app.bench;
    if (bench === undefined) throw new Error("the demo app has no bench");
    const url = `http://127.0.0.1:${port}`;
    if (
      (await answers(url)) &&
      (await fileIsFresh(bench.root, "plain", url, join(till, "till.js"))) !== "fresh"
    ) {
      port = await freePort();
      app = rewriteApp(till, port);
      await commitPort(till);
      writeFileSync(marker, `${JSON.stringify({ ...setup, port }, null, 2)}\n`);
    }
  } else {
    clearHalfMade(folder);
    till = await copyApp(demoApp, join(folder, "till"));
    bare = join(folder, "origin.git");
    await git(folder, ["init", "--bare", bare]);
    port = await freePort();
    app = rewriteApp(till, port);
    // The rewritten app.json belongs to the copy's first commit: the commit
    // the first fix is measured against.
    await git(till, ["add", "-A"]);
    await git(till, ["commit", "--amend", "--no-edit"]);
    await git(till, ["remote", "add", "origin", bare]);
    await git(till, ["push", "origin", "main"]);
    // The marker is written last: it exists only when everything above held.
    const base = (await git(till, ["rev-parse", "HEAD"])).trim();
    writeFileSync(marker, `${JSON.stringify({ port, base }, null, 2)}\n`);
  }

  const cards = readdirSync(join(till, "jobs"))
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, "en"))
    .map((name) => parseCard(JSON.parse(readFileSync(join(till, "jobs", name), "utf8")), join("jobs", name)));

  const benchSettings = app.bench;
  if (benchSettings === undefined) throw new Error("the demo app has no bench");

  let bench: Bench | null = null;
  let crew: Crew | null = null;
  const walks = new Map<string, { swept: Swept; stops: Stop[] }>();
  const routes = new Map<string, string[]>();
  const mergedJobs = new Set<string>();

  // Nothing lives only in memory: a restart reads the walks, the routes and
  // the merges of the earlier process back from the night's folder.
  const readSweepRecord = (job: string): { swept: Swept; stops: Stop[] } | undefined => {
    const file = join(folder, "sweeps", `${job}.json`);
    if (!existsSync(file)) return undefined;
    let record: {
      result?: Swept["result"];
      sentence?: string;
      heard?: string[];
      route?: string[];
      stops?: Stop[];
    };
    try {
      record = JSON.parse(readFileSync(file, "utf8")) as typeof record;
    } catch {
      return undefined;
    }
    if (record.result === undefined || record.sentence === undefined || record.stops === undefined) {
      return undefined;
    }
    const swept: Swept = {
      result: record.result,
      sentence: record.sentence,
      heard: record.heard ?? [],
      route: record.route ?? [],
      evidence: [relative(folder, join(folder, "sweeps", `${job}.txt`))],
    };
    walks.set(job, { swept, stops: record.stops });
    routes.set(job, record.route ?? []);
    return { swept, stops: record.stops };
  };
  for (const name of existsSync(join(folder, "sweeps")) ? readdirSync(join(folder, "sweeps")) : []) {
    if (name.endsWith(".json")) readSweepRecord(name.replace(/\.json$/, ""));
  }
  if (existsSync(join(folder, "merged.json"))) {
    for (const job of JSON.parse(readFileSync(join(folder, "merged.json"), "utf8")) as string[]) {
      mergedJobs.add(job);
    }
  }

  const requireBench = (): Bench => {
    if (bench === null) throw new Error("the bench is not open: begin() must run first");
    return bench;
  };

  // The "start" line goes down before the act, the "done" line after it; a
  // restart whose act is on disk but whose "done" line was lost writes the
  // line with found: true.
  const startEffect = (what: string, job: string, extra: Partial<Effect> = {}): void => {
    appendFileSync(
      effects,
      `${JSON.stringify({ at: new Date().toISOString(), what, job, state: "start", ...extra })}\n`,
    );
  };
  const doneEffect = (what: string, job: string, extra: Partial<Effect> = {}): void => {
    appendFileSync(
      effects,
      `${JSON.stringify({ at: new Date().toISOString(), what, job, state: "done", ...extra })}\n`,
    );
  };

  // The job's branch, made from main first; a restart finds it and stands on it.
  const ensureBranch = async (card: JobCard): Promise<void> => {
    const branch = branchName(card.id);
    if ((await branchOf(till)) === branch) return;
    if (await refExists(till, `refs/heads/${branch}`)) {
      await git(till, ["switch", branch]);
      return;
    }
    await git(till, ["fetch", "origin"]);
    await git(till, ["switch", "main"]);
    await git(till, ["merge", "--ff-only", "origin/main"]);
    await git(till, ["switch", "-c", branch]);
  };

  const writeMerged = (): void => {
    writeFileSync(join(folder, "merged.json"), `${JSON.stringify([...mergedJobs], null, 2)}\n`);
  };

  // The keys that finish the job now, kept like a real night keeps them: the
  // second night presses them again.
  const keepRoute = (job: string, commit: string): void => {
    const keys = routes.get(job) ?? [];
    if (keys.length === 0) return;
    const route = { job, keys, commit, made: new Date().toISOString() };
    writeFileSync(join(folder, "jobs", job, "route.json"), `${JSON.stringify(route, null, 2)}\n`);
  };

  // True when the act a start line names really happened, looked up on disk.
  const actDone = async (one: Effect): Promise<boolean> => {
    if (one.what === "patch applied") {
      const branch = branchName(one.job);
      if (!(await refExists(till, `refs/heads/${branch}`))) return false;
      try {
        await git(till, ["apply", "--reverse", "--check", join(patches, `${one.job}.patch`)]);
        return true;
      } catch {
        return (await commitWithTrailer(till, branch, `${one.job}/`)).ok;
      }
    }
    if (one.what === "commit" && one.trailer !== undefined) {
      return (await commitWithTrailer(till, branchName(one.job), one.trailer)).ok;
    }
    if (one.what === "push" && one.branch !== undefined) {
      return refExists(bare, `refs/heads/${one.branch}`);
    }
    if (one.what === "pull request opened" && one.number !== undefined) {
      const pull = readPull(bare, one.number);
      return pull !== undefined && pull.head.sha === one.commit;
    }
    if (one.what === "merge" && one.number !== undefined) {
      return readPull(bare, one.number)?.merged === true;
    }
    return false;
  };

  // A start whose act happened but whose done line was lost gets its line now.
  const reconcileEffects = async (): Promise<void> => {
    const rows = readEffects(effects);
    const answered = (one: Effect): boolean =>
      rows.some(
        (other) =>
          other.state === "done" &&
          other.what === one.what &&
          other.job === one.job &&
          (one.commit === undefined || other.commit === one.commit) &&
          (one.number === undefined || other.number === one.number) &&
          (one.trailer === undefined || other.trailer === one.trailer),
      );
    for (const one of rows.filter((row) => row.state === "start")) {
      if (answered(one)) continue;
      if (await actDone(one)) {
        doneEffect(one.what, one.job, {
          found: true,
          ...(one.commit === undefined ? {} : { commit: one.commit }),
          ...(one.number === undefined ? {} : { number: one.number }),
          ...(one.trailer === undefined ? {} : { trailer: one.trailer }),
        });
      }
    }
  };
  await reconcileEffects();

  // One fresh page on untouched starting data: a new browser copy, ready text
  // waited for. The card's prepare is the caller's.
  const openFresh = async (card: JobCard): Promise<{ page: Page; close: () => Promise<void> }> => {
    const browser = await openBrowser();
    try {
      await openPage(browser.page, new URL(card.start, app.url).toString(), card.ready);
      return { page: browser.page, close: () => browser.close() };
    } catch (error) {
      await browser.close();
      throw error;
    }
  };

  const sweepNow = async (card: JobCard): Promise<Swept> => {
    const opened = await openFresh(card);
    try {
      const walked = await sweep(opened.page, card, app.shortcuts, SWEEP_LIMITS);
      const evidence = saveEvidence(
        join(folder, "sweeps"),
        card.id,
        [walked.sentence].concat(
          walked.heard.map((stop) =>
            stop.name === "" ? `${stop.key}: nothing` : `${stop.key}: "${stop.name}"`,
          ),
        ),
      );
      const swept: Swept = {
        result: walked.result === "reached_but_silent" ? "silent" : walked.result,
        sentence: walked.sentence,
        heard: walked.heard.map((stop) => stop.name),
        route: walked.route ?? [],
        evidence: [relative(folder, evidence)],
      };
      // The walk is on disk before anything reads it back after a restart.
      writeFileSync(
        join(folder, "sweeps", `${card.id}.json`),
        `${JSON.stringify({ ...swept, stops: walked.heard }, null, 2)}\n`,
      );
      walks.set(card.id, { swept, stops: walked.heard });
      routes.set(card.id, walked.route ?? []);
      return swept;
    } finally {
      await opened.close();
    }
  };

  // The card as the report shows it, never with its variation.
  for (const { variation: _leftOut, ...card } of cards) {
    mkdirSync(join(folder, "jobs", card.id), { recursive: true });
    writeFileSync(join(folder, "jobs", card.id, "card.json"), `${JSON.stringify(card, null, 2)}\n`);
  }

  const parts: NightParts = {
    begin: async () => {
      if (bench === null) {
        bench = await openBench({ url: app.url, bench: benchSettings });
      }
    },

    end: async () => {
      const open = bench;
      bench = null;
      const folks = crew;
      crew = null;
      if (folks !== null) {
        try {
          await folks.close();
        } catch {
          // end() never throws.
        }
      }
      if (open === null) return;
      try {
        await open.close();
      } catch {
        // end() never throws.
      }
    },

    room: () => {
      const disk = statfsSync(folder);
      const freeDisk = disk.bavail * disk.bsize;
      const freeRam = freemem();
      const ok = freeDisk >= LIMITS.DISK_MIN && freeRam >= LIMITS.RAM_MIN;
      const room = `disk ${gb(freeDisk)} free and memory ${gb(freeRam)} free`;
      return {
        ok,
        sentence: ok
          ? `The room holds: ${room}.`
          : `The room is too small: ${room} (the limits are ${gb(LIMITS.DISK_MIN)} of disk and ${gb(LIMITS.RAM_MIN)} of memory).`,
      };
    },

    eye: async (card): Promise<Seen> => {
      const outcome = await look(card, app, { shots: join(folder, "eye", card.id) });
      const last = outcome.shots.at(-1);
      if (last !== undefined) {
        mkdirSync(join(folder, "jobs", card.id, "before"), { recursive: true });
        copyFileSync(last, join(folder, "jobs", card.id, "before", "eye.png"));
      }
      return {
        ok: outcome.result === "finished",
        sentence: outcome.sentence,
        evidence: outcome.shots.map((one) => relative(folder, one)),
      };
    },

    sweep: sweepNow,

    ear: async (card): Promise<Listened> => {
      // After a restart the walk comes from the sweep's record on disk.
      const walk = walks.get(card.id) ?? readSweepRecord(card.id);
      if (walk === undefined) {
        throw new Error(`ear: the sweep of ${card.id} has not run, so there is nothing to hear`);
      }
      // The record keeps every stop as one line, always marked simulated: the
      // words are the sweep's, not a listener's.
      const record = join(folder, "jobs", card.id, "before", "ear.jsonl");
      mkdirSync(dirname(record), { recursive: true });
      writeFileSync(
        record,
        `${walk.stops
          .map((stop, i) =>
            JSON.stringify({
              i,
              key: stop.key,
              said: stop.name,
              ms: 0,
              driver: "tree",
              simulated: true,
            }),
          )
          .join("\n")}\n`,
      );
      const last = walk.swept.heard[walk.swept.heard.length - 1] ?? "";
      return {
        result:
          walk.swept.result === "finished"
            ? "finished"
            : walk.swept.result === "unclear"
              ? "unclear"
              : "stuck",
        says: `${last} (simulated)`,
        heard: walk.swept.heard,
        evidence: [relative(folder, record)],
      };
    },

    fix: async (card, ask, _context: StepContext): Promise<Fixed> => {
      if (slow !== undefined) await sleep(slow);
      const session = sessionName(night, card.id, ask.try);
      const patch = join(patches, `${card.id}.patch`);
      if (!existsSync(patch)) {
        return {
          result: "failed",
          stop: "unclear",
          sentence: `No recorded fix for ${card.id}.`,
          changed: [],
          costUsd: 0,
          session,
        };
      }
      await ensureBranch(card);
      const branch = branchName(card.id);
      // Look first: applied or committed, the fix is already there, and no
      // second side effect line is written.
      let already = (await commitWithTrailer(till, branch, `${card.id}/`)).ok;
      if (!already) {
        try {
          await git(till, ["apply", "--reverse", "--check", patch]);
          already = true;
        } catch {
          already = false;
        }
      }
      if (already) {
        return {
          result: "finished",
          stop: "works",
          sentence: "looked first: the recorded fix was already there.",
          changed: [],
          costUsd: 0,
          session,
        };
      }
      // A cut in the middle of the patch leaves half of it: start from clean.
      await git(till, ["reset", "--hard"]);
      startEffect("patch applied", card.id, { trailer: `${card.id}/` });
      try {
        await git(till, ["apply", patch]);
      } catch (error) {
        return {
          result: "failed",
          stop: "unclear",
          sentence: `The recorded fix did not apply: ${plain(error)}`,
          changed: [],
          costUsd: 0,
          session,
        };
      }
      doneEffect("patch applied", card.id, { trailer: `${card.id}/` });
      const changed = (await git(till, ["status", "--porcelain"]))
        .trim()
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => line.slice(3).trim());
      return {
        result: "finished",
        stop: "works",
        sentence: "Hands: used the recorded fix (demo).",
        changed,
        costUsd: 0,
        session,
      };
    },

    commit: async (card, tryNumber, round) => {
      await ensureBranch(card);
      const branch = branchName(card.id);
      const trailer = `${card.id}/${tryNumber}.${round}`;
      // Look first: the commit may already stand on the branch.
      const already = await commitWithTrailer(till, branch, trailer);
      if (already.ok) return { commit: already.commit, files: already.files };
      if ((await git(till, ["status", "--porcelain"])).trim() === "") {
        return { commit: null, files: [] };
      }
      startEffect("commit", card.id, { trailer, branch });
      const sha = await commitAll(till, `Fix ${card.id}: ${card.goal}`, { "Noctule-Try": trailer });
      const files = (await git(till, ["show", "--name-only", "--format=", sha]))
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");
      doneEffect("commit", card.id, { trailer, branch, commit: sha, files });
      return { commit: sha, files };
    },

    check: async (card, commit, swept): Promise<Checked> => {
      const shots = tryFolder({ night: folder }, card.id, await tryOf(till, commit));
      const kept = (checked: Checked): Checked => {
        mkdirSync(shots, { recursive: true });
        writeFileSync(join(shots, "checks.json"), `${JSON.stringify({ commit, ...checked }, null, 2)}\n`);
        return checked;
      };
      const url = new URL(card.start, app.url).toString();
      const open = () => openFresh(card);
      const before = (await git(till, ["rev-parse", `${commit}^`])).trim();
      const foundDodge = dodges(await diff(till, before, commit));
      if (foundDodge.length > 0) {
        return kept({
          results: [],
          verdict: "failed",
          reason: `The change tries a dodge: ${foundDodge.map((one) => one.sentence).join(" ")}`,
        });
      }
      // A dead end's own sweep brought no route; the fix is what opens one, so
      // the route the checks replay is swept now, on the fixed code.
      const route = swept.route.length > 0 ? swept.route : (await sweepNow(card)).route;
      // Evidence paths are named relative to the night's folder.
      const relativeEvidence = (one: CheckResult): CheckResult => ({
        ...one,
        evidence: one.evidence.map((path) => relative(folder, path)),
      });
      const plan: { id: CheckId; run: (() => Promise<CheckResult>) | null }[] = [
        { id: "saved", run: () => saved({ card, route, open, shots }) },
        {
          id: "heard",
          run: () => heard({ card, url, shortcuts: app.shortcuts, open, listener, shots }),
        },
        {
          id: "variation",
          run:
            card.variation === undefined
              ? null
              : () => variation({ card, shortcuts: app.shortcuts, open, shots }),
        },
        {
          id: "red_without",
          run: () =>
            redWithout({ card, open, bench: requireBench(), before, shortcuts: app.shortcuts, shots }),
        },
      ];
      const results: CheckResult[] = [];
      const notRun: CheckId[] = [];
      let firstBad: CheckState | null = null;
      for (const step of plan) {
        if (firstBad !== null || step.run === null) {
          notRun.push(step.id);
          continue;
        }
        const result = await step.run();
        results.push(result);
        if (result.state !== "passed") firstBad = result.state;
      }
      if (firstBad !== null) {
        const last = results[results.length - 1];
        return kept({
          results: results.map(relativeEvidence),
          verdict: firstBad,
          reason: `${firstBad}: ${last?.sentence ?? ""} Left out: ${notRun.join(", ") || "nothing"}.`,
        });
      }
      // looks_same loads one browser twice; a prepare that saves to storage
      // would leave the second load on different data, so the same starting
      // state is forced first: reset, then the job's own prepare.
      const looksPrepare: MouseStep[] | undefined =
        card.prepare === undefined ? undefined : [{ click: "button(Reset demo data)" }, ...card.prepare];
      const same = await looksSame({
        url,
        ready: card.ready,
        ...(looksPrepare === undefined ? {} : { prepare: looksPrepare }),
        control: parseAddress(card.target),
        bench: requireBench(),
        before,
        fix: commit,
        shots,
      });
      const own = await runCheck("own_tests", async () => {
        const lines: string[] = [];
        const checked = spawnSync(process.execPath, ["--check", join(till, "till.js")], { encoding: "utf8" });
        const file = (output: string[]): string => saveEvidence(shots, "own-tests", output);
        if (checked.status !== 0) {
          return {
            state: checked.status === null ? "unclear" : "failed",
            sentence: `node --check refused till.js: ${checked.stderr ?? ""}`.trim(),
            evidence: [file(["node --check till.js did not pass.", checked.stderr ?? ""])],
          };
        }
        lines.push("node --check till.js passed.");
        const earlier = [...routes.entries()].filter(([id]) => mergedJobs.has(id) && id !== card.id);
        for (const [id, earlierRoute] of earlier) {
          const earlierCard = cards.find((one) => one.id === id);
          if (earlierCard === undefined) continue;
          const opened = await openFresh(earlierCard);
          try {
            const outcome = await replay(opened.page, earlierCard, earlierRoute);
            lines.push(`The route of ${id} still works: ${outcome.sentence}`);
            if (!outcome.ok) {
              return {
                state: "failed",
                sentence: `The earlier route of ${id} no longer works: ${outcome.sentence}`,
                evidence: [file(lines)],
              };
            }
          } finally {
            await opened.close();
          }
        }
        return {
          state: "passed",
          sentence: `node --check passed and ${earlier.length} earlier route(s) still work.`,
          evidence: [file(lines)],
        };
      });
      const all = [...results, same, own];
      const failed = all.find((one) => one.state === "failed");
      const unclear = all.find((one) => one.state === "unclear");
      if (failed !== undefined) {
        return kept({ results: all.map(relativeEvidence), verdict: "failed", reason: failed.sentence });
      }
      if (unclear !== undefined || notRun.length > 0) {
        // A check that did not run is never a pass: with no variation on the
        // card the verdict is unclear, as it is for the real crew.
        return kept({
          results: all.map(relativeEvidence),
          verdict: "unclear",
          reason: `${unclear?.sentence ?? "Checks did not run"} Left out: ${notRun.join(", ")}.`,
        });
      }
      return kept({ results: all.map(relativeEvidence), verdict: "passed", reason: "Every check passed." });
    },

    open: async (card, commit, checked): Promise<Opened> => {
      if (slow !== undefined) await sleep(slow);
      const branch = branchName(card.id);
      // Look first: the branch may already be pushed, and a pull request for
      // this head may already exist.
      const pushed =
        (await refExists(bare, `refs/heads/${branch}`)) &&
        (await git(bare, ["rev-parse", `refs/heads/${branch}`])).trim() === commit;
      const existing = readPullByHead(bare, commit);
      if (pushed && existing !== undefined) return { number: existing.number, url: existing.url };
      if (!pushed) {
        startEffect("push", card.id, { branch, commit });
        await git(till, ["push", "origin", branch]);
        doneEffect("push", card.id, { branch, commit });
      }
      if (existing !== undefined) return { number: existing.number, url: existing.url };
      const number = nextPullNumber(bare);
      mkdirSync(join(bare, "pulls"), { recursive: true });
      // No machine path in it, so the report can be shown to anybody.
      const url = `demo://pull/${number}`;
      const pull: PullRecord = {
        number,
        title: `Fix ${card.id}: ${card.goal}`,
        state: "open",
        url,
        head: { ref: branch, sha: commit },
        base: { ref: "main" },
        merged: false,
        merge_commit_sha: null,
        body: checked.reason,
        gate: GATE_WORDS,
      };
      startEffect("pull request opened", card.id, { number, commit });
      writeFileSync(pullFile(bare, number), `${JSON.stringify(pull, null, 2)}\n`);
      doneEffect("pull request opened", card.id, { number, commit, url });
      return { number, url };
    },

    gate: async (opened, commit): Promise<GateResult> => {
      if (slow !== undefined) await sleep(slow);
      // The stand-in answers at once and invents nothing: no conditions, no
      // server status, and its words say plainly that SonarQube was not asked.
      return {
        commit,
        pullRequest: String(opened.number),
        status: null,
        state: "passed",
        reason: GATE_WORDS,
        conditions: [],
        words: [],
        checkedAt: new Date().toISOString(),
      };
    },

    decide: async (card, commit, checked, gate): Promise<Decided> => {
      // The real last word: all seven results go through the promotion
      // kernel, the seventh made from the gate's stand-in answer, and every
      // answer, refusals too, lands in the night's verdict ledger.
      const state = gate.state === "passed" ? "passed" : gate.state === "refused" ? "failed" : "unclear";
      const proof = join("gates", `${commit}.json`);
      mkdirSync(join(folder, "gates"), { recursive: true });
      writeFileSync(join(folder, proof), `${JSON.stringify(gate, null, 2)}\n`);
      const seventh: JudgedResult = {
        check: "sonarqube",
        state,
        sentence: GATE_WORDS,
        evidence: [proof],
        ms: 0,
        who: "gate",
        commit,
      };
      const verdict = decide({
        job: card.id,
        commit,
        results: [...checked.results.map((one) => ({ ...one, commit })), seventh],
        root: folder,
        ledgerFile: join(folder, "verdicts.jsonl"),
      });
      // Six checks are real here and the seventh is a stand-in, so it never
      // says "all seven".
      const sentence =
        verdict.word === "promote"
          ? `six checks passed on commit ${commit.slice(0, 7)}; SonarQube is not asked in the demo.`
          : verdict.sentence;
      return { word: verdict.word, sentence };
    },

    merge: async (card, opened, commit) => {
      if (slow !== undefined) await sleep(slow);
      // Look first: the pull request may already be merged.
      const existing = readPull(bare, opened.number);
      if (existing?.merged && existing.merge_commit_sha !== null) {
        mergedJobs.add(card.id);
        writeMerged();
        keepRoute(card.id, existing.merge_commit_sha);
        return { commit: existing.merge_commit_sha };
      }
      startEffect("merge", card.id, { number: opened.number, commit });
      const main = (await git(bare, ["rev-parse", "refs/heads/main"])).trim();
      const tree = (await git(bare, ["rev-parse", `${commit}^{tree}`])).trim();
      const merged = (
        await git(bare, [
          "-c",
          "user.name=Noctule",
          "-c",
          "user.email=noctule@localhost",
          "commit-tree",
          tree,
          "-p",
          main,
          "-p",
          commit,
          "-m",
          `Merge pull request #${opened.number} from ${branchName(card.id)}`,
        ])
      ).trim();
      await git(bare, ["update-ref", "refs/heads/main", merged]);
      const pull = readPull(bare, opened.number);
      if (pull === undefined) throw new Error(`pull request #${opened.number} vanished before the merge`);
      pull.state = "closed";
      pull.merged = true;
      pull.merge_commit_sha = merged;
      writeFileSync(pullFile(bare, opened.number), `${JSON.stringify(pull, null, 2)}\n`);
      doneEffect("merge", card.id, { number: opened.number, commit: merged });
      mergedJobs.add(card.id);
      writeMerged();
      keepRoute(card.id, merged);
      return { commit: merged };
    },

    giveUp: async () => {
      await git(till, ["fetch", "origin"]);
      await git(till, ["switch", "main"]);
      await git(till, ["merge", "--ff-only", "origin/main"]);
    },

    map: async (when) => {
      // The till is one small screen: a capped tour keeps the map quick, and
      // the caps are the ones the map's own tests use for the demo app.
      const mapped = await mapScreen(
        app,
        { path: "/", ready: { text: "Oat milk" } },
        { clicks: 8, tabs: 40, arrows: 4 },
      );
      mkdirSync(join(folder, "map"), { recursive: true });
      const file = join(folder, "map", `till-${when}.json`);
      writeFileSync(file, `${JSON.stringify(mapped, null, 2)}\n`);
      return { lit: mapped.lit, dark: mapped.dark, evidence: [relative(folder, file)] };
    },

    replay: async (card, route): Promise<Seen> => {
      const opened = await openFresh(card);
      try {
        const outcome = await replay(opened.page, card, route);
        return { ok: outcome.ok, sentence: outcome.sentence, evidence: [] };
      } finally {
        await opened.close();
      }
    },

    handoff: async (note): Promise<void> => {
      // The crew's own ledger: who holds the work survives a restart.
      if (crew === null) {
        crew = await openCrew({
          folder,
          // Hands is never shown a variation, so its words are hidden from it.
          hidden: (job) => {
            const variation = cards.find((one) => one.id === job)?.variation;
            if (variation === undefined) return [];
            return [variation.row, variation.value].filter((one) => one !== undefined);
          },
        });
      }
      crew.handoff({ ...note, evidence: note.evidence });
    },

    finished: async (job, says): Promise<void> => {
      crew?.finish(job, says);
    },
  };

  return { parts, cards };
}
