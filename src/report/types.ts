// Part 8.1: the morning report's types (docs/03-design/REPORT-SPEC.md,
// DATA-MODEL §8). Plain data only: the site reads the same report.json, so
// there is no function, no Map and no Date in here.

import type { CheckId, CheckState, Outcome } from "../canon.ts";

// The report's word for a fact the night folder does not hold. Never 0 and
// never a guess.
export const NOT_MEASURED = "not measured";

// A fact carries the night-log lines it came from. `from` lists the line
// numbers (the `n` field) of night.jsonl. A fact that is read from a
// night-folder file (a recording, a gate answer, a Tirion result) is re-read
// from that file by the recount instead, so its `from` is empty.
// value null is "not measured": never 0 and never guessed.
export interface Measured<T> {
  value: T | null;
  from: number[];
}

export interface Times {
  // UTC ISO times, from night.started and night.ended.
  start: Measured<string>;
  end: Measured<string>;
  // Milliseconds: end − start, minus what was spent waiting and what was lost
  // to power cuts. Waiting is never counted as work.
  working: Measured<number>;
  waiting: Measured<number>;
  cutOff: Measured<number>;
}

// One job, whatever its outcome. Fields that only make sense for one outcome
// (the question, the refusal, the why) are measured or null.
export interface JobReport {
  job: string;
  outcome: Measured<Outcome>;
  goal: Measured<string>;
  // What the Ear heard: the last phrases before and after, and the after
  // phrase that names the control.
  heard: {
    before: Measured<string>;
    after: Measured<string>;
    control: Measured<string>;
  };
  // Relative paths, as they sit in the night folder. Empty: nothing on disk.
  pictures: {
    before: string[];
    after: string[];
  };
  // The seven checks of the canon, in the order of the canon, from the last
  // try that ran them. A check that never ran is not measured.
  checks: Record<CheckId, CheckFact>;
  tries: Measured<number>;
  sendBacks: SendBack[];
  pullRequest: PullRequestFact | null;
  sonar: SonarFact | null;
  // Refused: who said no, in their words.
  saidNo: Measured<string>;
  // Needs a person: the question to ask.
  question: Measured<string>;
  // Unclear: why the night could not say.
  reason: Measured<string>;
}

export interface CheckFact {
  state: Measured<CheckState>;
  sentence: Measured<string>;
}

export interface SendBack {
  reason: Measured<string>;
}

export interface PullRequestFact {
  url: Measured<string>;
  number: Measured<number>;
  merged: Measured<boolean>;
}

// SonarQube's answer as it came back (DATA-MODEL §6); the report never
// translates its conditions. The commit is the one the gate judged.
export interface SonarFact {
  commit: Measured<string>;
  status: Measured<string>;
  conditions: Measured<Condition[]>;
}

export interface Condition {
  metric: string;
  status: string;
  actual: string;
  limit: string;
}

// One fix, many doors: a component behind several controls.
export interface Cause {
  cause: string;
  controls: string[];
  jobs: string[];
}

// Who found what: the dead ends the Ear was stuck in, and the issues of
// SonarQube's own list that were cleaned up. Names job ids.
export interface WhoSaw {
  ear: string[];
  sonar: string[];
}

export interface MapPair {
  before: string[];
  after: string[];
}

export interface Report {
  night: string;
  app: string;
  builtAt: string;
  times: Times;
  jobs: JobReport[];
  causes: Cause[];
  whoSaw: WhoSaw;
  map: MapPair;
  cost: Measured<number>;
  requests: Measured<number>;
  // Always there, never empty: the fixed facts of docs/05-judges/LIMITS.md
  // plus what tonight left out.
  notChecked: string[];
  lastHash: Measured<string>;
}
