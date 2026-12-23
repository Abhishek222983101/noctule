import { CHECKS } from "../../../src/canon.ts";
import {
  byOutcome,
  clock,
  count,
  day,
  duration,
  type JobReport,
  METRIC,
  NOT_MEASURED,
  OUTCOME,
  type PageReport,
  phrases,
  plural,
  reachable,
  shown,
  unit,
} from "./data.ts";
import "./report.css";

const APPS: Record<string, string> = { actual: "Actual Budget", till: "Corner Till" };
const goalOf = (job: JobReport): string => job.goal.value ?? job.job;

/** The first line of the page: the whole night in one breath. */
function Headline({ report }: { report: PageReport }) {
  const opened = byOutcome(report, "opened_up").length;
  const refused = byOutcome(report, "refused").length;
  const unclear = byOutcome(report, "unclear").length;
  const you = byOutcome(report, "needs_a_person").length;
  return (
    <h1>
      {count(opened)} {plural(opened, "job", "jobs")} opened up.{" "}
      <span className="rest">
        {refused > 0 && `${count(refused)} refused. `}
        {unclear > 0 && `${count(unclear)} unclear. `}
        {you === 0 ? "Nothing needs you." : `${count(you)} ${plural(you, "needs", "need")} you.`}
      </span>
    </h1>
  );
}

/** One window per job. Light means a keyboard gets there. */
function Facade({ report }: { report: PageReport }) {
  return (
    <nav className="facade" aria-label="Every job of the night">
      <p className="legend">
        A lit window is a job you can finish without a mouse this morning.
      </p>
      <ul>
        {report.jobs.map((job) => (
          <li key={job.job}>
            <a href={`#${job.job}`} data-lit={reachable(job)}>
              <span className="pane" aria-hidden="true" />
              <span className="goal">{goalOf(job)}</span>
              <span className="word">{OUTCOME[job.outcome.value ?? ""] ?? NOT_MEASURED}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function NeedsYou({ jobs }: { jobs: JobReport[] }) {
  if (jobs.length === 0) return null;
  return (
    <section className="needs" aria-labelledby="needs">
      <h2 id="needs">Needs you</h2>
      {jobs.map((job) => (
        <article key={job.job} id={job.job}>
          <h3>{goalOf(job)}</h3>
          <p>{job.question.value ?? job.reason.value ?? "The night left no question. That is its fault, not yours."}</p>
          {job.pullRequest?.url.value && (
            <p>
              <a href={job.pullRequest.url.value}>Answer in pull request #{shown(job.pullRequest.number)}</a>
            </p>
          )}
        </article>
      ))}
    </section>
  );
}

function Heard({ job }: { job: JobReport }) {
  const before = phrases(job.heard.before.value);
  const after = phrases(job.heard.after.value);
  return (
    <div className="heard">
      <figure className="dark">
        <figcaption>What was heard before</figcaption>
        {before.length === 0 ? (
          <p>{NOT_MEASURED}</p>
        ) : (
          <ol>
            {before.map((one, at) => (
              <li key={`${at}-${one}`}>{one}</li>
            ))}
          </ol>
        )}
      </figure>
      <figure className="lit">
        <figcaption>What is heard now</figcaption>
        {after.length === 0 ? (
          <p>{NOT_MEASURED}</p>
        ) : (
          <ol>
            {after.map((one, at) => (
              <li key={`${at}-${one}`} data-control={one === job.heard.control.value}>
                {one}
              </li>
            ))}
          </ol>
        )}
      </figure>
    </div>
  );
}

function Pictures({ job, night }: { job: JobReport; night: string }) {
  const [before] = job.pictures.before;
  const [after] = job.pictures.after;
  if (before === undefined || after === undefined) return null;
  const at = (path: string): string => `/nights/${night}/${path}`;
  return (
    <figure className="compare" data-compare>
      <div className="frames">
        <img src={at(before)} alt={`Before: ${goalOf(job)}`} loading="lazy" width={1440} height={900} />
        <img src={at(after)} alt={`After: ${goalOf(job)}`} loading="lazy" width={1440} height={900} />
      </div>
      <figcaption>
        Before and after. The screen is meant to look the same: the difference is who can use it.
      </figcaption>
    </figure>
  );
}

function Checks({ job }: { job: JobReport }) {
  return (
    <table className="checks">
      <caption>Seven checks, and what each one said</caption>
      <tbody>
        {CHECKS.map((check) => {
          const fact = job.checks[check.id];
          const state = fact.state.value ?? NOT_MEASURED;
          return (
            <tr key={check.id}>
              <th scope="row">{check.question}</th>
              <td className="state" data-state={state}>
                {state}
              </td>
              <td>{fact.sentence.value ?? ""}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Sonar({ job }: { job: JobReport }) {
  const rows = job.sonar?.conditions.value ?? [];
  if (job.sonar === null || job.sonar.status.value === null) return <p>SonarQube: {NOT_MEASURED}.</p>;
  return (
    <div className="sonar">
      <p>
        SonarQube answered <strong>{job.sonar.status.value}</strong> for commit{" "}
        <code>{shown(job.sonar.commit).slice(0, 10)}</code>, with its gate unchanged.
      </p>
      <ul>
        {rows.map((row) => (
          <li key={row.metric}>
            {METRIC[row.metric] ?? row.metric}: <strong>{row.actual === "" ? NOT_MEASURED : row.actual + unit(row.metric)}</strong>
            {row.limit !== "" && `, limit ${row.limit}${unit(row.metric)}`}
          </li>
        ))}
      </ul>
    </div>
  );
}

function OpenedJob({ job, night, first }: { job: JobReport; night: string; first: boolean }) {
  const back = job.sendBacks.length;
  return (
    <details id={job.job} className="job" open={first}>
      <summary>
        <span className="pane" aria-hidden="true" />
        <h3>{goalOf(job)}</h3>
        <span className="meta">
          {back === 0 ? "first try" : `sent back ${back === 1 ? "once" : `${back} times`}`}
          {job.pullRequest?.merged.value === true && ", merged"}
        </span>
      </summary>
      <div className="body">
        <Heard job={job} />
        <Pictures job={job} night={night} />
        {back > 0 && (
          <div className="sent">
            <h4>Why it was sent back</h4>
            <ol>
              {job.sendBacks.map((one, at) => (
                <li key={`${at}-${one.reason.value}`}>{shown(one.reason)}</li>
              ))}
            </ol>
          </div>
        )}
        <Checks job={job} />
        <Sonar job={job} />
        {job.pullRequest?.url.value && (
          <p>
            <a href={job.pullRequest.url.value}>Read the change in pull request #{shown(job.pullRequest.number)}</a>
          </p>
        )}
      </div>
    </details>
  );
}

/** Three kinds of time, drawn to scale. Waiting is never sold as work. */
function TheNight({ report }: { report: PageReport }) {
  const { start, end, working, waiting, cutOff } = report.times;
  const parts = [
    { name: "Working", ms: working.value, kind: "work" },
    { name: "Waiting for SonarQube and models", ms: waiting.value, kind: "wait" },
    { name: "Cut off", ms: cutOff.value, kind: "cut" },
  ];
  return (
    <section aria-labelledby="night">
      <h2 id="night">The night itself</h2>
      <p>
        From {clock(start.value)} to {clock(end.value)}. Nobody touched it.
      </p>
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
    </section>
  );
}

function Causes({ report }: { report: PageReport }) {
  const rows = [...report.causes].sort((a, b) => b.controls.length - a.controls.length);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="doors">
      <h2 id="doors">One fix, many doors</h2>
      <p>Dead ends share causes. Repair the shared part and every place that uses it opens.</p>
      <ul className="causes">
        {rows.map((row) => (
          <li key={row.cause}>
            <code>{row.cause.split("/").slice(-2).join("/")}</code>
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
    </section>
  );
}

function WhoSaw({ report }: { report: PageReport }) {
  const name = (id: string): string => report.jobs.find((job) => job.job === id)?.goal.value ?? id;
  const columns = [
    { title: "Only the Ear", what: "The code is fine by every rule. A person still can't get through.", ids: report.whoSaw.onlyEar },
    { title: "Both", what: "SonarQube marked the code, and the Ear got stuck there.", ids: report.whoSaw.both },
    { title: "Only SonarQube", what: "A rule is broken. The jobs we tried still work.", ids: report.whoSaw.onlySonar },
  ];
  return (
    <section aria-labelledby="who">
      <h2 id="who">Who saw what</h2>
      <p>SonarQube reads the code. The Ear uses the page. Neither sees everything.</p>
      <div className="who">
        {columns.map((column) => (
          <div key={column.title}>
            <h3>
              {column.title} <span className="n">{column.ids.length}</span>
            </h3>
            <p>{column.what}</p>
            <ul>
              {column.ids.map((id) => (
                <li key={id}>{name(id)}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Plain({ id, title, intro, jobs, line }: { id: string; title: string; intro?: string; jobs: JobReport[]; line: (job: JobReport) => string }) {
  if (jobs.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {intro !== undefined && <p>{intro}</p>}
      <ul className="plain">
        {jobs.map((job) => (
          <li key={job.job} id={job.job}>
            <h3>{goalOf(job)}</h3>
            <p>{line(job)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Report({ report }: { report: PageReport }) {
  const app = report.appName ?? APPS[report.app] ?? report.app;
  const opened = byOutcome(report, "opened_up");
  return (
    <>
      <a className="skip" href="#main">
        Skip to the report
      </a>
      <header className="top">
        <a className="mark" href="/">
          Noctule
        </a>
        <p>
          {day(report.times.start.value)}. {app}. {clock(report.times.start.value)} to {clock(report.times.end.value)}.
        </p>
      </header>
      {report.trial === true && (
        <p className="trial">
          <strong>Trial data.</strong> Made by the tool's own test night, to build this page. The real night replaces it.
        </p>
      )}
      <main id="main">
        <Headline report={report} />
        <Facade report={report} />
        <NeedsYou jobs={byOutcome(report, "needs_a_person")} />
        <div id="bulletin" />
        <section aria-labelledby="opened">
          <h2 id="opened">Opened up</h2>
          {opened.length === 0 ? (
            <p>No job opened up this night. What was tried is below.</p>
          ) : (
            opened.map((job, at) => <OpenedJob key={job.job} job={job} night={report.night} first={at === 0} />)
          )}
        </section>
        <Causes report={report} />
        <Plain
          id="refused"
          title="Refused"
          intro="Tried, and not good enough. Nothing of this was merged."
          jobs={byOutcome(report, "refused")}
          line={(job) => shown(job.saidNo)}
        />
        <Plain
          id="unclear"
          title="Unclear"
          intro="We can't say, so we don't."
          jobs={byOutcome(report, "unclear")}
          line={(job) => shown(job.reason)}
        />
        <Plain
          id="cleaned"
          title="Cleaned"
          intro="Issues SonarQube had open in files our routes run through."
          jobs={byOutcome(report, "cleaned")}
          line={(job) => (job.pullRequest?.number.value ? `Gone since pull request #${job.pullRequest.number.value}.` : NOT_MEASURED)}
        />
        <WhoSaw report={report} />
        <Plain
          id="fine"
          title="Fine already"
          intro="We try jobs that work, too. An alarm that always rings tells you nothing."
          jobs={byOutcome(report, "fine_already")}
          line={() => "Finished by keyboard on the untouched app."}
        />
        <TheNight report={report} />
        <section aria-labelledby="not">
          <h2 id="not">Not checked</h2>
          <ul className="notes">
            {report.notChecked.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="recount" className="recount">
          <h2 id="recount">Recount it</h2>
          <p>Every number above can be worked out again from the night's log. If one was changed, this says which.</p>
          <pre>
            <code>noctule verify runs/{report.night}</code>
          </pre>
          <p>
            Last line of the log: <code className="hash">{shown(report.lastHash)}</code>
          </p>
        </section>
      </main>
      <footer>
        <p>
          Noctule looks for jobs nobody can finish without a mouse. <a href="/">How it works</a>.{" "}
          <a href="https://github.com/Abhishek222983101/noctule">Code and proof</a>.
        </p>
      </footer>
    </>
  );
}
