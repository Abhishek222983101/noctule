// Watch 2's work order: dead ends sorted by cause, the cause with the most
// dark parts first, one fix to a shared part can open many doors.

import type { JobCard } from "../jobs/card.ts";

// A row of the night's input: the job card plus how dark its cause is. A row
// without dark counts as one dark part: every dead end is at least one.
export type NightRow = JobCard & { dark?: number };

// The cause a dead end belongs to: the card's cause, or its own when unnamed.
export function causeOf(row: NightRow): string {
  return row.cause ?? row.id;
}

// Stable: causes with the most dark parts first, a cause's rows together in
// the order they were given. sort is stable, so equal weights keep input order.
export function orderDeadEnds(rows: readonly NightRow[]): NightRow[] {
  const weight = new Map<string, number>();
  for (const row of rows) {
    const cause = causeOf(row);
    weight.set(cause, (weight.get(cause) ?? 0) + (row.dark ?? 1));
  }
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const byDark = (weight.get(causeOf(b.row)) ?? 0) - (weight.get(causeOf(a.row)) ?? 0);
      return byDark !== 0 ? byDark : a.index - b.index;
    })
    .map((entry) => entry.row);
}
