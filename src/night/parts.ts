// What one part of the night answers, and the set of parts a driver runs.
// Data only: every result is plain JSON, so the log can carry it and the
// durable store can read it back after a restart.

import type { CrewId } from "../canon.ts";
import type { GateResult } from "../gate/sonar.ts";
import type { JobCard } from "../jobs/card.ts";
import type { CheckResult } from "../referee/result.ts";
import type { StepContext } from "./types.ts";

export type Seen = { ok: boolean; sentence: string; evidence: string[] };
export type Swept = {
  result: "finished" | "never_reached" | "reached_but_dead" | "silent" | "unclear";
  sentence: string;
  heard: string[];
  route: string[];
  evidence: string[];
};
export type Listened = {
  result: "finished" | "stuck" | "unclear";
  says: string;
  heard: string[];
  evidence: string[];
};
export type Fixed = {
  result: "finished" | "timed_out" | "limit" | "failed";
  stop: "works" | "limit" | "bench" | "unclear" | "none";
  sentence: string;
  changed: string[];
  costUsd: number;
  session: string;
};
export type Checked = { results: CheckResult[]; verdict: "passed" | "failed" | "unclear"; reason: string };
export type Opened = { number: number; url: string };
export type Decided = { word: "promote" | "reject" | "needs_human"; sentence: string };
export type NightParts = {
  begin: () => Promise<void>; // bench up, starting data ready
  end: () => Promise<void>; // everything stopped; never throws
  room: () => { ok: boolean; sentence: string }; // disk and memory
  eye: (card: JobCard) => Promise<Seen>;
  sweep: (card: JobCard) => Promise<Swept>;
  ear: (card: JobCard) => Promise<Listened>;
  fix: (
    card: JobCard,
    ask: {
      try: number;
      round: number;
      strong: boolean;
      reason: string | null;
      swept: Swept;
      listened: Listened;
    },
    context: StepContext,
  ) => Promise<Fixed>;
  commit: (
    card: JobCard,
    tryNumber: number,
    round: number,
  ) => Promise<{ commit: string; files: string[] } | { commit: null; files: [] }>;
  check: (card: JobCard, commit: string, swept: Swept) => Promise<Checked>; // checks 1 to 6 and dodges
  open: (card: JobCard, commit: string, checked: Checked) => Promise<Opened>;
  gate: (opened: Opened, commit: string) => Promise<GateResult>;
  decide: (card: JobCard, commit: string, checked: Checked, gate: GateResult) => Promise<Decided>;
  merge: (card: JobCard, opened: Opened, commit: string) => Promise<{ commit: string }>;
  giveUp: (card: JobCard) => Promise<void>; // the working copy back on the merged code; the branch stays
  map: (when: "before" | "after") => Promise<{ lit: number; dark: number; evidence: string[] }>;
  replay: (card: JobCard, route: string[]) => Promise<Seen>;
  handoff: (note: {
    from: CrewId;
    to: CrewId;
    job: string;
    says: string;
    evidence: string[];
  }) => Promise<void>;
  // The work of the job is done, whoever held it last.
  finished?: (job: string, says: string) => Promise<void>;
  clean?: (routes: { job: string; route: string[] }[], until: Date) => Promise<void>;
};
