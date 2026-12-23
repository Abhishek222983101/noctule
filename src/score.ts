// The answer key against what the crew found (noctule score). Two senses look
// at the demo app without a model: the lights-off map, which sees what no key
// ever reaches, and the keyboard walk of each job, which also sees what is
// reached and does nothing. This is the only file that reads the key.
import { readFileSync } from "node:fs";
import type { JobCard } from "./jobs/card.ts";
import type { ScreenMap } from "./map/map.ts";
import type { SweepResult } from "./senses/job.ts";

export type AnswerKey = {
  deadEnds: { control: string; job: string; why: string }[];
  fine: { control: string; job?: string }[];
};
export type Said = "dead" | "fine" | "unclear";
export type Sense = Map<string, Said>;
export type Score = {
  found: string[];
  missed: string[];
  falseAlarms: string[];
  unclear: string[];
  fine: string[];
};

export function readKey(file: string): AnswerKey {
  const key = JSON.parse(readFileSync(file, "utf8")) as Partial<AnswerKey>;
  if (!Array.isArray(key.deadEnds) || key.deadEnds.length === 0 || !Array.isArray(key.fine)) {
    throw new Error(`${file} is no answer key: it needs deadEnds and fine`);
  }
  return key as AnswerKey;
}

// The worst that was said of a control stays: one dead price is a dead price.
function note(sense: Sense, control: string, said: Said): void {
  const rank: Said[] = ["fine", "unclear", "dead"];
  const before = sense.get(control);
  if (before === undefined || rank.indexOf(said) > rank.indexOf(before)) sense.set(control, said);
}

// A part of the map is named by its test id, the last piece of its group, or
// else by its accessible name.
export function saidByMap(map: ScreenMap): Sense {
  const sense: Sense = new Map();
  for (const part of map.parts) {
    const control = part.group.split("|").at(-1) || part.name;
    const known = part.known !== false && part.does !== "not_tried";
    if (part.lit) note(sense, control, "fine");
    else note(sense, control, known ? "dead" : "unclear");
  }
  return sense;
}

export function saidByWalks(walks: { card: JobCard; result: SweepResult["result"] }[]): Sense {
  const sense: Sense = new Map();
  for (const { card, result } of walks) {
    const control = card.target.split(" > ").at(-1) ?? card.target;
    if (result === "finished") note(sense, control, "fine");
    else note(sense, control, result === "unclear" ? "unclear" : "dead");
  }
  return sense;
}

export function together(senses: Sense[]): Sense {
  const all: Sense = new Map();
  for (const sense of senses) for (const [control, said] of sense) note(all, control, said);
  return all;
}

// A control nobody said anything about is unclear, never right.
export function score(key: AnswerKey, sense: Sense): Score {
  const said = (control: string): Said => sense.get(control) ?? "unclear";
  const dead = key.deadEnds.map((one) => one.control);
  const fine = key.fine.map((one) => one.control);
  const known = new Set([...dead, ...fine]);
  const extra = [...sense].filter(([control, word]) => word === "dead" && !known.has(control));
  return {
    found: dead.filter((control) => said(control) === "dead"),
    missed: dead.filter((control) => said(control) === "fine"),
    falseAlarms: [
      ...fine.filter((control) => said(control) === "dead"),
      ...extra.map(([control]) => control),
    ],
    unclear: [...dead, ...fine].filter((control) => said(control) === "unclear"),
    fine: fine.filter((control) => said(control) === "fine"),
  };
}
