// What the screen reader really said, played line by line. The words are Orca's; the bars are one per recorded line.
// After "Waveform player" by xevrion, MIT (21st.dev 52925) and "Read Along Text" (44846); the full list is after "Transcript" (45555).
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { sound } from "../story/sound.ts";
import { askSound, HearIt, useSound } from "./HearIt.tsx";

type Line = { key: string; said: string; ms: number };
type Take = { id: string; title: string; lines: Line[]; keys: number; note: string };
export type ListenProps = { takes: Take[] };

const keyName = (key: string): string => (key === "100" ? "1 0 0" : key === "Control+a" ? "Ctrl A" : key);
const isGift = (line: Line): boolean => /Edit budgeted amount for Gift/.test(line.said);

export function Listen({ takes }: ListenProps) {
  const [which, setWhich] = useState(0);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [round, setRound] = useState(0);
  const loud = useSound();
  const started = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const take = takes[which];
  const lines = take?.lines ?? [];
  const line = lines[at];

  useEffect(() => {
    setReady(true);
    const node = box.current;
    if (node === null || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const near = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting !== true) return;
      sound.soon();
      near.disconnect();
    }, { rootMargin: "60% 0px" });
    near.observe(node);
    // It starts by itself once, when it comes into view, and stops when it leaves.
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !started.current) {
          started.current = true;
          setPlaying(true);
        } else if (entry !== undefined && !entry.isIntersecting) setPlaying(false);
      },
      { threshold: 0.6 },
    );
    seen.observe(node);
    return () => {
      near.disconnect();
      seen.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!playing || line === undefined) return;
    sound.key();
    sound.say(line.said);
    const timer = setTimeout(() => {
      if (at + 1 < lines.length) setAt(at + 1);
      else setPlaying(false);
    }, Math.max(line.ms, sound.lasts(line.said)));
    return () => clearTimeout(timer);
  }, [playing, at, line, lines.length, round]);

  /** Pressing Play means: let me hear it. So the voice comes on with it. */
  const hear = (): void => {
    started.current = true;
    setPlaying(false);
    setAt(0);
    askSound(true);
    void sound.ready().then(() => {
      setRound((old) => old + 1);
      setPlaying(true);
    });
  };
  const choose = (next: number): void => {
    setWhich(next);
    setAt(0);
    started.current = true;
    setPlaying(ready);
  };
  if (take === undefined || line === undefined) return null;
  return (
    <MotionConfig reducedMotion="user">
      <div className="listen" ref={box}>
        <div className="switch" role="group" aria-label="Which recording">
          {takes.map((one, n) => (
            <button key={one.id} type="button" aria-pressed={n === which} onClick={() => choose(n)}>
              {n === which && <motion.i layoutId="switch" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
              <span>{one.title}</span>
            </button>
          ))}
        </div>
        <div className="caption" data-found={isGift(line)}>
          <kbd>{keyName(line.key)}</kbd>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p key={`${which}-${at}`} initial={{ opacity: 0, y: 26, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -18, filter: "blur(6px)" }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
              {line.said === "" ? <i>silence</i> : `“${line.said.replace(/\. /g, ", ").replace(/\.$/, "")}”`}
            </motion.p>
          </AnimatePresence>
        </div>
        <div className="wave">
          <button type="button" className="play" onClick={() => {
            if (!playing && !loud) {
              hear();
              return;
            }
            if (!playing && at === lines.length - 1) setAt(0);
            setPlaying(!playing);
          }} aria-label={`${playing ? "Pause" : "Play"}: ${take.title}`}>
            <svg viewBox="0 0 20 20" aria-hidden="true">{playing ? <path d="M6 4h3v12H6zM11 4h3v12h-3z" /> : <path d="M6 3.5v13l10.5-6.5z" />}</svg>
          </button>
          <div className="bars">
            {lines.map((one, n) => (
              <button key={`${which}-${n}`} type="button" tabIndex={-1} aria-hidden="true" data-state={n === at ? "now" : n < at ? "past" : "next"} data-found={isGift(one)} onClick={() => setAt(n)}>
                <i style={{ height: `${Math.min(100, 14 + one.said.length * 1.7)}%` }} />
              </button>
            ))}
          </div>
        </div>
        {ready && !loud && <HearIt label="Hear its voice" onClick={hear} />}
        <p className="note">{take.note}</p>
        <details className="transcript">
          <summary>Read every line</summary>
          <ol>
            {lines.map((one, n) => (
              <li key={`${which}-${n}`} data-found={isGift(one)}>
                <kbd>{keyName(one.key)}</kbd> <span>{one.said === "" ? "(nothing)" : one.said}</span>
              </li>
            ))}
          </ol>
        </details>
      </div>
    </MotionConfig>
  );
}
