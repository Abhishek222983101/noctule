// The building: one instanced mesh, one window per control of the measured screens.
import { AdditiveBlending, BoxGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { css, dice, drawn, fibres, glass, glow, sheet } from "./paper.ts";

export type Palette = Record<"night" | "deep" | "wall" | "lamp" | "copper" | "copperDark" | "copperLit" | "dawn" | "moon" | "moonSoft" | "refuse", Color>;

export const COLUMNS = 34;
const STEP_X = 1;
const STEP_Y = 1.25;
export const GROUND = 6.4;
export const DEPTH = 13;
export const WIDTH = COLUMNS * STEP_X + 1.6;

const GLASS_KINDS = 4;
// How far the lights in the wet street are stretched towards the reader.
const MIRROR = 0.62;

type Pane = { kind: string; x: number; y: number; lit: number; goal: number; wait: number; style: number; nth: number };

export type Building = {
  group: Group;
  height: number;
  /** The first window of the biggest dark bay: the camera looks at it at midnight. */
  darkSpot: { x: number; y: number };
  set(state: { lamp: boolean; power: boolean; earned: number }, instant: boolean): void;
  /** Moves the lights on by some milliseconds. True while something still changes. */
  tick(ms: number): boolean;
  /** Night to sunrise: the paper takes the colour of the sky. */
  daylight(share: number): void;
};

// The front as one drawing: courses of brick, a frame and a sill for each window, the shadow they throw, and the
// weather of a hundred years. One picture on one wall.
function front(panes: Pane[], ledges: number[], upper: number, palette: Palette) {
  const scale = Math.min(46, 2040 / Math.max(WIDTH, upper));
  const w = WIDTH * scale;
  const h = upper * scale;
  const left = (x: number): number => (x + WIDTH / 2) * scale;
  const top = (y: number): number => (GROUND + upper - y) * scale;
  return drawn(w, h, (ink) => {
    const wall = ink.createLinearGradient(0, 0, w, h);
    wall.addColorStop(0, css(palette.wall, 1.28));
    wall.addColorStop(0.5, css(palette.wall));
    wall.addColorStop(1, css(palette.wall, 0.72));
    ink.fillStyle = wall;
    ink.fillRect(0, 0, w, h);
    const next = dice(11);
    const course = scale * 0.25;
    const brick = scale * 0.62;
    for (let line = 0; line * course < h; line += 1) {
      for (let n = -1; n * brick < w; n += 1) {
        const tone = next();
        if (tone > 0.62) continue;
        ink.fillStyle = tone < 0.3 ? `rgb(6 9 30 / ${0.06 + tone * 0.4})` : `rgb(190 200 255 / ${(tone - 0.28) * 0.16})`;
        ink.fillRect(n * brick + (line % 2) * brick * 0.5 + 1, line * course + 1, brick - 1.6, course - 1.6);
      }
      ink.fillStyle = "rgb(6 9 30 / 0.13)";
      ink.fillRect(0, line * course, w, 0.9);
    }
    // Corner stones, left and right.
    for (let stone = 0; stone * course * 3 < h; stone += 1) {
      const wide = scale * (stone % 2 === 0 ? 0.9 : 0.6);
      ink.fillStyle = css(palette.wall, 1.42);
      ink.fillRect(0, stone * course * 3 + 1, wide, course * 3 - 2.5);
      ink.fillStyle = css(palette.wall, 1.02);
      ink.fillRect(w - wide, stone * course * 3 + 1, wide, course * 3 - 2.5);
    }
    for (const pane of panes) {
      const x = left(pane.x);
      const y = top(pane.y);
      const a = scale * 0.34;
      const b = scale * 0.46;
      // Rain has run down from under the sill.
      const rain = ink.createLinearGradient(0, y + b, 0, y + b + scale * 0.75);
      rain.addColorStop(0, "rgb(5 7 26 / 0.42)");
      rain.addColorStop(1, "rgb(5 7 26 / 0)");
      ink.fillStyle = rain;
      ink.fillRect(x - a, y + b, a * 2, scale * 0.75);
      ink.fillStyle = "rgb(4 6 22 / 0.55)";
      ink.fillRect(x - a - scale * 0.03, y - b - scale * 0.05, a * 2 + scale * 0.13, b * 2 + scale * 0.13);
      ink.fillStyle = css(palette.wall, 1.7);
      ink.fillRect(x - a - scale * 0.07, y - b - scale * 0.07, a * 2 + scale * 0.14, b * 2 + scale * 0.1);
      ink.fillStyle = css(palette.wall, 2.05);
      ink.fillRect(x - a - scale * 0.12, y + b, a * 2 + scale * 0.24, scale * 0.08);
      ink.fillStyle = css(palette.wall, 1.5);
      ink.fillRect(x - a - scale * 0.05, y - b - scale * 0.13, a * 2 + scale * 0.1, scale * 0.07);
    }
    // Each ledge throws a shadow down the wall.
    for (const y of ledges) {
      const under = ink.createLinearGradient(0, top(y), 0, top(y) + scale * 0.7);
      under.addColorStop(0, "rgb(4 6 22 / 0.62)");
      under.addColorStop(1, "rgb(4 6 22 / 0)");
      ink.fillStyle = under;
      ink.fillRect(0, top(y), w, scale * 0.7);
    }
    // Two drainpipes.
    for (const x of [0.021, 0.979]) {
      ink.fillStyle = css(palette.copperDark, 0.5);
      ink.fillRect(w * x - 3, 0, 6, h);
      ink.fillStyle = css(palette.copperDark, 0.85);
      ink.fillRect(w * x - 3, 0, 1.6, h);
    }
    const foot = ink.createLinearGradient(0, h * 0.6, 0, h);
    foot.addColorStop(0, "rgb(4 6 22 / 0)");
    foot.addColorStop(1, "rgb(4 6 22 / 0.42)");
    ink.fillStyle = foot;
    ink.fillRect(0, 0, w, h);
    fibres(ink, w, h, 3, 1.1);
  });
}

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
  const card = sheet(19);
  const inks: { ink: MeshBasicMaterial; own: Color }[] = [];
  const paint = (color: Color): MeshBasicMaterial => {
    const ink = new MeshBasicMaterial({ color, map: card });
    inks.push({ ink, own: color.clone() });
    return ink;
  };
  const box = (w: number, h: number, d: number, color: Color, x: number, y: number, z: number): Mesh => {
    const shade = (by: number): MeshBasicMaterial => paint(color.clone().multiplyScalar(by));
    // Folded paper, no lamps in the scene: each side has its own shade.
    const mesh = new Mesh(new BoxGeometry(w, h, d), [shade(0.62), shade(0.5), shade(1.25), shade(0.4), shade(1), shade(0.5)]);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const upper = height - GROUND;
  const house = box(WIDTH, upper, DEPTH, palette.wall, 0, GROUND + upper / 2, -DEPTH / 2);
  box(WIDTH + 1, 0.5, DEPTH + 1, palette.wall, 0, height + 0.25, -DEPTH / 2 + 0.2);
  for (const line of ledges.slice(0, -1)) {
    box(WIDTH + 0.3, 0.22, 0.5, palette.wall, 0, place(0, line).y + 0.35, 0.1);
  }
  // A roof with a chimney and a water tank, so that it reads as a house and not as a chart.
  box(5, 2.6, 4, palette.wall, -9, height + 1.8, -6);
  box(1.3, 3.8, 1.3, palette.wall, 10, height + 2.3, -5);
  box(1.7, 0.4, 1.7, palette.wall, 10, height + 4.3, -5);
  box(0.12, 5, 0.12, palette.moonSoft.clone().multiplyScalar(0.5), 3.4, height + 2.6, -4);
  for (const [y, w] of [[4.5, 2.6], [3.8, 2], [3.1, 1.4]] as const) {
    box(w, 0.09, 0.09, palette.moonSoft.clone().multiplyScalar(0.5), 3.4, height + y, -4);
  }
  // Teeth under the roof, like the edge of a cut sheet.
  for (let tooth = 0; tooth < 36; tooth += 1) box(0.42, 0.5, 0.3, palette.wall, -WIDTH / 2 + 0.6 + tooth * ((WIDTH - 1.2) / 35), height - 0.24, 0.16);

  const panes: Pane[] = rows.map(({ kind, column, row: line }, at) => ({
    kind,
    ...place(column, line),
    lit: 0,
    goal: 0,
    wait: ((at * 37) % 97) / 97,
    style: [0, 1, 0, 2, 1, 0, 3, 0, 2, 0, 1][(at * 7 + line) % 11] ?? 0,
    nth: 0,
  }));
  const wallInk = new MeshBasicMaterial({ map: front(panes, ledges.slice(0, -1).map((line) => place(0, line).y + 0.24), upper, palette) });
  inks.push({ ink: wallInk, own: new Color(1, 1, 1) });
  // Side 4 of a box looks at the reader.
  (house.material as MeshBasicMaterial[])[4] = wallInk;
  const matrix = new Matrix4();
  const shape = new PlaneGeometry(0.68, 0.92);
  const windows = Array.from({ length: GLASS_KINDS }, (_, style) => {
    const mine = panes.filter((pane) => pane.style === style);
    const mesh = new InstancedMesh(shape, new MeshBasicMaterial({ map: glass(style), side: DoubleSide }), Math.max(1, mine.length));
    mine.forEach((pane, nth) => {
      pane.nth = nth;
      mesh.setMatrixAt(nth, matrix.makeTranslation(pane.x, pane.y, 0.05));
    });
    mesh.count = mine.length;
    group.add(mesh);
    return mesh;
  });
  // The light a window throws on the wall around it, and again, long and soft, in the wet street.
  const lightInk = { map: glow(), blending: AdditiveBlending, transparent: true, depthWrite: false };
  const halos = new InstancedMesh(new PlaneGeometry(3.1, 3.5), new MeshBasicMaterial(lightInk), panes.length);
  const puddles = new InstancedMesh(new PlaneGeometry(1.5, 5.4), new MeshBasicMaterial({ ...lightInk, side: DoubleSide }), panes.length);
  panes.forEach((pane, at) => {
    halos.setMatrixAt(at, matrix.makeTranslation(pane.x, pane.y, 0.12));
    puddles.setMatrixAt(at, matrix.makeTranslation(pane.x, -pane.y * MIRROR - 1, 0.4));
  });
  halos.renderOrder = 2;
  puddles.renderOrder = 0;
  group.add(halos, puddles);

  const dark = palette.deep;
  const unsure = palette.deep.clone().lerp(palette.wall, 0.5);
  const mixed = new Color();
  // Three lamps' worth of warm, so the front is a house and not a grid.
  const bright = [palette.lamp, palette.lamp.clone().lerp(palette.copperLit, 0.22), palette.lamp.clone().multiplyScalar(0.9)];
  const colour = (pane: Pane, at: number): void => {
    windows[pane.style]?.setColorAt(pane.nth, mixed.copy(pane.kind === "u" ? unsure : dark).lerp(bright[at % 3] ?? palette.lamp, pane.lit));
    // Not every lamp is as bright as the next.
    const strong = 0.055 + ((at * 29) % 13) / 260;
    halos.setColorAt(at, mixed.copy(palette.lamp).multiplyScalar(pane.lit * strong));
    puddles.setColorAt(at, mixed.copy(palette.lamp).multiplyScalar(pane.lit * strong * 2.2));
  };
  const show = (): void => {
    for (const mesh of [...windows, halos, puddles]) if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
  };
  panes.forEach(colour);
  const day = new Color(1.32, 1.02, 0.96);
  const tint = new Color();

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
      show();
    },
    daylight(share) {
      tint.setRGB(1, 1, 1).lerp(day, share);
      for (const { ink, own } of inks) ink.color.copy(own).multiply(tint);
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
      if (busy) show();
      return busy;
    },
  };
}
