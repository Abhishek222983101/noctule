// TorchMap, from TorchReveal by rmahammad: https://21st.dev/@rmahammad/components/torch-reveal
// Torch Reveal is from Motiq (https://motiq.dev/components/torch-reveal), MIT licensed.
// Fitted to the report: the lamp shows what is left of the app for a keyboard. Two plain buttons do the same without it.
import { type PointerEvent, useEffect, useRef, useState } from "react";

export type MapFloor = { name: string; windows: string };
type Mode = "mouse" | "lamp" | "keyboard";

const COLUMNS = 26;
const WORDS: Record<Mode, string> = { mouse: "With a mouse", lamp: "Hold a lamp to it", keyboard: "Without a mouse" };

/** One window per control. A path per kind, so that hundreds of windows stay a handful of elements. */
function Windows({ windows, layer }: { windows: string; layer: "mouse" | "keyboard" }) {
  const panes = [...windows.replaceAll(" ", "")];
  const paths: Record<string, string> = {};
  panes.forEach((kind, at) => {
    const name = layer === "mouse" ? "m" : kind;
    paths[name] = `${paths[name] ?? ""}M${(at % COLUMNS) * 10 + 1} ${Math.floor(at / COLUMNS) * 13 + 1}h7v10h-7z`;
  });
  return (
    <svg viewBox={`0 0 ${COLUMNS * 10} ${Math.ceil(panes.length / COLUMNS) * 13 + 1}`} aria-hidden="true">
      {Object.entries(paths).map(([kind, d]) => (
        <path key={kind} data-kind={kind} d={d} />
      ))}
    </svg>
  );
}

function Layer({ floors, layer }: { floors: MapFloor[]; layer: "mouse" | "keyboard" }) {
  return (
    <div className="floors">
      {floors.map((floor, at) => {
        const count = (kinds: string): number => [...floor.windows].filter((one) => kinds.includes(one)).length;
        return (
          <div key={`${at}-${floor.name}`}>
            <p>
              <b>{floor.name}</b> <span>{layer === "mouse" ? count("lod") : `${count("lo")} of ${count("lod")}`}</span>
            </p>
            <Windows windows={floor.windows} layer={layer} />
          </div>
        );
      })}
    </div>
  );
}

/** Follows the hand like something held, not like something glued to it. */
function step(at: { x: number; v: number }, to: number, dt: number): number {
  at.v += (-260 * (at.x - to) - 24 * at.v) * dt;
  at.x += at.v * dt;
  return at.x;
}

export function TorchMap({ floors }: { floors: MapFloor[] }) {
  const [mode, setMode] = useState<Mode>("keyboard");
  const [canHold, setCanHold] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const hand = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setCanHold(true);
    setMode("lamp");
  }, []);

  useEffect(() => {
    const box = root.current;
    const layer = top.current;
    if (mode !== "lamp" || box === null || layer === null) return;
    const x = { x: box.clientWidth * 0.34, v: 0 };
    const y = { x: box.clientHeight * 0.4, v: 0 };
    let frame = 0;
    let last = performance.now();
    let seen = true;
    const draw = (now: number): void => {
      const dt = Math.min(0.016, (now - last) / 1000);
      last = now;
      const to = hand.current ?? { x: box.clientWidth * 0.34, y: box.clientHeight * 0.4 };
      const moved = Math.abs(x.x - to.x) + Math.abs(y.x - to.y) + Math.abs(x.v) + Math.abs(y.v) > 0.2;
      if (moved || layer.style.getPropertyValue("--x") === "") {
        layer.style.setProperty("--x", `${step(x, to.x, dt).toFixed(1)}px`);
        layer.style.setProperty("--y", `${step(y, to.y, dt).toFixed(1)}px`);
      }
      if (seen) frame = requestAnimationFrame(draw);
    };
    const watch = new IntersectionObserver(([entry]) => {
      seen = entry?.isIntersecting ?? false;
      cancelAnimationFrame(frame);
      if (seen) frame = requestAnimationFrame(draw);
    });
    watch.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [mode]);

  const track = (event: PointerEvent<HTMLDivElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    hand.current = { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const modes: Mode[] = canHold ? ["mouse", "lamp", "keyboard"] : ["mouse", "keyboard"];
  return (
    <div className="torch" data-mode={mode}>
      <div className="chips" role="group" aria-label="What the map shows">
        {modes.map((one) => (
          <button key={one} type="button" className="chip" aria-pressed={mode === one} onClick={() => setMode(one)}>
            {WORDS[one]}
          </button>
        ))}
      </div>
      <div ref={root} className="torch-map" onPointerMove={track} onPointerDown={track}>
        <div aria-hidden={mode !== "mouse"}>
          <Layer floors={floors} layer="mouse" />
        </div>
        <div ref={top} className="torch-top" aria-hidden={mode === "mouse"}>
          <Layer floors={floors} layer="keyboard" />
        </div>
      </div>
    </div>
  );
}
