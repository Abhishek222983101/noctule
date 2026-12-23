// What the published night folder holds besides report.json: its log, its changes and its pictures. Read while the page
// is built, never by the browser. A night that isn't in runs/ gives nothing here, and the page leaves those parts out.
import rehearsal from "../../../docs/05-judges/evidence/rehearsal/diff.patch?raw";
import building from "../../data/story.json";
import type { DiffFile } from "./parts/DiffViewer.tsx";
import { readPatch } from "./parts/readPatch.ts";

const logs = import.meta.glob<string>("../../../runs/*/night.jsonl", { query: "?raw", import: "default", eager: true });
const patches = import.meta.glob<string>("../../../runs/*/jobs/*/try-*/diff.patch", { query: "?raw", import: "default", eager: true });
const pictures = import.meta.glob<string>("../../../runs/*/jobs/*/{before,after}/eye.png", { query: "?url", import: "default", eager: true });

const ROOT = "../../../runs";

const lean = (files: DiffFile[]): DiffFile[] =>
  files.map(({ path, hunks, additions, deletions }) => ({ path, hunks, additions, deletions }));

/** The first repair Tirion made on the real app, in the rehearsal. Shown until a night has changes of its own. */
export const rehearsalChange: DiffFile[] = lean(readPatch(rehearsal));

/** The change of a job: the last try's. */
export function changeOf(night: string, job: string): DiffFile[] {
  const own = Object.keys(patches)
    .filter((path) => path.startsWith(`${ROOT}/${night}/jobs/${job}/try-`))
    .sort((a, b) => Number(/try-(\d+)/.exec(a)?.[1]) - Number(/try-(\d+)/.exec(b)?.[1]));
  const last = own.at(-1);
  return last === undefined ? [] : lean(readPatch(patches[last] ?? ""));
}

export const pictureOf = (night: string, job: string, side: "before" | "after"): string | undefined =>
  pictures[`${ROOT}/${night}/jobs/${job}/${side}/eye.png`];

export type Hours = { start: string; step: number; columns: number; rows: { who: string; counts: number[] }[] };

const STEPS = [5, 10, 15, 20, 30, 60];
const ROWS: [string, string][] = [
  ["eye", "Eye"], ["ear", "Ear"], ["scout", "Scout"], ["hands", "Hands"], ["referee", "Referee"], ["gate", "Gate"], ["desk", "Night Desk"],
];

/** Lines each of the crew wrote into the log, in equal slices of the night. */
export function hoursOf(night: string): Hours | null {
  const text = logs[`${ROOT}/${night}/night.jsonl`];
  if (text === undefined) return null;
  const lines = text.trim().split("\n").map((line) => JSON.parse(line) as { t: string; who: string });
  const [first] = lines;
  const last = lines.at(-1);
  if (first === undefined || last === undefined) return null;
  const start = Date.parse(first.t);
  const minutes = Math.max(1, (Date.parse(last.t) - start) / 60_000);
  const step = STEPS.find((one) => minutes / one <= 30) ?? 60;
  const columns = Math.max(1, Math.ceil(minutes / step));
  const rows = ROWS.map(([id, who]) => {
    const counts = Array.from({ length: columns }, () => 0);
    for (const line of lines) {
      if (line.who !== id) continue;
      const at = Math.min(columns - 1, Math.floor((Date.parse(line.t) - start) / 60_000 / step));
      counts[at] = (counts[at] ?? 0) + 1;
    }
    return { who, counts };
  });
  return { start: first.t, step, columns, rows: rows.filter((row) => row.counts.some((count) => count > 0)) };
}

export type Floor = { name: string; at: string; windows: string };
export const floors: Floor[] = building.building;
