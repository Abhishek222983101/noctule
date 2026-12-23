import type { ReactNode } from "react";
import { CHECKS } from "../../../src/canon.ts";
import { ServerIsland as Island } from "../lib/ServerIsland.tsx";
import { Aperture } from "../parts/Aperture.tsx";
import { Bar } from "../parts/Bar.tsx";
import { Keyboard } from "../parts/Keyboard.tsx";
import { Listen } from "../parts/Listen.tsx";
import { Loop } from "../parts/Loop.tsx";
import { Plug } from "../parts/Plug.tsx";
import { PullCord } from "../parts/PullCord.tsx";
import { Stamp } from "../parts/Stamp.tsx";
import { TabPath } from "../parts/TabPath.tsx";
import { TerminalWindow } from "../parts/TerminalWindow.tsx";
import { WordReveal } from "../parts/WordReveal.tsx";
import type { PageReport } from "../report/data.ts";
import { byOutcome, count, NOT_MEASURED, OUTCOME, plural, reachable, shown } from "../report/data.ts";
import { CrewFan } from "../parts/CrewFan.tsx";
import { Facade } from "./Facade.tsx";
import { countOf, FORK, REPO, type Story as Facts } from "./facts.ts";
import { Foot } from "./Foot.tsx";
import { Mistakes } from "./Mistakes.tsx";
import "./story.css";

type Row = { name: string; amount: string; balance: string };
// Four rows of the budget screen, in its order, with the amounts the screen reader read out.
const ROWS: Row[] = [
  { name: "General", amount: "500.00", balance: "1,024.18" },
  { name: "Gift", amount: "75.00", balance: "-249.05" },
  { name: "Medical", amount: "100.00", balance: "-194.25" },
  { name: "Savings", amount: "1,201.17", balance: "4,791.28" },
];

function Scene({ at, id, title, children, className }: { at: string; id: string; title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} data-hour={at} className={`scene ${className ?? ""}`} aria-labelledby={`${id}-h`}>
      <div className="words">
        <h2 id={`${id}-h`}>{title}</h2>
        {children}
      </div>
    </section>
  );
}

/** A link that draws its own line. After Skiper 40 by Gurvinder Singh. */
export function DrawnLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="drawn" href={href}>
      {children}
      <svg viewBox="0 0 10 10" aria-hidden="true">
        <path d="M1.004 9.166 9.337.833m0 0v8.333m0-8.333H1.004" />
      </svg>
    </a>
  );
}

// The night as a list of places to go.
const HOURS: [string, string, string][] = [
  ["23:00", "top", "Lights off"],
  ["23:30", "try", "You try"],
  ["00:00", "listen", "Listen"],
  ["01:00", "crew", "The crew"],
  ["02:00", "checks", "Seven checks"],
  ["02:40", "refused", "Refused"],
  ["03:00", "plug", "Pull the plug"],
  ["04:30", "both", "The loop"],
  ["06:00", "lights", "Lights on"],
  ["07:00", "morning", "Morning"],
];

type Member = { id: string; name: string; lacks: string; says: string; does: string; by: string };
const crewOf = (presses: number): Member[] => [
  { id: "eye", name: "Eye", lacks: "Has only a mouse", says: "Click, type, done. What’s the problem?", does: "Does the job once, to show it can be done.", by: "Playwright" },
  { id: "ear", name: "Ear", lacks: "Can’t see", says: `${presses} presses of Tab. Nobody said “Gift”.`, does: "Does the same job by key and by sound, and says where it got stuck.", by: "Omega agent with Orca" },
  { id: "scout", name: "Scout", lacks: "Can’t change anything", says: "Found it. I’m not allowed to touch it.", does: "Finds the one component behind the dead end.", by: "Omega agent" },
  { id: "hands", name: "Hands", lacks: "Can’t say “done”", says: "Mmmf!", does: "Writes the fix. A hook walks the page before it may stop.", by: "Tirion" },
  { id: "referee", name: "Referee", lacks: "Knows no excuses", says: "Nice story. Show me, on a fresh page.", does: "Asks seven questions. It is plain code, not a model.", by: "Our code" },
  { id: "gate", name: "Gate", lacks: "Can’t be talked round", says: "It works? Good. Is it clean?", does: "Says yes or no to the exact commit.", by: "SonarQube" },
  { id: "night-desk", name: "Night Desk", lacks: "Can’t write code", says: "Merged. Written down. Next!", does: "Merges what passed and writes the report.", by: "Plain code in the Omega workflow" },
];

export function Story({ story, report }: { story: Facts; report: PageReport }) {
  const { gift, kills, score, stop, log } = story;
  const lit = countOf(story.building, "l", "o");
  const dark = countOf(story.building, "d");
  const refused = stop.find((one) => one.result === "refused");
  const crew = crewOf(gift.untouched.keys);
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
      <Island
        of={Bar}
        name="bar"
        props={{
          repo: REPO,
          links: [
            { label: "Try it", href: "#try" },
            { label: "The crew", href: "#crew" },
            { label: "Seven checks", href: "#checks" },
            { label: "Report", href: "/morning/" },
          ],
        }}
      />
      <nav className="rail" aria-label="Hours of the night">
        <ol>
          {HOURS.map(([at, id, name]) => (
            <li key={id}>
              <a href={`#${id}`} data-rail={at}>
                <span>
                  {name} <time>{at}</time>
                </span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="stage" aria-hidden="true" data-stage data-floors={story.building.map((floor) => floor.windows).join("|")}>
        <Facade floors={story.building} />
        <div className="bubble" data-bubble>
          <span />
        </div>
      </div>
      <main id="top">
        <section className="hero" data-hour="23:00" aria-labelledby="title">
          <Island of={PullCord} name="cord" props={{}} className="hero-cord" />
          <div className="words">
            <h1 id="title">
              Take away the mouse. <em>{dark} controls go dark.</em>
            </h1>
            <p className="lead">
              That is a real budget app. Noctule works the night shift on it: it finds jobs a keyboard can’t finish,{" "}
              <b>Tirion</b> repairs the code, <b>SonarQube</b> says yes or no, and <b>Omega</b> keeps it running till
              morning.
            </p>
            <p className="acts">
              <a className="go" href="#try">
                Try it without a mouse
              </a>
              <DrawnLink href="/morning/">Read the report</DrawnLink>
            </p>
          </div>
          <p className="tally" data-tally data-all={lit + dark} data-lit={lit}>
            <b>
              <span data-tally-now>{lit + dark}</span>
              <small> of {lit + dark}</small>
            </b>{" "}
            <span data-tally-word>controls answer a mouse</span>
          </p>
        </section>

        <section className="quiet" data-hour="23:12" aria-label="The problem">
          <Island of={TabPath} name="path" props={{}} className="path-layer" />
          <Island
            of={WordReveal}
            name="reveal"
            props={{
              text: `With a mouse, all ${lit + dark} controls work. Put the mouse away and ${lit} are left. No error. No warning. The other ${dark} are still on the screen. They just never answer.`,
            }}
          />
        </section>

        <section id="try" data-hour="23:30" className="scene try-scene" aria-labelledby="try-h">
          <div className="words">
            <h2 id="try-h">Set Gift to 100. No mouse.</h2>
            <p>Four rows of the real screen. Press Tab until you reach the amount.</p>
            <Island of={Keyboard} name="keys" props={{}} />
          </div>
          <div className="window" data-try="untouched">
            <div className="window-top">
              <span>Budget</span>
              <div className="switch" role="group" aria-label="Which version" hidden data-swap>
                <button type="button" data-version="untouched" aria-pressed="true">
                  <span>As it is today</span>
                </button>
                <button type="button" data-version="repaired" aria-pressed="false">
                  <span>Repaired</span>
                </button>
              </div>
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
                    <td data-minus={row.balance.startsWith("-")}>{row.balance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="window-foot">
              <p className="said" data-said role="status">
                Real screen reader, untouched app: {gift.untouched.keys} presses of Tab. The amount was never offered.
              </p>
              <button type="button" className="plain" data-why hidden>
                Why?
              </button>
            </div>
          </div>
        </section>

        <Scene at="00:00" id="listen" title="Nobody sees it. So we listen.">
          <p>This is Orca, a real screen reader, on that same job.</p>
          <Island
            of={Listen}
            name="listen"
            props={{
              takes: [
                { id: "untouched", title: "As it is today", lines: gift.untouched.around, keys: gift.untouched.keys, note: `${gift.untouched.keys} presses, all the way round the page. The amount is never offered.` },
                { id: "repaired", title: "Repaired", lines: gift.repaired.around, keys: gift.repaired.keys, note: `Now it has a name. ${gift.repaired.keys} keys, and 100 is still there after a reload.` },
              ],
            }}
          />
        </Scene>

        <section id="crew" data-hour="01:00" data-until="02:00" className="crew-scene" aria-labelledby="crew-h">
          <div className="pin">
            <h2 id="crew-h">Seven on shift. Each is missing something.</h2>
            <ol className="strip" data-strip>
              {crew.map((one, n) => (
                <li key={one.id} data-member={one.id} data-says={one.says} data-on={n === 0}>
                  <h3>{one.name}</h3>
                  <p className="lacks">{one.lacks}</p>
                  <p className="says">“{one.says}”</p>
                  <p className="does">{one.does}</p>
                  <p className="by">{one.by}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="checks" data-hour="02:00" data-until="02:34" className="checks-scene" aria-labelledby="checks-h">
          <div className="pin">
            <div className="words">
              <h2 id="checks-h">“Done” is not a word you can say.</h2>
              {refused && (
                <p className="told">
                  <b>Tirion tried to stop early.</b> Its hook walked the page and answered: “{refused.sentence.split(": ")[1]?.split(". ")[0]}.” Back to work.
                </p>
              )}
              <ol className="seven" data-seven>
                {CHECKS.map((check) => (
                  <li key={check.id}>
                    <i aria-hidden="true">
                      <svg viewBox="0 0 12 12">
                        <path d="M2.5 6.4 4.7 8.6 9.5 3.5" />
                      </svg>
                    </i>
                    {check.question}
                  </li>
                ))}
              </ol>
              <p className="small">One “no” sends it back. An error is never a yes.</p>
            </div>
          </div>
        </section>

        <Scene at="02:40" id="refused" title="It worked. SonarQube still said no.">
          <p>Our first repair did the job by keyboard. SonarQube read the code, by its own unchanged rules.</p>
          <div className="docket">
            <div>
              <p>
                <b className="big">17.1%</b> of the new lines were copies. The limit is 3%.
              </p>
              <span className="meter" style={{ "--share": "85.5%" } as React.CSSProperties} data-state="refused" aria-hidden="true" />
              <Island of={Stamp} name="stamp" props={{ verdict: "refused" as const }} />
            </div>
            <div>
              <p>
                <b className="big">1.2%</b> after the copies became one shared part, with tests.
              </p>
              <span className="meter" style={{ "--share": "6%" } as React.CSSProperties} data-state="passed" aria-hidden="true" />
              <Island of={Stamp} name="stamp" props={{ verdict: "passed" as const, delay: 900 }} />
            </div>
          </div>
          <p className="small">
            <DrawnLink href={`${FORK}/pull/1`}>Both tries, in the pull request</DrawnLink> A trial by hand, before the night.
          </p>
        </Scene>

        <Scene at="03:00" id="plug" title="Go on. Pull the plug.">
          <p>
            Kill the whole crew in the middle of a repair. We did it {kills.cuts} times in {kills.nights} trial nights:{" "}
            {kills.good} ended well, nothing was done twice.
          </p>
          <Island of={Plug} name="plug" props={{ before: log.before.slice(-3), after: log.after.slice(0, 6) }} />
        </Scene>

        <Scene at="04:30" id="both" title="One reads the code. One listens to the page.">
          <p>
            Neither is enough alone. Noctule also hands SonarQube the dead ends it heard, and the same gate then{" "}
            <DrawnLink href={`${REPO}/pull/${story.deadEndGate.pullRequest}`}>refuses a control no key can reach</DrawnLink>
          </p>
          <Island of={Loop} name="loop" props={{}} />
          <p className="small">
            On a till with {score.planted} planted dead ends it found {score.together}, with {score.falseAlarms} false alarms.
          </p>
        </Scene>

        <section id="lights" data-hour="06:00" className="dawn" aria-labelledby="lights-h">
          <div className="dawn-words">
          <h2 id="lights-h">Lights on. Only the ones we earned.</h2>
          {report.trial ? (
            <p>The real night isn’t over yet, so the house stays as dark as we measured it.</p>
          ) : (
            <p>
              {count(opened)} {plural(opened, "job", "jobs")} opened up in one night. What is still dark is still broken.
            </p>
          )}
          </div>
        </section>

        <section data-hour="06:40" data-until="07:00" className="opening">
          <Island of={Aperture} name="aperture" props={{ start: "And then", end: "it’s morning." }} />
        </section>
      </main>

      <div className="day">
        <section id="morning" className="desk" data-hour="07:00" aria-labelledby="morning-h">
          <div className="words">
            <h2 id="morning-h">The report is on the table.</h2>
            <p>What opened up, what was refused, and what needs a person. Every number leads to a line in the log.</p>
            {report.trial && <p className="trial">Trial data. The real night isn’t over yet.</p>}
            <p className="acts">
              <a className="go" href="/morning/">
                Read the report
              </a>
            </p>
          </div>
          <div className="sheet-pile">
            <div className="sheet">
            <p className="sheet-title">{report.trial ? "A trial night" : "Tonight"}</p>
            <ul>
              {onTheSheet.map((job) => (
                <li key={job.job} data-outcome={job.outcome.value ?? ""}>
                  <i data-lit={reachable(job)} />
                  <span>{shown(job.goal)}</span>
                  <small>{OUTCOME[job.outcome.value ?? ""] ?? NOT_MEASURED}</small>
                </li>
              ))}
            </ul>
            </div>
          </div>
        </section>

        <section className="wrong" aria-labelledby="wrong-h">
          <div className="aside">
            <h2 id="wrong-h">What we got wrong</h2>
            <p>A night shift you can trust writes down its own mistakes.</p>
            <DrawnLink href={`${REPO}/blob/main/docs/05-judges/LIMITS.md`}>The whole list</DrawnLink>
          </div>
          <Island of={Mistakes} name="mistakes" props={{}} />
        </section>

        <section className="fan-scene" aria-labelledby="fan-h">
          <div className="fan-words">
            <h2 id="fan-h">Nobody marks their own work.</h2>
            <p>Turn a card. Each one says what that member may do, and what it can never touch.</p>
          </div>
          <Island of={CrewFan} name="fan" props={{}} />
        </section>

        <section className="run" aria-labelledby="run-h">
          <div className="words">
            <h2 id="run-h">Run it tonight</h2>
            <p>No key, no account. It breaks a small till, repairs it, and gets killed twice on the way.</p>
            <button type="button" className="go" data-copy hidden>
              Copy the commands
            </button>
          </div>
          <TerminalWindow title="your machine">
            <pre tabIndex={0} aria-label="Commands">
              <code data-copy-text>{`git clone ${REPO}\ncd noctule\nnpm ci && npx playwright install chromium\nnode src/cli.ts demo --kill`}</code>
            </pre>
          </TerminalWindow>
          <div className="questions">
            <details name="questions">
              <summary>Why not just run an accessibility checker?</summary>
              <p>
                A checker reads the page and lists rules. It can’t tell you that a job can’t be finished. The crew does the
                job, start to finish, and the value has to be there after a reload.
              </p>
            </details>
            <details name="questions">
              <summary>Can the model talk its way past the checks?</summary>
              <p>No. The Referee and SonarQube are not models. An error, a timeout or a missing answer counts as “no”.</p>
            </details>
            <details name="questions">
              <summary>Does it touch the real app’s repository?</summary>
              <p>No. It works on our own fork. Nothing goes to the makers of the app without a person reading it first.</p>
            </details>
            <details name="questions">
              <summary>What does it need to work on my app?</summary>
              <p>One settings file and a card per job: where it starts, what a mouse does, and what must be true at the end.</p>
            </details>
          </div>
        </section>
      </div>
      <Island of={Foot} name="foot" props={{}} className="foot" />
    </>
  );
}
