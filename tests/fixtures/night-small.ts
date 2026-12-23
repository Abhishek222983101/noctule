// Part 8.1 fixture: one small night folder, made through openLog and the
// file layouts of SYSTEM-ARCHITECTURE §17, never by hand. 3 jobs opened up,
// 1 fine already, 1 refused, 1 needs a person, one wait, and one power cut
// that leaves a torn line and a night.resumed.
//
// makeNightSmall(dir) builds <dir>/runs/2026-12-23-actual and returns its
// path. Everything a test needs to know is exported next to it.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openLog } from "../../src/log/log.ts";
import { decide } from "../../src/night/verdict.ts";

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

export function jobFolder(night: string, job: string): string {
  return join(night, "jobs", job);
}

// The three jobs that opened up, in the order the log names them.
export const FIRST_OPENED = "budget-set-amount";
export const OPENED = [FIRST_OPENED, "merge-two-payees", "add-category-row"];
export const FINE = "open-ally-account";
export const REFUSED = "export-transactions-csv";
export const NEEDS_PERSON = "rename-account-title";
export const ALL_JOBS = [...OPENED, FINE, REFUSED, NEEDS_PERSON];

export const REFUSAL = "the shared table breaks for every list";
export const QUESTION = "after merging, focus could go to the list or to the search box.";
// The cause two of the opened-up jobs share, plus one of its own.
export const TABLE_CAUSE = "packages/desktop-client/src/components/table.tsx";
export const EXPORT_CAUSE = "packages/desktop-client/src/components/export.tsx";

export const PR_NUMBER = 123;
export const PR_URL = `https://github.com/actualbudget/actual/pull/${PR_NUMBER}`;

const GATE_CONDITIONS = [{ metric: "new_duplicated_lines_density", status: "OK", actual: "1.2", limit: "3" }];

const REFUSED_GATE_CONDITIONS = [
  { metric: "new_duplicated_lines_density", status: "ERROR", actual: "17.1", limit: "3" },
];

export function gateJson(commit: string, pullRequest: number, status: string, conditions: unknown): string {
  return JSON.stringify({
    commit,
    pullRequest,
    status,
    conditions,
    words: [],
    checkedAt: "2026-12-23T22:34:23Z",
  });
}

export function tirionJson(requests: number, usdMicros: number): string {
  return JSON.stringify({
    usage: {
      turn: {
        input_tokens: 10,
        output_tokens: 5,
        cached_input_tokens: 0,
        provider_request_attempts: requests,
        estimated_usd_micros: usdMicros,
      },
    },
  });
}

// A recording as DATA-MODEL §3 lays it out.
export function earLine(i: number, key: string, said: string): string {
  return JSON.stringify({ i, key, said, ms: 1061, driver: "orca" });
}

function writeMkdir(path: string, text: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
}

function card(job: string, goal: string, cause: string | null, target: string): string {
  const value: Record<string, unknown> = { id: job, goal, start: "/budget", target };
  if (cause !== null) value.cause = cause;
  return JSON.stringify(value);
}

const BEFORE_PHRASES = ["Gift, 75.00", "View notes, button", "an unnamed button"];
const AFTER_PHRASES = ["Gift, 75.00", "Edit budgeted amount for Gift, 75.00, button"];

// The night log, written through openLog: first half, a torn line that a
// power cut leaves behind, then the resumed night with the rest.
function writeLog(night: string): void {
  const file = join(night, "night.jsonl");
  let minute = 0;
  const now = (): Date => {
    minute += 1;
    return new Date(BASE + minute * STEP_MS);
  };

  const first = openLog(file, now);
  first.say("night", "night.started", "Night: the night started on the untouched app.");
  first.say("night", "watch.started", "Night: the listening watch began.");
  first.say("night", "job.started", `Eye: went to ${FIRST_OPENED}.`, { job: FIRST_OPENED });
  first.say("ear", "step.done", "Ear: heard 63 keys and named the unnamed button.", {
    job: FIRST_OPENED,
    ref: `jobs/${OPENED[0]}/before/ear.jsonl`,
  });
  first.say("night", "wait.started", "Night: waited for SonarQube to analyse the fork.");
  first.say("night", "wait.done", "Night: the fork was analysed after one round of waiting.");
  first.say("night", "job.done", `Night: fine already ${FINE}.`, { job: FINE });
  first.close();

  // The power cut: a half-written line at the end, no newline.
  const torn = `{"n":7,"t":"2026-12-23T21:08:00.000Z","who":"night","did":"job.started","say":"Nig`;
  writeFileSync(file, `${readLog(file)}${torn}`);

  // The night resumes 14 minutes after the last kept line.
  minute += 13;
  const second = openLog(file, now);
  second.say("night", "job.started", `Eye: went to ${REFUSED}.`, { job: REFUSED });
  second.say("night", "job.started", `Eye: went to ${NEEDS_PERSON}.`, { job: NEEDS_PERSON });
  for (const job of OPENED) {
    second.say("night", "job.started", `Eye: went to ${job}.`, { job });
    second.say("gate", "gate.passed", `Gate: SonarQube passed commit ${COMMIT.slice(0, 12)}.`, { job });
    second.say("hands", "pr.opened", `Hands: opened the pull request for ${job}`, { job, ref: PR_URL });
    second.say("hands", "pr.merged", `Hands: merged the pull request for ${job}`, { job, ref: PR_URL });
    second.say("night", "job.done", `Night: opened up ${job}.`, { job });
  }
  second.say("desk", "fix.sent_back", `Desk: sent ${REFUSED} back: ${REFUSAL}`, {
    job: REFUSED,
    ref: PR_URL,
  });
  second.say("night", "job.done", `Night: refused ${REFUSED}: ${REFUSAL}`, { job: REFUSED, ref: PR_URL });
  second.say("night", "job.done", `Night: needs a person for ${NEEDS_PERSON}: ${QUESTION}`, {
    job: NEEDS_PERSON,
  });
  second.say("night", "night.ended", "Night: the night ended with every route still finishing.");
  second.close();
}

function readLog(file: string): string {
  return readFileSync(file, "utf8");
}

// The files of the three opened-up jobs, the refused one and the one that
// needs a person; the fine-already job keeps only its card.
function writeJobs(night: string): void {
  for (const job of OPENED) {
    const base = jobFolder(night, job);
    writeMkdir(join(base, "card.json"), card(job, goalOf(job), TABLE_CAUSE, `row(Gift) > ${job}`));
    writeMkdir(
      join(base, "before", "ear.jsonl"),
      `${BEFORE_PHRASES.map((said, i) => earLine(i + 1, "Tab", said)).join("\n")}\n`,
    );
    writeMkdir(
      join(base, "after", "ear.jsonl"),
      `${AFTER_PHRASES.map((said, i) => earLine(i + 1, "Tab", said)).join("\n")}\n`,
    );
    writeMkdir(join(base, "before", "eye.png"), "png-bytes");
    writeMkdir(join(base, "after", "eye.png"), "png-bytes");
    writeMkdir(join(base, "try-1", "checks.json"), checksJson());
    writeMkdir(join(base, "try-1", "gate.json"), gateJson(COMMIT, PR_NUMBER, "OK", GATE_CONDITIONS));
    writeMkdir(join(base, "try-1", "tirion.json"), tirionJson(7, 1_230_000));
    writeMkdir(
      join(base, "route.json"),
      JSON.stringify({
        job,
        keys: ["Tab", "Enter"],
        arrives: "Edit budgeted amount for Gift",
        commit: COMMIT,
        made: "2026-12-23T21:40:02Z",
      }),
    );
  }
  const refused = jobFolder(night, REFUSED);
  writeMkdir(
    join(refused, "card.json"),
    card(REFUSED, "Export the transactions as CSV", EXPORT_CAUSE, "row(Export) > button"),
  );
  writeMkdir(
    join(refused, "before", "ear.jsonl"),
    `${[earLine(1, "Tab", "Export, button"), earLine(2, "Tab", "a link, button")].join("\n")}\n`,
  );
  writeMkdir(
    join(refused, "try-1", "gate.json"),
    gateJson(COMMIT, PR_NUMBER, "ERROR", REFUSED_GATE_CONDITIONS),
  );
  writeMkdir(join(refused, "try-1", "tirion.json"), tirionJson(4, 400_000));

  const person = jobFolder(night, NEEDS_PERSON);
  writeMkdir(
    join(person, "card.json"),
    card(NEEDS_PERSON, "Merge two payees into one", null, "row(Payees) > merge"),
  );
  writeMkdir(
    join(person, "before", "ear.jsonl"),
    `${[earLine(1, "Tab", "Merge payees, button")].join("\n")}\n`,
  );

  writeMkdir(
    join(jobFolder(night, FINE), "card.json"),
    card(FINE, "Open the Ally Savings account", null, "row(Ally) > link"),
  );
}

const CHECK_SENTENCE = "100.00 is still there after a reload.";

function checksJson(): string {
  return JSON.stringify({
    commit: COMMIT,
    results: [
      {
        check: "heard",
        state: "passed",
        sentence: "Orca names the budgeted amount for Gift.",
        evidence: ["after/sweep.json"],
        ms: 29800,
      },
      {
        check: "saved",
        state: "passed",
        sentence: CHECK_SENTENCE,
        evidence: ["after/sweep.json"],
        ms: 29800,
      },
      {
        check: "variation",
        state: "passed",
        sentence: "Medical works too, nobody told us to try it.",
        evidence: ["after/sweep.json"],
        ms: 29800,
      },
      {
        check: "red_without",
        state: "passed",
        sentence: "With the fix taken out, the keyboard stops again.",
        evidence: ["after/sweep.json"],
        ms: 29800,
      },
      {
        check: "looks_same",
        state: "passed",
        sentence: "The screen looks the same, apart from the focus ring.",
        evidence: ["after/sweep.json"],
        ms: 29800,
      },
      {
        check: "own_tests",
        state: "passed",
        sentence: "The app's own type check, lint and tests pass.",
        evidence: ["after/sweep.json"],
        ms: 29800,
      },
      {
        check: "sonarqube",
        state: "passed",
        sentence: "SonarQube passed this exact commit.",
        evidence: ["try-1/gate.json"],
        ms: 75000,
      },
    ],
  });
}

function goalOf(job: string): string {
  if (job === FIRST_OPENED) return "Change the budgeted amount for Gift to 100";
  if (job === "merge-two-payees") return "Set the budgeted amount for Medical to 35";
  return "Add a category row named Food";
}

// The promotion ledger for the first opened-up job, written by the real
// decide() through Omega, so verdicts.jsonl is a chained ledger from birth.
function writeVerdicts(night: string): void {
  const results = (
    ["heard", "saved", "variation", "red_without", "looks_same", "own_tests", "sonarqube"] as const
  ).map((check) => ({
    check,
    state: "passed" as const,
    sentence: `The check ${check} passed for ${FIRST_OPENED}.`,
    evidence: [],
    ms: 1000,
    who: "referee",
    commit: COMMIT,
  }));
  decide({ job: FIRST_OPENED, commit: COMMIT, results, ledgerFile: join(night, "verdicts.jsonl") });
}

export function makeNightSmall(dir: string): string {
  const night = nightFolder(dir);
  mkdirSync(night, { recursive: true });
  writeLog(night);
  writeJobs(night);
  writeVerdicts(night);
  // The lights-off map: one before, one after.
  writeMkdir(join(night, "map", "budget-before.json"), JSON.stringify({ screen: "/budget", stops: 41 }));
  writeMkdir(join(night, "map", "budget-after.json"), JSON.stringify({ screen: "/budget", stops: 38 }));
  return night;
}
