// Hold the switch and the power goes. Let go, and the crew carries on from the line where it was killed.
// The hold is "Hold to Confirm" (21st.dev 23527), the window is after "Terminal" (45482). The log is a real one.
import { useEffect, useRef, useState } from "react";
import { sound } from "../story/sound.ts";
import { useHold } from "./useHold.ts";
import { TerminalWindow } from "./TerminalWindow.tsx";

export type PlugProps = { before: string[]; after: string[] };

const HOLD_MS = 900;

export function Plug({ before, after }: PlugProps) {
  // null: nothing was touched yet, the whole log is there to read.
  const [shown, setShown] = useState<number | null>(null);
  const [dark, setDark] = useState(false);
  const [ready, setReady] = useState(false);
  const timer = useRef(0);
  const back = (): void => {
    setDark(false);
    delete document.documentElement.dataset.power;
    sound.click();
    dispatchEvent(new CustomEvent("noctule:power", { detail: true }));
    const next = (count: number): void => {
      setShown(count);
      if (count < after.length) timer.current = window.setTimeout(() => next(count + 1), 420);
    };
    timer.current = window.setTimeout(() => next(1), 500);
  };
  const cut = (): void => {
    clearTimeout(timer.current);
    setDark(true);
    setShown(0);
    document.documentElement.dataset.power = "off";
    sound.down();
    dispatchEvent(new CustomEvent("noctule:power", { detail: false }));
    timer.current = window.setTimeout(() => {
      back();
      hold.reset();
    }, 2200);
  };
  const hold = useHold({ onConfirm: cut, duration: HOLD_MS, steps: 40 });
  useEffect(() => {
    setReady(true);
    return () => clearTimeout(timer.current);
  }, []);
  return (
    <div className="plug">
      <button type="button" className="breaker" hidden={!ready} data-phase={hold.phase} style={{ "--held": hold.progress } as React.CSSProperties} aria-describedby="hold-hint" {...hold.bind}
        onClick={(event) => {
          // A screen reader presses without holding. That counts too.
          if (event.detail === 0 && !dark) cut();
        }}
      >
        <span className="breaker-fill" aria-hidden="true" />
        <span className="breaker-lever" aria-hidden="true" />
        <span className="breaker-word">{dark ? "Power is out" : "Hold to cut the power"}</span>
      </button>
      <p id="hold-hint" className="unseen">
        Hold for one second. The power comes back by itself after two.
      </p>
      <TerminalWindow title="night.jsonl" state={dark ? "bad" : shown === null || shown >= after.length ? "good" : "busy"} word={dark ? "killed" : shown === null || shown >= after.length ? "resumed" : "coming back"}>
        <ol>
          {before.map((line) => (
            <Line key={line} text={line} />
          ))}
          <li className="cut">Killed with SIGKILL, inside the fix.</li>
          {after.map((line, n) => (
            <Line key={line} text={line} hidden={shown !== null && n >= shown} fresh={shown !== null} />
          ))}
        </ol>
      </TerminalWindow>
    </div>
  );
}

function Line({ text, hidden = false, fresh = false }: { text: string; hidden?: boolean; fresh?: boolean }) {
  const [, time = "", who = "", rest = text] = /^(\S+) ([^:]+): (.*)$/.exec(text) ?? [];
  return (
    <li data-hidden={hidden} data-fresh={fresh}>
      <time>{time}</time> <b>{who}</b> <span>{rest}</span>
    </li>
  );
}
