import { countOf, type Floor } from "./facts.ts";

const COLUMNS = 36;
const STEP = 10;
const LABEL = 16;

/** The building, drawn flat: one window per control, floor by floor. It is also the picture when there is no 3D. */
export function Facade({ floors }: { floors: Floor[] }) {
  let y = 0;
  const drawn = floors.map((floor) => {
    const bays = floor.windows.split(" ");
    const top = y + LABEL;
    let at = 0;
    const panes = bays.flatMap((bay, bayAt) =>
      [...bay].map((kind) => {
        const x = (at % COLUMNS) * STEP;
        const row = Math.floor(at / COLUMNS);
        at += 1;
        return { kind, x, y: top + row * 12, bay: bayAt };
      }),
    );
    y = top + Math.ceil(at / COLUMNS) * 12 + 6;
    return { floor, panes, label: top - 5 };
  });
  return (
    <svg className="facade-flat" viewBox={`-10 -14 ${COLUMNS * STEP + 17} ${y + 24}`} aria-hidden="true">
      <rect className="wall" x={-10} y={-14} width={COLUMNS * STEP + 17} height={y + 24} />
      {drawn.map(({ floor, panes, label }) => (
        <g key={floor.path + floor.at}>
          <text x={0} y={label}>
            {floor.name}
          </text>
          {panes.map((pane) => (
            <rect key={`${pane.x}-${pane.y}`} className={pane.kind} x={pane.x} y={pane.y} width={7} height={9} />
          ))}
        </g>
      ))}
    </svg>
  );
}

export function Counted({ floors }: { floors: Floor[] }) {
  const lit = countOf(floors, "l", "o");
  const dark = countOf(floors, "d");
  return (
    <p className="counted">
      <strong>{lit + dark}</strong> controls on {floors.length} real screens of a budget app. A mouse can press all of
      them. A keyboard gets to <strong>{lit}</strong>. The other <strong>{dark}</strong> stay dark.
    </p>
  );
}
