// Part 5.3d: the demo night's parts. The whole crew runs on the small till
// with no key, no model, no Docker and no network: Hands applies a recorded
// patch, the gate answers from a recording, the listening is the tree
// driver's words taken from the sweep, and every side effect (patch applied,
// commit, push, pull request opened, merge) is appended to effects.jsonl, so
// a kill test can count what happened and nothing happens twice unseen.

import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statfsSync,
  writeFileSync,
} from "node:fs";
import { freemem } from "node:os";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright";
import { LIMITS, branchName, sessionName } from "../canon.ts";
import { openBench, type Bench } from "../bench/bench.ts";
import { openBrowser, openPage } from "../bench/browser.ts";
import { copyApp } from "../bench/copy.ts";
import { branchOf, commitAll, diff, git } from "../bench/git.ts";
import { SONAR_WAY, type GateResult } from "../gate/sonar.ts";
import { parseAddress } from "../jobs/address.ts";
import { loadApp, type App } from "../jobs/app.ts";
import { parseCard, type JobCard, type MouseStep } from "../jobs/card.ts";
import { mapScreen } from "../map/map.ts";
import { dodges } from "../referee/dodges.ts";
import { heard } from "../referee/heard.ts";
import { looksSame } from "../referee/looksSame.ts";
import { redWithout } from "../referee/redWithout.ts";
import {
  runCheck,
  saveEvidence,
  type CheckId,
  type CheckResult,
  type CheckState,
} from "../referee/result.ts";
import { saved } from "../referee/saved.ts";
import { variation } from "../referee/variation.ts";
import { openTree } from "../senses/ear/tree.ts";
import { look } from "../senses/eye.ts";
import { sweep } from "../senses/job.ts";
import { replay } from "../senses/replay.ts";
import { SWEEP_LIMITS, type Stop } from "../senses/sweep.ts";
import type {
  Checked,
  Decided,
  Fixed,
  Listened,
  NightParts,
  Opened,
  Seen,
  Swept,
} from "./parts.ts";
import type { StepContext } from "./types.ts";

export type DemoOptions = { folder: string; night: string; slow?: number };

const sleep = (ms: number): Promise<void> => new Promise((settle) => setTimeout(settle, ms));

const plain = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const gb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

// A port nothing answers on yet; the bench server takes it for this night.
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      probe.close(() => (port > 0 ? resolve(port) : reject(new Error("no free port was reported"))));
    });
  });
}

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
};

export async function demoParts({
  folder,
  night,
  slow,
}: DemoOptions): Promise<{ parts: NightParts; cards: JobCard[] }> {
  const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const demoApp = join(repo, "demo-app");
  const patches = join(demoApp, "patches");
  mkdirSync(folder, { recursive: true });
  const effects = join(folder, "effects.jsonl");
  const till = await copyApp(demoApp, join(folder, "till"));
  const bare = join(folder, "origin.git");
  await git(folder, ["init", "--bare", bare]);
  const port = await freePort();
  const app = rewriteApp(till, port);
  // The rewritten app.json belongs to the copy's first commit: the commit the
  // first fix is measured against.
  await git(till, ["add", "-A"]);
  await git(till, ["commit", "--amend", "--no-edit"]);
  await git(till, ["remote", "add", "origin", bare]);
  await git(till, ["push", "origin", "main"]);

  const cards = readdirSync(join(till, "jobs"))
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) =>
      parseCard(JSON.parse(readFileSync(join(till, "jobs", name), "utf8")), join("jobs", name)),
    );

  const benchSettings = app.bench;
  if (benchSettings === undefined) throw new Error("the demo app has no bench");

  let bench: Bench | null = null;
  const walks = new Map<string, { swept: Swept; stops: Stop[] }>();
  const routes = new Map<string, string[]>();
  const mergedJobs = new Set<string>();

  const requireBench = (): Bench => {
    if (bench === null) throw new Error("the bench is not open: begin() must run first");
    return bench;
  };

  // One line per side effect, for the kill tests to count.
  const recordEffect = (what: string, job: string, extra: Record<string, unknown> = {}): void => {
    appendFileSync(
      effects,
      `${JSON.stringify({ at: new Date().toISOString(), what, job, ...extra })}\n`,
    );
  };

  // One fresh page on untouched starting data: a new browser copy, ready text
  // waited for. The card's prepare is the caller's.
  const openFresh = async (
    card: JobCard,
  ): Promise<{ page: Page; close: () => Promise<void> }> => {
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
        evidence: [evidence],
      };
      walks.set(card.id, { swept, stops: walked.heard });
      routes.set(card.id, walked.route ?? []);
      return swept;
    } finally {
      await opened.close();
    }
  };

  const parts: NightParts = {
    begin: async () => {
      if (bench === null) {
        bench = await openBench({ url: app.url, bench: benchSettings });
      }
    },

    end: async () => {
      const open = bench;
      bench = null;
      if (open === null) return;
      try {
        await open.close();
      } catch {
        // end() never throws: a half-stopped bench is reported, not raised.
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
      return { ok: outcome.result === "finished", sentence: outcome.sentence, evidence: outcome.shots };
    },

    sweep: sweepNow,

    ear: async (card): Promise<Listened> => {
      const walk = walks.get(card.id);
      if (walk === undefined) {
        throw new Error(`ear: the sweep of ${card.id} has not run, so there is nothing to hear`);
      }
      // The record keeps every stop as one line, always marked simulated: the
      // words are the sweep's, not a listener's.
      const record = join(folder, "ear", `${card.id}.jsonl`);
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
        result: walk.swept.result === "finished" ? "finished" : walk.swept.result === "unclear" ? "unclear" : "stuck",
        says: `${last} (simulated)`,
        heard: walk.swept.heard,
        evidence: [record],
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
      recordEffect("patch applied", card.id, { patch: `${card.id}.patch` });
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

    commit: async (card) => {
      const branch = branchName(card.id);
      let exists = true;
      try {
        await git(till, ["rev-parse", "--verify", `refs/heads/${branch}`]);
      } catch {
        exists = false;
      }
      if ((await branchOf(till)) !== branch) {
        await git(till, exists ? ["switch", branch] : ["switch", "-c", branch]);
      }
      if ((await git(till, ["status", "--porcelain"])).trim() === "") {
        return { commit: null, files: [] };
      }
      const sha = await commitAll(till, `Fix ${card.id}: ${card.goal}`);
      const files = (await git(till, ["show", "--name-only", "--format=", "HEAD"]))
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");
      recordEffect("commit", card.id, { commit: sha, files });
      return { commit: sha, files };
    },

    check: async (card, commit, swept): Promise<Checked> => {
      const shots = join(folder, "checks", card.id);
      const url = new URL(card.start, app.url).toString();
      const open = () => openFresh(card);
      const before = (await git(till, ["rev-parse", `${commit}^`])).trim();
      const foundDodge = dodges(await diff(till, before, commit));
      if (foundDodge.length > 0) {
        return {
          results: [],
          verdict: "failed",
          reason: `The change tries a dodge: ${foundDodge.map((one) => one.sentence).join(" ")}`,
        };
      }
      // A dead end's own sweep brought no route; the fix is what opens one, so
      // the route the checks replay is swept now, on the fixed code.
      const route = swept.route.length > 0 ? swept.route : (await sweepNow(card)).route;
      const plan: { id: CheckId; run: (() => Promise<CheckResult>) | null }[] = [
        { id: "saved", run: () => saved({ card, route, open, shots }) },
        {
          id: "heard",
          run: () => heard({ card, url, shortcuts: app.shortcuts, open, listener: openTree, shots }),
        },
        {
          id: "variation",
          run: card.variation === undefined ? null : () => variation({ card, shortcuts: app.shortcuts, open, shots }),
        },
        { id: "red_without", run: () => redWithout({ card, open, bench: requireBench(), before, shortcuts: app.shortcuts, shots }) },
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
        return {
          results,
          verdict: firstBad,
          reason: `${firstBad}: ${last?.sentence ?? ""} Left out: ${notRun.join(", ") || "nothing"}.`,
        };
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
        const checked = spawnSync("node", ["--check", join(till, "till.js")], { encoding: "utf8" });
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
      const unexplained = notRun.filter((id) => id !== "variation");
      if (failed !== undefined) {
        return { results: all, verdict: "failed", reason: failed.sentence };
      }
      if (unclear !== undefined || unexplained.length > 0) {
        return {
          results: all,
          verdict: "unclear",
          reason: `${unclear?.sentence ?? "Some checks did not run"} Left out: ${[...notRun].join(", ")}.`,
        };
      }
      return {
        results: all,
        verdict: "passed",
        reason: notRun.includes("variation")
          ? "Every check that ran passed; the card names no variation case, so check 3 had nothing to run."
          : "Every check passed.",
      };
    },

    open: async (card, commit, checked): Promise<Opened> => {
      if (slow !== undefined) await sleep(slow);
      const branch = branchName(card.id);
      await git(till, ["push", "origin", branch]);
      recordEffect("push", card.id, { branch, commit });
      const pulls = join(bare, "pulls");
      const number =
        (existsSync(pulls) ? readdirSync(pulls).filter((name) => name.endsWith(".json")).length : 0) + 1;
      mkdirSync(pulls, { recursive: true });
      const file = join(pulls, `${number}.json`);
      const url = `file://${file}`;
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
      };
      writeFileSync(file, `${JSON.stringify(pull, null, 2)}\n`);
      recordEffect("pull request opened", card.id, { number, url });
      return { number, url };
    },

    gate: async (opened, commit): Promise<GateResult> => {
      if (slow !== undefined) await sleep(slow);
      return {
        commit,
        pullRequest: String(opened.number),
        status: "OK",
        state: "passed",
        reason: "recorded answer, SonarQube was not asked",
        conditions: SONAR_WAY.map((one) => ({
          metric: one.metric,
          status: "OK",
          comparator: one.op,
          actual: "",
          limit: one.error,
        })),
        words: [],
        checkedAt: new Date().toISOString(),
      };
    },

    decide: async (_card, _commit, checked, gate): Promise<Decided> => {
      if (gate.state === "refused") {
        return {
          word: "reject",
          sentence: `The gate refused the change: ${gate.reason ?? "no reason given"}.`,
        };
      }
      if (checked.verdict === "passed" && gate.state === "passed") {
        return {
          word: "promote",
          sentence: "The checks passed and the gate passed; the gate is a recorded answer, SonarQube was not asked.",
        };
      }
      const why = gate.state === "unclear" ? "the gate could not be read" : `the checks said ${checked.verdict}`;
      return {
        word: "needs_human",
        sentence: `A person must look: ${why}. ${checked.reason}`,
      };
    },

    merge: async (card, opened, commit) => {
      if (slow !== undefined) await sleep(slow);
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
      const file = join(bare, "pulls", `${opened.number}.json`);
      const pull = JSON.parse(readFileSync(file, "utf8")) as PullRecord;
      pull.state = "closed";
      pull.merged = true;
      pull.merge_commit_sha = merged;
      writeFileSync(file, `${JSON.stringify(pull, null, 2)}\n`);
      recordEffect("merge", card.id, { number: opened.number, commit: merged });
      mergedJobs.add(card.id);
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
      const file = join(folder, `map-${when}.json`);
      writeFileSync(file, `${JSON.stringify(mapped, null, 2)}\n`);
      return { lit: mapped.lit, dark: mapped.dark, evidence: [file] };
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

    handoff: async (note) => {
      appendFileSync(
        join(folder, "handoffs.jsonl"),
        `${JSON.stringify({ at: new Date().toISOString(), ...note })}\n`,
      );
    },
  };

  return { parts, cards };
}
