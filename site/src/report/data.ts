// The shape of report.json (src/report/types.ts of the tool) and the words made from it.
// No number is typed by hand anywhere on the page: it comes from here or it isn't shown.
import type { JobReport, Measured, Report } from "../../../src/report/types.ts";
import type { Voice } from "./parts/Handover.tsx";

export type { JobReport, Measured, Report } from "../../../src/report/types.ts";
export type PageReport = Report & { trial?: boolean; appName?: string; voice?: Voice };

export const NOT_MEASURED = "not measured";

export const shown = <T,>(fact: Measured<T>): string =>
  fact.value === null ? NOT_MEASURED : String(fact.value);

const ZONE = "Asia/Kolkata";

export const clock = (iso: string | null): string =>
  iso === null
    ? NOT_MEASURED
    : new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: ZONE });

export const day = (iso: string | null): string =>
  iso === null
    ? NOT_MEASURED
    : new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: ZONE });

export function duration(ms: number | null): string {
  if (ms === null) return NOT_MEASURED;
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  const minutes = Math.round(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? `${minutes} min` : `${hours} h ${minutes % 60} min`;
}

export const byOutcome = (report: Report, ...outcomes: string[]): JobReport[] =>
  report.jobs.filter((job) => job.outcome.value !== null && outcomes.includes(job.outcome.value));

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
export const count = (n: number): string => WORDS[n] ?? String(n);
export const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** What a listener hears for a part: "Gift, 75.00 … an unnamed button" becomes its phrases. */
export const phrases = (heard: string | null): string[] =>
  heard === null ? [] : heard.split(" … ").filter((phrase) => phrase !== "");

/** Whether a keyboard reaches the job's part this morning. */
export const reachable = (job: JobReport): boolean =>
  job.outcome.value === "opened_up" || job.outcome.value === "fine_already" || job.outcome.value === "cleaned";

export const OUTCOME: Record<string, string> = {
  opened_up: "opened up",
  fine_already: "fine already",
  cleaned: "cleaned",
  refused: "refused",
  unclear: "unclear",
  needs_a_person: "needs you",
};

export const METRIC: Record<string, string> = {
  new_duplicated_lines_density: "Copied lines",
  new_coverage: "Lines with a test",
  new_security_rating: "Security",
  new_reliability_rating: "Reliability",
  new_maintainability_rating: "Easy to maintain",
  new_security_hotspots_reviewed: "Security spots reviewed",
  new_violations: "New issues",
};

export const unit = (metric: string): string => (/density|coverage|reviewed/.test(metric) ? "%" : "");

/** The dead ends the Ear is sure of. An unclear job is nobody's find, for the listener itself may have failed there, unless Tirion already had it: then the repair is what stayed unclear. */
export const stuckIn = (report: PageReport): string[] => {
  const unclear = new Set(byOutcome(report, "unclear").filter((job) => job.tries.value === 0).map((job) => job.job));
  return report.whoSaw.ear.filter((id) => !unclear.has(id));
};
