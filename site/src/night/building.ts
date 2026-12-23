// The building: one instanced mesh, one window per control of the measured screens.
import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, BoxGeometry } from "three";

export type Palette = Record<"night" | "deep" | "wall" | "lamp" | "copper" | "copperDark" | "copperLit" | "dawn" | "moon" | "moonSoft" | "refuse", Color>;

export const COLUMNS = 34;
const STEP_X = 1;
const STEP_Y = 1.25;
export const GROUND = 6.4;
export const DEPTH = 13;
export const WIDTH = COLUMNS * STEP_X + 1.6;

type Pane = { kind: string; x: number; y: number; lit: number; goal: number; wait: number };

export type Building = {
  group: Group;
  height: number;
  /** The first window of the biggest dark bay: the camera looks at it at midnight. */
  darkSpot: { x: number; y: number };
  set(state: { lamp: boolean; power: boolean; earned: number }, instant: boolean): void;
  /** Moves the lights on by some milliseconds. True while something still changes. */
  tick(ms: number): boolean;
};

export function makeBuilding(floors: string[], palette: Palette): Building {
  const rows: { kind: string; column: number; row: number }[] = [];
  let row = 0;
  let spot = { size: 0, column: 0, row: 0 };
  const ledges: number[] = [];
  for (const floor of floors) {
    let at = 0;
    for (const bay of floor.split(" ")) {
      if (/^d+$/.test(bay) && bay.length > spot.size) {
        spot = { size: bay.length, column: (at + Math.floor(bay.length / 2)) % COLUMNS, row: row + Math.floor((at + bay.length / 2) / COLUMNS) };
      }
      for (const kind of bay) {
        rows.push({ kind, column: at % COLUMNS, row: row + Math.floor(at / COLUMNS) });
        at += 1;
      }
    }
    row += Math.ceil(at / COLUMNS);
    ledges.push(row);
    row += 0.7;
  }
  const height = GROUND + row * STEP_Y + 1.6;
  const place = (column: number, line: number): { x: number; y: number } => ({
    x: (column - (COLUMNS - 1) / 2) * STEP_X,
    y: height - 1.7 - line * STEP_Y,
  });

  const group = new Group();
  const paint = (color: Color): MeshBasicMaterial => new MeshBasicMaterial({ color });
  const box = (w: number, h: number, d: number, color: Color, x: number, y: number, z: number): Mesh => {
    const shade = (by: number): MeshBasicMaterial => paint(color.clone().multiplyScalar(by));
    // Folded paper, no lamps in the scene: each side has its own shade.
    const mesh = new Mesh(new BoxGeometry(w, h, d), [shade(0.62), shade(0.5), shade(1.25), shade(0.4), shade(1), shade(0.5)]);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const upper = height - GROUND;
  box(WIDTH, upper, DEPTH, palette.wall, 0, GROUND + upper / 2, -DEPTH / 2);
  box(WIDTH + 1, 0.5, DEPTH + 1, palette.wall, 0, height + 0.25, -DEPTH / 2 + 0.2);
  for (const line of ledges.slice(0, -1)) {
    box(WIDTH + 0.3, 0.22, 0.5, palette.wall, 0, place(0, line).y + 0.35, 0.1);
  }
  // A roof with a chimney and a water tank, so that it reads as a house and not as a chart.
  box(5, 2.6, 4, palette.wall, -9, height + 1.8, -6);
  box(1.3, 3.8, 1.3, palette.wall, 10, height + 2.3, -5);

  const panes: Pane[] = rows.map(({ kind, column, row: line }, at) => ({
    kind,
    ...place(column, line),
    lit: 0,
    goal: 0,
    wait: ((at * 37) % 97) / 97,
  }));
  const windows = new InstancedMesh(new PlaneGeometry(0.68, 0.92), new MeshBasicMaterial(), panes.length);
  const matrix = new Matrix4();
  panes.forEach((pane, at) => {
    windows.setMatrixAt(at, matrix.makeTranslation(pane.x, pane.y, 0.03));
  });
  group.add(windows);

  const dark = palette.deep;
  const unsure = palette.deep.clone().lerp(palette.wall, 0.5);
  const mixed = new Color();
  const colour = (pane: Pane, at: number): void => {
    windows.setColorAt(at, mixed.copy(pane.kind === "u" ? unsure : dark).lerp(palette.lamp, pane.lit));
  };
  panes.forEach(colour);

  const earned = panes.filter((pane) => pane.kind === "o");
  return {
    group,
    height,
    darkSpot: place(spot.column, spot.row),
    set({ lamp, power, earned: share }, instant) {
      const upTo = Math.round(earned.length * share);
      let nth = 0;
      for (const pane of panes) {
        const mine = pane.kind === "l" || (pane.kind === "o" && nth++ < upTo);
        const goal = power && (lamp || mine) ? 1 : 0;
        if (goal === pane.goal && !instant) continue;
        pane.goal = goal;
        // A cut takes everything at once. Light comes and goes window by window.
        pane.wait = power ? (((pane.x * 13.7 + pane.y * 7.3) % 1) + 1) % 1 : 0;
        if (instant || !power) pane.lit = goal;
      }
      panes.forEach(colour);
      if (windows.instanceColor !== null) windows.instanceColor.needsUpdate = true;
    },
    tick(ms) {
      let busy = false;
      panes.forEach((pane, at) => {
        if (pane.lit === pane.goal) return;
        busy = true;
        if (pane.wait > 0) {
          pane.wait -= ms / 900;
          return;
        }
        const by = ms / 420;
        pane.lit = pane.goal > pane.lit ? Math.min(1, pane.lit + by) : Math.max(0, pane.lit - by);
        colour(pane, at);
      });
      if (busy && windows.instanceColor !== null) windows.instanceColor.needsUpdate = true;
      return busy;
    },
  };
}
