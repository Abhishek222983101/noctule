// The routes a night left behind in jobs/<job>/route.json: the card, the exact
// keys that finish the job, and the commit they were seen working on.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type JobCard, parseCard } from "../jobs/card.ts";

export type KnownRoute = { job: string; card: JobCard; keys: string[]; commit: string };

type Saved = { keys?: unknown; commit?: unknown };

function read(file: string): Saved | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Saved;
  } catch {
    throw new Error(`${file} cannot be read, so its route is not known`);
  }
}

export function knownRoutes(night: string): KnownRoute[] {
  const jobs = join(night, "jobs");
  if (!existsSync(jobs)) return [];
  const names = readdirSync(jobs).sort((a, b) => a.localeCompare(b, "en"));
  return names.flatMap((job): KnownRoute[] => {
    const folder = join(jobs, job);
    const saved = read(join(folder, "route.json"));
    if (saved === null) return [];
    const keys = Array.isArray(saved.keys) ? saved.keys.filter((key) => typeof key === "string") : [];
    if (keys.length === 0) throw new Error(`the route of ${job} has no keys in it`);
    const file = join(folder, "card.json");
    if (!existsSync(file)) throw new Error(`the route of ${job} has no card.json next to it`);
    const card = parseCard(JSON.parse(readFileSync(file, "utf8")), file);
    return [{ job, card, keys, commit: typeof saved.commit === "string" ? saved.commit : "" }];
  });
}
