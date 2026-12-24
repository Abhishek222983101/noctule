import type { ReactNode } from "react";
import gate from "../../../docs/05-judges/evidence/gate-main.json";
import type { PageReport } from "../report/data.ts";
import { FORK, REPO, type Story as Facts } from "../story/facts.ts";

const doc = (path: string): string => `${REPO}/blob/main/${path}`;
const Out = ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>;

/** One or more lines to copy. The button appears when copying works. */
const Lines = ({ children, name }: { children: string; name: string }) => (
  <div className="lines">
    <pre tabIndex={0} aria-label={name}>
      <code data-lines>{children}</code>
    </pre>
    <button type="button" data-copy-lines hidden>
      Copy
    </button>
  </div>
);

const Stop = ({ n, time, who, title, see, children }: { n: number; time: string; who: string; title: string; see: string; children: ReactNode }) => (
  <li id={`stop-${n}`} data-tour={n}>
    <i aria-hidden="true">{n}</i>
    <img src={`/crew/${who}.webp`} alt="" width="200" height="210" loading="lazy" />
    <div>
      <p className="time">{time}</p>
      <h3>{title}</h3>
      <div className="do">{children}</div>
      <p className="see">
        <b>What you’ll see</b> {see}
      </p>
    </div>
  </li>
);

export function Judges({ story, report }: { story: Facts; report: PageReport }) {
  const { gift, kills, score, deadEndGate } = story;
  return (
    <>
      <a className="skip" href="#tour">
        Skip to the tour
      </a>
      <header className="desk-bar">
        <a href="/" className="brand">
          Noctule
        </a>
        <nav aria-label="On this page">
          <a href="#tour">The tour</a>
          <a href="/proof/">Proof</a>
          <a href="#points">Your score sheet</a>
          <a href="#tools">The three tools</a>
          <a href="#use">Use it</a>
          <a href="#papers">Documents</a>
        </nav>
        <a href={REPO}>Code</a>
      </header>
      <main>
        <section className="front" aria-labelledby="front-h">
          <div>
            <h1 id="front-h">You have five minutes. Here is the way through.</h1>
            <p>Six stops, in the order that makes most sense. Four need only this browser.</p>
            <p className="acts">
              <a className="go" href="#stop-1">
                Start the tour
              </a>
              <a className="quiet-link" href="#points">
                Go straight to the score sheet
              </a>
            </p>
          </div>
          <dl>
            <div>
              <dt>Problem</dt>
              <dd>Some jobs in an app can’t be finished without a mouse, and no code checker notices.</dd>
            </div>
            <div>
              <dt>Idea</dt>
              <dd>Let an agent that can’t see try the job. Where it gets stuck, people get stuck.</dd>
            </div>
            <div>
              <dt>Solution</dt>
              <dd>A night crew: Tirion repairs, seven checks prove, SonarQube decides, Omega keeps it going.</dd>
            </div>
          </dl>
        </section>

        <section id="need" className="need" aria-labelledby="need-h">
          <h2 id="need-h">Who needs this, and why now</h2>
          <ul>
            <li>
              <b>28 June 2025</b>
              <h3>Shops, banks and ticket sites have to</h3>
              <p>Since that day EU law asks them for sites that also work with assistive tools. Only very small service firms are exempt.</p>
              <Out to="https://commission.europa.eu/strategy-and-policy/policies/justice-and-fundamental-rights/disability/european-accessibility-act-eaa_en">The European Accessibility Act</Out>
            </li>
            <li>
              <b>12 of 13</b>
              <h3>Checkers miss exactly this</h3>
              <p>The UK government put a fake button on a page that no key can reach. Of 13 automatic checkers, 12 did not find it (2018).</p>
              <Out to="https://alphagov.github.io/accessibility-tool-audit/results.html">Their table of results</Out>
            </li>
            <li>
              <b>Every release</b>
              <h3>So a person has to try each job</h3>
              <p>By keyboard, with a screen reader, again after each change. That is the chore Noctule takes over at night. A team wakes up to pull requests, not to a list of faults.</p>
              <Out to="/morning/">What the team wakes up to</Out>
            </li>
          </ul>
        </section>

        <section id="tour" className="tour" aria-labelledby="tour-h">
          <h2 id="tour-h">The tour</h2>
          <ol>
            <Stop n={1} time="30 seconds, here" who="eye" title="Get stuck yourself" see={`Tab stops everywhere but on the amount. Then the repaired version, where the same keys finish the job. The screen reader needed ${gift.untouched.keys} presses to be sure.`}>
              <Out to="/#try">Set Gift to 100 with no mouse</Out>
            </Stop>
            <Stop n={2} time="30 seconds, here" who="ear" title="Hear what the agent heard" see="Orca, a real screen reader, on the real budget app. Turn the sound on in the bar: it is the same voice, saying the recorded words.">
              <Out to="/#listen">Play both recordings</Out>
            </Stop>
            <Stop n={3} time="1 minute, on GitHub" who="gate" title="See SonarQube say no to a repair that worked" see="4.3% copied lines, limit 3%: refused, in the middle of the night. Tirion’s next version had 2.1%, passed and was merged. In the second link SonarQube’s unchanged gate refuses a new control because no key reaches it. The third is another repair of the same night, merged after all seven checks.">
              <Out to={`${FORK}/pull/4`}>The repair, refused, then merged</Out>
              <Out to={`${REPO}/pull/${deadEndGate.pullRequest}`}>The dead end, refused</Out>
              <Out to={`${FORK}/pull/3`}>Another repair, merged</Out>
            </Stop>
            <Stop n={4} time="1 minute, here" who="night-desk" title="Read the morning report" see={`What opened up, what was refused, what needs a person. Every number leads to a line in the log.${report.trial ? " Until the real night ends it shows a trial night, and says so." : ""}`}>
              <Out to="/morning/">Open the report</Out>
            </Stop>
            <Stop n={5} time="3 minutes, on your computer" who="referee" title="Pull the plug on a whole night" see="Four jobs on a small till. It is killed inside a repair and again inside a merge, and goes on. The last lines: three opened up, one fine already, 0 things happened twice. No key, no account. The repairs are recorded ones, and the output says so.">
              <Lines name="Commands for the whole night">{`git clone ${REPO} && cd noctule\nnpm ci && npx playwright install chromium\nnode src/cli.ts demo --kill`}</Lines>
            </Stop>
            <Stop n={6} time="30 seconds, same folder" who="scout" title="Try to catch us out" see={`First: the repair goes in, comes out, goes in again, and our check says yes, no, yes. Then: ${score.planted} faults are hidden in the till; the crew finds ${score.together}, with ${score.falseAlarms} false alarms.`}>
              <Lines name="Commands for the two counter-checks">{"node src/cli.ts break till-change-price\nnode src/cli.ts score"}</Lines>
            </Stop>
          </ol>
          <p className="aside-note">
            Nothing to install it on? <Out to={`${REPO}/actions/workflows/judges.yml`}>GitHub runs these commands on a clean machine</Out> after every change.
          </p>
        </section>

        <section id="points" className="points" aria-labelledby="points-h">
          <h2 id="points-h">Your score sheet, with the proof beside it</h2>
          <dl className="gate-main">
            <div>
              <dt>SonarQube’s gate on main</dt>
              <dd>{gate.gate === "OK" ? "Passed" : "Not passed"}</dd>
            </div>
            <div>
              <dt>Lines of code</dt>
              <dd>{gate.lines.toLocaleString("en-GB")}</dd>
            </div>
            <div>
              <dt>Run by a test</dt>
              <dd>{gate.coverage}%</dd>
            </div>
            <div>
              <dt>Issues found and closed</dt>
              <dd>{gate.closed}</dd>
            </div>
            <div>
              <dt>Issues open</dt>
              <dd>{gate.open}</dd>
            </div>
          </dl>
          <ul>
            <li>
              <b>25</b>
              <h3>Tirion and SonarQube</h3>
              <p>Tirion built a good part of the crew and writes each repair of the night. Our hook refuses its “done” until the job works by keyboard. SonarQube reads each commit, with its own gate unchanged. In the night, three repairs by Tirion passed all seven checks and were merged on our fork. One of them only after SonarQube had refused its first version.</p>
              <p>
                <Out to={`${FORK}/pull/4`}>Tirion’s repair on the real app, merged</Out>
                <Out to={doc("docs/05-judges/evidence/till-price/stop.jsonl")}>“Done” refused, then allowed</Out>
                <Out to={`${REPO}/commits/main`}>Commits with their Tirion session</Out>
                <Out to={`${REPO}/pulls?q=is%3Apr+is%3Amerged`}>Every merged pull request</Out>
                <Out to="https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule">The gate, live</Out>
                <Out to="https://sonarcloud.io/project/issues?id=Abhishek222983101_noctule&issueStatuses=FIXED">Issues it found, and we fixed</Out>
              </p>
            </li>
            <li>
              <b>25</b>
              <h3>Omega</h3>
              <p>
                {kills.nights} trial nights, killed {kills.cuts} times: {kills.good} ended well, {kills.twice} things happened twice. Steps, tools, goals, handoffs and verdicts are Omega’s own parts.
              </p>
              <p>
                <Out to={doc("runs/2026-12-23-actual/night.jsonl")}>First night’s log, 6 h 7 min</Out>
                <Out to={doc("runs/2026-12-24-actual/night.jsonl")}>Second night’s log, 5 h 57 min</Out>
                <Out to={doc("docs/05-judges/evidence/kills.json")}>Every cut</Out>
                <Out to={doc("src/night/driver.ts")}>The task tree</Out>
                <Out to={doc("src/night/crew.ts")}>The society of seven</Out>
                <Out to={doc("src/night/verdict.ts")}>The verdict</Out>
              </p>
            </li>
            <li>
              <b>20</b>
              <h3>Both together</h3>
              <p>Omega’s agents hand every code change to Tirion, and nothing is merged until SonarQube passes that commit. Its “no” becomes Tirion’s next instruction. A repair also needs Omega’s own “promote”.</p>
              <p>
                <Out to={doc("docs/01-product/SPONSOR-MATRIX.md#the-path-of-one-fix")}>The path of one fix</Out>
                <Out to={`${REPO}/pull/${deadEndGate.pullRequest}`}>SonarQube learns to hear</Out>
              </p>
            </li>
            <li>
              <b>20</b>
              <h3>Would a team leave it running?</h3>
              <p>It works in a copy, may not move one pixel, and asks when it is unsure. What went wrong for us is written down, including both times we stopped the night by hand.</p>
              <p>
                <Out to={doc("docs/02-architecture/THREAT-MODEL.md")}>What it may not touch</Out>
                <Out to={doc("docs/05-judges/LIMITS.md")}>Limits, said straight</Out>
              </p>
            </li>
            <li>
              <b>10</b>
              <h3>Video</h3>
              <p>2 minutes 59 seconds: the problem, the crew, the repair, the gate, the cut and the night.</p>
              <p>
                <Out to="https://www.youtube.com/watch?v=6SrNq2c3s_4">Watch the demo</Out>
              </p>
            </li>
          </ul>
        </section>

        <section id="tools" className="tools" aria-labelledby="tools-h">
          <h2 id="tools-h">Why it needs all three</h2>
          <ul>
            <li>
              <img src="/crew/hands.webp" alt="" width="200" height="210" loading="lazy" />
              <h3>Tirion</h3>
              <p>The only hands. It writes each repair of the night in a named session that survives a kill.</p>
              <p className="without">Without it: a list of faults, and nobody to fix them.</p>
            </li>
            <li>
              <img src="/crew/gate.webp" alt="" width="200" height="210" loading="lazy" />
              <h3>SonarQube</h3>
              <p>The gate. It has refused repairs that worked, and some of our own pull requests.</p>
              <p className="without">Without it: repairs that work and rot.</p>
            </li>
            <li>
              <img src="/crew/night-desk.webp" alt="" width="200" height="210" loading="lazy" />
              <h3>Omega</h3>
              <p>The night itself. It gives out the work, saves each step before the next, and holds the verdicts.</p>
              <p className="without">Without it: one power cut, and the night is lost.</p>
            </li>
          </ul>
        </section>

        <section id="use" className="use" aria-labelledby="use-h">
          <div>
            <h2 id="use-h">Use it on your own app</h2>
            <p>Three ways in, from one minute to a whole night.</p>
          </div>
          <ol>
            <li>
              <h3>Ask while you work</h3>
              <p>
                Noctule is also a Tirion plugin. In the cloned folder, install it and ask: “What does http://127.0.0.1:4173 sound like?” It names what no key reaches. Needs Tirion.
              </p>
              <Lines name="Commands for the plugin">{"npm link\ntirion plugins marketplace add Abhishek222983101/noctule\ntirion plugins install noctule@noctule"}</Lines>
            </li>
            <li>
              <h3>Listen to one job</h3>
              <p>Start your app, name the job and the page. Add --orca for the real screen reader (Docker).</p>
              <Lines name="Command for one job">{'node src/cli.ts hear "Open the sales list" --url http://127.0.0.1:4173'}</Lines>
            </li>
            <li>
              <h3>Give it a night</h3>
              <p>
                Describe your app and its jobs in small files, <Out to={doc("docs/02-architecture/JOBS.md")}>like these</Out>. The doctor says what is missing. If the power goes, start the same line again.
              </p>
              <Lines name="Commands for a night">{"node src/cli.ts doctor --app demo-app\nnode src/cli.ts night --app demo-app --hours 6"}</Lines>
            </li>
          </ol>
        </section>

        <section id="papers" className="papers" aria-labelledby="papers-h">
          <h2 id="papers-h">The papers</h2>
          <ul>
            {(
              [
                ["In plain words", "docs/01-product/OVERVIEW.md", "What it is and who it is for"],
                ["How it is built", "docs/02-architecture/SYSTEM-ARCHITECTURE.md", "Every part, and what happens in which order"],
                ["The crew", "docs/02-architecture/CREW.md", "Who may do what, and what each is never given"],
                ["The seven checks", "docs/02-architecture/CHECKS.md", "How each one can say no"],
                ["Every claim", "docs/05-judges/PROOFS.md", "One line each, with its proof. Empty means not proven"],
                ["Limits", "docs/05-judges/LIMITS.md", "What it can’t do yet, and what we don’t know"],
                ["Notes to the makers", "docs/05-judges/FEEDBACK.md", "What surprised us in Tirion and Omega"],
                ["Where we are", "docs/04-build/CURRENT-STATE.md", "The live list of the build"],
              ] as const
            ).map(([name, path, says]) => (
              <li key={path}>
                <a href={doc(path)}>
                  <b>{name}</b>
                  <span>{says}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="aside-note">
            Not proven, and we don’t say it: no disabled person has tested this. We clear dead ends for keyboards. <Out to="/">Back to the story</Out>
          </p>
        </section>
      </main>
    </>
  );
}
