// Part 8.1: REPORT.md (docs/03-design/REPORT-SPEC.md rule 6): the same facts
// as report.json, readable on GitHub, no colour words. Page text and model
// text go through escapePageText, so neither can make html, links, mentions
// or table cells; addresses (pull request urls) are shown as autolinks.
// Times are shown in local time; report.json holds UTC.

import { escapePageText } from "../gate/github.ts";
import {
  type Cause,
  type Condition,
  type JobReport,
  type Measured,
  NOT_MEASURED,
  type Report,
} from "./types.ts";

function page(text: string): string {
  return escapePageText(text);
}

function orNotMeasured<T>(fact: Measured<T>): string {
  return fact.value === null ? NOT_MEASURED : page(String(fact.value));
}

// Local clock, the way a tired person reads it: 18:05.
function localTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return NOT_MEASURED;
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function localDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return NOT_MEASURED;
  const weekday = date.toLocaleDateString("en-GB", { weekday: "long" });
  const day = date.getDate();
  const month = date.toLocaleDateString("en-GB", { month: "long" });
  return `${weekday} night, ${day} ${month}`;
}

function duration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return `${hours} h ${rest} min`;
}

function money(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

function picturesOf(job: JobReport, when: "before" | "after"): string {
  const paths = job.pictures[when];
  if (paths.length === 0) return NOT_MEASURED;
  // A plain path stays as it is, so the link also works outside GitHub.
  return paths.map((path) => `[${when}](${/^[\w./-]+$/.test(path) ? path : page(path)})`).join(" · ");
}

function checksTable(job: JobReport): string[] {
  const rows = Object.entries(job.checks).map(([id, fact]) => {
    const state = fact.state.value === null ? NOT_MEASURED : page(fact.state.value);
    const sentence = fact.sentence.value === null ? NOT_MEASURED : page(fact.sentence.value);
    return `| ${page(id)} | ${state} | ${sentence} |`;
  });
  return ["| Check | State | What was said |", "| --- | --- | --- |", ...rows];
}

function conditionsTable(conditions: Condition[]): string[] {
  const rows = conditions.map((one) => {
    const limit = one.limit === "" ? "" : ` (limit ${page(one.limit)})`;
    return `| ${page(one.metric)} | ${page(one.status)} | ${page(one.actual)}${limit} |`;
  });
  return ["| Condition | Status | As returned |", "| --- | --- | --- |", ...rows];
}

// One opened-up job: what changed, what was heard, the proof.
function openedJob(job: JobReport): string[] {
  const out = [`### ${page(job.job)}`, ""];
  out.push(`Goal: ${orNotMeasured(job.goal)}`);
  out.push(``);
  out.push(`- Heard before: ${orNotMeasured(job.heard.before)}`);
  out.push(`- Heard after: ${orNotMeasured(job.heard.after)}`);
  out.push(`- The control: ${orNotMeasured(job.heard.control)}`);
  out.push(`- Pictures: before ${picturesOf(job, "before")} · after ${picturesOf(job, "after")}`);
  if (job.pullRequest !== null) {
    const merged = job.pullRequest.merged.value === true ? "merged" : "not merged, or not measured";
    const url = job.pullRequest.url.value;
    out.push(`- Pull request: ${url === null ? NOT_MEASURED : `<${url}>`}, ${merged}`);
  } else {
    out.push(`- Pull request: ${NOT_MEASURED}`);
  }
  if (job.sonar !== null && job.sonar.status.value !== null) {
    out.push(`- SonarQube: ${page(job.sonar.status.value)}`);
    out.push("");
    out.push(...conditionsTable(job.sonar.conditions.value ?? []));
  } else {
    out.push(`- SonarQube: ${NOT_MEASURED}`);
  }
  out.push("");
  out.push("The seven checks:");
  out.push("");
  out.push(...checksTable(job));
  return out;
}

// A cause was named by a card before the night; only a job that opened counts
// as opened.
function causesTable(causes: Cause[], opened: Set<string>): string[] {
  const rows = causes.map(
    (one) =>
      `| ${page(one.cause)} | ${one.controls.map((control) => page(control)).join(", ")} | ` +
      `${one.jobs.filter((job) => opened.has(job)).length} of ${one.jobs.length} |`,
  );
  return ["| Cause | Controls | Jobs opened |", "| --- | --- | --- |", ...rows];
}

function list(names: string[]): string {
  return names.length === 0 ? "(none this night)" : names.map((name) => page(name)).join(", ");
}

function refusal(job: JobReport): string {
  return `${page(job.job)}: ${orNotMeasured(job.saidNo)}`;
}

export function reportMarkdown(report: Report): string {
  const out: string[] = [];
  const start = report.times.start.value;
  const end = report.times.end.value;
  out.push(`# The morning report — ${page(report.app)}`);
  out.push("");
  out.push(
    `${start === null ? NOT_MEASURED : localDay(start)} · night ${page(report.night)} · ` +
      `${start === null ? NOT_MEASURED : localTime(start)} to ${end === null ? NOT_MEASURED : localTime(end)}`,
  );
  out.push("");

  const opened = report.jobs.filter((job) => job.outcome.value === "opened_up");
  out.push(`${opened.length} ${opened.length === 1 ? "job" : "jobs"} opened up.`);
  out.push("");

  out.push("## Opened up");
  out.push("");
  if (opened.length === 0) out.push("(none this night)");
  for (const job of opened) {
    out.push(...openedJob(job));
    out.push("");
  }

  out.push("## One fix, many doors");
  out.push("");
  if (report.causes.length === 0) out.push("(none this night)");
  else out.push(...causesTable(report.causes, new Set(opened.map((job) => job.job))));
  out.push("");

  const refused = report.jobs.filter((job) => job.outcome.value === "refused");
  out.push("## Refused");
  out.push("");
  out.push(...(refused.length === 0 ? ["(none this night)"] : refused.map(refusal)));
  out.push("");

  const unclear = report.jobs.filter((job) => job.outcome.value === "unclear");
  out.push("## Unclear: the night could not say");
  out.push("");
  if (unclear.length === 0) out.push("(none this night)");
  for (const job of unclear) out.push(`- ${page(job.job)}: ${orNotMeasured(job.reason)}`);
  out.push("");

  const person = report.jobs.filter((job) => job.outcome.value === "needs_a_person");
  out.push("## Needs a person");
  out.push("");
  if (person.length === 0) out.push("(none this night)");
  for (const job of person) out.push(`- ${page(job.job)}: ${orNotMeasured(job.question)}`);
  out.push("");

  const cleaned = report.jobs.filter((job) => job.outcome.value === "cleaned");
  out.push("## Cleaned");
  out.push("");
  out.push(cleaned.length === 0 ? "(none this night)" : cleaned.map((job) => page(job.job)).join(", "));
  out.push("");

  out.push("## Who found what");
  out.push("");
  out.push(`- The Ear, stuck in the page: ${list(report.whoSaw.ear)}`);
  out.push(`- SonarQube, reading the code: ${list(report.whoSaw.sonar)}`);
  out.push("");

  const fine = report.jobs.filter((job) => job.outcome.value === "fine_already");
  out.push("## Fine already");
  out.push("");
  out.push(
    fine.length === 0
      ? "(none this night)"
      : fine.map((job) => `${page(job.job)}: ${orNotMeasured(job.goal)}`).join(" · "),
  );
  out.push("");

  out.push("## The night itself");
  out.push("");
  const working = report.times.working.value;
  const waiting = report.times.waiting.value;
  const cutOff = report.times.cutOff.value;
  out.push(`- Working: ${working === null ? NOT_MEASURED : duration(working)}`);
  out.push(`- Waiting: ${waiting === null ? NOT_MEASURED : duration(waiting)}`);
  out.push(`- Cut off: ${cutOff === null ? "no" : duration(cutOff)}`);
  out.push(`- Cost: ${report.cost.value === null ? NOT_MEASURED : money(report.cost.value)}`);
  out.push(`- Model requests: ${orNotMeasured(report.requests)}`);
  out.push("");

  out.push("## Not checked");
  out.push("");
  for (const sentence of report.notChecked) out.push(`- ${page(sentence)}`);
  out.push("");

  out.push("## Recount it");
  out.push("");
  out.push(`\`noctule verify\` recounts every number from the night folder.`);
  out.push("");
  out.push(
    `Last log line hash: \`${report.lastHash.value === null ? NOT_MEASURED : report.lastHash.value}\``,
  );
  return `${out.join("\n")}\n`;
}
