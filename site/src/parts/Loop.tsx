// How one repair travels: a ticket goes from desk to desk, and Omega writes down every step in the middle.
// After "Animated Beam" by vamsiy78 (21st.dev 47169, after Magic UI, MIT).
import { useEffect, useRef, useState } from "react";

const STEPS = [
  { id: "ear", name: "The Ear", who: "Omega agent with Orca", says: "“I can’t reach it.”", tells: "It tries the job by key and by sound only, and gets stuck for real." },
  { id: "hands", name: "Tirion", who: "Sonar’s coding agent", says: "“I’ll fix the code.”", tells: "It writes the repair. A hook walks the page before it may say “done”." },
  { id: "referee", name: "The Referee", who: "plain code, no model", says: "“Prove it.”", tells: "Seven questions on a fresh page. One “no” sends the ticket back to Tirion." },
  { id: "gate", name: "SonarQube", who: "its own rules, unchanged", says: "“Is it clean?”", tells: "It reads exactly this commit. Its “no” becomes Tirion’s next instruction." },
] as const;
const LAST = { id: "omega", name: "Omega", tells: "All seven proofs are on file, so Omega says “promote”. Only then is it merged." };
const PLACES = [[25, 20], [75, 20], [75, 80], [25, 80], [50, 50]] as const;

export function Loop() {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = box.current;
    if (node === null) return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry?.isIntersecting === true), { threshold: 0.35 });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!seen || held || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => setAt((old) => (old + 1) % 5), at === 4 ? 3600 : 2600);
    return () => clearTimeout(timer);
  }, [at, seen, held]);
  const [x, y] = PLACES[at] ?? PLACES[0];
  const now = STEPS[at] ?? LAST;
  return (
    <div className="relay" ref={box} data-at={now.id}>
      <div className="relay-board">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path className="way" d="M25 20H75V80H25Z" />
          <path className="gone" pathLength={3} d="M25 20H75V80H25" style={{ strokeDasharray: `${Math.min(3, at)} 3` }} />
          {STEPS.map((step, n) => (
            <path key={step.id} className="log" data-on={n < at || (n === at && at < 4)} d={`M50 50L${PLACES[n]?.[0]} ${PLACES[n]?.[1]}`} />
          ))}
        </svg>
        <ol>
          {STEPS.map((step, n) => (
            <li key={step.id}>
              <button type="button" data-step={step.id} aria-pressed={n === at} data-past={n < at} onClick={() => { setHeld(true); setAt(n); }}>
                <img src={`/crew/${step.id}.webp`} alt="" loading="lazy" width="96" height="96" />
                <span>
                  <b>{step.name}</b>
                  <small>{step.who}</small>
                  <em>{step.says}</em>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="relay-hub" aria-pressed={at === 4} onClick={() => { setHeld(true); setAt(4); }}>
          <b>Omega</b>
          <small>writes down every step</small>
          <span aria-hidden="true">
            {STEPS.map((step, n) => (
              <i key={step.id} data-on={n < at} />
            ))}
          </span>
        </button>
        <i className="relay-ticket" aria-hidden="true" style={{ left: `${x}%`, top: `${y}%` }}>
          Gift
        </i>
      </div>
      <p className="relay-tells" role="status" aria-live={held ? "polite" : "off"} key={now.id}>
        <b>{at === 4 ? "Merged" : `${at + 1} of 4`}</b> {now.tells}
      </p>
    </div>
  );
}
