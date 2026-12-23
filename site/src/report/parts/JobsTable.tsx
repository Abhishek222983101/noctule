// JobsTable, from table-05 by ephraimduncan: https://21st.dev/@ephraimduncan/components/table-05
// Borrowed from 21st.dev and fitted to the report. No pages, no tick boxes and no table
// library: a night is one short list, and it has to print.
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, CircleHelp, Hand, type LucideIcon, Sparkles, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { flushSync } from "react-dom";

export type JobRow = { id: string; goal: string; outcome: string; word: string; tries: string; pull: { number: number | null; url: string | null; merged: boolean } | null; link: boolean };

const ICON: Record<string, LucideIcon> = { needs_a_person: Hand, opened_up: Check, refused: X, unclear: CircleHelp, cleaned: Sparkles, fine_already: Check };
const ORDER = ["needs_a_person", "opened_up", "refused", "unclear", "cleaned", "fine_already"];
const place = (outcome: string): number => {
  const at = ORDER.indexOf(outcome);
  return at === -1 ? ORDER.length : at;
};

export function Result({ outcome, word }: { outcome: string; word: string }) {
  const Icon = ICON[outcome] ?? CircleHelp;
  return (
    <span className="result" data-outcome={outcome}>
      <Icon aria-hidden="true" />
      {word}
    </span>
  );
}

const COLUMNS: { id: string; title: string; by: (a: JobRow, b: JobRow) => number; cell: (job: JobRow) => ReactNode }[] = [
  {
    id: "goal",
    title: "Job",
    by: (a, b) => a.goal.localeCompare(b.goal),
    cell: (job) => (job.link ? <a href={`#${job.id}`}>{job.goal}</a> : job.goal),
  },
  {
    id: "outcome",
    title: "Result",
    by: (a, b) => place(a.outcome) - place(b.outcome),
    cell: (job) => <Result outcome={job.outcome} word={job.word} />,
  },
  {
    id: "tries",
    title: "Tries",
    by: (a, b) => a.tries.localeCompare(b.tries, "en", { numeric: true }),
    cell: (job) => job.tries,
  },
  {
    id: "pull",
    title: "Pull request",
    by: (a, b) => Number(a.pull?.number ?? 0) - Number(b.pull?.number ?? 0),
    cell: (job) =>
      job.pull === null ? (
        "none"
      ) : (
        <>
          {job.pull.url === null || job.pull.number === null ? (
            "no link"
          ) : (
            <a href={job.pull.url} aria-label={`Pull request ${job.pull.number}: ${job.goal}`}>
              #{job.pull.number}
            </a>
          )}
          {job.pull.merged && ", merged"}
        </>
      ),
  },
];

export function JobsTable({ jobs }: { jobs: JobRow[] }) {
  const [sort, setSort] = useState({ id: "outcome", way: 1 });
  const [outcome, setOutcome] = useState("");
  // Paper gets every job, whatever was chosen on the screen.
  useEffect(() => {
    const all = (): void => flushSync(() => setOutcome(""));
    addEventListener("beforeprint", all);
    return () => removeEventListener("beforeprint", all);
  }, []);
  const by = COLUMNS.find((column) => column.id === sort.id)?.by ?? (() => 0);
  const rows = jobs.filter((job) => outcome === "" || job.outcome === outcome).sort((a, b) => sort.way * by(a, b));
  const kinds = ORDER.map((one) => ({ one, jobs: jobs.filter((job) => job.outcome === one) })).filter((kind) => kind.jobs.length > 0);
  return (
    <div className="jobs">
      <div className="chips" role="group" aria-label="Show">
        <button type="button" className="chip" aria-pressed={outcome === ""} onClick={() => setOutcome("")}>
          All <span>{jobs.length}</span>
        </button>
        {kinds.map((kind) => (
          <button key={kind.one} type="button" className="chip" aria-pressed={outcome === kind.one} onClick={() => setOutcome(outcome === kind.one ? "" : kind.one)}>
            {kind.jobs[0]?.word} <span>{kind.jobs.length}</span>
          </button>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {rows.length} of {jobs.length} jobs shown
      </p>
      {/* The roles are written out because a phone lays the rows out as blocks, and a browser then forgets the table. */}
      <table role="table">
        <caption className="sr-only">Every job of the night and how it ended</caption>
        <thead role="rowgroup">
          <tr role="row">
            {COLUMNS.map(({ id, title }) => {
              const on = sort.id === id;
              const Arrow = !on ? ChevronsUpDown : sort.way === 1 ? ArrowUp : ArrowDown;
              return (
                <th key={id} scope="col" role="columnheader" data-col={id} aria-sort={!on ? "none" : sort.way === 1 ? "ascending" : "descending"}>
                  <button type="button" onClick={() => setSort({ id, way: on ? -sort.way : 1 })}>
                    {title}
                    <Arrow aria-hidden="true" data-on={on} />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((job) => (
            <tr key={job.id} role="row">
              {COLUMNS.map((column) => (
                <td key={column.id} role="cell" data-col={column.id}>
                  {column.cell(job)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
