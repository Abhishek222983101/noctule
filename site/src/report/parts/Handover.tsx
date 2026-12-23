// The handover read out. The line that is being said lights up, and any line can be played from.
// After "Waveform player" by xevrion, MIT (21st.dev 52925) and "Read Along Text" (21st.dev 44846).
import { useEffect, useRef, useState } from "react";

export type Voice = { src: string; seconds: number; starts: number[]; loud: number[] };
type Line = { says: string; part: string };
export type HandoverProps = { voice: Voice; lines: Line[] };

const time = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
/** "Last night the screen reader said: Gift, 75.00": what follows is the reader's own voice. */
const split = (line: Line): [string, string] => {
  const at = line.part === "heard" ? line.says.indexOf(":") : -1;
  return at === -1 ? [line.says, ""] : [line.says.slice(0, at + 1), line.says.slice(at + 1).trim()];
};

export function Handover({ voice, lines }: HandoverProps) {
  const audio = useRef<HTMLAudioElement>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const follow = (): void => {
      setAt(audio.current?.currentTime ?? 0);
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const now = playing || at > 0 ? voice.starts.findLastIndex((start) => start <= at + 0.05) : -1;
  const go = (seconds: number, play: boolean): void => {
    const node = audio.current;
    if (node === null) return;
    node.currentTime = seconds;
    setAt(seconds);
    if (play) void node.play().catch(() => setPlaying(false));
  };
  const toggle = (): void => {
    const node = audio.current;
    if (node === null) return;
    if (node.paused) void node.play().catch(() => setPlaying(false));
    else node.pause();
  };
  return (
    <div className="reading" data-playing={playing}>
      <div className="desk-side">
        <img src="/crew/night-desk.webp" alt="" width="420" height="440" loading="lazy" />
        <h2 id="handover-h">The Night Desk reads you the night</h2>
        {/* biome-ignore lint/a11y/useMediaCaption: every word stands beside it and lights up as it is said */}
        <audio
          ref={audio}
          controls={!ready}
          preload="none"
          src={voice.src}
          aria-label="The handover, read out"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setAt(0);
          }}
        />
        {ready && (
          <div className="reading-player">
            <button type="button" className="reading-play" onClick={toggle} aria-label={playing ? "Pause" : "Play the handover"}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={playing ? "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" : "M8 4.8v14.4L19.6 12z"} />
              </svg>
            </button>
            <div className="reading-wave">
              <svg viewBox={`0 0 ${voice.loud.length * 4} 48`} preserveAspectRatio="none" aria-hidden="true">
                {voice.loud.map((loud, n) => (
                  <rect key={`${n}-${loud}`} x={n * 4} y={24 - loud * 22} width={2.4} height={loud * 44} rx={1.2} data-said={n / voice.loud.length < at / voice.seconds} />
                ))}
              </svg>
              <input type="range" min={0} max={voice.seconds} step={0.5} value={at} onChange={(event) => go(Number(event.target.value), false)} aria-label="Where in the reading" aria-valuetext={`${time(at)} of ${time(voice.seconds)}`} />
            </div>
            <span className="reading-time">
              {time(at)} <i>/ {time(voice.seconds)}</i>
            </span>
          </div>
        )}
      </div>
      <ol>
        {lines.map((line, n) => {
          const [desk, reader] = split(line);
          const words = (
            <>
              {desk}
              {reader !== "" && <q>{reader}</q>}
            </>
          );
          return (
            <li key={line.says} data-now={n === now} data-part={line.part.replaceAll(" ", "-")}>
              {ready ? (
                <button type="button" onClick={() => go(voice.starts[n] ?? 0, true)} aria-current={n === now ? "true" : undefined}>
                  {words}
                </button>
              ) : (
                words
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
