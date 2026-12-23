// Part 5.2: the crew's ledger (docs/02-architecture/CREW.md). The seven
// members of the canon sit on Omega's society roster, so who holds the work
// survives a restart. A handoff is written as a file under the job first and
// then recorded: the open work of the sender is completed with the evidence
// as its receipts, and the work moves to the receiver. One crew.jsonl line
// per handoff or finish keeps the ledger readable, with refs relative to the
// night folder. A handoff cut off between its steps finishes itself the next
// time it is handed: the file is reused, Omega's record is made once.

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { defineHarness } from "@future-agi/omega-core";
import { CREW, type CrewId, isJobId } from "../canon.ts";

const SOCIETY = "night-crew";
// As large as a night needs: a member may hold the work of several jobs that
// were cut off before their finish, and none of it may be refused.
const CAPACITY = 100;
const CLOSE_LIMIT_MS = 5000;

const DUTY: Record<CrewId, string> = {
  scout: "turns a lead into a job card",
  ear: "tries the job by sound",
  eye: "proves a mouse can do it",
  hands: "changes the code",
  referee: "runs the checks",
  gate: "SonarQube's pass or refuse",
  desk: "merges on a promote verdict",
};

export type HandoffInput = {
  from: CrewId;
  to: CrewId;
  job: string;
  says: string;
  evidence: readonly string[];
};

export type HandoffRecord = {
  from: CrewId;
  to: CrewId;
  job: string;
  says: string;
  evidence: string[];
  at: string;
  file: string;
};

export type OpenWork = { job: string; to: CrewId; says: string };

export type Crew = {
  handoff(input: HandoffInput): HandoffRecord;
  // Completes whatever work is still open for the job, whoever holds it, so
  // the Night Desk never holds old work when a job ends.
  finish(job: string, says: string): void;
  open(): OpenWork[];
  close(): Promise<void>;
};

export type OpenCrewInput = {
  // The night's folder; Omega's roster and the crew.jsonl live under it.
  folder: string;
  now?: () => string;
  // The words that name a card's variation, per job. Hands is never shown the
  // variation, so a handoff to hands that names one is refused as the
  // caller's fault. A word counts only as a whole word, case ignored.
  hidden?: (job: string) => readonly string[];
  // Test seam: with "handoff-file" a handoff dies right after its file is
  // written, as if the process was cut off there.
  crashAfter?: "handoff-file";
};

function memberIdOf(role: string, where: string): CrewId {
  const row = CREW.find((one) => one.id === role);
  if (row === undefined) {
    throw new Error(`${where}: "${role}" is not one of the canon's crew`);
  }
  return row.id;
}

// Handoff files are numbered per job, so a crash between write and rename
// never hands the same number to two handoffs.
function nextHandoffNumber(jobs: string): number {
  if (!existsSync(jobs)) return 1;
  let highest = 0;
  for (const name of readdirSync(jobs)) {
    const match = /^handoff-(\d+)\.json$/.exec(name);
    if (match !== null) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}

// A handoff cut off after its file, before the ledger line, left its file
// behind: the next handoff of the same thing reuses it instead of numbering
// a second one.
function reusedHandoffFile(job: string, one: HandoffInput, folder: string): string | undefined {
  const jobs = join(folder, "jobs", job);
  if (!existsSync(jobs)) return undefined;
  for (const name of readdirSync(jobs)) {
    if (!/^handoff-\d+\.json$/.test(name)) continue;
    const row = JSON.parse(readFileSync(join(jobs, name), "utf8")) as Partial<HandoffRecord>;
    if (row.from === one.from && row.to === one.to && row.job === one.job && row.says === one.says) {
      return join("jobs", job, name);
    }
  }
  return undefined;
}

function isLetterOrDigit(one: string | undefined): boolean {
  return one !== undefined && one !== "" && /[a-z0-9]/.test(one);
}

// A hidden word counts only as a whole word: letters and digits on neither
// side, so "35" is in "35.00" (a dot is no digit) but not in "135.00".
function namesWord(text: string, word: string): boolean {
  const hay = text.toLowerCase();
  const needle = word.trim().toLowerCase();
  if (needle === "") return false;
  let at = hay.indexOf(needle);
  while (at !== -1) {
    const before = at > 0 ? hay[at - 1] : "";
    const after = at + needle.length < hay.length ? hay[at + needle.length] : "";
    if (!isLetterOrDigit(before) && !isLetterOrDigit(after)) return true;
    at = hay.indexOf(needle, at + 1);
  }
  return false;
}

// The ledger holds handoff lines (with their file) and finish lines; only the
// handoff lines answer the question "was this handed before?".
function readLedger(file: string): HandoffRecord[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map(
      (line) => JSON.parse(line) as HandoffRecord | { job: string; says: string; at: string; work: string[] },
    )
    .filter((row): row is HandoffRecord => "file" in row);
}

function sameHandoff(a: HandoffRecord, b: HandoffInput): boolean {
  return a.from === b.from && a.to === b.to && a.job === b.job && a.says === b.says;
}

export async function openCrew(input: OpenCrewInput): Promise<Crew> {
  const now = input.now ?? (() => new Date().toISOString());
  const hidden: (job: string) => readonly string[] = input.hidden ?? (() => []);
  const crashAfter = input.crashAfter;
  const harness = await defineHarness({
    name: "noctule-night",
    rootDir: input.folder,
    sandbox: "local",
    now: () => Date.parse(now()),
  }).start();
  const crew = harness.defineSociety({
    name: SOCIETY,
    members: CREW.map((member) => ({ name: member.id, duty: DUTY[member.id], capacity: CAPACITY })),
  });
  const ledgerFile = join(input.folder, "crew.jsonl");
  const scheduler = harness.os.society(SOCIETY);

  const processIdOf = (role: string): string => {
    const member = crew.roster().find((row) => row.role === role);
    if (member === undefined) {
      throw new Error(`"${role}" is not on the roster`);
    }
    return member.process.id;
  };

  function recordOf(one: HandoffInput): HandoffRecord {
    const from = memberIdOf(one.from, "handoff");
    const to = memberIdOf(one.to, "handoff");
    if (!isJobId(one.job)) {
      throw new Error(`handoff: "${one.job}" is not a job id`);
    }
    if (one.says.trim() === "") {
      throw new Error("handoff: the handoff must say something");
    }
    if (to === "hands") {
      for (const word of hidden(one.job)) {
        if (namesWord(one.says, word) || one.evidence.some((ref) => namesWord(ref, word))) {
          throw new Error(`a handoff to "hands" may not name the card's variation ("${word}")`);
        }
      }
    }
    return { from, to, job: one.job, says: one.says, evidence: [...one.evidence], at: now(), file: "" };
  }

  function completeOpen(
    assignment: { status: string; workItem: { id: string } },
    evidence: readonly string[],
  ): void {
    // An assignment still waiting to be accepted must be started before it
    // can be completed.
    if (assignment.status !== "in_progress") {
      scheduler.startAssignment(assignment.workItem.id);
    }
    crew.complete(assignment.workItem.id, { evidenceRefs: [...evidence] });
  }

  // Omega holds the part: the sender's open work for the job is completed
  // with the evidence as its receipts, then the work is assigned to the
  // receiver.
  function moveWork(record: HandoffRecord): void {
    for (const assignment of scheduler.listAssignments({ open: true })) {
      if (
        assignment.memberId === processIdOf(record.from) &&
        assignment.workItem.description.startsWith(`${record.job}: `)
      ) {
        completeOpen(assignment, record.evidence);
      }
    }
    crew.assign({ description: `${record.job}: ${record.says}` }, { memberId: processIdOf(record.to) });
  }

  // True when a cut between Omega's record and the crew.jsonl line left the
  // receiver already holding exactly this work.
  function alreadyAssigned(record: HandoffRecord): boolean {
    const description = `${record.job}: ${record.says}`;
    return scheduler
      .listAssignments({ open: true })
      .some((one) => one.memberId === processIdOf(record.to) && one.workItem.description === description);
  }

  function writeHandoffFile(record: HandoffRecord): void {
    const file = join(
      input.folder,
      "jobs",
      record.job,
      `handoff-${nextHandoffNumber(join(input.folder, "jobs", record.job))}.json`,
    );
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`);
    renameSync(temp, file);
    record.file = join("jobs", record.job, file.split("/").pop() ?? "");
  }

  return {
    handoff(one: HandoffInput): HandoffRecord {
      const record = recordOf(one);
      const past = readLedger(ledgerFile).find((row) => sameHandoff(row, one));
      if (past !== undefined) return past;
      const reused = reusedHandoffFile(one.job, one, input.folder);
      if (reused === undefined) {
        writeHandoffFile(record);
        if (crashAfter === "handoff-file") {
          throw new Error("crashed after writing the handoff file");
        }
      } else {
        record.file = reused;
      }
      if (!alreadyAssigned(record)) {
        moveWork(record);
      }
      appendFileSync(ledgerFile, `${JSON.stringify(record)}\n`);
      return record;
    },

    finish(job: string, says: string): void {
      if (!isJobId(job)) {
        throw new Error(`finish: "${job}" is not a job id`);
      }
      const done: string[] = [];
      for (const assignment of scheduler.listAssignments({ open: true })) {
        if (!assignment.workItem.description.startsWith(`${job}: `)) continue;
        completeOpen(assignment, []);
        done.push(assignment.workItem.id);
      }
      if (done.length > 0) {
        appendFileSync(ledgerFile, `${JSON.stringify({ job, says, at: now(), work: done })}\n`);
      }
    },

    open(): OpenWork[] {
      const out: OpenWork[] = [];
      for (const assignment of scheduler.listAssignments({ open: true })) {
        const cut = assignment.workItem.description.indexOf(": ");
        if (cut === -1) continue;
        const role = crew.roster().find((row) => row.process.id === assignment.memberId)?.role;
        const member = CREW.find((one) => one.id === role);
        if (member === undefined) continue;
        out.push({
          job: assignment.workItem.description.slice(0, cut),
          to: member.id,
          says: assignment.workItem.description.slice(cut + 2),
        });
      }
      return out;
    },

    close: async (): Promise<void> => {
      const stopping = harness.stop();
      // A process that crashed earlier must never make close hang.
      void stopping.catch(() => undefined);
      await Promise.race([stopping, new Promise<void>((resolve) => setTimeout(resolve, CLOSE_LIMIT_MS))]);
    },
  };
}
