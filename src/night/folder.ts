// The folder of one night: its settings in night.json, whether its log says it
// ended, and where a cut fell. A night without its night.ended line is carried
// on; a new night never writes into an old folder.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// One night's settings, read back on a carry-on: they never change midway.
export type NightSettings = {
  app: string;
  base: string;
  until: string;
  jobs: string[];
  start: string;
  started: string;
};

type Row = { t?: unknown; job?: unknown; did?: unknown; say?: unknown };

const words = (value: unknown): string => (typeof value === "string" ? value : "");

function readJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function readText(file: string): string {
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

// The log's rows. A line torn by the cut is no row; openLog judges the chain.
function rowsOf(logFile: string): Row[] {
  return readText(logFile)
    .split("\n")
    .flatMap((line): Row[] => {
      const row = readJson(line);
      return row === null ? [] : [row];
    });
}

// Unreadable or wrong-shaped settings are no night at all.
export function readNight(folder: string): NightSettings | null {
  const seen = readJson(readText(join(folder, "night.json")));
  if (seen === null) return null;
  const settings: NightSettings = {
    app: words(seen.app),
    base: words(seen.base),
    until: words(seen.until),
    jobs: Array.isArray(seen.jobs) ? seen.jobs.map(words).filter((job) => job !== "") : [],
    start: words(seen.start),
    started: words(seen.started),
  };
  const complete = [settings.app, settings.base, settings.until, settings.start].every((one) => one !== "");
  return complete ? settings : null;
}

export function hadEnded(folder: string): boolean {
  return rowsOf(join(folder, "night.jsonl")).some((row) => row.did === "night.ended");
}

// The newest night of this app and base that never ended.
export function unfinishedNight(
  runs: string,
  app: string,
  base: string,
): { folder: string; settings: NightSettings } | null {
  if (!existsSync(runs)) return null;
  const folders = readdirSync(runs, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(runs, entry.name));
  const nights = folders
    .flatMap((folder) => {
      const settings = readNight(folder);
      return settings !== null && settings.app === app && settings.base === base
        ? [{ folder, settings }]
        : [];
    })
    .filter((night) => !hadEnded(night.folder))
    .sort((a, b) => a.settings.started.localeCompare(b.settings.started) || a.folder.localeCompare(b.folder));
  return nights.at(-1) ?? null;
}

// The night's id, then the id with -2, -3 and so on.
export function newNightFolder(runs: string, id: string): string {
  let folder = join(runs, id);
  for (let at = 2; existsSync(folder); at += 1) folder = join(runs, `${id}-${at}`);
  return folder;
}

export const clock = (time: string | Date): string =>
  new Date(time).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

// A clock time is today's, or tomorrow's when it is past; without one the
// night runs that many hours from now.
export function endTime(until: string | undefined, hours: number, now: Date): Date {
  if (until === undefined) return new Date(now.getTime() + hours * 3_600_000);
  const [, hour, minute] = /^(\d{1,2}):(\d{2})$/.exec(until.trim()) ?? [];
  if (hour === undefined || Number(hour) > 23 || Number(minute) > 59) {
    throw new Error(`--until "${until}" is not a clock time like 23:00`);
  }
  const end = new Date(now);
  end.setHours(Number(hour), Number(minute), 0, 0);
  if (end <= now) end.setDate(end.getDate() + 1);
  return end;
}

export type Cut = { at: string; job: string; say: string };

const CLOSES = new Set(["step.done", "step.failed", "step.reused"]);

// The step the cut fell into: the last one that was started and never closed.
export function cutOff(logFile: string): Cut | null {
  const open: Cut[] = [];
  for (const row of rowsOf(logFile)) {
    const job = words(row.job);
    if (row.did === "step.started") {
      open.push({ at: clock(words(row.t)), job, say: words(row.say) });
    } else if (CLOSES.has(words(row.did))) {
      const closed = open.findIndex((step) => step.job === job);
      if (closed !== -1) open.splice(closed, 1);
    }
  }
  return open.at(-1) ?? null;
}
