import type { ReactNode } from "react";
import { REPO } from "../story/facts.ts";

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
const Ask = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <li data-ask={id}>
    <h3>{title}</h3>
    <p className="answer" data-answer aria-live="polite">
      Asking…
    </p>
    <p data-detail>{children}</p>
    <p className="asked">
      <span data-asked>Not asked yet.</span> <a data-raw href={REPO}>The raw answer</a>
    </p>
  </li>
);

/** No result is typed in here: proof.ts asks for each one when somebody opens the page. */
export const Proof = () => (
  <>
    <a className="skip" href="#log">
      Skip to the log
    </a>
    <header className="desk-bar">
      <a href="/" className="brand">
        Noctule
      </a>
      <nav aria-label="On this page">
        <a href="#log">The log</a>
        <a href="#repair">One repair</a>
        <a href="#real">The real app</a>
        <a href="#live">Asked live</a>
        <a href="#run">Run it yourself</a>
      </nav>
      <a href="/judges/">For judges</a>
    </header>
    <main>
      <section className="proof-front" aria-labelledby="proof-h">
        <h1 id="proof-h">Don’t believe us. Check.</h1>
        <p>The log and the results below are not part of this page. Your browser fetches them now, from GitHub and SonarQube.</p>
        <noscript>
          <p>
            That needs JavaScript. Without it, everything is in <a href={REPO}>the repository</a>.
          </p>
        </noscript>
      </section>

      <section id="log" className="night-log" aria-labelledby="log-h">
        <div className="log-head">
          <div>
            <h2 id="log-h">What the agents did, step by step</h2>
            <p data-log-source aria-live="polite">
              Fetching the log…
            </p>
          </div>
          <a data-log-file href={REPO}>
            The file on GitHub
          </a>
        </div>
        <div className="roll" data-roll />
        <div className="seal" data-seal="wait">
          <p data-seal-says aria-live="polite">
            Each line carries the fingerprint of the line before it. Your browser is working them all out again.
          </p>
          <button type="button" data-forge hidden>
            Change one word in it
          </button>
        </div>
        <div className="log-tools">
          <button type="button" data-play hidden>
            Play it
          </button>
          <fieldset data-filter hidden>
            <legend>Show only</legend>
          </fieldset>
          <span data-count />
        </div>
        <ol className="feed" data-feed tabIndex={0} aria-label="Lines of the log" />
        <p className="fine">The fingerprints show that no line was changed after it was written. That the work was done, you can see in what it left behind: the pull requests, SonarQube’s answers, and the run you can start yourself below.</p>
      </section>

      <section id="repair" className="repair" aria-labelledby="repair-h">
        <div className="log-head">
          <div>
            <h2 id="repair-h">One repair by Tirion, as GitHub keeps it</h2>
            <p>The amount of “Gift”, made reachable by keyboard in a copy of Actual that we own. A trial, some hours before the night.</p>
          </div>
          <a href="https://github.com/Abhishek222983101/actual/pull/1">The pull request</a>
        </div>
        <ol data-repair aria-live="polite">
          <li>Asking GitHub…</li>
        </ol>
        <pre data-diff tabIndex={0} aria-label="Lines Tirion changed" hidden />
      </section>

      <section id="real" className="real" aria-labelledby="real-h">
        <div>
          <h2 id="real-h">Find the fault in the real app</h2>
          <p>This is the public demo of Actual Budget, run by the people who make it. We have no hand in it.</p>
          <a className="go" href="https://demo.actualbudget.org/">
            Open Actual’s own demo
          </a>
        </div>
        <ol>
          <li>
            <h3>Choose “Try the demo”</h3>
            <p>The budget opens. Find the row “Gift”, with 75.00 under Budgeted.</p>
          </li>
          <li>
            <h3>Click the 75.00</h3>
            <p>A box opens and you can type. So with a mouse the job works. Now reload the page.</p>
          </li>
          <li>
            <h3>Put the mouse away and press Tab</h3>
            <p>After about 80 presses you are back at the start. You passed “View notes” and the balance of each row. You never reached the 75.00.</p>
          </li>
        </ol>
      </section>

      <section id="live" className="live" aria-labelledby="live-h">
        <h2 id="live-h">Asked this moment</h2>
        <ul>
          <Ask id="gate" title="SonarQube, about our main branch">
            Its own gate, unchanged.
          </Ask>
          <Ask id="clean" title="GitHub, on a clean machine">
            It runs the judges’ commands: a whole night, killed twice.
          </Ask>
          <Ask id="tirion" title="Commits with a Tirion session">
            Each names the session that wrote it.
          </Ask>
          <Ask id="merged" title="Pull requests merged">
            Our own code goes through the same gate.
          </Ask>
        </ul>
      </section>

      <section id="run" className="run" aria-labelledby="run-h">
        <div>
          <h2 id="run-h">Pull the plug yourself</h2>
          <p>Three minutes, no key, no account. The crew works on a small till, is killed inside a repair and again inside a merge, and carries on. The repairs are recorded ones, so that it costs nothing, and the output says so.</p>
        </div>
        <Lines name="Commands for the whole night">{`git clone ${REPO} \ncd noctule\nnpm ci && npx playwright install chromium\nnode src/cli.ts demo --kill`}</Lines>
      </section>

      <section className="made" aria-labelledby="made-h">
        <h2 id="made-h">What on this site is a model</h2>
        <dl>
          <div>
            <dt>The street and the bats</dt>
            <dd>Drawn by us. They show who does what.</dd>
          </div>
          <div>
            <dt>“Set Gift to 100”</dt>
            <dd>A copy of four rows, to feel the fault in ten seconds. The key counts of the screen reader are from its recorded runs.</dd>
          </div>
          <div>
            <dt>
              <a href="/morning/">The morning report</a>
            </dt>
            <dd>Built from the files of a night. It says on top which night that is.</dd>
          </div>
        </dl>
      </section>
    </main>
  </>
);
