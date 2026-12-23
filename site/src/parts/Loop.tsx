// How one repair travels. The beams are "Animated Beam" (21st.dev 47169, after Magic UI, MIT).
import { useRef } from "react";
import { AnimatedBeam } from "./AnimatedBeam.tsx";

const STEPS = [
  { id: "ear", name: "The Ear", does: "gets stuck, for real", by: "Omega agent with Orca" },
  { id: "hands", name: "Tirion", does: "writes the fix", by: "its Stop hook walks the page first" },
  { id: "referee", name: "The Referee", does: "asks seven questions", by: "plain code, no model" },
  { id: "gate", name: "SonarQube", does: "reads the exact commit", by: "its own rules, unchanged" },
] as const;

export function Loop() {
  const box = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLDivElement>(null);
  const ear = useRef<HTMLLIElement>(null);
  const hands = useRef<HTMLLIElement>(null);
  const referee = useRef<HTMLLIElement>(null);
  const gate = useRef<HTMLLIElement>(null);
  const refs = { ear, hands, referee, gate };
  return (
    <div className="loop" ref={box}>
      {STEPS.map((step, n) => (
        <AnimatedBeam key={step.id} containerRef={box} fromRef={hub} toRef={refs[step.id]} delay={n * 0.9} repeatDelay={2.2} duration={1.6} curvature={0} reverse={n % 2 === 1} pathWidth={1.5} pathOpacity={0.22} />
      ))}
      <ol>
        {STEPS.map((step) => (
          <li key={step.id} ref={refs[step.id]} data-step={step.id}>
            <h3>{step.name}</h3>
            <p>{step.does}</p>
            <small>{step.by}</small>
          </li>
        ))}
      </ol>
      <div className="loop-hub" ref={hub}>
        <h3>Omega</h3>
        <p>keeps every step, so a cut costs nothing</p>
      </div>
    </div>
  );
}
