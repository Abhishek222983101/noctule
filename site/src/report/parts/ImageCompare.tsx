// ImageCompare, by aadixc0de: https://21st.dev/@aadixc0de/components/image-compare
// Borrowed from 21st.dev and fitted to the report. Until the browser takes over, and on paper, the two pictures stand
// side by side.
import { GripVertical } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { cn } from "../../lib/utils.ts";

const clamp = (n: number): number => Math.min(100, Math.max(0, n));
/** Pixels a touch must travel sideways before it counts as a drag and not as a scroll. */
const SLOP = 6;

export function ImageCompare({ before, after, goal }: { before: string; after: string; goal: string }) {
  const [awake, setAwake] = useState(false);
  useEffect(() => setAwake(true), []);
  const root = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(50);
  const [gliding, setGliding] = useState(false);
  const hand = useRef<{ id: number; x: number; dragging: boolean } | null>(null);

  const place = (event: PointerEvent): number => {
    const box = root.current?.getBoundingClientRect();
    return box === undefined || box.width === 0 ? at : clamp((100 * (event.clientX - box.left)) / box.width);
  };
  const down = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    const touch = event.pointerType !== "mouse";
    hand.current = { id: event.pointerId, x: event.clientX, dragging: !touch };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    grip.current?.focus({ preventScroll: true });
    if (!touch && !grip.current?.contains(event.target as Node)) {
      setGliding(true);
      setAt(place(event));
    }
  };
  const move = (event: PointerEvent<HTMLDivElement>): void => {
    const held = hand.current;
    if (held === null || held.id !== event.pointerId) return;
    if (!held.dragging && Math.abs(event.clientX - held.x) < SLOP) return;
    held.dragging = true;
    setGliding(false);
    setAt(place(event));
  };
  const up = (event: PointerEvent<HTMLDivElement>, stopped: boolean): void => {
    const held = hand.current;
    hand.current = null;
    if (held === null || stopped || held.dragging) return;
    setGliding(true);
    setAt(place(event));
  };
  const key = (event: KeyboardEvent): void => {
    const step = event.shiftKey ? 10 : 2;
    const to: Record<string, number> = {
      ArrowRight: at + step, ArrowUp: at + step, ArrowLeft: at - step, ArrowDown: at - step, PageUp: at + 10, PageDown: at - 10, Home: 0, End: 100,
    };
    const next = to[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setGliding(false);
    setAt(clamp(next));
  };

  const shown = Math.round(at);
  const pictures = (
    <>
      <img src={before} alt={`Before: ${goal}`} width={1440} height={900} loading="lazy" draggable={false} />
      <img src={after} alt={`After: ${goal}`} width={1440} height={900} loading="lazy" draggable={false} />
    </>
  );
  if (!awake) return <div className="compare">{pictures}</div>;
  return (
    <div
      ref={root}
      className={cn("compare compare-on", gliding && "compare-glide")}
      style={{ "--at": `${at}%` } as React.CSSProperties}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(event) => up(event, false)}
      onPointerCancel={(event) => up(event, true)}
    >
      {pictures}
      <span className="compare-word" data-side="before" aria-hidden="true" data-away={at < 16}>
        Before
      </span>
      <span className="compare-word" data-side="after" aria-hidden="true" data-away={at > 84}>
        After
      </span>
      <div
        ref={grip}
        className="compare-grip"
        role="slider"
        tabIndex={0}
        aria-label="How much of the old screen you see"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={`${shown} percent before, the rest after`}
        onKeyDown={key}
      >
        <GripVertical aria-hidden="true" />
      </div>
    </div>
  );
}
