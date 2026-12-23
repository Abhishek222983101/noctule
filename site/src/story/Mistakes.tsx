import type { ReactNode } from "react";

// Which windows of the small house were dark by mistake: they light up when the arrow keys are counted too.
const LIT = "110111011101110111011011";
const FOUND = "001000100010001000100100";

const Count = () => (
  <svg viewBox="0 0 320 150" aria-hidden="true">
    {[...LIT].map((lit, n) => (
      <rect key={`w${n}`} x={18 + (n % 8) * 36} y={14 + Math.floor(n / 8) * 44} width={24} height={34} rx={2} className={FOUND[n] === "1" ? "late" : lit === "1" ? "lit" : "dark"} style={{ animationDelay: `${(n % 8) * 0.16 + Math.floor(n / 8) * 0.1}s` }} />
    ))}
  </svg>
);
const Pace = () => (
  <svg viewBox="0 0 320 150" aria-hidden="true">
    <text x="18" y="34">then</text>
    <text x="18" y="112">now</text>
    <path className="track" d="M18 52H302M18 130H302" />
    {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
      <circle key={n} className="rush" cx="18" cy="52" r="6" style={{ animationDelay: `${n * -0.11}s` }} />
    ))}
    {[0, 1, 2, 3, 4].map((n) => (
      <rect key={n} className="step" x={24 + n * 58} y={112} width={36} height={36} rx={7} style={{ animationDelay: `${n * 0.7}s` }} />
    ))}
  </svg>
);
const Lost = () => (
  <svg viewBox="0 0 320 150" aria-hidden="true">
    <path className="track" d="M20 118C60 118 62 40 104 44s20 74 62 66 10-84 58-80 26 60 62 40" />
    <path className="wander" pathLength={1} d="M20 118C60 118 62 40 104 44s20 74 62 66 10-84 58-80 26 60 62 40" />
    <path className="straight" pathLength={1} d="M20 134H300" />
    <circle cx="20" cy="126" r="7" className="dot" />
  </svg>
);
const Dead = () => (
  <svg viewBox="0 0 320 150" aria-hidden="true">
    {[0, 1, 2, 3, 4].map((n) => (
      <rect key={n} className={n < 2 ? "line" : "line back"} x="18" y={14 + n * 27} width={[230, 180, 250, 200, 270][n]} height="13" rx="3" style={{ animationDelay: `${n * 0.35}s` }} />
    ))}
    <path className="snap" d="M8 60h296" />
  </svg>
);
const Memory = () => (
  <svg viewBox="0 0 320 150" aria-hidden="true">
    <rect className="tank" x="18" y="18" width="284" height="52" rx="8" />
    <rect className="fill" x="24" y="24" width="272" height="40" rx="4" />
    <path className="pulse" pathLength={1} d="M18 118H120l10-22 14 40 12-34 8 16H190M214 118H302" />
    <text x="196" y="106">18:07</text>
  </svg>
);

type Item = { title: string; text: string; then: string; now: string; art: ReactNode; id: string };
const ITEMS: Item[] = [
  { id: "count", title: "We counted controls as dark that were not.", text: "A list we had marked as out of reach could be walked with the arrow keys. We counted again.", then: "Tab only", now: "Tab and arrow keys", art: <Count /> },
  { id: "pace", title: "We pressed keys faster than any person.", text: "The app could not keep up, and a job that works was called dead.", then: "As fast as it can", now: "One key, then wait", art: <Pace /> },
  { id: "lost", title: "The Ear can lose its way.", text: "It is a model, and models wander. So its word alone never makes a dead end.", then: "One witness", now: "The walk has to agree", art: <Lost /> },
  { id: "dead", title: "The first time we killed it, it stayed dead.", text: "Git had died holding its lock. The crew now looks at the world first, before it repeats a step.", then: "Stuck on a lock", now: "Carries on", art: <Dead /> },
  { id: "memory", title: "We crashed our own night.", text: "Rendering our film filled the laptop’s memory. It was restarted, and we had to start the night again by hand.", then: "Film beside the night", now: "Film on a short leash", art: <Memory /> },
];

/** What went wrong while building it. Each one shows what happened, and nothing has to be scrolled through. */
export const Mistakes = () => (
  <ul className="slips">
    {ITEMS.map((item) => (
      <li key={item.id} data-slip={item.id}>
        <div className="slip-art">{item.art}</div>
        <h3>{item.title}</h3>
        <p>{item.text}</p>
        <dl>
          <div>
            <dt>Then</dt>
            <dd>{item.then}</dd>
          </div>
          <div>
            <dt>Now</dt>
            <dd>{item.now}</dd>
          </div>
        </dl>
      </li>
    ))}
    <li data-slip="open">
      <img src="/crew/ear.webp" alt="" loading="lazy" width="420" height="440" />
      <div>
        <h3>And one thing is still open: no disabled person has tested this.</h3>
        <p>We removed dead ends for keyboards. We did not prove anyone’s experience, and we do not say so.</p>
      </div>
    </li>
  </ul>
);
