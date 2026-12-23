/** What this is, for somebody who has one minute: the problem, the idea, how it works, how to use it. Each has a small moving picture. */
const Problem = () => (
  <svg viewBox="0 0 300 130" aria-hidden="true">
    {[0, 1, 2, 3, 4].map((n) => (
      <rect key={n} className={n === 3 ? "cell dead" : "cell"} x={10 + n * 58} y="46" width="48" height="38" rx="6" />
    ))}
    <rect className="ring" x="6" y="42" width="56" height="46" rx="9" />
    <text x={208} y="70" textAnchor="middle">100?</text>
    <path className="mouse" d="M214 78l4 26 6-9 11 0z" />
  </svg>
);
const Idea = () => (
  <svg viewBox="0 0 300 130" aria-hidden="true">
    {[24, 46, 68].map((r, n) => (
      <circle key={r} className="wave" cx="92" cy="65" r={r} style={{ animationDelay: `${n * 0.35}s` }} />
    ))}
    <path className="bat" d="M92 50c-5-10-10-14-15-16l2 15c-12-2-24 3-32 14 8-3 14-2 18 3 5-3 10-2 13 3 3 4 8 11 14 17 6-6 11-13 14-17 3-5 8-6 13-3 4-5 10-6 18-3-8-11-20-16-32-14l2-15c-5 2-10 6-15 16z" />
    <rect className="cell dead" x="206" y="44" width="58" height="42" rx="6" />
    <path className="find" d="M196 34h12M196 34v12M274 34h-12M274 34v12M196 96h12M196 96v-12M274 96h-12M274 96v-12" />
  </svg>
);
const Work = () => (
  <div className="faces" aria-hidden="true">
    {[["ear", "gets stuck"], ["hands", "repairs"], ["referee", "proves it"], ["gate", "yes or no"]].map(([who, does], n) => (
      <span key={who} style={{ animationDelay: `${n * 1.1}s` }}>
        <img src={`/crew/${who}.webp`} alt="" width="64" height="64" loading="lazy" />
        {does}
      </span>
    ))}
  </div>
);

export const Brief = () => (
  <section id="brief" data-hour="23:20" className="brief" aria-labelledby="brief-h">
    <div className="brief-head">
      <h2 id="brief-h">All of it in one minute.</h2>
      <a className="go" href="/judges/">
        Judging? Take the tour
      </a>
    </div>
    <ol>
      <li data-card="problem">
        <Problem />
        <h3>The problem</h3>
        <p>Many buttons only answer a mouse. Press Tab and it walks right past. Code checkers read the code and see nothing wrong: SonarQube listed 403 issues in this app, and none in the file with this fault.</p>
      </li>
      <li data-card="idea">
        <Idea />
        <h3>The idea</h3>
        <p>Don’t read the code. Try the job. An agent that can’t see uses your app at night, by keyboard and screen reader, and finds the jobs that can’t be finished.</p>
      </li>
      <li data-card="work">
        <Work />
        <h3>The solution</h3>
        <p>
          <b>Tirion</b> repairs it. Seven checks try to prove it wrong. <b>SonarQube</b> judges the exact commit. <b>Omega</b> runs the crew and writes down each step, so a power cut costs nothing.
        </p>
      </li>
      <li data-card="use">
        <h3>How to use it</h3>
        <dl>
          <div>
            <dt>Look</dt>
            <dd>
              <a href="#try">Feel the problem here</a>, then <a href="/morning/">read a morning report</a>.
            </dd>
          </div>
          <div>
            <dt>Run</dt>
            <dd>
              A whole night on a small till, no key needed: <code>node src/cli.ts demo --kill</code>
            </dd>
          </div>
          <div>
            <dt>Work with it</dt>
            <dd>
              Add it to Tirion and ask <a href="/judges/#use">“What does this page sound like?”</a>
            </dd>
          </div>
        </dl>
      </li>
    </ol>
  </section>
);
