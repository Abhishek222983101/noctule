import type { ReactNode } from "react";
import { CHECKS } from "../../../src/canon.ts";
import {
  byOutcome, clock, count, day, duration, type JobReport, METRIC, NOT_MEASURED, OUTCOME, type PageReport, phrases, plural, reachable, shown, unit,
} from "./data.ts";
import { changeOf, floors, hoursOf, pictureOf, rehearsalChange } from "./night.ts";
import { bulletin } from "../../../src/report/bulletin.ts";
import { Comic, handsOn } from "./Comic.tsx";
import { AgentRoster, type CrewMember } from "./parts/AgentRoster.tsx";
import { DiffViewer } from "./parts/DiffViewer.tsx";
import { Handover } from "./parts/Handover.tsx";
import { ImageCompare } from "./parts/ImageCompare.tsx";
import { JobsTable, type JobRow } from "./parts/JobsTable.tsx";
import { Skyline } from "./parts/Skyline.tsx";
import { TorchMap } from "./parts/TorchMap.tsx";
import { ServerIsland } from "../lib/ServerIsland.tsx";
import "./report.css";

const REPO = "https://github.com/Abhishek222983101/noctule";
const FORK = "https://github.com/Abhishek222983101/actual";
const APPS: Record<string, string> = { actual: "Actual Budget", till: "Corner Till" };
const goalOf = (job: JobReport): string => job.goal.value ?? job.job;
const wordOf = (job: JobReport): string => OUTCOME[job.outcome.value ?? ""] ?? NOT_MEASURED;
const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

function Part({ id, title, intro, children, wide }: { id: string; title: string; intro?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <section aria-labelledby={id} className={wide ? "part part-wide" : "part"}>
      <div className="part-head">
        <h2 id={id}>{title}</h2>
        {intro !== undefined && <p>{intro}</p>}
      </div>
      <div className="part-body">{children}</div>
    </section>
  );
}

/** The house front: one window per job. Light means a keyboard gets there. */
function Facade({ jobs }: { jobs: JobReport[] }) {
  const lit = jobs.filter(reachable).length;
  return (
    <nav className="house" aria-label="Every job of the night">
      <ul style={{ "--across": Math.min(5, Math.max(2, Math.ceil(Math.sqrt(jobs.length)))) } as React.CSSProperties}>
        {jobs.map((job) => (
          <li key={job.job}>
            <a href={hasPart(job) ? `#${job.job}` : "#jobs"} data-lit={reachable(job)} title={`${goalOf(job)}: ${wordOf(job)}`}>
              <span className="unseen">
                {goalOf(job)}: {wordOf(job)}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p>
        <b>
          {lit} of {jobs.length}
        </b>{" "}
        jobs can be finished without a mouse this morning. Those windows are lit.
      </p>
    </nav>
  );
}

/** The whole night in one breath, and the one thing to do next. */
function Top({ report }: { report: PageReport }) {
  const opened = byOutcome(report, "opened_up").length;
  const refused = byOutcome(report, "refused").length;
  const unclear = byOutcome(report, "unclear").length;
  const you = byOutcome(report, "needs_a_person").length;
  const answerable = byOutcome(report, "needs_a_person").some((job) => Boolean(job.pullRequest?.url.value));
  const { start, end, cutOff } = report.times;
  return (
    <div className="hero">
      <div>
        <h1>
          <span>
            {count(opened)} {plural(opened, "job", "jobs")} opened up.{" "}
          </span>
          <span className="rest">
            {refused > 0 && `${count(refused)} refused. `}
            {unclear > 0 && `${count(unclear)} unclear. `}
            {you === 0 ? "Nothing needs you." : `${count(you)} ${plural(you, "needs", "need")} you.`}
          </span>
        </h1>
        <p className="when">
          {clock(start.value)} to {clock(end.value)}.{" "}
          {(cutOff.value ?? 0) > 0 ? "It was cut off, and carried on." : "It ran through without a cut."}
        </p>
        <a className="go" href={you > 0 ? "#needs" : opened > 0 ? "#opened" : "#jobs"}>
          {you > 0 ? `${answerable ? "Answer" : "Read"} the ${plural(you, "question", "questions")}` : opened > 0 ? "See what opened up" : "See what was tried"}
        </a>
      </div>
      <Facade jobs={report.jobs} />
    </div>
  );
}

/** The report read out, for whoever is still making coffee. The same words stand beside it. */
function TheHandover({ report }: { report: PageReport }) {
  const lines = bulletin(report);
  const hands = handsOn(report);
  return (
    <section className="handover" aria-labelledby="handover-h">
      {report.voice === undefined ? (
        <div className="note">
          <h2 id="handover-h">The handover</h2>
          <ol>
            {lines.map((line) => (
              <li key={line.says}>{line.says}</li>
            ))}
          </ol>
        </div>
      ) : (
        <ServerIsland of={Handover} name="Handover" props={{ voice: report.voice, lines }} className="reading-box" />
      )}
      {hands.length > 0 && (
        <div className="note note-ours">
          <h2>What we did to it</h2>
          <p>The crew can’t know this part, so a person wrote it.</p>
          <dl>
            {hands.map((one) => (
              <div key={one.at}>
                <dt>{one.at}</dt>
                <dd>{one.says}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}

function NeedsYou({ jobs }: { jobs: JobReport[] }) {
  if (jobs.length === 0) return null;
  return (
    <Part id="needs" title="Needs you">
      <ul className="needs">
        {jobs.map((job) => (
          <li key={job.job} id={job.job}>
            <h3>{goalOf(job)}</h3>
            <p>{capital(job.question.value ?? job.reason.value ?? "The night left no question. That is its fault, not yours.")}</p>
            {job.pullRequest?.url.value && (
              <a className="go go-quiet" href={job.pullRequest.url.value}>
                Answer in pull request #{shown(job.pullRequest.number)}
              </a>
            )}
          </li>
        ))}
      </ul>
    </Part>
  );
}

/** Which results have a place of their own further down, so that a link can go there. */
const hasPart = (job: JobReport): boolean => job.outcome.value !== null && job.outcome.value !== "fine_already";

const rowOf = (job: JobReport): JobRow => ({
  id: job.job,
  goal: goalOf(job),
  outcome: job.outcome.value ?? "",
  word: capital(wordOf(job)),
  tries: job.tries.value === null ? (job.outcome.value === "fine_already" ? "none needed" : NOT_MEASURED) : String(job.tries.value),
  pull:
    job.pullRequest === null
      ? null
      : { number: job.pullRequest.number.value, url: job.pullRequest.url.value, merged: job.pullRequest.merged.value === true },
  link: hasPart(job),
});

function Said({ words, control, title }: { words: string[]; control?: string | null; title: string }) {
  return (
    <div>
      <h4>{title}</h4>
      {words.length === 0 ? (
        <p>{NOT_MEASURED}</p>
      ) : (
        <ol>
          {words.map((one, at) => (
            <li key={`${at}-${one}`} data-control={control !== undefined && one === control}>
              {one}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Pictures({ job, night }: { job: JobReport; night: string }) {
  const [was] = job.pictures.before;
  const [is] = job.pictures.after;
  const before = pictureOf(night, job.job, "before") ?? (was && `/nights/${night}/${was}`);
  const after = pictureOf(night, job.job, "after") ?? (is && `/nights/${night}/${is}`);
  if (!before || !after) return null;
  return (
    <figure>
      <ServerIsland of={ImageCompare} name="ImageCompare" props={{ before, after, goal: goalOf(job) }} />
      <figcaption>Before and after. The screen is meant to look the same: the difference is who can use it.</figcaption>
    </figure>
  );
}

function Checks({ job }: { job: JobReport }) {
  return (
    <table className="checks">
      <caption>Seven checks</caption>
      <tbody>
        {CHECKS.map((check) => {
          const fact = job.checks[check.id];
          const state = fact.state.value ?? NOT_MEASURED;
          return (
            <tr key={check.id}>
              <td data-state={state}>{state}</td>
              <th scope="row">
                {check.question}
                {fact.sentence.value !== null && <span>{fact.sentence.value}</span>}
              </th>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Sonar({ job }: { job: JobReport }) {
  if (job.sonar === null || job.sonar.status.value === null) return <p>SonarQube: {NOT_MEASURED}.</p>;
  return (
    <div className="sonar">
      <h4>SonarQube</h4>
      <p>
        Answered <b>{job.sonar.status.value}</b> for commit <code>{shown(job.sonar.commit).slice(0, 10)}</code>, with its gate
        unchanged.
      </p>
      <dl>
        {(job.sonar.conditions.value ?? []).map((row) => (
          <div key={row.metric}>
            <dt>{METRIC[row.metric] ?? row.metric}</dt>
            <dd>
              {row.actual === "" ? NOT_MEASURED : row.actual + unit(row.metric)}
              {row.limit !== "" && <span>, limit {`${row.limit}${unit(row.metric)}`}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function OpenedJob({ job, night, first }: { job: JobReport; night: string; first: boolean }) {
  const back = job.sendBacks.length;
  const change = changeOf(night, job.job);
  return (
    <details id={job.job} className="job" open={first}>
      <summary>
        <h3>{goalOf(job)}</h3>
        <span>
          {back === 0 ? "first try" : `sent back ${back === 1 ? "once" : `${back} times`}`}
          {job.pullRequest?.merged.value === true && ", merged"}
        </span>
      </summary>
      <div className="job-body">
        <div className="heard">
          <Said title="Heard before" words={phrases(job.heard.before.value)} />
          <Said title="Heard now" words={phrases(job.heard.after.value)} control={job.heard.control.value} />
        </div>
        <Pictures job={job} night={night} />
        {back > 0 && (
          <div className="stack">
            <h4>Why it was sent back</h4>
            <ol className="sent">
              {job.sendBacks.map((one, at) => (
                <li key={`${at}-${one.reason.value}`}>{shown(one.reason)}</li>
              ))}
            </ol>
          </div>
        )}
        <div className="proof">
          <Checks job={job} />
          <div className="stack">
            <Sonar job={job} />
            {job.pullRequest?.url.value && (
              <a href={job.pullRequest.url.value}>Read the change in pull request #{shown(job.pullRequest.number)}</a>
            )}
          </div>
        </div>
        {change.length > 0 && (
          <div className="stack">
            <h4>What Tirion changed</h4>
            <ServerIsland of={DiffViewer} name="DiffViewer" props={{ files: change }} />
          </div>
        )}
      </div>
    </details>
  );
}

function Plain({ id, title, intro, jobs, line }: { id: string; title: string; intro: ReactNode; jobs: JobReport[]; line: (job: JobReport) => string }) {
  if (jobs.length === 0) return null;
  return (
    <Part id={id} title={title} intro={intro}>
      <ul className="plain">
        {jobs.map((job) => (
          <li key={job.job} id={job.job}>
            <h3>{goalOf(job)}</h3>
            <p>{capital(line(job))}</p>
          </li>
        ))}
      </ul>
    </Part>
  );
}

function TheMap() {
  const count = (kinds: string): number => floors.reduce((sum, floor) => sum + [...floor.windows].filter((one) => kinds.includes(one)).length, 0);
  const [all, reached, opened, unsure] = [count("lod"), count("lo"), count("o"), count("u")];
  return (
    <Part
      id="map"
      title="What a keyboard reaches"
      wide
      intro={
        <>
          One window per control on {floors.length} real screens, measured on {day(floors[0]?.at ?? null)}. A mouse can press all{" "}
          <b>{all}</b>. A keyboard gets to <b>{reached}</b>.
        </>
      }
    >
      <ServerIsland of={TorchMap} name="TorchMap" props={{ floors: floors.map(({ name, windows }) => ({ name, windows })) }} />
      <ul className="legend">
        <li data-kind="l">a keyboard gets there</li>
        {opened > 0 && <li data-kind="o">opened up tonight: {opened}</li>}
        <li data-kind="d">only a mouse does: {all - reached}</li>
        {unsure > 0 && <li data-kind="u">we couldn’t say, so not counted: {unsure}</li>}
      </ul>
    </Part>
  );
}

function Causes({ report }: { report: PageReport }) {
  const rows = [...report.causes].sort((a, b) => b.controls.length - a.controls.length);
  if (rows.length === 0) return null;
  return (
    <Part id="doors" title="One fix, many doors" intro="Dead ends share causes. Repair the shared part, and every place that uses it opens.">
      <ul className="causes">
        {rows.map((row) => (
          <li key={row.cause}>
            <code title={row.cause}>{row.cause.split("/").slice(-2).join("/")}</code>
            <span className="bays" aria-hidden="true">
              {row.controls.map((control) => (
                <i key={control} />
              ))}
            </span>
            <span>
              {row.controls.length} {plural(row.controls.length, "control", "controls")}, {row.jobs.length}{" "}
              {plural(row.jobs.length, "job", "jobs")}
            </span>
          </li>
        ))}
      </ul>
    </Part>
  );
}

/** Who had a hand in which job. Counted from what each one leaves behind in the report. */
function crewOf(report: PageReport): CrewMember[] {
  const { jobs } = report;
  const stuck = new Set(stuckIn(report));
  const traced = new Set(report.causes.flatMap((cause) => cause.jobs));
  const checked = (job: JobReport): boolean => CHECKS.some((check) => job.checks[check.id].state.value !== null);
  const member = (id: string, name: string, tool: string, did: string, has: (job: JobReport) => boolean): CrewMember => ({
    id, name, tool, did, jobs: jobs.filter(has).map(goalOf), of: jobs.length,
  });
  const pictured = (job: JobReport): boolean => job.pictures.before.length > 0 || pictureOf(report.night, job.job, "before") !== undefined;
  return [
    member("eye", "Eye", "Playwright", "Did the job once with a mouse and took the picture.", pictured),
    member("ear", "Ear", "Omega agent, Orca", "Got stuck in it with a real screen reader.", (job) => stuck.has(job.job)),
    member("scout", "Scout", "Omega agent", "Traced it to the component that causes it.", (job) => traced.has(job.job)),
    member("hands", "Hands", "Tirion", "Wrote a repair.", (job) => (job.tries.value ?? 0) > 0),
    member("referee", "Referee", "Our code", "Put a repair through the checks.", checked),
    member("gate", "Gate", "SonarQube", "Answered yes or no to the exact commit.", (job) => job.sonar !== null && job.sonar.status.value !== null),
    member("desk", "Night Desk", "Omega workflow", "Opened a pull request.", (job) => job.pullRequest !== null),
  ].filter((one) => one.id !== "eye" || one.jobs.length > 0); // No picture in the folder says nothing about the Eye.
}

function WhoFound({ report }: { report: PageReport }) {
  const name = (id: string): string => report.jobs.find((job) => job.job === id)?.goal.value ?? id;
  const columns = [
    { title: "The Ear", what: "Stuck in the page. The code may be fine by every rule.", ids: stuckIn(report) },
    { title: "SonarQube", what: "On its own list of issues, and cleaned up tonight.", ids: report.whoSaw.sonar },
  ];
  return (
    <div className="found">
      {columns.map((column) => (
        <div key={column.title}>
          <h3>
            {column.title} found <b>{column.ids.length}</b>
          </h3>
          <p>{column.what}</p>
          {column.ids.length > 0 && (
            <ul>
              {column.ids.map((id) => (
                <li key={id}>{name(id)}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

/** Three kinds of time, drawn to scale. Waiting is never sold as work. */
function TheNight({ report }: { report: PageReport }) {
  const { working, waiting, cutOff } = report.times;
  const parts = [
    { name: "Working", ms: working.value, kind: "work" },
    { name: "Waiting for SonarQube and models", ms: waiting.value, kind: "wait" },
    { name: "Cut off", ms: cutOff.value, kind: "cut" },
  ];
  const hours = hoursOf(report.night);
  const times = Array.from({ length: hours?.columns ?? 0 }, (_, at) =>
    clock(new Date(Date.parse(hours?.start ?? "") + at * (hours?.step ?? 0) * 60_000).toISOString()),
  );
  return (
    <Part id="night" title="The night itself" intro="Waiting is counted on its own. It is not work.">
      <div className="bar" aria-hidden="true">
        {parts.map((part) => (
          <span key={part.kind} data-kind={part.kind} style={{ flexGrow: part.ms ?? 0 }} />
        ))}
      </div>
      <dl className="facts">
        {parts.map((part) => (
          <div key={part.kind} data-kind={part.kind}>
            <dt>{part.name}</dt>
            <dd>{duration(part.ms)}</dd>
          </div>
        ))}
        <div>
          <dt>Cost of the models</dt>
          <dd>{report.cost.value === null ? NOT_MEASURED : `$${report.cost.value.toFixed(2)}`}</dd>
        </div>
        <div>
          <dt>Requests to models</dt>
          <dd>{shown(report.requests)}</dd>
        </div>
      </dl>
      {hours !== null && hours.rows.length > 0 && (
        <div className="stack">
          <h3>Who wrote into the log, and when</h3>
          <ServerIsland of={Skyline} name="Skyline" props={{ rows: hours.rows, times, step: hours.step }} />
          <details className="numbers">
            <summary>The same as numbers</summary>
            <div className="numbers-table" tabIndex={0} role="group" aria-label="Log lines, scroll sideways">
              <table>
                <thead>
                  <tr>
                    <th scope="col">From</th>
                    {times.map((time) => (
                      <th key={time} scope="col">
                        {time}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {hours.rows.map((row) => (
                    <tr key={row.who}>
                      <th scope="row">{row.who}</th>
                      {row.counts.map((one, at) => (
                        <td key={times[at]}>{one}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}
    </Part>
  );
}

/** What the Ear is sure of. An unclear job is nobody's find: there the listener itself may have failed. */
const stuckIn = (report: PageReport): string[] => {
  const unclear = new Set(byOutcome(report, "unclear").map((job) => job.job));
  return report.whoSaw.ear.filter((id) => !unclear.has(id));
};

export function Report({ report }: { report: PageReport }) {
  const app = report.appName ?? APPS[report.app] ?? report.app;
  const opened = byOutcome(report, "opened_up");
  const ownChange = opened.some((job) => changeOf(report.night, job.job).length > 0);
  return (
    <div className="day report">
      <a className="skip" href="#main">
        Skip to the report
      </a>
      <header className="top">
        <a className="mark" href="/">
          Noctule
        </a>
        <p>
          {day(report.times.start.value)}, {app}
        </p>
        <nav aria-label="Site">
          <a href="/">How it works</a>
          <a href={REPO}>Code and proof</a>
        </nav>
      </header>
      <main id="main">
        {report.trial === true && (
          <p className="trial">
            <b>Trial data.</b> Made by the tool's own test night, to build this page. The real night replaces it.
          </p>
        )}
        <Top report={report} />
        <Comic report={report} />
        <TheHandover report={report} />
        <NeedsYou jobs={byOutcome(report, "needs_a_person")} />
        <Part id="jobs" title="Every job" wide>
          <ServerIsland of={JobsTable} name="JobsTable" props={{ jobs: report.jobs.map(rowOf) }} />
        </Part>
        <Part
          id="opened"
          title="Opened up"
          wide={opened.length > 0}
          intro={opened.length === 0 ? "No job opened up this night. What was tried is below." : "Each one was dead for a keyboard yesterday. Open it for the proof."}
        >
          {opened.map((job, at) => (
            <OpenedJob key={job.job} job={job} night={report.night} first={at === 0} />
          ))}
        </Part>
        <Plain
          id="refused"
          title="Refused"
          intro="Tried, and not good enough. Nothing of this was merged."
          jobs={byOutcome(report, "refused")}
          line={(job) => shown(job.saidNo)}
        />
        <Plain id="unclear" title="Unclear" intro={
            <>
              We can't say, so we don't. <a href={`${REPO}/blob/main/docs/05-judges/LIMITS.md`}>What went wrong</a>
            </>
          }
          jobs={byOutcome(report, "unclear")}
          line={(job) => shown(job.reason).replaceAll("_", " ")}
        />
        <Plain
          id="cleaned"
          title="Cleaned"
          intro="Issues SonarQube had open in files our routes run through."
          jobs={byOutcome(report, "cleaned")}
          line={(job) => (job.pullRequest?.number.value ? `Gone since pull request #${job.pullRequest.number.value}.` : NOT_MEASURED)}
        />
        <Plain
          id="fine"
          title="Fine already"
          intro="We try jobs that work, too. An alarm that always rings tells you nothing."
          jobs={byOutcome(report, "fine_already")}
          line={() => "Finished by keyboard on the untouched app."}
        />
        <TheMap />
        <Causes report={report} />
        {!ownChange && (
          <Part
            id="first-repair"
            title="Tirion’s first repair"
            wide
            intro={
              <>
                Folding a budget group, on the real app. This one is from the rehearsal, before the night.{" "}
                <a href={`${FORK}/pull/2`}>SonarQube’s answer and the merge</a>
              </>
            }
          >
            <ServerIsland of={DiffViewer} name="DiffViewer" props={{ files: rehearsalChange }} />
          </Part>
        )}
        <Part id="who" title="Who did what" wide intro="SonarQube reads the code. The Ear uses the page. Neither sees everything.">
          <ServerIsland of={AgentRoster} name="AgentRoster" props={{ crew: crewOf(report) }} />
          <WhoFound report={report} />
        </Part>
        <TheNight report={report} />
        <Part id="not" title="Not checked">
          <ul className="notes">
            {report.notChecked.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </Part>
        <Part id="recount" title="Recount it" intro="Every number above can be worked out again from the night's log. If one was changed, this says which.">
          <div className="command">
            <code data-copy-text>noctule verify runs/{report.night}</code>
            <button type="button" data-copy hidden>
              Copy
            </button>
          </div>
          <p className="hash">
            Last line of the log: <code>{shown(report.lastHash)}</code>
          </p>
        </Part>
      </main>
      <footer>
        <p>Noctule looks for jobs nobody can finish without a mouse.</p>
        <nav aria-label="More">
          <a href="/">How it works</a>
          <a href={REPO}>Code and proof</a>
          <a href={`${REPO}/blob/main/docs/03-design/COMPONENTS.md`}>Borrowed parts</a>
        </nav>
      </footer>
    </div>
  );
}
