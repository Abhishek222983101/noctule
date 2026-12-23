// DiffViewer, by aadixc0de: https://21st.dev/@aadixc0de/components/diff-viewer
// Borrowed from 21st.dev and fitted to the report: it shows a finished change. Judging it is SonarQube's job, so the
// accept and reject buttons are gone, and the colours are ours.
import { Columns2, Rows2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "../../lib/utils.ts";

export type DiffSegment = { text: string; changed: boolean };
export type DiffLine = { kind: "context" | "add" | "remove"; text: string; oldNumber?: number; newNumber?: number; segments?: DiffSegment[] };
export type DiffHunk = {
  id: string; oldStart: number; oldLines: number; newStart: number; newLines: number; heading?: string;
  lines: DiffLine[]; additions: number; deletions: number; complete: boolean;
};
export type DiffFile = { path: string; hunks: DiffHunk[]; additions: number; deletions: number };
type View = "unified" | "split";

/** True while the element scrolls sideways, so it only joins the tab order when it has to. */
function useScrollsX(on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const box = ref.current;
    if (!on || box === null) {
      setScrolls(false);
      return;
    }
    const check = () => setScrolls(box.scrollWidth > box.clientWidth + 1);
    check();
    const watch = new ResizeObserver(check);
    watch.observe(box);
    return () => watch.disconnect();
  }, [on]);
  return [ref, scrolls] as const;
}

/** Side by side: removed lines left, added lines right. */
function splitRows(lines: DiffLine[]): { left?: DiffLine; right?: DiffLine }[] {
  const rows: { left?: DiffLine; right?: DiffLine }[] = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at] as DiffLine;
    if (line.kind === "context") {
      rows.push({ left: line, right: line });
      at += 1;
      continue;
    }
    const removed: DiffLine[] = [];
    const added: DiffLine[] = [];
    while (lines[at]?.kind === "remove") removed.push(lines[at++] as DiffLine);
    while (lines[at]?.kind === "add") added.push(lines[at++] as DiffLine);
    for (let row = 0; row < Math.max(removed.length, added.length); row += 1) rows.push({ left: removed[row], right: added[row] });
  }
  return rows;
}

const SIGN = { add: "+", remove: "−", context: "" };
const SAID = { add: "Added: ", remove: "Removed: ", context: "" };

function Row({ line, numbers, wrap }: { line: DiffLine; numbers: (number | undefined)[]; wrap: boolean }) {
  return (
    <div className="diff-row" data-kind={line.kind}>
      {numbers.map((number, at) => (
        <span key={at} className="diff-n" aria-hidden="true">
          {number ?? ""}
        </span>
      ))}
      <span className="diff-sign" aria-hidden="true">
        {SIGN[line.kind]}
      </span>
      <code className={wrap ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "whitespace-pre"}>
        {line.kind !== "context" && <span className="sr-only">{SAID[line.kind]}</span>}
        {line.segments === undefined
          ? line.text
          : line.segments.map((part, at) => (part.changed ? <mark key={at}>{part.text}</mark> : <span key={at}>{part.text}</span>))}
      </code>
    </div>
  );
}

function Hunk({ hunk, view }: { hunk: DiffHunk; view: View }) {
  const [ref, scrolls] = useScrollsX(view === "unified");
  if (view === "split") {
    return (
      <div className="diff-split">
        {splitRows(hunk.lines).map((row, at) => (
          <div key={at} className="grid grid-cols-2">
            {row.left ? <Row line={row.left} numbers={[row.left.oldNumber]} wrap /> : <div className="diff-none" />}
            {row.right ? <Row line={row.right} numbers={[row.right.newNumber]} wrap /> : <div className="diff-none" />}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div ref={ref} className="diff-one overflow-x-auto py-1" tabIndex={scrolls ? 0 : undefined} role={scrolls ? "group" : undefined} aria-label={scrolls ? "Changed lines, scroll sideways" : undefined}>
      <div className="w-max min-w-full">
        {hunk.lines.map((line, at) => (
          <Row key={at} line={line} numbers={[line.oldNumber, line.newNumber]} wrap={false} />
        ))}
      </div>
    </div>
  );
}

const isTest = (path: string): boolean => /\.(test|spec)\./.test(path);

export function DiffViewer({ files }: { files: DiffFile[] }) {
  const [view, setView] = useState<View>("unified");
  const toggle = (value: View, label: string, icon: ReactNode) => (
    <button type="button" aria-pressed={view === value} onClick={() => setView(value)} className="chip">
      {icon}
      {label}
    </button>
  );
  return (
    <div className="diff">
      <div className="diff-views" role="group" aria-label="How to show the change">
        {toggle("unified", "One column", <Rows2 aria-hidden="true" />)}
        {toggle("split", "Side by side", <Columns2 aria-hidden="true" />)}
      </div>
      {[...files].sort((a, b) => Number(isTest(a.path)) - Number(isTest(b.path))).map((file) => {
        const cut = file.path.lastIndexOf("/") + 1;
        return (
          <details key={file.path} className="diff-file" open={!isTest(file.path)}>
            <summary>
              <span className="diff-path" title={file.path}>
                <span className="diff-dir">{file.path.slice(0, cut)}</span>
                <b>{file.path.slice(cut)}</b>
              </span>
              <span className="diff-stat">
                <span aria-hidden="true">
                  <b data-kind="add">+{file.additions}</b> <b data-kind="remove">−{file.deletions}</b>
                </span>
                <span className="sr-only">
                  {file.additions} lines added, {file.deletions} removed
                </span>
              </span>
            </summary>
            {file.hunks.map((hunk) => (
              <div key={hunk.id} className={cn("diff-hunk", view === "split" && "diff-hunk-split")}>
                <p className="diff-at">{hunk.heading || `Line ${hunk.newStart}`}</p>
                <Hunk hunk={hunk} view={view} />
              </div>
            ))}
          </details>
        );
      })}
    </div>
  );
}
