// The spoken morning bulletin (REPORT-SPEC, "The bulletin"): about one minute,
// from a template and report.json alone, so it can't say anything the report
// doesn't. What was not measured is left out; it never becomes a nought.
import type { Outcome } from "../canon.ts";
import type { JobReport, Report } from "./types.ts";

export type BulletinPart = "needs you" | "opened up" | "heard" | "refused" | "read more";
export type BulletinLine = { says: string; part: BulletinPart };

const WORDS_MAX = 160;
const NAMED = 2;
const NUMBERS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];

const count = (n: number): string => NUMBERS[n] ?? String(n);
const jobs = (n: number): string => `${count(n)} ${n === 1 ? "job" : "jobs"}`;
const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const wordsIn = (text: string): number => text.split(" ").filter((word) => word !== "").length;

// A sentence for the ear: no line breaks, no address, one full stop.
function spoken(text: string): string {
  const words = text.split(/\s/).filter((word) => word !== "" && !word.includes("://"));
  const line = words.join(" ");
  return /[.!?]$/.test(line) ? line : `${line}.`;
}

function named(rows: readonly JobReport[]): string {
  const goals = rows.map((row) => row.goal.value).filter((goal): goal is string => goal !== null);
  const first = goals.slice(0, NAMED);
  const rest = rows.length - first.length;
  if (first.length === 0) return "";
  return spoken(`${first.join(". ")}${rest > 0 ? `. And ${jobs(rest)} more` : ""}`);
}

function needsYou(waiting: readonly JobReport[]): BulletinLine[] {
  const part = "needs you";
  const first = waiting[0];
  if (first === undefined) return [{ part, says: "Nothing needs you this morning." }];
  const lines: BulletinLine[] = [
    { part, says: `${capital(jobs(waiting.length))} ${waiting.length === 1 ? "needs" : "need"} you.` },
  ];
  const goal = first.goal.value;
  if (goal !== null) lines.push({ part, says: spoken(goal) });
  const question = first.question.value;
  if (question !== null && wordsIn(question) <= 30)
    lines.push({ part, says: spoken(`The question: ${question}`) });
  return lines;
}

function openedUp(opened: readonly JobReport[]): BulletinLine[] {
  const part = "opened up";
  if (opened.length === 0) return [{ part, says: "No job was opened up tonight." }];
  const lines: BulletinLine[] = [
    {
      part,
      says: `${capital(jobs(opened.length))} that could not be finished without a mouse now ${opened.length === 1 ? "works" : "work"} by keyboard.`,
    },
  ];
  const names = named(opened);
  if (names !== "") lines.push({ part, says: names });
  return lines;
}

// One row of the app before and after, in the screen reader's own words.
function heard(opened: readonly JobReport[]): BulletinLine[] {
  const both = opened.find((row) => row.heard.before.value !== null && row.heard.control.value !== null);
  if (both === undefined) return [];
  return [
    { part: "heard", says: spoken(`Last night the screen reader said: ${both.heard.before.value}`) },
    { part: "heard", says: spoken(`This morning it says: ${both.heard.control.value}`) },
  ];
}

function refused(rows: readonly JobReport[]): BulletinLine[] {
  if (rows.length === 0) return [];
  const names = named(rows);
  return [
    {
      part: "refused",
      says: `${capital(jobs(rows.length))} ${rows.length === 1 ? "was" : "were"} refused and not merged.`,
    },
    ...(names === "" ? [] : [{ part: "refused" as const, says: names }]),
  ];
}

export function bulletin(report: Report): BulletinLine[] {
  const ended = (outcome: Outcome): JobReport[] => report.jobs.filter((job) => job.outcome.value === outcome);
  const opened = ended("opened_up");
  const last: BulletinLine = {
    part: "read more",
    says: "The whole night, with every proof, is in the report.",
  };
  const lines = [
    { part: "needs you" as const, says: "Good morning. This is the night report." },
    ...needsYou(ended("needs_a_person")),
    ...openedUp(opened),
    ...heard(opened),
    ...refused(ended("refused")),
  ];
  // A long name never pushes the end out of the minute: lines go in while
  // they fit, and the way to the report always does.
  let left = WORDS_MAX - wordsIn(last.says);
  const kept: BulletinLine[] = [];
  for (const line of lines) {
    if (wordsIn(line.says) > left) continue;
    left -= wordsIn(line.says);
    kept.push(line);
  }
  return [...kept, last];
}

export function bulletinText(report: Report): string {
  return `${bulletin(report)
    .map((line) => line.says)
    .join("\n")}\n`;
}
