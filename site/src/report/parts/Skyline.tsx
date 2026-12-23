// Skyline, from ContributionSkyline by support_596fe4b8: https://21st.dev/@support_596fe4b8/components/contribution-skyline
// Borrowed from 21st.dev and fitted to the report: one row for each of the crew, one column for a slice of the night,
// as tall as the lines it wrote into the log. Its sounds, streaks and autoplay are gone.
import { animate, useMotionValue, useReducedMotion } from "motion/react";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

type Point = [number, number];
type Shape = { top: Point[]; sides: Point[][] };
type Props = { rows: { who: string; counts: number[] }[]; times: string[]; step: number };

const TILT = 50;
const TURN = -12;
const TALL = 3.6;

const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));
const inside = (x: number, y: number, shape: Point[]): boolean => {
  let within = false;
  shape.forEach(([ax, ay], at) => {
    const [bx, by] = shape[(at + shape.length - 1) % shape.length] ?? [0, 0];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  });
  return within;
};

/** The page's own colours, from quiet to busy. */
function inks(box: Element) {
  const css = getComputedStyle(box);
  const read = (name: string): number[] => {
    const hex = css.getPropertyValue(name).trim();
    return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  };
  const low = read("--unlit");
  const high = read("--lamp");
  return {
    words: css.getPropertyValue("--moon-soft").trim(),
    ring: css.getPropertyValue("--moon").trim(),
    font: `13px ${css.fontFamily}`,
    /** share 0 to 1 of the busiest slice; light below 1 is the side turned away from it. */
    bar: (share: number, light: number): string =>
      `rgb(${low.map((from, at) => Math.round(clamp((from + ((high[at] ?? 0) - from) * share) * light, 0, 255))).join(",")})`,
  };
}

export function Skyline({ rows, times, step }: Props) {
  const still = useReducedMotion() === true;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const rise = useMotionValue(0);
  const turn = useMotionValue(0);
  const [standing, setStanding] = useState(false);
  const [picked, setPicked] = useState<{ row: number; column: number } | null>(null);
  const shapes = useRef<{ row: number; column: number; shape: Shape }[]>([]);
  const hold = useRef<{ x: number; turn: number; moved: boolean } | null>(null);
  const columns = times.length;
  const most = Math.max(1, ...rows.flatMap((row) => row.counts));

  const stand = (up: boolean): void => {
    setStanding(up);
    if (still) {
      rise.set(up ? 1 : 0);
      turn.set(0);
      return;
    }
    animate(rise, up ? 1 : 0, { duration: up ? 1.3 : 0.8, ease: [0.22, 1, 0.36, 1] });
    if (!up) animate(turn, 0, { duration: 0.8 });
  };

  useEffect(() => {
    const board = canvas.current;
    const holder = box.current;
    const ink = board?.getContext("2d");
    if (board === null || holder === null || !ink) return;
    const colours = inks(holder);
    const draw = (): void => {
      const w = board.clientWidth;
      const h = board.clientHeight;
      const sharp = Math.min(2, devicePixelRatio);
      board.width = Math.round(w * sharp);
      board.height = Math.round(h * sharp);
      ink.setTransform(sharp, 0, 0, sharp, 0, 0);
      const e = ease(rise.get());
      const a = (((TURN + turn.get()) * e) * Math.PI) / 180;
      const b = (TILT * e * Math.PI) / 180;
      const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
      const words = w < 480 ? 68 : 84;
      const foot = 30;
      const side = 20;
      // Lying flat, a narrow board makes its squares taller instead of leaving the room empty.
      const room = ((h - foot - 8) / rows.length) * (columns / (w - words - side));
      const stretch = 1 + (clamp(room, 1, 2.6) - 1) * (1 - e);
      const flat = (x: number, y: number, z: number): Point => {
        const across = x - columns / 2;
        const along = (y - rows.length / 2) * stretch;
        return [across * ca - along * sa, (across * sa + along * ca) * cb - z * sb];
      };
      const corners = [0, TALL * e].flatMap((z) => [flat(0, 0, z), flat(columns, 0, z), flat(0, rows.length, z), flat(columns, rows.length, z)]);
      const [left, right] = [Math.min(...corners.map(([x]) => x)), Math.max(...corners.map(([x]) => x))];
      const [high, low] = [Math.min(...corners.map(([, y]) => y)), Math.max(...corners.map(([, y]) => y))];
      const scale = Math.min((w - words - side) / (right - left), (h - foot - 8) / (low - high));
      const ox = words + (w - words - side - (right - left) * scale) * 0.5 * e - left * scale;
      const oy = 4 + (h - foot - 8 - (low - high) * scale) / 2 - high * scale;
      const at = (x: number, y: number, z: number): Point => {
        const [u, v] = flat(x, y, z);
        return [ox + u * scale, oy + v * scale];
      };
      const fill = (shape: Point[], colour: string): void => {
        ink.fillStyle = colour;
        ink.beginPath();
        shape.forEach(([x, y], n) => (n === 0 ? ink.moveTo(x, y) : ink.lineTo(x, y)));
        ink.closePath();
        ink.fill();
      };
      const cells = rows
        .flatMap((row, r) => row.counts.map((count, column) => ({ row: r, column, count })))
        .sort((one, two) => (one.column - two.column) * sa + (one.row - two.row) * ca);
      shapes.current = cells.map(({ row, column, count }) => {
        const share = count / most;
        const wave = ease(rise.get() * 1.5 - (column / columns) * 0.5);
        const z = count === 0 ? 0 : (0.2 + share * (TALL - 0.2)) * wave;
        const [x0, x1, y0, y1] = [column + 0.08, column + 0.92, row + 0.08, row + 0.92];
        const top = [at(x0, y0, z), at(x1, y0, z), at(x1, y1, z), at(x0, y1, z)];
        const tone = count === 0 ? 0 : 0.28 + 0.72 * share;
        const sides: Point[][] = [];
        if (z > 0.02) {
          const front = [at(x0, y1, z), at(x1, y1, z), at(x1, y1, 0), at(x0, y1, 0)];
          const flank = sa < 0 ? [at(x0, y0, z), at(x0, y1, z), at(x0, y1, 0), at(x0, y0, 0)] : [at(x1, y0, z), at(x1, y1, z), at(x1, y1, 0), at(x1, y0, 0)];
          if (Math.abs(sa) > 0.001) sides.push(flank);
          sides.push(front);
          sides.forEach((side, n) => fill(side, colours.bar(tone, n === sides.length - 1 ? 0.7 : 0.86)));
        }
        fill(top, colours.bar(tone, 1.06));
        if (picked?.row === row && picked.column === column) {
          ink.strokeStyle = colours.ring;
          ink.lineWidth = 2;
          ink.stroke();
        }
        return { row, column, shape: { top, sides } };
      });
      ink.font = colours.font;
      ink.fillStyle = colours.words;
      ink.textBaseline = "middle";
      ink.textAlign = "right";
      // Too close together to read, the names step aside; pointing at a bar still says whose it is.
      const apart = at(0, 1, 0)[1] - at(0, 0, 0)[1];
      if (apart >= 12) rows.forEach((row, r) => ink.fillText(row.who, ...at(-0.25, r + 0.5, 0)));
      ink.textAlign = "center";
      const every = Math.max(1, Math.ceil(56 / scale));
      times.forEach((time, n) => {
        if (n % every === 0) ink.fillText(time, ...at(n + 0.5, rows.length + (0.35 + 9 / scale) / stretch, 0));
      });
    };
    draw();
    const off = [rise.on("change", draw), turn.on("change", draw)];
    const watch = new ResizeObserver(draw);
    watch.observe(board);
    return () => {
      for (const stop of off) stop();
      watch.disconnect();
    };
  }, [rows, times, columns, most, picked, rise, turn]);

  const find = (event: PointerEvent): { row: number; column: number } | null => {
    const place = box.current?.getBoundingClientRect();
    if (place === undefined) return null;
    const [x, y] = [event.clientX - place.left, event.clientY - place.top];
    const hit = shapes.current.findLast(({ shape }) => inside(x, y, shape.top) || shape.sides.some((side) => inside(x, y, side)));
    return hit === undefined ? null : { row: hit.row, column: hit.column };
  };
  const pick = (next: { row: number; column: number } | null): void => {
    if (next?.row !== picked?.row || next?.column !== picked?.column) setPicked(next);
  };
  const move = (event: PointerEvent): void => {
    const held = hold.current;
    if (held !== null && standing) {
      const far = event.clientX - held.x;
      if (Math.abs(far) > 3) held.moved = true;
      if (held.moved) {
        turn.set(clamp(held.turn + far * 0.2, -26, 48));
        return;
      }
    }
    pick(find(event));
  };
  const key = (event: KeyboardEvent): void => {
    const now = picked ?? { row: 0, column: 0 };
    const to: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    const way = to[event.key];
    if (way === undefined) return;
    event.preventDefault();
    pick(picked === null ? now : { row: clamp(now.row + way[0], 0, rows.length - 1), column: clamp(now.column + way[1], 0, columns - 1) });
  };
  const told = picked === null ? undefined : rows[picked.row];
  const count = picked === null ? 0 : (told?.counts[picked.column] ?? 0);
  return (
    <div className="skyline">
      <div className="chips" role="group" aria-label="How to show the night">
        <button type="button" className="chip" aria-pressed={!standing} onClick={() => stand(false)}>
          Flat
        </button>
        <button type="button" className="chip" aria-pressed={standing} onClick={() => stand(true)}>
          Skyline
        </button>
        <p aria-live="polite">
          {picked === null || told === undefined
            ? standing ? "Drag to walk round it." : "Point at a square, or use the arrow keys."
            : `${told.who}, ${times[picked.column]}: ${count} ${count === 1 ? "line" : "lines"}`}
        </p>
      </div>
      <div
        ref={box}
        className="skyline-board"
        data-standing={standing}
        tabIndex={0}
        role="application"
        aria-label={`Log lines of each of the crew, every ${step} minutes. Arrow keys read a square.`}
        onKeyDown={key}
        onPointerMove={move}
        onPointerLeave={() => hold.current === null && pick(null)}
        onPointerDown={(event) => {
          hold.current = { x: event.clientX, turn: turn.get(), moved: false };
          if (standing) event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={() => {
          hold.current = null;
        }}
        onPointerCancel={() => {
          hold.current = null;
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
      </div>
    </div>
  );
}
