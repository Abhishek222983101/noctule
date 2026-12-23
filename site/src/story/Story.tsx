import type { ReactNode } from "react";
import { CHECKS } from "../../../src/canon.ts";
import type { PageReport } from "../report/data.ts";
import { byOutcome, count, NOT_MEASURED, OUTCOME, plural, reachable, shown } from "../report/data.ts";
import { Counted, Facade } from "./Facade.tsx";
import { FORK, type Heard, REPO, type Story as Facts } from "./facts.ts";
import { Portrait } from "./Portrait.tsx";
import "./story.css";

type Row = { name: string; amount: string; balance: string };
// Four rows of the budget screen, in its order, with the amounts the screen reader read out.
const ROWS: Row[] = [
  { name: "General", amount: "500.00", balance: "1,024.18" },
  { name: "Gift", amount: "75.00", balance: "-249.05" },
  { name: "Medical", amount: "100.00", balance: "-194.25" },
  { name: "Savings", amount: "1,201.17", balance: "4,791.28" },
];

function Hour({ at, id, title, children, wide }: { at: string; id: string; title: string; children: ReactNode; wide?: boolean }) {
  return (
    <section id={id} data-hour={at} className={wide ? "wide" : undefined} aria-labelledby={`${id}-h`}>
      <p className="hour">
        <time>{at}</time>
      </p>
      <h2 id={`${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}

/** What the screen reader said, key by key. The words are Orca's. */
function Recording({ id, title, lines, note }: { id: string; title: string; lines: Heard[]; note: string }) {
  return (
    <figure className="recording" data-recording={id}>
      <figcaption>
        <h3>{title}</h3>
      </figcaption>
      <ol>
        {lines.map((line, at) => (
          <li key={`${at}-${line.key}`} data-ms={line.ms} data-found={/Edit budgeted amount for Gift/.test(line.said)}>
            <kbd>{line.key === "100" ? "1 0 0" : line.key}</kbd>
            <span>{line.said === "" ? "(nothing)" : line.said}</span>
          </li>
        ))}
      </ol>
      <p className="note">{note}</p>
    </figure>
  );
}

// The night as a list of places to go. The same hours stand over the sections.
const HOURS: [string, string, string][] = [
  ["23:00", "top", "Lights off"],
  ["23:30", "try", "You try"],
  ["00:00", "listen", "Listen"],
  ["01:00", "crew", "The crew"],
  ["02:00", "checks", "Seven checks"],
  ["02:40", "refused", "Refused"],
  ["03:00", "plug", "Pull the plug"],
  ["04:30", "both", "Both sides"],
  ["06:00", "lights", "Lights on"],
  ["07:00", "morning", "Morning"],
];

const CREW: { name: string; lacks: string; does: string; by: string }[] = [
  { name: "Eye", lacks: "Has only a mouse", does: "Does the job once, so we know it can be done.", by: "Playwright" },
  { name: "Ear", lacks: "Can't see", does: "Tries the same job with keys and a real screen reader, and says where it got stuck.", by: "Omega agent, Orca" },
  { name: "Scout", lacks: "Can't change anything", does: "Finds the one component behind the dead end, and what else it breaks.", by: "Omega agent" },
  { name: "Hands", lacks: "Can't say “done”", does: "Writes the fix. A hook walks the page before it may stop.", by: "Tirion" },
  { name: "Referee", lacks: "Knows no excuses", does: "Runs the checks on a fresh page. It is plain code, not a model.", by: "Our code" },
  { name: "Gate", lacks: "Can't be talked round", does: "Says yes or no to the exact commit, with its rules unchanged.", by: "SonarQube" },
  { name: "Night Desk", lacks: "Can't write code", does: "Opens the pull request, merges what passed, writes the report.", by: "Omega workflow" },
];

export function Story({ story, report }: { story: Facts; report: PageReport }) {
  const { gift, kills, score, stop, log } = story;
  const refused = stop.find((one) => one.result === "refused");
  const works = stop.find((one) => one.result === "works");
  // What opened up comes first; both kinds of news stay on the sheet.
  const news = byOutcome(report, "opened_up");
  const opened = news.length;
  const rest = report.jobs.filter((job) => !news.includes(job));
  const onTheSheet = [...news.slice(0, Math.max(4, 7 - rest.length)), ...rest].slice(0, 7);
  return (
    <>
      <a className="skip" href="#morning">
        Skip to the report
      </a>
      <header className="bar">
        <a className="mark" href="#top">
          Noctule
        </a>
        <p className="now">
          <span className="unseen">The night so far: </span>
          <time data-clock>23:00</time>
        </p>
        <nav aria-label="Page">
          <a href="#try">Try it</a>
          <a href="/morning/">Report</a>
          <a href={REPO}>Code</a>
        </nav>
        <button type="button" className="sound" data-sound aria-pressed="false" hidden>
          Sound <span data-sound-word>off</span>
        </button>
      </header>
      <nav className="rail" aria-label="Hours of the night">
        <ol>
          {HOURS.map(([at, id, name]) => (
            <li key={id}>
              <a href={`#${id}`} data-rail={at}>
                <time>{at}</time> <span>{name}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="stage" aria-hidden="true" data-stage data-floors={story.building.map((floor) => floor.windows).join("|")}>
        <Facade floors={story.building} />
      </div>
      <main id="top">
        <section className="hero" data-hour="23:00" aria-labelledby="title">
          <h1 id="title">Turn the lights off and see what is left of your app.</h1>
          <p className="lead">
            Noctule is a night crew of AI agents. It finds the jobs nobody can finish without a mouse, <b>Tirion</b> fixes
            the code, <b>SonarQube</b> says yes or no, and <b>Omega</b> keeps it all running until morning.
          </p>
          <p className="acts">
            <button type="button" className="lamp" data-lamp aria-pressed="true" hidden>
              Turn the lamp off
            </button>
            <a className="go" href="#try">
              Try it with your keyboard
            </a>
          </p>
          <Counted floors={story.building} />
          <p className="key">
            <span className="chip l" aria-hidden="true" /> a keyboard gets there{" "}
            <span className="chip d" aria-hidden="true" /> only a mouse does
          </p>
        </section>

        <Hour at="23:30" id="try" title="You try. Set Gift to 100. No mouse." wide>
          <p>
            Four rows of a real budget screen. In the app as it is today, the amount opens when you click it. Put your hand
            on the Tab key and try to get there.
          </p>
          <div className="try" data-try="untouched">
            <div className="swap" role="group" aria-label="Which version" hidden data-swap>
              <button type="button" data-version="untouched" aria-pressed="true">
                As it is today
              </button>
              <button type="button" data-version="repaired" aria-pressed="false">
                Repaired
              </button>
            </div>
            <table>
              <caption className="unseen">A small copy of the budget table</caption>
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">Budgeted</th>
                  <th scope="col">Balance</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row) => (
                  <tr key={row.name} data-row={row.name}>
                    <th scope="row">{row.name}</th>
                    <td data-amount={row.amount}>{row.amount}</td>
                    <td>{row.balance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="said" data-said role="status">
              Real screen reader, untouched app: {gift.untouched.keys} presses of Tab. “Gift, 75.00, edit” was never said.
            </p>
            <p className="acts">
              <button type="button" data-why hidden>
                Show me why not
              </button>
            </p>
          </div>
        </Hour>

        <Hour at="00:00" id="listen" title="This is what the dark sounds like." wide>
          <p>
            We ran the job with Orca, the screen reader on Linux. First on the app as it is, then after the repair. These
            are its own words, one line per key.
          </p>
          <div className="pair">
            <Recording
              id="untouched"
              title="As it is today"
              lines={gift.untouched.around}
              note={`One stop says only “button”. The amount itself is never offered, all the way round the page: ${gift.untouched.keys} presses.`}
            />
            <Recording
              id="repaired"
              title="Repaired"
              lines={gift.repaired.around}
              note={`The amount has a name now. Enter, 100, Enter, and it is still there after a reload: ${gift.repaired.keys} keys in all.`}
            />
          </div>
        </Hour>

        <Hour at="01:00" id="crew" title="Seven on shift. Each is missing something." wide>
          <p>
            An agent that can see the page will tell you the page is fine. So nobody here can do everything, and nobody
            marks their own work.
          </p>
          <ul className="crew">
            {CREW.map((one) => (
              <li key={one.name} data-member={one.name.toLowerCase().replace(" ", "-")}>
                <Portrait of={one.name} />
                <h3>{one.name}</h3>
                <p className="lacks">{one.lacks}</p>
                <p>{one.does}</p>
                <p className="by">{one.by}</p>
              </li>
            ))}
          </ul>
        </Hour>

        <Hour at="02:00" id="checks" title="“Done” is not a word you can say. It is seven answers.">
          <p>
            Tirion may not stop until a hook has walked the page. On the small demo till it was told to stop early, on
            purpose. The hook answered:
          </p>
          {refused && works && (
            <ol className="hook">
              <li data-state="refused">
                <b>Refused.</b> {refused.sentence.split(" Last heard:")[0]}
              </li>
              <li data-state="passed">
                <b>Let go, two minutes later.</b> {works.sentence}
              </li>
            </ol>
          )}
          <p>Then the Referee asks seven questions about the commit. One “no” sends it back. An error is never a yes.</p>
          <ol className="seven">
            {CHECKS.map((check) => (
              <li key={check.id}>{check.question}</li>
            ))}
          </ol>
        </Hour>

        <Hour at="02:40" id="refused" title="The fix worked. SonarQube said no anyway.">
          <p>
            Our first repair of the budget table did the job by keyboard. SonarQube looked at the code and refused it, by
            its own unchanged rules:
          </p>
          <div className="gate">
            <p data-state="refused">
              <b className="stamp">Refused</b>
              <span className="big">17.1%</span> of the new lines were copies. The limit is 3%.
            </p>
            <p data-state="passed">
              <b className="stamp">Passed</b>
              <span className="big">1.2%</span> after the two copies became one shared part, with tests.
            </p>
          </div>
          <p>
            <a href={`${FORK}/pull/1`}>Read both tries in the pull request</a>. That trial was before the night, by hand,
            to learn what the crew would meet.
          </p>
          <p>
            It works the other way too. Noctule gives SonarQube the dead ends it heard, and the same gate then{" "}
            <a href={`${REPO}/pull/${story.deadEndGate.pullRequest}`}>refuses a new control that no key can reach</a>.
          </p>
        </Hour>

        <Hour at="03:00" id="plug" title="Go on. Pull the plug.">
          <p>
            Something always goes wrong at three in the morning. Hold the switch to kill the whole crew in the middle of a
            repair.
          </p>
          <div className="fuse" data-fuse>
            <button type="button" className="hold" data-hold hidden>
              <span>Hold to cut the power</span>
            </button>
            <button type="button" className="plain" data-cut hidden>
              Cut the power
            </button>
            <ol className="log" data-log>
              {log.before.map((line) => (
                <li key={line}>{line}</li>
              ))}
              <li className="cut" data-cutline>
                Killed with SIGKILL, inside the fix.
              </li>
              {log.after.map((line) => (
                <li key={line} className="after">
                  {line}
                </li>
              ))}
            </ol>
          </div>
          <p>
            That is the real log of a real cut. After it, {log.resumed} Every step is an <b>Omega</b> checkpoint, and each
            one looks at the world first: is the change already there? Is the pull request already open?
          </p>
          <p>
            We did it {kills.cuts} times in {kills.nights} nights on the demo till. {kills.good} of {kills.nights} ended
            well. Things done twice: {kills.twice}.
          </p>
        </Hour>

        <Hour at="04:30" id="both" title="One reads the code. One listens to the page.">
          <p>Neither is enough on its own.</p>
          <div className="pair">
            <div>
              <h3>Only SonarQube saw</h3>
              <ul className="plain-list">
                <li>That a repair which works was copied from one file into another</li>
                <li>That our own build could have run a stranger’s code</li>
                <li>New lines that no test has ever run</li>
              </ul>
            </div>
            <div>
              <h3>Only the crew heard</h3>
              <ul className="plain-list">
                <li>A price that no key ever reaches</li>
                <li>A control that calls itself a button and does nothing on Enter</li>
                <li>A name that says “button” and not what it is for</li>
              </ul>
            </div>
          </div>
          <p>
            On a till with {score.planted} planted dead ends, the map found {score.map}, the keyboard walks{" "}
            {score.walks}, together {score.together}, with {score.falseAlarms} false alarms.
          </p>
        </Hour>

        <Hour at="06:00" id="lights" title="Lights on, but only the ones we earned.">
          {report.trial ? (
            <p>
              The real night isn’t over yet. This building stays as dark as we measured it. A window lights here only
              when a repair was merged and a keyboard got there afterwards.
            </p>
          ) : (
            <p>
              {count(opened)} {plural(opened, "job", "jobs")} opened up in one night. Each new light is a control a keyboard
              reaches now and did not reach yesterday. What is still dark is still broken.
            </p>
          )}
        </Hour>
      </main>

      <div className="day">
        <svg className="torn" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true">
          <path className="back" d="M0 34 L46 24 L90 33 L150 18 L214 30 L268 21 L330 35 L402 19 L460 28 L531 14 L590 29 L661 22 L720 34 L790 17 L850 27 L918 20 L980 33 L1046 16 L1108 28 L1162 19 L1200 27 V60 H0Z" />
          <path className="front" d="M0 46 L38 39 L84 48 L139 34 L197 45 L262 37 L318 49 L377 36 L441 46 L502 33 L574 45 L633 38 L702 50 L764 36 L829 44 L896 35 L957 48 L1019 37 L1083 46 L1140 36 L1200 45 V60 H0Z" />
        </svg>
        <div className="table">
          <div className="folded">
            <p className="title">{report.trial ? "A trial night" : "Tonight"}</p>
            <ul>
              {onTheSheet.map((job) => (
                <li key={job.job}>
                  <i data-lit={reachable(job)} />
                  <span>
                    {shown(job.goal)}
                    <small>{OUTCOME[job.outcome.value ?? ""] ?? NOT_MEASURED}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <section id="morning" data-hour="07:00" aria-labelledby="morning-h">
          <p className="hour">
            <time>07:00</time>
          </p>
          <h2 id="morning-h">Morning. The report is on the table.</h2>
          <p>
            What was opened up, what was refused, and the questions that need a person. Every number links back to a line in
            the night’s log, and you can recount them.
          </p>
          {report.trial && <p className="trial">Trial data. The real night isn’t over yet.</p>}
          <p className="acts">
            <a className="go" href="/morning/">
              Read the report
            </a>
          </p>
        </section>

        <section aria-labelledby="wrong-h">
          <h2 id="wrong-h">What we got wrong</h2>
          <ul className="plain-list">
            <li>No disabled person has tested this yet. We removed dead ends for keyboards. We did not prove anyone’s experience.</li>
            <li>Our first count of dark controls was too high. A list was reachable with the arrow keys.</li>
            <li>Our walk pressed keys faster than any person, and called a working job dead. It goes at a person’s pace now.</li>
            <li>The Ear can lose its way. So its word alone never makes a dead end: the walk has to agree.</li>
            <li>The first demo we killed did not recover. Git had died holding its lock.</li>
          </ul>
          <p>
            <a href={`${REPO}/blob/main/docs/05-judges/LIMITS.md`}>The whole list</a>
          </p>
        </section>

        <section aria-labelledby="run-h">
          <h2 id="run-h">Run it tonight</h2>
          <p>No key and no account needed. It breaks a small till, repairs it, and gets killed twice on the way.</p>
          <div className="run">
            <pre tabIndex={0} aria-label="Commands">
              <code data-copy-text>{`git clone ${REPO} && cd noctule\nnpm ci && npx playwright install chromium\nnode src/cli.ts demo --kill`}</code>
            </pre>
            <button type="button" data-copy hidden>
              Copy the commands
            </button>
          </div>
          <div className="questions">
            <details>
              <summary>Why not just run an accessibility checker?</summary>
              <p>
                A checker reads the page and lists rules. It can’t tell you that a job can’t be finished. The crew does the
                job, start to finish, and the value has to be there after a reload.
              </p>
            </details>
            <details>
              <summary>Can the model talk its way past the checks?</summary>
              <p>No. The Referee and SonarQube are not models. An error, a timeout or a missing answer counts as “no”.</p>
            </details>
            <details>
              <summary>Does it touch the real app’s repository?</summary>
              <p>No. It works on our own fork. Nothing goes to the makers of the app without a person reading it first.</p>
            </details>
            <details>
              <summary>What does it need to work on my app?</summary>
              <p>One settings file and a card per job: where it starts, what a mouse does, and what must be true at the end.</p>
            </details>
          </div>
        </section>

        <footer>
          <p className="wordmark" aria-hidden="true">
            Noctule
          </p>
          <p>
            A noctule is a bat. It finds its way by listening. Built for Night Shift with Tirion, Omega and SonarQube.{" "}
            <a href={`${REPO}/blob/main/docs/03-design/COMPONENTS.md`}>Borrowed parts and credit</a>.
          </p>
        </footer>
      </div>
    </>
  );
}
