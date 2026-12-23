// The house: brick, stone and glass, one window per control of the measured screens. Which ones are lit is data.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, Color, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Vector2,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Kit, type Stuffs } from "./kit.ts";
import { drawn, glass, glow } from "./surfaces.ts";

export type Palette = Record<"night" | "deep" | "wall" | "lamp" | "copper" | "copperDark" | "copperLit" | "dawn" | "moon" | "moonSoft" | "refuse" | "paper", Color>;

export const COLUMNS = 34;
const STEP_Y = 1.25;
export const GROUND = 6.4;
export const DEPTH = 13;
export const WIDTH = 35.6;
// Seven bays over seven rooms. The one in the middle is the stairs.
const BAYS = [5, 5, 5, 4, 5, 5, 5];
const BAY = WIDTH / BAYS.length;
const GLASS_KINDS = 4;

type Pane = { kind: string; x: number; y: number; lit: number; goal: number; wait: number; style: number; nth: number };

export type House = {
  group: Group;
  height: number;
  /** The first window of the biggest dark bay. */
  darkSpot: { x: number; y: number };
  set(state: { lamp: boolean; power: boolean; earned: number }, instant: boolean): void;
  /** Moves the lights on by some milliseconds. True while something still changes. */
  tick(ms: number): boolean;
  /** Night to sunrise: the dark glass takes the colour of the sky. */
  daylight(share: number): void;
  /** From inside a room nobody sees the floors above it. */
  above(seen: boolean): void;
};

const columnX = (column: number): number => {
  let left = column;
  for (const [n, many] of BAYS.entries()) {
    if (left < many) return -WIDTH / 2 + BAY * (n + 0.5) + (left - (many - 1) / 2) * (many === 4 ? 1.06 : 0.9);
    left -= many;
  }
  return 0;
};

export function makeHouse(floors: string[], palette: Palette, stuffs: Stuffs): House {
  const rows: { kind: string; column: number; row: number }[] = [];
  let row = 0;
  let spot = { size: 0, column: 0, row: 0 };
  const ledges: number[] = [];
  const blind: { column: number; row: number }[] = [];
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
    // Where a screen has no more controls the wall has a walled-up window, as old houses do.
    for (let n = at; n % COLUMNS !== 0; n += 1) blind.push({ column: n % COLUMNS, row: row + Math.floor(n / COLUMNS) });
    row += Math.ceil(at / COLUMNS);
    ledges.push(row);
    row += 0.7;
  }
  const height = GROUND + row * STEP_Y + 1.6;
  const place = (column: number, line: number): { x: number; y: number } => ({ x: columnX(column), y: height - 1.7 - line * STEP_Y });
  const upper = height - GROUND;
  const group = new Group();
  const c = (hex: string): Color => new Color(hex);
  const red = palette.wall.clone().multiplyScalar(2.1);
  const stone = c("#8d8778");
  const slate = c("#2f3633");
  const steel = c("#4a504c");

  const kit = new Kit(stuffs);
  kit.box(WIDTH, upper, DEPTH, "brick", red, [0, GROUND + upper / 2, -DEPTH / 2], [0, 0, 0], 0.01);
  kit.box(WIDTH, GROUND, DEPTH - 5.1, "brick", red.clone().multiplyScalar(0.7), [0, GROUND / 2, -5.1 - (DEPTH - 5.1) / 2], [0, 0, 0], 0.01);
  // Piers between the bays carry the eye up.
  for (let n = 0; n <= 7; n += 1) kit.box(n === 0 || n === 7 ? 0.66 : 0.4, upper - 0.8, 0.3, "brick", red.clone().multiplyScalar(1.12), [-WIDTH / 2 + BAY * n + (n === 0 ? 0.22 : n === 7 ? -0.22 : 0), GROUND + upper / 2, 0.1], [0, 0, 0], 0.03);
  for (const line of ledges.slice(0, -1)) {
    const y = place(0, line).y + 0.34;
    kit.box(WIDTH + 0.5, 0.16, 0.62, "plaster", stone, [0, y + 0.1, 0.12], [0, 0, 0], 0.05).box(WIDTH + 0.2, 0.2, 0.4, "plaster", stone.clone().multiplyScalar(0.8), [0, y - 0.07, 0.1], [0, 0, 0], 0.03);
  }
  // The name over the ground floor.
  kit.box(WIDTH + 0.5, 1.15, 0.5, "plaster", c("#24342d"), [0, GROUND + 0.72, 0.18], [0, 0, 0], 0.04);
  kit.box(WIDTH + 0.9, 0.17, 0.95, "plaster", stone, [0, GROUND + 1.38, 0.3], [0, 0, 0], 0.05).box(WIDTH + 0.7, 0.14, 0.7, "plaster", stone, [0, GROUND + 0.1, 0.25], [0, 0, 0], 0.05);
  // The cornice: brackets, a deep shelf, a parapet with stone caps.
  kit.box(WIDTH + 0.6, 0.5, 0.6, "plaster", stone.clone().multiplyScalar(0.8), [0, height - 0.55, 0.12], [0, 0, 0], 0.05);
  for (let n = 0; n < 42; n += 1) kit.box(0.26, 0.52, 0.62, "plaster", stone, [-WIDTH / 2 + 0.4 + n * ((WIDTH - 0.8) / 41), height - 0.22, 0.48], [0, 0, 0], 0.05);
  kit.box(WIDTH + 1.7, 0.24, 1.75, "plaster", stone, [0, height + 0.12, 0.35], [0, 0, 0], 0.07).box(WIDTH + 2.1, 0.17, 2.1, "plaster", stone.clone().multiplyScalar(1.1), [0, height + 0.33, 0.35], [0, 0, 0], 0.06);
  for (const side of [-1, 1]) kit.box(1.2, 0.4, DEPTH, "plaster", stone, [side * (WIDTH / 2 + 0.2), height + 0.2, -DEPTH / 2], [0, 0, 0], 0.07);
  kit.box(WIDTH + 0.4, 1.1, 0.5, "brick", red, [0, height + 0.9, -0.1], [0, 0, 0], 0.03).box(WIDTH + 0.7, 0.16, 0.75, "plaster", stone, [0, height + 1.5, -0.1], [0, 0, 0], 0.05);
  for (const side of [-1, 1]) kit.box(0.5, 1.1, DEPTH, "brick", red, [side * WIDTH / 2, height + 0.9, -DEPTH / 2], [0, 0, 0], 0.03).box(0.75, 0.16, DEPTH, "plaster", stone, [side * WIDTH / 2, height + 1.5, -DEPTH / 2], [0, 0, 0], 0.05);
  for (let n = 0; n <= 7; n += 1) kit.box(0.7, 1.7, 0.75, "brick", red, [-WIDTH / 2 + BAY * n, height + 1.15, -0.1], [0, 0, 0], 0.03).box(0.95, 0.18, 1, "plaster", stone, [-WIDTH / 2 + BAY * n, height + 2.08, -0.1], [0, 0, 0], 0.06);
  // The gable in the middle, for the bat.
  kit.box(4.4, 1.5, 0.6, "brick", red, [0, height + 2.1, -0.1], [0, 0, 0], 0.03).box(4.9, 0.2, 0.9, "plaster", stone, [0, height + 2.95, -0.1], [0, 0, 0], 0.06);
  // On the roof: a stair hut, chimneys, an aerial, and a water tank on legs.
  kit.box(5, 3.4, 4, "brick", red.clone().multiplyScalar(0.85), [-9.5, height + 2.2, -7], [0, 0, 0], 0.03).box(5.5, 0.24, 4.5, "plaster", slate, [-9.5, height + 4, -7], [0, 0, 0], 0.05).box(1.1, 2, 0.1, "wood", c("#2f4a3f"), [-9.5, height + 1.9, -4.96]);
  for (const [x, z, h] of [[-14.6, -5, 3.2], [2.6, -8, 3.8], [15.2, -6, 3]] as const) {
    kit.box(1.9, h, 1.2, "brick", red.clone().multiplyScalar(0.92), [x, height + h / 2 + 0.4, z], [0, 0, 0], 0.03).box(2.2, 0.22, 1.5, "plaster", stone, [x, height + h + 0.45, z], [0, 0, 0], 0.05);
    for (const pot of [-0.5, 0, 0.5]) kit.add(new CylinderGeometry(0.17, 0.21, 0.62, 14), "plaster", c("#7a4d3a"), [x + pot, height + h + 0.85, z]);
  }
  const tx = 8.8;
  const tz = -6;
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) kit.rod([tx + x * 1.5, height + 0.4, tz + z * 1.5], [tx + x * 1.1, height + 3.9, tz + z * 1.1], 0.1, "metal", steel);
  for (const z of [-1, 1]) kit.rod([tx - 1.45, height + 0.9, tz + z * 1.4], [tx + 1.15, height + 3.6, tz + z * 1.15], 0.05, "metal", steel).rod([tx + 1.45, height + 0.9, tz + z * 1.4], [tx - 1.15, height + 3.6, tz + z * 1.15], 0.05, "metal", steel);
  kit.add(new CylinderGeometry(1.95, 1.95, 0.2, 28), "metal", steel, [tx, height + 4, tz]);
  for (let n = 0; n < 26; n += 1) {
    const a = (n / 26) * Math.PI * 2;
    kit.box(0.42, 3.1, 0.1, "wood", c("#8b6b4f").multiplyScalar(0.8 + ((n * 7) % 5) * 0.08), [tx + Math.sin(a) * 1.72, height + 5.6, tz + Math.cos(a) * 1.72], [0, a, 0], 0.03);
  }
  for (const y of [4.5, 5.5, 6.6]) kit.add(new CylinderGeometry(1.8, 1.8, 0.09, 36, 1, true), "metal", steel, [tx, height + y, tz]);
  kit.add(new LatheGeometry([new Vector2(2.1, 0), new Vector2(2, 0.12), new Vector2(0.12, 1.5), new Vector2(0, 1.75)], 30), "metal", c("#5c4c42"), [tx, height + 7.15, tz]);
  kit.rod([-3.4, height + 0.6, -4], [-3.4, height + 6.4, -4], 0.05, "metal", steel);
  for (const [y, w] of [[6, 1.5], [5.4, 1.15], [4.8, 0.8]] as const) kit.rod([-3.4 - w, height + y, -4], [-3.4 + w, height + y, -4], 0.03, "metal", steel);
  // Rain pipes.
  for (const x of [-WIDTH / 2 + 0.75, WIDTH / 2 - 0.75]) kit.rod([x, GROUND + 1.4, 0.32], [x, height - 0.8, 0.32], 0.09, "metal", c("#2c3a34"), 10);
  // A lean-to on the right: that is where the fuses are.
  const lx = WIDTH / 2 + 3.4;
  kit.box(6, 5.4, 6, "brick", red.clone().multiplyScalar(0.82), [lx, 2.7, -3.6], [0, 0, 0], 0.02).box(6.6, 0.3, 6.7, "plaster", slate, [lx, 5.52, -3.5], [0.03, 0, 0], 0.05).box(6.2, 0.6, 6.2, "plaster", stone.clone().multiplyScalar(0.7), [lx, 0.3, -3.6], [0, 0, 0], 0.05);
  // Houses next door, asleep.
  const next = new Kit(stuffs);
  const asleep = c("#3a2c25");
  next.box(24, 33, 14, "brick", asleep, [-WIDTH / 2 - 16.5, 16.5, -13], [0, 0, 0], 0.02).box(25, 0.8, 15, "plaster", c("#4d4a42"), [-WIDTH / 2 - 16.5, 33.2, -12.8], [0, 0, 0], 0.08);
  next.box(22, 25, 14, "brick", c("#33302a"), [WIDTH / 2 + 18.5, 12.5, -14], [0, 0, 0], 0.02).box(23, 0.8, 15, "plaster", c("#4d4a42"), [WIDTH / 2 + 18.5, 25.2, -13.8], [0, 0, 0], 0.08).box(3, 4, 2, "brick", asleep, [WIDTH / 2 + 23, 27.4, -14]);
  for (const [cx, wide, tall, z] of [[-WIDTH / 2 - 16.5, 24, 33, -5.95], [WIDTH / 2 + 18.5, 22, 25, -6.95]] as const) {
    for (let y = 5; y < tall - 2; y += 3.6) for (let x = -wide / 2 + 2; x < wide / 2 - 1; x += 2.9) next.box(1.25, 1.9, 0.1, "gloss", c("#0f1916"), [cx + x, y, z], [0, 0, 0], 0.02).box(1.55, 0.16, 0.3, "plaster", c("#5a564c"), [cx + x, y - 1.02, z + 0.06], [0, 0, 0], 0.03).box(1.5, 0.2, 0.2, "plaster", c("#5a564c"), [cx + x, y + 1.06, z + 0.03], [0, 0, 0], 0.03);
  }
  group.add(kit.done(), next.done());

  // Letters: the name in stone, and an old painted sign on the side wall.
  const letters = (w: number, h: number, scale: number, draw: Parameters<typeof drawn>[2], opacity: number): Mesh => {
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: drawn(w * scale, h * scale, draw), transparent: true, opacity, roughness: 0.95, depthWrite: false }));
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const sign = letters(14, 1, 100, (d) => {
    d.fillStyle = "#e9e4d4"; d.textAlign = "center"; d.textBaseline = "middle";
    d.font = "600 78px Georgia, serif";
    "NOCTULE".split("").forEach((letter, n) => d.fillText(letter, 700 + (n - 3) * 150, 54));
  }, 0.95);
  sign.position.set(0, GROUND + 0.74, 0.45);
  const old = letters(DEPTH - 1.5, 36, 26, (d) => {
    d.fillStyle = "#e9e4d4"; d.textAlign = "center"; d.textBaseline = "middle";
    d.font = "700 118px Georgia, serif";
    "NOCTULE".split("").forEach((letter, n) => d.fillText(letter, 150, 80 + n * 118));
    d.fillRect(26, 4, 247, 6); d.fillRect(26, 900, 247, 6);
    d.globalCompositeOperation = "destination-out";
    for (let q = 0; q < 5200; q += 1) d.fillRect((q * 97.31) % 299, (q * 61.7) % 936, 1 + (q % 5), 1 + (q % 3));
  }, 0.34);
  old.rotation.y = -Math.PI / 2;
  old.position.set(-WIDTH / 2 - 0.02, GROUND + upper * 0.52, -DEPTH / 2);

  // Stone round every window, and the walled-up ones.
  const matrix = new Matrix4();
  const at = (w: number, h: number, d: number, x: number, y: number, z: number): BoxGeometry => new BoxGeometry(w, h, d).translate(x, y, z);
  const frame = mergeGeometries([at(0.92, 0.12, 0.3, 0, -0.52, 0.08), at(0.84, 0.17, 0.17, 0, 0.55, 0.05), at(0.08, 0.96, 0.13, -0.36, 0, 0.04), at(0.08, 0.96, 0.13, 0.36, 0, 0.04)]);
  const all = [...rows.map((one) => place(one.column, one.row)), ...blind.map((one) => place(one.column, one.row))];
  const count = frame.getAttribute("position").count;
  frame.setAttribute("color", new BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  const frames = new InstancedMesh(frame, new MeshStandardMaterial({ color: stone, roughness: 0.9 }), all.length);
  all.forEach(({ x, y }, n) => frames.setMatrixAt(n, matrix.makeTranslation(x, y, 0)));
  frames.castShadow = true;
  frames.receiveShadow = true;
  const bricked = new InstancedMesh(new PlaneGeometry(0.66, 0.94), new MeshStandardMaterial({ color: red.clone().multiplyScalar(0.36), roughness: 1 }), Math.max(1, blind.length));
  blind.forEach((one, n) => {
    const { x, y } = place(one.column, one.row);
    bricked.setMatrixAt(n, matrix.makeTranslation(x, y, 0.025));
  });
  bricked.count = blind.length;
  bricked.receiveShadow = true;
  group.add(frames, bricked);

  const panes: Pane[] = rows.map(({ kind, column, row: line }, n) => ({
    kind,
    ...place(column, line),
    lit: 0,
    goal: 0,
    wait: ((n * 37) % 97) / 97,
    style: [0, 1, 0, 2, 1, 0, 3, 0, 2, 0, 1][(n * 7 + line) % 11] ?? 0,
    nth: 0,
  }));
  const windows = Array.from({ length: GLASS_KINDS }, (_, style) => {
    const mine = panes.filter((pane) => pane.style === style);
    const mesh = new InstancedMesh(new PlaneGeometry(0.66, 0.94), new MeshBasicMaterial({ map: glass(style) }), Math.max(1, mine.length));
    mine.forEach((pane, nth) => {
      pane.nth = nth;
      mesh.setMatrixAt(nth, matrix.makeTranslation(pane.x, pane.y, 0.03));
    });
    mesh.count = mine.length;
    group.add(mesh);
    return mesh;
  });
  // The light a window throws on the bricks and the sill.
  const halos = new InstancedMesh(new PlaneGeometry(2.1, 2.5), new MeshBasicMaterial({ map: glow(0.5), blending: AdditiveBlending, transparent: true, depthWrite: false }), panes.length);
  panes.forEach((pane, n) => halos.setMatrixAt(n, matrix.makeTranslation(pane.x, pane.y - 0.1, 0.27)));
  halos.renderOrder = 2;
  group.add(halos);

  const night = c("#1c302b");
  const dark = night.clone();
  const mixed = new Color();
  // Not every lamp is the same bulb, but all of them are the one yellow.
  const bulbs = [0.92, 0.78, 1.04, 0.66, 0.86].map((by) => palette.lamp.clone().multiplyScalar(by));
  const colour = (pane: Pane, n: number): void => {
    const own = 0.72 + ((n * 53) % 17) / 28;
    windows[pane.style]?.setColorAt(pane.nth, mixed.copy(dark).multiplyScalar(own).lerp(bulbs[(n * 3) % 5] ?? palette.lamp, pane.lit));
    halos.setColorAt(n, mixed.copy(palette.lamp).multiplyScalar(pane.lit * (0.07 + ((n * 29) % 13) / 190)));
  };
  const show = (): void => {
    for (const mesh of [...windows, halos]) if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
  };
  panes.forEach(colour);
  const earned = panes.filter((pane) => pane.kind === "o");
  let day = 0;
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
    above(seen) {
      for (const one of [frames, bricked, halos, ...windows]) one.visible = seen;
    },
    daylight(share) {
      if (Math.abs(share - day) < 0.01 && share !== 0) return;
      day = share;
      dark.copy(night).lerp(palette.paper, share * 0.42);
      panes.forEach(colour);
      show();
    },
    tick(ms) {
      let busy = false;
      panes.forEach((pane, n) => {
        if (pane.lit === pane.goal) return;
        busy = true;
        if (pane.wait > 0) {
          pane.wait -= ms / 900;
          return;
        }
        const by = ms / 420;
        pane.lit = pane.goal > pane.lit ? Math.min(1, pane.lit + by) : Math.max(0, pane.lit - by);
        colour(pane, n);
      });
      if (busy) show();
      return busy;
    },
  };
}
