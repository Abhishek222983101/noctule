// Part 8.1 fixture: one small night made by the real night driver
// (src/night/driver.ts runNight) over the real durable store and the real
// hash-chained log, with fake parts that behave like the real ones and write
// the files their evidence names: cards, recordings, checks, the gate answer,
// Tirion's counts, the routes, the maps. The log lines are never hand-written.
//
// makeNightSmall(dir) builds <dir>/runs/2026-12-23-actual and returns its
// path: 3 jobs opened up (one of them after a send-back), 1 fine already,
// 1 refused, 1 needs a person, one cut with a restart.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { GateResult } from "../../src/gate/sonar.ts";
import type { JobCard } from "../../src/jobs/card.ts";
import { openLog } from "../../src/log/log.ts";
import { CutRun, runNight, StopSignal } from "../../src/night/driver.ts";
import { openDurable } from "../../src/night/durable.ts";
import type { Checked, Fixed, Listened, NightParts, Opened, Seen, Swept } from "../../src/night/parts.ts";
import { decide } from "../../src/night/verdict.ts";
import type { CheckResult } from "../../src/referee/result.ts";

// The night id and its app, the way nightId() builds them (src/canon.ts).
export const NIGHT_ID = "2026-12-23-actual";
export const APP = "actual";

// A full 40-character commit id: the gate only ever carries full ids.
export const COMMIT = `1c11852${"a2".repeat(16)}c3`;

// One minute per log line, so every pair of times differs measurably.
const BASE = new Date("2026-12-23T21:00:00.000Z").getTime();
const STEP_MS = 60_000;

export function nightFolder(dir: string): string {
  return join(dir, "runs", NIGHT_ID);
}

// The three jobs that opened up, in card order; the send-back happens on the
// first try of the second one.
export const FIRST_OPENED = "budget-set-amount";
export const OPENED = [FIRST_OPENED, "merge-two-payees", "add-category-row"];
export const FINE = "open-ally-account";
export const REFUSED = "export-transactions-csv";
export const NEEDS_PERSON = "rename-account-title";
export const DEAD_JOBS = [...OPENED, REFUSED, NEEDS_PERSON];
export const ALL_JOBS = [...OPENED, FINE, REFUSED, NEEDS_PERSON];

// What the referee sends back on the first try of the second opened-up job,
// and why the third job is refused, and the question the night asks a person.
export const SEND_BACK = "the variation failed for Medical.";
export const REFUSAL = "the shared table breaks for every list";
export const QUESTION = "after merging, focus could go to the list or to the search box.";

// The cause two of the opened-up jobs share, plus the refused job's own.
export const TABLE_CAUSE = "packages/desktop-client/src/components/table.tsx";
export const EXPORT_CAUSE = "packages/desktop-client/src/components/export.tsx";

export const PR_NUMBER = 123;
export const PR_URL = `https://github.com/actualbudget/actual/pull/${PR_NUMBER}`;

// Where each job's control sits on the page, and the phrase a fixed job's
// after-recording ends with, which names the control.
const CONTROLS: Record<string, { target: string; arrives: string }> = {
  [FIRST_OPENED]: { target: "row(Gift) > budget", arrives: "Edit budgeted amount for Gift" },
  "merge-two-payees": { target: "row(Medical) > budget", arrives: "Edit budgeted amount for Medical" },
  "add-category-row": { target: "row(Food) > add", arrives: "Add a category named Food" },
  [FINE]: { target: "row(Ally) > link", arrives: "Open the Ally Savings account" },
  [REFUSED]: { target: "row(Export) > button", arrives: "Export the transactions" },
  [NEEDS_PERSON]: { target: "row(Payees) > merge", arrives: "Merge two payees" },
};

const GOALS: Record<string, string> = {
  [FIRST_OPENED]: "Change the budgeted amount for Gift to 100",
  "merge-two-payees": "Set the budgeted amount for Medical to 35",
  "add-category-row": "Add a category row named Food",
  [FINE]: "Open the Ally Savings account",
  [REFUSED]: "Export the transactions as CSV",
  [NEEDS_PERSON]: "Merge two payees into one",
};

const CAUSES: Record<string, string> = {
  [FIRST_OPENED]: TABLE_CAUSE,
  "merge-two-payees": TABLE_CAUSE,
  "add-category-row": TABLE_CAUSE,
  [REFUSED]: EXPORT_CAUSE,
};

const BEFORE_PHRASES: Record<string, string[]> = {
  [FIRST_OPENED]: ["Gift, 75.00", "View notes, button", "an unnamed button"],
  "merge-two-payees": ["Medical, 35.00", "an unnamed button"],
  "add-category-row": ["Food, 0.00", "an unnamed button"],
  [REFUSED]: ["Export, button", "a link, button"],
  [NEEDS_PERSON]: ["Merge payees, button"],
};

const AFTER_PHRASES: Record<string, string[]> = {
  [FIRST_OPENED]: ["Gift, 75.00", "Edit budgeted amount for Gift, 75.00, button"],
  "merge-two-payees": ["Medical, 35.00", "Edit budgeted amount for Medical, 35.00, button"],
  "add-category-row": ["Food, 0.00", "Add a category named Food, button"],
};

// What one try of Tirion costs, from the result file of the fix step.
const TIRION: Record<string, { requests: number; micros: number }> = {
  [FIRST_OPENED]: { requests: 7, micros: 1_230_000 },
  "merge-two-payees": { requests: 4, micros: 400_000 },
  "add-category-row": { requests: 7, micros: 1_230_000 },
  [REFUSED]: { requests: 4, micros: 400_000 },
};

function cardRow(id: string): JobCard {
  const control = CONTROLS[id];
  if (control === undefined) throw new Error(`the fixture lost the control of ${id}`);
  const card: JobCard = {
    id,
    goal: GOALS[id] ?? "",
    start: "/budget",
    ready: { text: "ready" },
    mouse: [{ click: "#amount" }],
    target: control.target,
    mustHear: ["amount"],
    finished: { screen: "#budget", shows: "100.00" },
  };
  const cause = CAUSES[id];
  if (cause !== undefined) {
    return { ...card, cause };
  }
  return card;
}

export const CARDS = ALL_JOBS.map(cardRow);

const sevenResults = (job: string, commit: string): CheckResult[] => {
  const sentences: Record<string, string> = {
    heard: `Orca names the budgeted amount of ${job}.`,
    saved: "100.00 is still there after a reload.",
    variation: "Medical works too, nobody told us to try it.",
    red_without: "With the fix taken out, the keyboard stops again.",
    looks_same: "The screen looks the same, apart from the focus ring.",
    own_tests: "The app's own type check, lint and tests pass.",
    sonarqube: "SonarQube passed this exact commit.",
  };
  return (
    [
      ["heard", "passed"],
      ["saved", "passed"],
      ["variation", "passed"],
      ["red_without", "passed"],
      ["looks_same", "passed"],
      ["own_tests", "passed"],
      ["sonarqube", "passed"],
    ] as Array<[string, CheckResult["state"]]>
  ).map(([check, state]) => ({
    check: check as CheckResult["check"],
    state,
    sentence: sentences[check] ?? "",
    evidence: [`evidence/${job}-${check}.txt`],
    ms: 1000,
    who: "referee",
    commit,
  }));
};

function earLine(i: number, said: string): string {
  return JSON.stringify({ i, key: "Tab", said, ms: 1061, driver: "orca" });
}

function writeMkdir(path: string, text: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
}

function writeEar(night: string, job: string, when: "before" | "after"): void {
  const phrases = when === "before" ? BEFORE_PHRASES[job] : AFTER_PHRASES[job];
  if (phrases === undefined) return;
  writeMkdir(
    join(night, "jobs", job, when, "ear.jsonl"),
    `${phrases.map((said, i) => earLine(i + 1, said)).join("\n")}\n`,
  );
}

// The fake crew. Like the real parts, they write the files of the night
// folder that hold their evidence; the log lines are the driver's.
function fakeParts(night: string): NightParts {
  const cut = { fired: false };
  const tries = new Map<string, number>();
  const checkTries = new Map<string, number>();
  let gateJob = "";
  let gateTry = 1;
  return {
    begin: async () => {
      for (const row of CARDS) {
        writeMkdir(join(night, "jobs", row.id, "card.json"), JSON.stringify(row));
      }
    },
    end: async () => {},
    room: () => ({ ok: true, sentence: "disk and memory are fine." }),
    eye: async (card: JobCard): Promise<Seen> => {
      writeMkdir(join(night, "jobs", card.id, "before", "eye.png"), "png-bytes");
      return {
        ok: true,
        sentence: `the mouse set the amount of ${card.id}.`,
        evidence: [`evidence/${card.id}-eye.txt`],
      };
    },
    sweep: async (card: JobCard): Promise<Swept> => {
      if (!DEAD_JOBS.includes(card.id)) {
        return {
          result: "finished",
          sentence: `a key reaches the amount of ${card.id}.`,
          heard: ["amount"],
          route: ["Tab", "Enter"],
          evidence: [`evidence/${card.id}-sweep.txt`],
        };
      }
      const arrives = CONTROLS[card.id]?.arrives ?? "";
      writeMkdir(
        join(night, "jobs", card.id, "route.json"),
        JSON.stringify({
          job: card.id,
          keys: ["Tab", "Enter"],
          arrives,
          commit: COMMIT,
          made: "2026-12-23T21:40:02Z",
        }),
      );
      return {
        result: "reached_but_dead",
        sentence: `the amount of ${card.id} was never reached.`,
        heard: ["amount"],
        route: ["Tab", "Tab", "Enter"],
        evidence: [`evidence/${card.id}-sweep.txt`],
      };
    },
    ear: async (card: JobCard): Promise<Listened> => {
      // The power cut: the first listen dies mid-step, the restarted night
      // carries on from the same key.
      if (card.id === FIRST_OPENED && !cut.fired) {
        cut.fired = true;
        throw new CutRun();
      }
      writeEar(night, card.id, "before");
      return {
        result: "stuck",
        says: `the Ear of ${card.id} got stuck after the unnamed button.`,
        heard: BEFORE_PHRASES[card.id] ?? [],
        evidence: [`evidence/${card.id}-ear.txt`],
      };
    },
    fix: async (card: JobCard): Promise<Fixed> => {
      if (card.id === NEEDS_PERSON) {
        throw new StopSignal({ kind: "person", reason: QUESTION });
      }
      const n = (tries.get(card.id) ?? 0) + 1;
      tries.set(card.id, n);
      if (card.id === REFUSED) {
        writeTirion(night, card.id, n);
        return {
          result: "failed",
          stop: "none",
          sentence: REFUSAL,
          changed: [],
          costUsd: 0,
          session: `noctule.${card.id}.t${n}`,
        };
      }
      writeTirion(night, card.id, n);
      return {
        result: "finished",
        stop: "works",
        sentence: `the amount of ${card.id} works by keyboard now.`,
        changed: ["src/table.tsx"],
        costUsd: 1.23,
        session: `noctule.${card.id}.t${n}`,
      };
    },
    commit: async (): Promise<{ commit: string; files: string[] }> => ({
      commit: COMMIT,
      files: ["src/table.tsx"],
    }),
    check: async (card: JobCard, commit: string): Promise<Checked> => {
      const n = (checkTries.get(card.id) ?? 0) + 1;
      checkTries.set(card.id, n);
      const sentBack = card.id === "merge-two-payees" && n === 1;
      writeChecks(night, card.id, n, commit, sentBack);
      if (sentBack) {
        return { results: [], verdict: "failed", reason: SEND_BACK };
      }
      writeEar(night, card.id, "after");
      writeMkdir(join(night, "jobs", card.id, "after", "eye.png"), "png-bytes");
      return { results: sevenResults(card.id, commit), verdict: "passed", reason: "" };
    },
    open: async (card: JobCard): Promise<Opened> => {
      gateJob = card.id;
      gateTry = checkTries.get(card.id) ?? 1;
      return { number: PR_NUMBER, url: PR_URL };
    },
    gate: async (opened: Opened, commit: string): Promise<GateResult> => {
      writeGate(night, gateJob, gateTry, opened.number, commit, "OK");
      return {
        commit,
        pullRequest: String(opened.number),
        status: "OK",
        state: "passed",
        conditions: [{ metric: "new_duplicated_lines_density", status: "OK", actual: "1.2", limit: "3" }],
        words: [],
        checkedAt: "2026-12-23T22:34:23Z",
      };
    },
    decide: async (card: JobCard, commit: string, checked: Checked): Promise<Decided> => {
      // A pass counts only with its proof on the disk.
      for (const file of checked.results.flatMap((one) => one.evidence)) {
        mkdirSync(dirname(join(night, file)), { recursive: true });
        writeFileSync(join(night, file), `${card.id} ${commit}\n`);
      }
      const verdict = decide({
        job: card.id,
        commit,
        results: checked.results.map((one) => ({ ...one, who: "referee", commit })),
        root: night,
        ledgerFile: join(night, "verdicts.jsonl"),
      });
      return { word: verdict.word, sentence: verdict.sentence };
    },
    merge: async (): Promise<{ commit: string }> => ({ commit: COMMIT }),
    giveUp: async () => {},
    map: async (when) => {
      writeMkdir(join(night, "map", `budget-${when}.json`), JSON.stringify({ screen: "/budget", stops: 40 }));
      return { lit: 40, dark: DEAD_JOBS.length, evidence: [`map/budget-${when}.json`] };
    },
    replay: async (card: JobCard): Promise<Seen> => ({
      ok: true,
      sentence: `the route of ${card.id} still finishes.`,
      evidence: [`evidence/${card.id}-replay.txt`],
    }),
    handoff: async () => {},
  };
}

function writeTirion(night: string, job: string, tryNumber: number): void {
  const costs = TIRION[job];
  if (costs === undefined) return;
  writeMkdir(
    join(night, "jobs", job, `try-${tryNumber}`, "tirion.json"),
    JSON.stringify({
      usage: {
        turn: {
          input_tokens: 10,
          output_tokens: 5,
          cached_input_tokens: 0,
          provider_request_attempts: costs.requests,
          estimated_usd_micros: costs.micros,
        },
      },
    }),
  );
}

function writeChecks(night: string, job: string, tryNumber: number, commit: string, sentBack: boolean): void {
  const results = sentBack
    ? sevenResults(job, commit).map((one, index) =>
        index === 2 ? { ...one, state: "failed" as const, sentence: SEND_BACK } : one,
      )
    : sevenResults(job, commit);
  writeMkdir(
    join(night, "jobs", job, `try-${tryNumber}`, "checks.json"),
    JSON.stringify({
      commit,
      results,
      verdict: sentBack ? "failed" : "passed",
      reason: sentBack ? SEND_BACK : "",
    }),
  );
}

function writeGate(
  night: string,
  job: string,
  tryNumber: number,
  pullRequest: number,
  commit: string,
  status: string,
): void {
  writeMkdir(
    join(night, "jobs", job, `try-${tryNumber}`, "gate.json"),
    JSON.stringify({
      commit,
      pullRequest,
      status,
      conditions: [{ metric: "new_duplicated_lines_density", status, actual: "1.2", limit: "3" }],
      words: [],
      checkedAt: "2026-12-23T22:34:23Z",
    }),
  );
}

type Decided = { word: "promote" | "reject" | "needs_human"; sentence: string };

// The night, run by the real driver: a first run that a power cut interrupts
// mid-step, then the restarted run that finishes the night.
export async function makeNightSmall(dir: string): Promise<string> {
  const night = nightFolder(dir);
  mkdirSync(night, { recursive: true });
  let minute = 0;
  const now = (): Date => {
    minute += 1;
    return new Date(BASE + minute * STEP_MS);
  };
  const parts = fakeParts(night);
  const first = openLog(join(night, "night.jsonl"), now);
  const firstDurable = openDurable({ stateDir: join(night, "state"), log: first, now });
  try {
    await runNight({ cards: CARDS, parts, durable: firstDurable, log: first, now, until: farIntoTheNight() });
  } catch (error) {
    if (!(error instanceof CutRun)) throw error;
  } finally {
    first.close();
  }
  // The restarted night: same folder, same durable state, and the log's own
  // night.resumed line.
  const second = openLog(join(night, "night.jsonl"), now);
  const secondDurable = openDurable({ stateDir: join(night, "state"), log: second, now });
  try {
    await runNight({
      cards: CARDS,
      parts,
      durable: secondDurable,
      log: second,
      now,
      until: farIntoTheNight(),
      resumedFrom: "the cut",
    });
  } finally {
    second.close();
  }
  return night;
}

function farIntoTheNight(): Date {
  return new Date(BASE + 24 * 60 * 60_000);
}
