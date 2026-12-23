// The light cord of the first screen. Pull it, let go, and it swings back like a real one.
// The physics and the metal are from "Pull Lamp" by Ship Notes, MIT (21st.dev 37614). The lamp itself is the street lamp in the picture.
import { useEffect, useRef, useState } from "react";

const REST = 150;

export function PullCord() {
  const [on, setOn] = useState(true);
  const [ready, setReady] = useState(false);
  const cord = useRef<SVGPathElement>(null);
  const beads = useRef<SVGPathElement>(null);
  const knob = useRef<SVGGElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const body = useRef({ pull: 0, sway: 0, fall: 0, side: 0, last: 0, frame: 0, moved: 0, drag: null as { id: number; x: number; y: number } | null });

  const pose = (pull: number, sway: number): void => {
    const x = 40 + sway;
    const d = `M40 0 Q${40 + sway * 0.22} ${REST * 0.55 + pull * 0.45} ${x} ${REST + pull}`;
    cord.current?.setAttribute("d", d);
    beads.current?.setAttribute("d", d);
    knob.current?.setAttribute("transform", `translate(${sway} ${pull})`);
    button.current?.style.setProperty("translate", `${sway}px ${pull}px`);
  };
  const tick = (now: number): void => {
    const b = body.current;
    const dt = b.last > 0 ? Math.min((now - b.last) / 1000, 0.025) : 0.016;
    b.last = now;
    if (b.drag === null) {
      b.fall += (-b.pull * 220 - b.fall * 15) * dt;
      b.pull += b.fall * dt;
      b.side += (-b.sway * 60 - b.side * 3.2) * dt;
      b.sway += b.side * dt;
    }
    pose(b.pull, b.sway);
    if (b.drag !== null || Math.abs(b.pull) + Math.abs(b.fall) + Math.abs(b.sway) + Math.abs(b.side) > 0.04) b.frame = requestAnimationFrame(tick);
    else {
      b.frame = 0;
      pose(0, 0);
    }
  };
  const run = (): void => {
    const b = body.current;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      b.pull = b.sway = b.fall = b.side = 0;
      pose(0, 0);
    } else if (b.frame === 0) {
      b.last = 0;
      b.frame = requestAnimationFrame(tick);
    }
  };
  const ask = (): void => {
    dispatchEvent(new CustomEvent("noctule:ask-lamp", { detail: !on }));
  };
  useEffect(() => {
    setReady(true);
    const hear = (event: Event): void => {
      setOn((event as CustomEvent<boolean>).detail);
      body.current.fall += 260;
      body.current.side += 90;
      run();
    };
    addEventListener("noctule:lamp", hear);
    return () => {
      removeEventListener("noctule:lamp", hear);
      cancelAnimationFrame(body.current.frame);
    };
  }, []);
  return (
    <div className="cord" data-ready={ready}>
      <svg viewBox="0 0 80 260" aria-hidden="true">
        <defs>
          <linearGradient id="cord-metal">
            <stop stopColor="#4a3826" />
            <stop offset=".25" stopColor="#bf9c62" />
            <stop offset=".45" stopColor="#ffe4a5" />
            <stop offset=".6" stopColor="#a27d47" />
            <stop offset="1" stopColor="#49331f" />
          </linearGradient>
        </defs>
        <path ref={cord} d={`M40 0 Q40 ${REST * 0.55} 40 ${REST}`} fill="none" stroke="#8d6d3d" strokeWidth="1.6" />
        <path ref={beads} d={`M40 0 Q40 ${REST * 0.55} 40 ${REST}`} fill="none" stroke="#e5ca97" strokeWidth="3.4" strokeLinecap="round" strokeDasharray=".1 5.6" />
        <g ref={knob}>
          <path d={`M35 ${REST} h10 l4 22 a9 9 0 0 1 -18 0z`} fill="url(#cord-metal)" />
          <ellipse cx="37.5" cy={REST + 14} rx="1.4" ry="6" fill="#fff1c8" opacity=".6" />
        </g>
      </svg>
      <button
        ref={button}
        type="button"
        hidden={!ready}
        aria-pressed={on}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          body.current.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
          body.current.moved = 0;
          event.currentTarget.setPointerCapture(event.pointerId);
          run();
        }}
        onPointerMove={(event) => {
          const b = body.current;
          if (b.drag === null || event.pointerId !== b.drag.id) return;
          const dx = event.clientX - b.drag.x;
          const dy = event.clientY - b.drag.y;
          b.moved = Math.max(b.moved, Math.hypot(dx, dy));
          b.pull = Math.max(0, Math.min(70, dy));
          b.sway = Math.max(-30, Math.min(30, dx));
        }}
        onPointerUp={() => {
          const b = body.current;
          if (b.drag === null) return;
          b.drag = null;
          if (b.pull > 16 || b.moved < 5) ask();
          run();
        }}
        onPointerCancel={() => {
          body.current.drag = null;
          run();
        }}
        onClick={(event) => {
          // A click made by a key has no pointer: it counts as one pull.
          if (event.detail === 0) ask();
        }}
      >
        <span>{on ? "Turn the lamp off" : "Turn the lamp on"}</span>
      </button>
    </div>
  );
}
