// Dead ends for SonarQube, in its generic issue format, so a scan with
// sonar.externalIssuesReportPaths shows them beside its own findings. No rule
// of SonarQube or axe finds them: the code is valid, only the job is stuck.
// Format: docs.sonarsource.com, "Generic issue data".
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { JobReport, Report } from "./types.ts";

type Place = { filePath: string; startLine?: number };

export type GenericIssues = {
  rules: {
    id: string;
    name: string;
    description: string;
    engineId: string;
    cleanCodeAttribute: string;
    impacts: { softwareQuality: string; severity: string }[];
  }[];
  issues: {
    ruleId: string;
    effortMinutes: number;
    primaryLocation: { message: string; filePath: string; textRange?: { startLine: number } };
  }[];
};

const RULE = {
  id: "dead-end",
  name: "A job on this page can't be finished with a keyboard",
  description:
    "Noctule finished this job with a mouse and could not finish it with the keyboard: the control is never reached, or it does nothing when it is. Give the control a real button or link, a name, and a place in the Tab order.",
  engineId: "noctule",
  cleanCodeAttribute: "COMPLETE",
  impacts: [{ softwareQuality: "RELIABILITY", severity: "HIGH" }],
};
const EFFORT_MINUTES = 30;

function insideProject(path: string): boolean {
  return path !== "" && !path.startsWith("/") && !path.includes("\\") && !path.split("/").includes("..");
}

// "src/table.tsx" or "src/table.tsx:120", as a job card names its cause.
function placeOfCause(cause: string): Place | null {
  const at = cause.lastIndexOf(":");
  const line = at === -1 ? Number.NaN : Number(cause.slice(at + 1));
  const known = Number.isInteger(line) && line > 0;
  const filePath = known ? cause.slice(0, at) : cause;
  if (!insideProject(filePath)) return null;
  return known ? { filePath, startLine: line } : { filePath };
}

// The first place a fix touched, on the side of the code before it: that is
// where the dead end was.
export function placeOfPatch(patch: string): Place | null {
  let filePath: string | null = null;
  for (const line of patch.split("\n")) {
    if (line.startsWith("--- a/")) filePath = line.slice("--- a/".length).trim();
    if (!line.startsWith("@@ -") || filePath === null || !insideProject(filePath)) continue;
    const start = Number.parseInt(line.slice("@@ -".length), 10);
    return start > 0 ? { filePath, startLine: start } : { filePath };
  }
  return null;
}

function placeOf(night: string, job: string): Place | null {
  const folder = join(night, "jobs", job);
  const card = join(folder, "card.json");
  if (existsSync(card)) {
    const { cause } = JSON.parse(readFileSync(card, "utf8")) as { cause?: unknown };
    if (typeof cause === "string") return placeOfCause(cause);
  }
  if (!existsSync(folder)) return null;
  const patches = readdirSync(folder)
    .filter((name) => name.startsWith("try-"))
    .map((name) => join(folder, name, "diff.patch"))
    .filter((path) => existsSync(path));
  const last = patches.at(-1);
  return last === undefined ? null : placeOfPatch(readFileSync(last, "utf8"));
}

function whyLeftOut(job: JobReport, all: boolean): string | null {
  const outcome = job.outcome.value;
  if (outcome === "opened_up") return all ? null : "opened up tonight, so it is no dead end any more";
  if (outcome === "refused" || outcome === "needs_a_person") return null;
  return outcome === "fine_already" ? "a keyboard could finish it" : "the night could not tell";
}

// The dead ends still open after the night. With `all`, the ones it opened up
// too: for a scan of the code as it was before.
export function deadEndsForSonar(input: { night: string; report: Report; all?: boolean }): {
  document: GenericIssues;
  leftOut: string[];
} {
  const issues: GenericIssues["issues"] = [];
  const leftOut: string[] = [];
  for (const job of input.report.jobs) {
    const why = whyLeftOut(job, input.all ?? false);
    const place = why === null ? placeOf(input.night, job.job) : null;
    if (why !== null || place === null) {
      leftOut.push(`${job.job}: ${why ?? "the file of its control is not known"}`);
      continue;
    }
    const { filePath, startLine } = place;
    issues.push({
      ruleId: RULE.id,
      effortMinutes: EFFORT_MINUTES,
      primaryLocation: {
        message: `A keyboard can't finish: ${job.goal.value ?? job.job}.`,
        filePath,
        ...(startLine === undefined ? {} : { textRange: { startLine } }),
      },
    });
  }
  return { document: { rules: [RULE], issues }, leftOut };
}
