// The canon of docs/_shared/CANON.md in code. Change the canon there first,
// then here, in the same pull request; tests/canon.test.ts keeps the two equal.

export const CREW = [
  { id: "scout", name: "Scout" },
  { id: "ear", name: "Ear" },
  { id: "eye", name: "Eye" },
  { id: "hands", name: "Hands" },
  { id: "referee", name: "Referee" },
  { id: "gate", name: "Gate" },
  { id: "desk", name: "Night Desk" },
] as const;
export type CrewId = (typeof CREW)[number]["id"];

export const OUTCOMES = [
  { id: "opened_up", name: "Opened up" },
  { id: "fine_already", name: "Fine already" },
  { id: "refused", name: "Refused" },
  { id: "needs_a_person", name: "Needs a person" },
  { id: "unclear", name: "Unclear" },
  { id: "cleaned", name: "Cleaned" },
] as const;
export type Outcome = (typeof OUTCOMES)[number]["id"];

export function outcomeName(id: Outcome): string {
  const row = OUTCOMES.find((outcome) => outcome.id === id);
  if (row === undefined) {
    throw new Error(`unknown outcome "${id}"`);
  }
  return row.name;
}

export const CHECKS = [
  {
    id: "heard",
    question: "Can the job now be finished by keyboard, and does Orca say what the control is?",
    who: "Ear + Referee",
  },
  { id: "saved", question: "After a reload, is the new value really there?", who: "Referee" },
  { id: "variation", question: "Does it also work for a case nobody told Tirion about?", who: "Referee" },
  { id: "red_without", question: "With the fix taken out, does it fail again?", who: "Referee" },
  { id: "looks_same", question: "Does the screen look the same, apart from the focus ring?", who: "Eye" },
  {
    id: "own_tests",
    question: "Do the app's own type check, lint and tests pass, and do earlier routes still work?",
    who: "Referee",
  },
  {
    id: "sonarqube",
    question: "Does SonarQube pass this exact commit, with its gate unchanged?",
    who: "Gate",
  },
] as const;
export type CheckId = (typeof CHECKS)[number]["id"];
export type CheckState = "passed" | "failed" | "unclear";

export const STATES = [
  "queued",
  "seen",
  "listened",
  "dead_end",
  "fixing",
  "fixed",
  "checked",
  "in_review",
  "passed",
  "merged",
  "closed",
] as const;
export type MainState = (typeof STATES)[number];

// The side exits are outcomes: leaving the main line ends the job with one of them.
const SIDE_EXITS = [
  "fine_already",
  "refused",
  "needs_a_person",
  "unclear",
] as const satisfies readonly Outcome[];

// Every job state: the main line in order, then the side exits.
export const JOB_STATES = [...STATES, ...SIDE_EXITS] as const;
export type JobState = (typeof JOB_STATES)[number];

// Times in milliseconds, sizes in bytes, money in dollars, counts as plain numbers.
export const LIMITS = {
  TRIES_MAX: 3,
  TIRION_TIMEOUT: 15 * 60_000,
  TIRION_REQUESTS: 60,
  STOP_HOOK_REFUSALS: 4,
  SWEEP_TABS: 400,
  EAR_KEYS: 400,
  EAR_TURNS: 30,
  EAR_TIMEOUT: 10 * 60_000,
  REPEATS: 3,
  GATE_WAIT: 10 * 60_000,
  JOB_MAX: 60 * 60_000,
  NIGHT_USD_MAX: 5,
  DISK_MIN: 2 * 1024 ** 3,
  RAM_MIN: 1.5 * 1024 ** 3,
} as const;

export const WATCHES = ["listening", "fixing", "cleaning", "dawn"] as const;
export type Watch = (typeof WATCHES)[number];

const JOB_ID_RULE = "lower-case words joined by single hyphens, at least three words";

export function isJobId(text: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(text) && text.split("-").length >= 3;
}

function tryInRange(where: string, tryNumber: number): number {
  if (!Number.isInteger(tryNumber) || tryNumber < 1 || tryNumber > LIMITS.TRIES_MAX) {
    throw new Error(`${where}: try ${tryNumber} is outside 1..${LIMITS.TRIES_MAX}`);
  }
  return tryNumber;
}

function jobOrThrow(where: string, job: string): string {
  if (!isJobId(job)) {
    throw new Error(`${where}: "${job}" is not a job id; a job id is ${JOB_ID_RULE}`);
  }
  return job;
}

// A step is one lower-case word: letters and hyphens, like "fix" or "re-run".
function stepOrThrow(where: string, step: string): string {
  if (!/^[a-z]+(?:-[a-z]+)*$/.test(step)) {
    throw new Error(
      `${where}: "${step}" is not a step; a step is one lower-case word of letters and hyphens`,
    );
  }
  return step;
}

// The branch name goes into git commands, so it only carries a good job id.
export function branchName(job: string): string {
  return `noctule/${jobOrThrow("branchName", job)}`;
}

export function sessionName(night: string, job: string, tryNumber: number): string {
  const try_ = tryInRange("sessionName", tryNumber);
  return `noctule.${night}.${jobOrThrow("sessionName", job)}.t${try_}`;
}

export function stepKey(job: string, step: string, tryNumber: number): string {
  const try_ = tryInRange("stepKey", tryNumber);
  return `${jobOrThrow("stepKey", job)}/${stepOrThrow("stepKey", step)}#${try_}`;
}

// The local date at the start of the night, not UTC.
export function nightId(date: Date, app: string): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}-${app}`;
}
