// Hold the switch and the power goes out in the middle of a repair. The words come from a real log of a night that was killed there.
// The hold is after "Hold to Confirm" by ddoemonn (21st.dev/@ddoemonn/components/hold-to-confirm).
import { useEffect, useRef, useState } from "react";
import { sound } from "../story/sound.ts";
import { TerminalWindow } from "./TerminalWindow.tsx";
import { useHold } from "./useHold.ts";

export type PlugProps = { before: string[]; after: string[] };
const HOLD_MS = 1000;
/** The same lines in few words. `kept` was on the disk before the cut; the rest comes after it. */
const STEPS = [
  { id: "stuck", name: "Stuck", text: "The Ear can’t finish the job", kept: true },
  { id: "fix", name: "Repair", text: "Tirion writes the fix", kept: true },
  { id: "look", name: "Look first", text: "Is it there already? Yes. Don’t do it twice", kept: false },
  { id: "commit", name: "Commit", text: "One commit, not two", kept: false },
  { id: "walk", name: "Walk again", text: "Finished by keyboard", kept: false },
] as const;

export function Plug({ before, after }: PlugProps) {
  const [dark, setDark] = useState(false);
  const [shown, setShown] = useState<number>(STEPS.length);
  const [cuts, setCuts] = useState(0);
  const [ready, setReady] = useState(false);
  const timer = useRef(0);
  const back = (): void => {
    setDark(false);
    delete document.documentElement.dataset.power;
    sound.up();
    dispatchEvent(new CustomEvent("noctule:power", { detail: true }));
    const next = (count: number): void => {
      setShown(count);
      sound.key();
      if (count < STEPS.length) timer.current = window.setTimeout(() => next(count + 1), 850);
    };
    timer.current = window.setTimeout(() => next(3), 900);
  };
  const cut = (): void => {
    clearTimeout(timer.current);
    setDark(true);
    setShown(2);
    setCuts((old) => old + 1);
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
  const state = dark ? "out" : shown < STEPS.length ? "back" : "whole";
  return (
    <div className="plug" data-state={state}>
      <button type="button" className="breaker" hidden={!ready} data-phase={hold.phase} style={{ "--held": hold.progress } as React.CSSProperties} aria-describedby="hold-hint" {...hold.bind}
        onClick={(event) => {
          // A screen reader presses without holding. That counts too.
          if (event.detail === 0 && !dark) cut();
        }}
      >
        <span className="breaker-fill" aria-hidden="true" />
        <span className="breaker-lever" aria-hidden="true" />
        <span className="breaker-word">
          <b>{dark ? "Power is out" : cuts === 0 ? "Hold to cut the power" : "Hold to cut it again"}</b>
          <small>{dark ? "Everything in memory is gone" : "Right in the middle of a repair"}</small>
        </span>
      </button>
      <p id="hold-hint" className="unseen">
        Hold for one second. The power comes back by itself after two.
      </p>
      <ol className="line" role="status" aria-live="polite">
        {STEPS.map((step, n) => (
          <li key={step.id} data-on={n < shown && !(dark && !step.kept)} data-kept={step.kept} data-cut={n === 1}>
            <i aria-hidden="true">
              <svg viewBox="0 0 12 12">
                <path d="M2.5 6.4 4.7 8.6 9.5 3.5" />
              </svg>
            </i>
            <b>{step.name}</b>
            <span>{step.text}</span>
          </li>
        ))}
      </ol>
      <p className="line-word">{state === "out" ? "Dark. Two steps are safe on the disk." : state === "back" ? "Back. It reads its log and goes on where it was." : "Nothing lost, nothing done twice."}</p>
      <details className="transcript">
        <summary>Read the real log of a cut like this</summary>
        <TerminalWindow title="night.jsonl" state="good" word="resumed">
          <ol>
            {before.map((line) => (
              <Line key={line} text={line} />
            ))}
            <li className="cut">Killed with SIGKILL, inside the fix.</li>
            {after.map((line) => (
              <Line key={line} text={line} />
            ))}
          </ol>
        </TerminalWindow>
      </details>
    </div>
  );
}

function Line({ text }: { text: string }) {
  const [, time = "", who = "", rest = text] = /^(\S+) ([^:]+): (.*)$/.exec(text) ?? [];
  return (
    <li>
      <time>{time}</time> <b>{who}</b> <span>{rest}</span>
    </li>
  );
}
