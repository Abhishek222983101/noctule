// The ground floor: seven sets with one bat in each. Everyone has a habit when nobody looks, and a turn when it is theirs.
import {
  AdditiveBlending, BoxGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry, type Material, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry, RingGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from "three";
import { type Bat, makeBat, type Shape } from "./bat.ts";
import { GROUND, type Palette, WIDTH } from "./house.ts";
import { ball, fabric, Kit, Rope, type Stuffs } from "./kit.ts";
import { between, ease, Spring } from "./spring.ts";
import { drawn, glow, type Pattern, roomWall, softBeam } from "./surfaces.ts";

export const ROOM = WIDTH / 7;
const DEEP = 5;
const FLOOR = 0.3;

export const WHO = ["eye", "ear", "scout", "hands", "referee", "gate", "night-desk"] as const;
export type Who = (typeof WHO)[number];

type Moment = { s: number; time: number; now: number; focus: number; power: boolean; still: boolean };
type Member = {
  who: Who;
  bat: Bat;
  x: number;
  lampAt: Vector3;
  /** `t` seconds of the night, `a` seconds since its turn began, `k` how much it is its turn. */
  act(t: number, a: number, k: number, moment: Moment): void;
};

export type Crew = {
  group: Group;
  members: Member[];
  start(who: string, time: number): void;
  shake(strong: number): void;
  /** The place above the head of one of them, in the world. */
  headTop(n: number, into: Vector3): Vector3;
  tick(moment: Moment, near: (x: number) => number): void;
  /** True for a moment when the gate comes down. */
  slammed: () => boolean;
};

const middle = (n: number): number => -WIDTH / 2 + ROOM * (n + 0.5);
/** Talking: open and shut like somebody with something to say, then done. */
const talk = (a: number, long = 2.6): number => (a < 0.25 || a > long ? 0 : Math.max(0, 0.45 + 0.45 * Math.sin(a * 17) + 0.25 * Math.sin(a * 7.3 + 1)) * ease((long - a) * 3));

export function makeCrew(palette: Palette, stuffs: Stuffs): Crew {
  const group = new Group();
  const c = (hex: string): Color => new Color(hex);
  const bone = palette.moon.clone();
  const oak = c("#6b4a33");
  const walnut = c("#46301f");
  const iron = c("#3a3f3d");
  const brass = c("#b08d4f");
  const bottle = c("#24453a");
  const lampInk = (): MeshBasicMaterial => new MeshBasicMaterial({ color: palette.lamp.clone().multiplyScalar(1.5) });
  const fuzz = glow(0.4);
  const add = <T extends Object3D>(one: T, x = 0, y = 0, z = 0, to: Object3D = group): T => {
    one.position.set(x, y, z);
    to.add(one);
    return one;
  };
  const solid = (shape: ConstructorParameters<typeof Mesh>[0], material: Material, x = 0, y = 0, z = 0): Mesh => {
    const mesh = new Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const paint = (color: Color, roughness = 0.6, metalness = 0): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness, metalness });
  const picture = (w: number, h: number, draw: Parameters<typeof drawn>[2], x: number, y: number, z: number, tilt = 0): Mesh => {
    const mesh = solid(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: drawn(w * 160, h * 160, draw), roughness: 0.9, side: DoubleSide }), x, y, z);
    mesh.rotation.z = tilt;
    group.add(mesh);
    return mesh;
  };

  // Walls, floors, posts.
  const shell = new Kit(stuffs);
  const walls: [Pattern, Color, Color, { x: number; y: number }][] = [
    ["damask", c("#35503f"), c("#446350"), { x: 0.18, y: 0.55 }],
    ["plain", c("#4b3f3a"), c("#5c4d46"), { x: 0.5, y: 0.8 }],
    ["stripe", c("#5b3a30"), c("#6c493c"), { x: 0.55, y: 0.85 }],
    ["tile", c("#41574f"), c("#54705f"), { x: 0.5, y: 0.8 }],
    ["diamond", c("#54392f"), c("#6a4b3b"), { x: 0.5, y: 0.75 }],
    ["stone", c("#4c5049"), c("#5a5f56"), { x: 0.7, y: 0.7 }],
    ["waves", c("#2c443d"), c("#3c5a50"), { x: 0.72, y: 0.4 }],
  ];
  walls.forEach(([kind, base, print, lampAt], n) => {
    const wall = solid(new PlaneGeometry(ROOM, GROUND), new MeshStandardMaterial({ map: roomWall(kind, base, print, palette.lamp, lampAt, ROOM, GROUND), roughness: 0.95 }), middle(n), GROUND / 2, -DEEP);
    group.add(wall);
    shell.box(ROOM - 0.02, 0.3, DEEP, n === 5 ? "plaster" : n === 3 || n === 1 ? "plaster" : "wood", [walnut, c("#3f3a36"), oak, c("#59615a"), oak, c("#565a53"), walnut][n] ?? oak, [middle(n), FLOOR - 0.15, -DEEP / 2], [0, n % 2 === 0 ? 0 : 0, 0], 0.01);
    // Skirting and a rail for pictures.
    if (n !== 5) shell.box(ROOM - 0.2, 0.26, 0.08, "wood", walnut, [middle(n), FLOOR + 0.13, -DEEP + 0.05]);
  });
  for (let n = 0; n <= 7; n += 1) {
    const x = -WIDTH / 2 + ROOM * n;
    shell.box(0.24, GROUND, DEEP, "plaster", c("#4d4038"), [x, GROUND / 2, -DEEP / 2], [0, 0, 0], 0.01);
    // The front of each wall is a brick pier with a stone foot and head.
    shell.box(0.5, GROUND, 0.5, "brick", palette.wall.clone().multiplyScalar(1.7), [x, GROUND / 2, 0.05], [0, 0, 0], 0.03);
    shell.box(0.68, 0.7, 0.66, "plaster", c("#7a7468"), [x, 0.35, 0.08], [0, 0, 0], 0.05);
    shell.box(0.66, 0.3, 0.64, "plaster", c("#7a7468"), [x, GROUND - 0.25, 0.08], [0, 0, 0], 0.05);
  }
  shell.box(WIDTH, 0.12, DEEP, "plaster", c("#2c2622"), [0, GROUND + 0.02, -DEEP / 2], [0, 0, 0], 0.01);
  shell.box(WIDTH + 0.5, 0.3, 0.75, "plaster", c("#6f6a5f"), [0, 0.14, 0.2], [0, 0, 0], 0.05);
  group.add(shell.done());

  // Lamps on cords. They swing when something shakes the house.
  const lamps: { pivot: Group; swing: Spring; ink: MeshBasicMaterial; halo: MeshBasicMaterial; beam: MeshBasicMaterial | undefined; n: number }[] = [];
  const beamShape = new PlaneGeometry(4.6, 4.2);
  const beamMap = softBeam();
  const pendant = (n: number, x: number, z: number, cord: number, color: Color, wide = 0.42): Vector3 => {
    const pivot = add(new Group(), middle(n) + x, GROUND - 0.05, z);
    pivot.add(solid(new CylinderGeometry(0.018, 0.018, cord, 6), paint(iron), 0, -cord / 2, 0));
    const shade = new LatheGeometry([new Vector2(0.05, 0.3), new Vector2(0.09, 0.27), new Vector2(0.13, 0.2), new Vector2(wide * 0.75, 0.06), new Vector2(wide, -0.06), new Vector2(wide * 1.02, -0.09)], 28);
    const outer = solid(shade, new MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.2, side: DoubleSide }), 0, -cord - 0.12, 0);
    const ink = lampInk();
    pivot.add(outer, solid(ball(0.13, 12), ink, 0, -cord - 0.17, 0));
    const halo = new MeshBasicMaterial({ map: fuzz, color: palette.lamp.clone().multiplyScalar(0.55), blending: AdditiveBlending, transparent: true, depthWrite: false });
    pivot.add(add(new Mesh(new PlaneGeometry(2.3, 2.3), halo), 0, -cord - 0.2, 0.3, pivot));
    const beam = new MeshBasicMaterial({ map: beamMap, color: palette.lamp.clone().multiplyScalar(0.2), blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide });
    const cone = add(new Mesh(beamShape, beam), 0, -cord - 2.15, 0.1, pivot);
    cone.renderOrder = 3;
    lamps.push({ pivot, swing: new Spring(0.62, 0.05), ink, halo, beam, n });
    return new Vector3(middle(n) + x, GROUND - cord - 0.35, z);
  };

  /** A garment that follows the body, open in front by `open` radians. */
  const wear = (bat: Bat, from: number, to: number, out: number, open: number, material: Material, flare = 0): Mesh => {
    const steps = 14;
    const outline = Array.from({ length: steps + 1 }, (_, n) => {
      const y = from + ((to - from) * n) / steps;
      return new Vector2(bat.at.bodyRadius(y) + out + flare * (1 - n / steps) ** 2 - (n === steps ? 0.035 : 0), y);
    });
    const shape = new LatheGeometry(outline, 40, open / 2, Math.PI * 2 - open);
    const p = shape.getAttribute("position");
    const neck = bat.at.shoulder / 0.86;
    for (let n = 0; n < p.count; n += 1) {
      const z = p.getZ(n);
      p.setZ(n, z * (z > 0 ? 1.03 + Math.max(0, 1 - p.getY(n) / neck) * 0.14 : 0.96));
    }
    shape.computeVertexNormals();
    const mesh = solid(shape, material);
    bat.body.add(mesh);
    return mesh;
  };
  const buttons = (bat: Bat, ys: number[], x: number, out: number, color: Color): void => {
    for (const y of ys) {
      const r = bat.at.bodyRadius(y) + out;
      const one = solid(new CylinderGeometry(0.045, 0.045, 0.03, 12), paint(color, 0.3, 0.7), x, y, Math.sqrt(Math.max(0, r * r - x * x)) * (1.03 + Math.max(0, 1 - y / (bat.at.shoulder / 0.86)) * 0.14));
      one.rotation.x = Math.PI / 2;
      bat.body.add(one);
    }
  };
  const bat = (n: number, x: number, z: number, shape: Shape): Bat => {
    const one = makeBat(shape);
    one.root.position.set(middle(n) + x, FLOOR, z);
    group.add(one.root);
    return one;
  };
  const { copper, copperDark, copperLit } = palette;
  const members: Member[] = [];
  const P = (one: Bat): Bat["pose"] => one.pose;
  const calm = (one: Bat): void => {
    const pose = P(one);
    pose.mouth = 0;
    pose.brow = 0;
    pose.open = 1;
    pose.smile = 0.4;
    pose.bob = 0;
    pose.lean.x = 0;
    pose.lean.z = 0;
    pose.ears.l = 0;
    pose.ears.r = 0;
    pose.head.roll = 0;
    pose.flare = 0;
  };

  // ── Eye: has only a mouse ────────────────────────────────────────────────────────────────────────────────
  {
    const n = 0;
    const m = middle(n);
    const kit = new Kit(stuffs);
    // A cabinet with an old screen, an eye chart, a round window.
    kit.box(1.5, 1.35, 1.1, "wood", oak, [m + 1.45, FLOOR + 0.68, -3.4]);
    for (const y of [0.4, 0.95]) kit.box(1.3, 0.44, 0.06, "wood", walnut, [m + 1.45, FLOOR + y, -2.86]).box(0.24, 0.05, 0.08, "metal", brass, [m + 1.45, FLOOR + y + 0.05, -2.8]);
    kit.box(1.35, 1.1, 0.95, "gloss", c("#a9a796"), [m + 1.45, FLOOR + 1.95, -3.45], [0, -0.3, 0], 0.12);
    kit.box(0.7, 0.12, 0.6, "gloss", c("#8d8b7c"), [m + 1.45, FLOOR + 1.38, -3.4], [0, -0.3, 0]);
    kit.add(new TorusGeometry(0.62, 0.09, 12, 36), "metal", brass, [m - 1.5, 4.55, -DEEP + 0.1]);
    kit.box(0.05, 1.24, 0.06, "metal", brass, [m - 1.5, 4.55, -DEEP + 0.1]).box(1.24, 0.05, 0.06, "metal", brass, [m - 1.5, 4.55, -DEEP + 0.1]);
    // A floor lamp, a pile of books, a rug.
    kit.rod([m - 1.75, FLOOR, -3.6], [m - 1.75, 3.1, -3.6], 0.035, "metal", brass).add(new CylinderGeometry(0.3, 0.34, 0.07, 24), "metal", brass, [m - 1.75, FLOOR + 0.04, -3.6]);
    [["#7a4034", 0.62], ["#38594c", 0.56], ["#8a8471", 0.6], ["#3b3430", 0.5]].forEach(([tone, w], k) => kit.box(Number(w), 0.12, 0.44, "paper", c(String(tone)), [m + 1.95, FLOOR + 0.07 + k * 0.125, -1.9], [0, k * 0.35, 0], 0.015));
    kit.add(new CylinderGeometry(1.5, 1.5, 0.03, 40), "felt", c("#5a2f28"), [m - 0.1, FLOOR + 0.02, -1.9]).add(new CylinderGeometry(1.32, 1.32, 0.035, 40), "felt", c("#7f7a68"), [m - 0.1, FLOOR + 0.02, -1.9]).add(new CylinderGeometry(1.2, 1.2, 0.04, 40), "felt", c("#5a2f28"), [m - 0.1, FLOOR + 0.02, -1.9]);
    group.add(kit.done());
    add(new Mesh(new CircleGeometry(0.6, 32), new MeshStandardMaterial({ color: c("#101a17"), roughness: 0.1, envMapIntensity: 1.6 })), m - 1.5, 4.55, -DEEP + 0.04);
    const ink = lampInk();
    ink.color.multiplyScalar(0.8);
    const shade = solid(new CylinderGeometry(0.26, 0.46, 0.55, 28, 1, true), new MeshStandardMaterial({ color: c("#d8c9a0"), emissive: palette.lamp, emissiveIntensity: 0.3, roughness: 0.9, side: DoubleSide }), m - 1.75, 3.3, -3.6);
    group.add(shade);
    const halo = new MeshBasicMaterial({ map: fuzz, color: palette.lamp.clone().multiplyScalar(0.5), blending: AdditiveBlending, transparent: true, depthWrite: false });
    const haloAt = add(new Group(), m - 1.75, 3.3, -3.2);
    haloAt.add(new Mesh(new PlaneGeometry(3, 3), halo));
    lamps.push({ pivot: haloAt, swing: new Spring(1, 1), ink, halo, beam: undefined, n });
    picture(0.95, 1.35, (d) => {
      d.fillStyle = "#e4dfcd"; d.fillRect(0, 0, 999, 999);
      d.fillStyle = "#221d19"; d.textAlign = "center";
      ["E", "F P", "T O Z", "L P E D", "P E C F D"].forEach((line, k) => { d.font = `700 ${64 - k * 11}px serif`; d.fillText(line, 76, 58 + k * 38 - k * k * 0.6); });
    }, m + 0.15, 4.75, -DEEP + 0.06, 0.02);
    const screen = new MeshBasicMaterial({ color: c("#bfd2c6") });
    const glass = add(new Mesh(new PlaneGeometry(0.98, 0.72), screen), 0, 0, 0);
    glass.position.set(m + 1.45 - 0.145, FLOOR + 1.98, -2.98);
    glass.rotation.y = -0.3;
    screen.map = drawn(256, 190, (d) => {
      d.fillStyle = "#e8eee6"; d.fillRect(0, 0, 256, 190);
      d.fillStyle = "#33463d"; d.fillRect(0, 0, 256, 26);
      for (let row = 0; row < 5; row += 1) { d.fillStyle = "#7c8f84"; d.fillRect(16, 44 + row * 28, 70 + (row * 23) % 40, 9); d.fillStyle = row === 1 ? "#14201b" : "#a9b8ae"; d.fillRect(190, 44 + row * 28, 46, 9); }
    });
    const tweed = fabric("knit", c("#d9d2bd"), 5, 2);
    const one = bat(n, -0.1, -1.9, { tall: 3, girth: 0.6, head: 0.64, ear: [0.66, 0.4, 0.6], coat: copper.clone().lerp(copperLit, 0.12), belly: copperLit, worn: [0.45, 1.6] });
    wear(one, 0.5, 1.62, 0.075, 0, tweed);
    const collar = solid(new TorusGeometry(one.at.bodyRadius(1.6) + 0.06, 0.085, 10, 32), tweed, 0, 1.6, 0.02);
    collar.rotation.x = Math.PI / 2;
    one.body.add(collar);
    // Big round glasses: this one sees very well.
    const frame = paint(c("#1d1714"), 0.25);
    const lens = new MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.13, roughness: 0.02, envMapIntensity: 2.2 });
    const specs = new Group();
    for (const side of [-1, 1]) {
      const ring = solid(new TorusGeometry(one.at.eye * 1.36, 0.036, 10, 40), frame, side * one.at.eyeX * 1.08, one.at.eyeY + 0.035, one.at.eyeZ + one.at.eye * 1.42);
      ring.rotation.y = side * 0.2;
      const pane = new Mesh(new CircleGeometry(one.at.eye * 1.34, 30), lens);
      pane.position.copy(ring.position);
      pane.rotation.copy(ring.rotation);
      const temple = solid(new CylinderGeometry(0.02, 0.02, 0.8, 6), frame, side * 0.66, one.at.eyeY + 0.05, 0.42);
      temple.rotation.x = Math.PI / 2;
      temple.rotation.z = side * -0.14;
      specs.add(ring, pane, temple);
    }
    const bridge = solid(new TorusGeometry(0.075, 0.026, 8, 14, Math.PI), frame, 0, one.at.eyeY + 0.07, one.at.eyeZ + one.at.eye * 1.5);
    specs.add(bridge);
    one.head.add(specs);
    // The mouse, on its cord.
    const mouse = new Group();
    const hull = solid(new SphereGeometry(0.2, 22, 16), new MeshPhysicalMaterial({ color: bone, roughness: 0.3, clearcoat: 0.6 }));
    hull.scale.set(0.82, 0.55, 1.2);
    const left = solid(new BoxGeometry(0.012, 0.03, 0.2), paint(c("#5d5a50")), 0, 0.105, 0.11);
    const wheel = solid(new CylinderGeometry(0.03, 0.03, 0.03, 10), paint(c("#2a2824")), 0, 0.11, 0.12);
    wheel.rotation.z = Math.PI / 2;
    mouse.add(hull, left, wheel);
    mouse.position.set(0, 0.02, 0.12);
    one.hands.right.add(mouse);
    const cordA = new Vector3();
    const cordB = new Vector3(m + 1.1, FLOOR + 1.5, -2.95);
    const cord = new Rope(new Vector3(m, 1.6, -1), cordB, 2.9, 18, 0.018, paint(c("#c9c4b2"), 0.7));
    group.add(cord.mesh);
    const lampAt = new Vector3(m - 1.6, 3.4, -2.6);
    members.push({
      who: "eye", bat: one, x: m - 0.1, lampAt,
      act(t, a, k, { s }) {
        const pose = P(one);
        calm(one);
        const peek = Math.sin(t * 0.6) > 0.1 ? 1 : 0;
        pose.turn = (1 - k) * 0.55 * peek;
        pose.head.yaw = (1 - k) * 0.35 * peek + k * 0.12 * Math.sin(a * 0.9);
        pose.look.x = (1 - k) * 0.7 * peek;
        pose.look.y = 0.05;
        const click = k > 0.5 && a > 1.1 ? Math.max(0, Math.sin((a - 1.1) * 5.2)) ** 8 * (a % 4.4 < 2.6 ? 1 : 0) : 0;
        const push = k * ease(between(a, 0.2, 0.6)) * (1 - ease(between(a, 0.9, 1.3)));
        pose.right.set(0.5 + k * 0.1, 1.05 + k * 0.42 - click * 0.09, 0.72 + k * 0.22);
        pose.left.set(-0.62 + push * 0.42, 1 + push * 1.12, 0.45 + push * 0.42);
        pose.brow = k * 0.7 - click * 0.5;
        pose.mouth = k * talk(a);
        pose.smile = 0.4 + k * 0.5;
        pose.lean.x = k * 0.06;
        pose.head.pitch = -0.04 + push * 0.06;
        pose.ears.l = pose.ears.r = k * 0.6;
        pose.flare = click * 0.35 + k * 0.12;
        specs.position.y = push * 0.05 * Math.sin(a * 20) * 0.4;
        left.position.y = 0.105 - click * 0.02;
        hull.rotation.x = click * 0.08;
        screen.color.set("#bfd2c6").multiplyScalar(0.78 + click * 0.4 + 0.03 * Math.sin(t * 40));
        one.hands.right.getWorldPosition(cordA);
        cordA.y += 0.02;
        cord.tick(cordA, cordB, s, FLOOR + 0.05);
      },
    });
  }

  // ── Ear: can't see ───────────────────────────────────────────────────────────────────────────────────────
  {
    const n = 1;
    const m = middle(n);
    const kit = new Kit(stuffs);
    // Foam on the wall, so nothing disturbs the sound.
    const wedge = new ConeGeometry(0.4, 0.26, 4);
    for (let row = 0; row < 6; row += 1) for (let col = 0; col < 8; col += 1) kit.add(wedge, "felt", c((row + col) % 2 === 0 ? "#4a433d" : "#3a3530"), [m - 1.99 + col * 0.57, 2.75 + row * 0.57, -DEEP + 0.13], [Math.PI / 2, Math.PI / 4, 0]);
    // The tape machine.
    kit.box(1.9, 1.05, 0.95, "wood", walnut, [m + 1.3, FLOOR + 0.52, -3.7]).box(1.75, 1.5, 0.6, "metal", c("#8d938c"), [m + 1.3, FLOOR + 1.82, -3.85], [0, 0, 0], 0.07);
    kit.box(1.6, 0.4, 0.05, "gloss", c("#25231f"), [m + 1.3, FLOOR + 1.3, -3.53]);
    for (let knob = 0; knob < 5; knob += 1) kit.add(new CylinderGeometry(0.05, 0.06, 0.08, 14), "metal", brass, [m + 0.72 + knob * 0.29, FLOOR + 1.3, -3.48], [Math.PI / 2, 0, 0]);
    // A horn that catches everything.
    kit.box(0.9, 0.9, 0.8, "wood", oak, [m - 1.75, FLOOR + 0.45, -3.5]);
    const horn = new LatheGeometry([0, 0.12, 0.3, 0.5, 0.7, 0.86, 0.95].map((v) => new Vector2(0.05 + v ** 3 * 0.75, v * 1.25)), 26);
    stuffs.metal.side = DoubleSide;
    kit.add(horn, "metal", brass, [m - 1.8, FLOOR + 1.15, -3.55], [0.85, 0, 0.2]);
    kit.box(3.2, 0.05, 2.6, "felt", c("#5d5548"), [m, FLOOR + 0.02, -2], [0, 0, 0], 0.02);
    group.add(kit.done());
    const reels = [-0.42, 0.42].map((x) => {
      const reel = add(new Group(), m + 1.3 + x, FLOOR + 2.05, -3.5);
      const disc = solid(new CylinderGeometry(0.34, 0.34, 0.05, 30), paint(c("#33261d"), 0.4));
      disc.rotation.x = Math.PI / 2;
      reel.add(disc);
      for (let arm = 0; arm < 3; arm += 1) {
        const spoke = solid(new CylinderGeometry(0.1, 0.1, 0.07, 14), paint(c("#b9b9ab"), 0.35, 0.5), Math.cos((arm / 3) * Math.PI * 2) * 0.17, Math.sin((arm / 3) * Math.PI * 2) * 0.17, 0);
        spoke.rotation.x = Math.PI / 2;
        reel.add(spoke);
      }
      return reel;
    });
    const needles = [-0.45, 0.45].map((x) => {
      const dial = add(new Mesh(new PlaneGeometry(0.42, 0.24), new MeshBasicMaterial({ color: c("#b9b38f") })), m + 1.3 + x, FLOOR + 1.62, -3.53);
      const needle = add(new Group(), 0, -0.1, 0.01, dial);
      needle.add(add(new Mesh(new PlaneGeometry(0.012, 0.19), new MeshBasicMaterial({ color: c("#33120d") })), 0, 0.09, 0, needle));
      return needle;
    });
    const lampAt = pendant(n, -0.6, -2.7, 0.75, bottle, 0.4);
    const jumper = fabric("knit", c("#31574a"), 5, 2);
    const one = bat(n, 0, -1.9, { tall: 2.7, girth: 0.68, head: 0.68, ear: [1.2, 0.66, 0.6], coat: copperDark.clone().lerp(copper, 0.55), belly: copper.clone().lerp(copperLit, 0.6), worn: [0.42, 1.42], sleeve: jumper });
    wear(one, 0.45, 1.44, 0.08, 0, jumper);
    const roll = solid(new TorusGeometry(one.at.bodyRadius(1.42) + 0.06, 0.1, 10, 32), jumper, 0, 1.44, 0.03);
    roll.rotation.x = Math.PI / 2;
    one.body.add(roll);
    const big = one.at.headTop;
    // A band over the eyes. Listening is the whole job.
    const band = solid(new SphereGeometry(big * 1.17, 48, 8, 0, Math.PI * 2, Math.PI * 0.375, Math.PI * 0.185), fabric("plain", c("#1c1916"), 6, 1));
    band.scale.set(1.05, 0.96, 1.01);
    band.position.y = big * 0.02;
    one.head.add(band);
    for (const way of [0, 1]) {
      const tail = solid(new PlaneGeometry(0.13, 0.55, 1, 6), band.material as Material, -0.1 + way * 0.14, -0.1, -big * 1.14);
      tail.rotation.z = way * 0.35 - 0.2;
      one.head.add(tail);
    }
    for (const child of one.head.children) if (child instanceof Group && child.children.length === 6) child.visible = false;
    const cups = new Group();
    const strap = solid(new TorusGeometry(big * 1.22, 0.05, 10, 40, Math.PI), paint(c("#2b2622"), 0.4), 0, 0.02, 0.05);
    const steel = solid(new TorusGeometry(big * 1.29, 0.02, 8, 40, Math.PI), paint(c("#c4c0b0"), 0.25, 0.8), 0, 0.02, 0.05);
    cups.add(strap, steel);
    for (const side of [-1, 1]) {
      const cup = solid(new CylinderGeometry(0.3, 0.33, 0.2, 28), paint(c("#d8d3c0"), 0.35), side * big * 1.24, -0.02, 0.06);
      cup.rotation.z = Math.PI / 2;
      const pad = solid(new TorusGeometry(0.24, 0.085, 12, 28), paint(c("#241e1a"), 0.8), side * big * 1.1, -0.02, 0.06);
      pad.rotation.y = Math.PI / 2;
      const cap = solid(new CylinderGeometry(0.13, 0.13, 0.05, 20), paint(brass, 0.3, 0.8), side * (big * 1.24 + 0.12), -0.02, 0.06);
      cap.rotation.z = Math.PI / 2;
      cups.add(cup, pad, cap);
    }
    one.head.add(cups);
    const cordA = new Vector3();
    const cordB = new Vector3(m + 0.75, FLOOR + 1.28, -3.35);
    const cord = new Rope(new Vector3(m + 0.7, 2, -1.8), cordB, 2.7, 16, 0.022, paint(c("#1f1b18"), 0.6));
    group.add(cord.mesh);
    // What it hears: rings that come in, not go out.
    const waves = [0, 1, 2, 3].map(() => {
      const ring = new Mesh(new RingGeometry(0.988, 1, 80), new MeshBasicMaterial({ color: palette.moonSoft, transparent: true, depthWrite: false, side: DoubleSide }));
      ring.renderOrder = 4;
      return add(ring, m, 0, -1.2);
    });
    members.push({
      who: "ear", bat: one, x: m, lampAt,
      act(t, a, k, { s, now, still }) {
        const pose = P(one);
        calm(one);
        // Something out there: the head goes to it first, then the ears.
        const where = Math.sin(t * 0.7) + 0.6 * Math.sin(t * 1.31 + 1);
        const close = Math.max(k, now < 1470 ? 1 : 0);
        pose.head.yaw = where * 0.26 * (1 - k * 0.4);
        pose.head.roll = where * -0.12 - k * 0.08;
        pose.head.pitch = 0.06 - k * 0.1;
        pose.ears.l = 0.5 + 0.7 * Math.max(0, -where);
        pose.ears.r = 0.5 + 0.7 * Math.max(0, where);
        const hush = k * ease(between(a, 2.6, 3.1)) * (1 - ease(between(a, 4.4, 5)));
        const hold = close * (1 - hush);
        const cup = one.at.shoulder + 0.52;
        pose.left.set(-0.72 - hold * 0.18, 1 + hold * (cup - 1), 0.4 + hold * 0.08);
        pose.right.set(0.66 - hush * 0.5, 0.95 + hush * 0.75, 0.5 + hush * 0.75);
        pose.brow = 0.35 + 0.3 * Math.sin(t * 0.9) + k * 0.3;
        pose.mouth = k * talk(a, 2.4);
        pose.smile = 0.5;
        pose.lean.z = where * -0.03;
        pose.flare = k * 0.25 + Math.max(0, where) * 0.12;
        reels.forEach((reel, r) => { reel.rotation.z = -t * (1.6 + r * 0.25); });
        needles.forEach((needle, r) => { needle.rotation.z = 0.5 - Math.abs(Math.sin(t * 3.1 + r) * Math.sin(t * 7.7 + r * 2)) * 1.1; });
        one.head.getWorldPosition(cordA);
        cordA.x += big * 1.25;
        cordA.y -= 0.3;
        cord.tick(cordA, cordB, s, FLOOR + 0.05);
        waves.forEach((ring, r) => {
          const age = (t / 2.9 + r / 4) % 1;
          ring.visible = close > 0.2 && !still;
          ring.position.set(m, one.root.position.y + one.at.shoulder + big * 0.95, -1.75);
          ring.scale.setScalar(4.2 - age * 3.1);
          (ring.material as MeshBasicMaterial).opacity = close * Math.sin(age * Math.PI) * 0.2;
        });
      },
    });
  }

  // ── Scout: can't change anything ─────────────────────────────────────────────────────────────────────────
  {
    const n = 2;
    const m = middle(n);
    const kit = new Kit(stuffs);
    kit.box(3.9, 2.25, 0.1, "felt", c("#8b6a4a"), [m, 4.25, -DEEP + 0.08]).box(4.06, 0.12, 0.16, "wood", walnut, [m, 5.4, -DEEP + 0.1]).box(4.06, 0.12, 0.16, "wood", walnut, [m, 3.1, -DEEP + 0.1]);
    for (const x of [-2, 2]) kit.box(0.12, 2.4, 0.16, "wood", walnut, [m + x, 4.25, -DEEP + 0.1]);
    // Drawers for maps, rolled plans, a globe.
    kit.box(1.55, 1.7, 0.9, "wood", oak, [m + 1.6, FLOOR + 0.85, -4.1]);
    for (let d = 0; d < 6; d += 1) kit.box(1.4, 0.23, 0.05, "wood", c("#7c593d"), [m + 1.6, FLOOR + 0.2 + d * 0.27, -3.64]).box(0.3, 0.05, 0.06, "metal", brass, [m + 1.6, FLOOR + 0.22 + d * 0.27, -3.6]);
    kit.add(new CylinderGeometry(0.34, 0.27, 0.75, 20, 1, true), "wood", walnut, [m - 1.85, FLOOR + 0.38, -3.4]);
    for (let r = 0; r < 5; r += 1) kit.rod([m - 1.85 + Math.cos(r * 1.3) * 0.12, FLOOR + 0.1, -3.4 + Math.sin(r * 1.3) * 0.12], [m - 1.85 + Math.cos(r * 1.3) * 0.34, FLOOR + 1.35 + (r % 3) * 0.16, -3.4 + Math.sin(r * 1.3) * 0.3], 0.07, "paper", c("#cfc7ae"), 12);
    kit.add(ball(0.38, 24), "gloss", c("#3f6455"), [m + 1.6, FLOOR + 2.3, -4.05]).add(new TorusGeometry(0.44, 0.03, 8, 30), "metal", brass, [m + 1.6, FLOOR + 2.3, -4.05], [0, 0.4, 0.4]).add(new CylinderGeometry(0.1, 0.24, 0.2, 18), "metal", brass, [m + 1.6, FLOOR + 1.82, -4.05]);
    group.add(kit.done());
    const spots: [number, number][] = [[-1.5, 4.8], [-0.55, 4.45], [0.35, 4.95], [1.3, 4.6], [-1.2, 3.75], [0.05, 3.65], [1.25, 3.7]];
    const papers = spots.map(([x, y], at) => {
      const hang = add(new Group(), m + x, y + 0.27, -DEEP + 0.17);
      const page = solid(new PlaneGeometry(0.62, 0.56), new MeshStandardMaterial({ side: DoubleSide, roughness: 0.95, map: drawn(124, 112, (d) => {
        d.fillStyle = "#ddd6c1"; d.fillRect(0, 0, 124, 112);
        d.fillStyle = "#59534a";
        if (at % 3 === 0) { d.fillRect(12, 12, 100, 60); d.fillStyle = "#ddd6c1"; for (let w = 0; w < 6; w += 1) d.fillRect(20 + (w % 3) * 32, 20 + Math.floor(w / 3) * 26, 22, 16); d.fillStyle = "#59534a"; d.fillRect(12, 84, 70, 6); }
        else for (let l = 0; l < 7; l += 1) d.fillRect(12 + (l % 3) * 8, 14 + l * 13, 50 + ((l * 37 + at * 13) % 40), 5);
      }) }), 0, -0.27, 0);
      hang.rotation.z = Math.sin(at * 9) * 0.09;
      const pin = solid(ball(0.045, 10), paint(at === 5 ? c("#a33a2d") : bone, 0.3), 0, -0.03, 0.04);
      hang.add(page, pin);
      return hang;
    });
    const string = paint(c("#a33a2d"), 0.8);
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [1, 5], [4, 5], [3, 5], [6, 5]] as const) {
      const p = spots[a];
      const q = spots[b];
      if (p === undefined || q === undefined) continue;
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const line = solid(new CylinderGeometry(0.012, 0.012, long, 5), string, m + (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 0.24, -DEEP + 0.24);
      line.rotation.z = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.PI / 2;
      group.add(line);
    }
    const lampAt = pendant(n, 0.9, -2.6, 0.55, c("#7a3428"), 0.42);
    const trench = fabric("plain", c("#a28d6c"), 4, 2);
    const one = bat(n, -0.1, -1.9, { tall: 3.15, girth: 0.58, head: 0.6, ear: [0.78, 0.38, 0.58], coat: copper, belly: copperLit.clone().lerp(copper, 0.2), worn: [0.1, 1.72], sleeve: trench });
    wear(one, 0.2, 1.76, 0.1, 0.42, trench, 0.17);
    wear(one, 0.3, 1.7, 0.045, 0, fabric("plain", c("#d8d2c0"), 3, 2));
    const belt = solid(new TorusGeometry(one.at.bodyRadius(0.95) + 0.13, 0.055, 8, 40), paint(c("#4b3526"), 0.5), 0, 0.95, 0.03);
    belt.rotation.x = Math.PI / 2;
    belt.scale.z = 1.5;
    one.body.add(belt, solid(new BoxGeometry(0.16, 0.15, 0.04), paint(brass, 0.3, 0.8), 0, 0.95, one.at.bodyRadius(0.95) * 1.08 + 0.2));
    // The collar is up. Of course it is.
    const collar = solid(new LatheGeometry([new Vector2(0.36, 0), new Vector2(0.5, 0.16), new Vector2(0.6, 0.36)], 32, 0.55, Math.PI * 2 - 1.1), trench, 0, 1.66, 0);
    one.body.add(collar);
    const tie = solid(new ConeGeometry(0.09, 0.62, 4), paint(c("#6e2b22"), 0.7), 0, 1.4, one.at.bodyRadius(1.4) * 1.03 + 0.09);
    tie.rotation.set(0.12, Math.PI / 4, 0);
    tie.scale.z = 0.35;
    one.body.add(tie);
    const loupe = new Group();
    loupe.add(solid(new TorusGeometry(0.27, 0.035, 12, 36), paint(brass, 0.25, 0.85), 0, 0.42, 0));
    loupe.add(add(new Mesh(new CircleGeometry(0.26, 30), new MeshPhysicalMaterial({ transparent: true, opacity: 0.16, roughness: 0, envMapIntensity: 2.6, side: DoubleSide })), 0, 0.42, 0, loupe));
    loupe.add(solid(new CylinderGeometry(0.035, 0.045, 0.36, 12), paint(walnut, 0.4), 0, 0, 0));
    loupe.position.set(0, 0.03, 0.08);
    one.hands.right.add(loupe);
    // Behind the glass the eye is enormous.
    const large = one.head.children.find((child) => child instanceof Group && child.children.length === 6 && child.position.x > 0);
    members.push({
      who: "scout", bat: one, x: m - 0.1, lampAt,
      act(t, a, k) {
        const pose = P(one);
        calm(one);
        const walk = Math.sin(t * 0.45);
        pose.turn = (1 - k) * (2.5 + walk * 0.25);
        pose.head.yaw = (1 - k) * walk * 0.35;
        pose.head.pitch = (1 - k) * -0.28;
        const look = k * ease(between(a, 0.5, 1.1)) * (1 - 0.92 * ease(between(a, 3.6, 4.2)) * (1 - ease(between(a, 6, 6.6))));
        const eyeH = one.at.shoulder + 0.55;
        pose.right.set(0.55 - look * 0.24, 1.35 + (1 - k) * 0.35 + look * (eyeH - 1.72), 0.72 + look * 0.42);
        pose.left.set(-0.55, 0.85 + 0.03 * walk, 0.35);
        if (large !== undefined) large.scale.setScalar(1 + look * 0.55);
        loupe.rotation.set(-0.1 * look, 0, -0.35 + look * 0.4);
        pose.brow = look > 0.5 ? 0.9 : k * 0.4;
        pose.look.x = k * Math.sin(a * 1.7) * 0.35;
        pose.mouth = k * talk(a, 2.5);
        pose.lean.x = look * 0.12;
        pose.smile = 0.45;
        pose.ears.l = k;
        pose.ears.r = 0.2;
        pose.flare = look * 0.3;
        papers.forEach((page, at) => { page.rotation.x = -0.05 - Math.abs(Math.sin(t * 0.9 + at * 1.3)) * 0.07; });
      },
    });
  }

  // ── Hands: can't say "done" ──────────────────────────────────────────────────────────────────────────────
  const drops: Mesh[] = [];
  {
    const n = 3;
    const m = middle(n);
    const kit = new Kit(stuffs);
    // Tools in their places.
    kit.box(3.7, 1.9, 0.08, "wood", c("#7d5e42"), [m, 4.35, -DEEP + 0.07]);
    const steel = c("#aab0a8");
    kit.box(0.1, 1, 0.07, "wood", walnut, [m - 1.4, 4.2, -DEEP + 0.18]).box(0.42, 0.2, 0.16, "metal", steel, [m - 1.4, 4.75, -DEEP + 0.2]);
    kit.box(0.09, 0.5, 0.09, "gloss", c("#7c2d23"), [m - 0.8, 4.7, -DEEP + 0.18]).box(0.05, 0.6, 0.05, "metal", steel, [m - 0.8, 4.2, -DEEP + 0.18]);
    kit.box(0.14, 0.9, 0.05, "metal", steel, [m - 0.25, 4.3, -DEEP + 0.16]).add(new TorusGeometry(0.14, 0.055, 8, 18, 4.6), "metal", steel, [m - 0.25, 4.84, -DEEP + 0.16], [0, 0, 2.4]);
    kit.box(1, 0.34, 0.03, "metal", steel, [m + 0.75, 4.75, -DEEP + 0.14], [0, 0, -0.1]).box(0.3, 0.3, 0.09, "wood", walnut, [m + 0.2, 4.8, -DEEP + 0.15]);
    for (let s = 0; s < 4; s += 1) kit.rod([m + 0.4 + s * 0.3, 3.75, -DEEP + 0.18], [m + 0.4 + s * 0.3, 4.3, -DEEP + 0.18], 0.045 - s * 0.006, "metal", steel).rod([m + 0.4 + s * 0.3, 4.25, -DEEP + 0.18], [m + 0.4 + s * 0.3, 4.45, -DEEP + 0.18], 0.06, "gloss", c(["#7c2d23", "#31574a", "#d6cfb8", "#8a6a3a"][s] ?? "#777777"));
    // The bench in front.
    kit.box(3.5, 0.2, 1.25, "wood", c("#8a6544"), [m, FLOOR + 1.12, -0.95], [0, 0, 0], 0.04);
    for (const x of [-1.55, 1.55]) kit.box(0.24, 1.05, 1, "wood", oak, [m + x, FLOOR + 0.52, -0.95]);
    kit.box(3, 0.16, 0.12, "wood", oak, [m, FLOOR + 0.35, -0.95]);
    // The case of a proper keyboard.
    kit.box(1.9, 0.14, 0.78, "metal", c("#5b625d"), [m, FLOOR + 1.29, -0.8], [0.09, 0, 0], 0.05);
    kit.add(new CylinderGeometry(0.15, 0.13, 0.3, 20), "gloss", c("#d8d2be"), [m + 1.35, FLOOR + 1.38, -0.75]).add(new TorusGeometry(0.09, 0.025, 8, 18), "gloss", c("#d8d2be"), [m + 1.52, FLOOR + 1.38, -0.75]);
    kit.box(0.46, 0.34, 0.4, "metal", c("#3f4a45"), [m - 1.4, FLOOR + 1.4, -0.9]).box(0.52, 0.1, 0.18, "metal", steel, [m - 1.4, FLOOR + 1.62, -0.85]);
    group.add(kit.done());
    const cap = paint(c("#dcd6c4"), 0.45);
    const capDark = paint(c("#6d7a72"), 0.45);
    const accent = paint(c("#a33a2d"), 0.45);
    const board = add(new Group(), m, FLOOR + 1.38, -0.8);
    board.rotation.x = 0.09;
    const rows = [11, 11, 10, 7];
    const keys = rows.flatMap((count, row) =>
      Array.from({ length: count }, (_, at) => {
        const wide = row === 3 && at === 3 ? 0.62 : 0.135;
        const x = row === 3 ? [-0.78, -0.62, -0.46, 0, 0.46, 0.62, 0.78][at] ?? 0 : -0.8 + at * 0.16 + row * 0.03;
        const key = solid(new BoxGeometry(wide, 0.09, 0.135), row === 0 && at === 0 ? accent : row === 3 || at === 0 || at === count - 1 ? capDark : cap, x, 0, -0.25 + row * 0.165);
        board.add(key);
        return { key, down: 0 };
      }),
    );
    // A lamp with an elbow, bent over the work.
    const kit2 = new Kit(stuffs);
    kit2.add(new CylinderGeometry(0.2, 0.24, 0.08, 20), "metal", bottle, [m - 1.05, FLOOR + 1.26, -1.35]).rod([m - 1.05, FLOOR + 1.28, -1.35], [m - 1.55, FLOOR + 2.35, -1.5], 0.03, "metal", steel).rod([m - 1.55, FLOOR + 2.35, -1.5], [m - 0.95, FLOOR + 3.05, -1.15], 0.03, "metal", steel).add(ball(0.06, 10), "metal", steel, [m - 1.55, FLOOR + 2.35, -1.5]);
    group.add(kit2.done());
    const hood = add(new Group(), m - 0.88, FLOOR + 3.02, -1.1);
    hood.rotation.set(0.35, 0, 0.55);
    const ink = lampInk();
    hood.add(solid(new CylinderGeometry(0.1, 0.32, 0.36, 24, 1, true), new MeshStandardMaterial({ color: bottle, roughness: 0.35, metalness: 0.3, side: DoubleSide })), solid(ball(0.12, 12), ink, 0, -0.1, 0));
    const halo = new MeshBasicMaterial({ map: fuzz, color: palette.lamp.clone().multiplyScalar(0.5), blending: AdditiveBlending, transparent: true, depthWrite: false });
    hood.add(add(new Mesh(new PlaneGeometry(1.8, 1.8), halo), 0, -0.15, 0.25, hood));
    lamps.push({ pivot: add(new Group()), swing: new Spring(1, 1), ink, halo, beam: undefined, n });
    const lampAt = new Vector3(m - 0.6, FLOOR + 3.4, -0.5);
    const shirt = fabric("plain", c("#ddd7c6"), 3, 2);
    const one = bat(n, 0, -2, { tall: 2.95, girth: 0.74, head: 0.66, ear: [0.62, 0.42, 0.64], coat: copperDark.clone().lerp(copper, 0.8), belly: copperLit, worn: [0.3, 1.6] });
    wear(one, 0.35, 1.62, 0.055, 0, shirt);
    wear(one, 0.3, 1.18, 0.1, 3.4, fabric("plain", c("#31463d"), 3, 2)).rotation.y = Math.PI;
    for (const side of [-1, 1]) {
      const strap = solid(new TorusGeometry(0.62, 0.035, 6, 24, 1.5), paint(c("#31463d"), 0.8), side * 0.27, 0.98, 0.05);
      strap.rotation.set(0, -Math.PI / 2, 0.05);
      one.body.add(strap);
      // Rolled sleeves.
      const cuff = solid(new TorusGeometry(0.13, 0.06, 8, 18), shirt, side * 0.62, 1.42, 0.12);
      cuff.rotation.set(1.1, side * 0.6, 0);
      one.body.add(cuff);
    }
    // It may not say that it is finished.
    const tape = solid(new PlaneGeometry(0.62, 0.21, 12, 1), new MeshStandardMaterial({ color: c("#d9d3c0"), roughness: 0.8, side: DoubleSide }));
    const bent = (tape.geometry as PlaneGeometry).getAttribute("position");
    for (let p = 0; p < bent.count; p += 1) bent.setZ(p, -((bent.getX(p) * 1.35) ** 2) + (p % 2) * 0.004);
    tape.geometry.computeVertexNormals();
    tape.position.set(0, -one.at.headTop * 0.43, one.at.headTop * 1.38);
    tape.rotation.set(0.32, 0, -0.07);
    one.head.add(tape);
    const pencil = solid(new CylinderGeometry(0.025, 0.025, 0.5, 6), paint(c("#a33a2d"), 0.5), 0.62, 0.22, 0.12);
    pencil.rotation.set(1.3, 0, 0.1);
    one.head.add(pencil);
    // Pages that leave the bench.
    for (let p = 0; p < 4; p += 1) {
      const page = solid(new PlaneGeometry(0.5, 0.64, 4, 1), new MeshStandardMaterial({ color: bone, roughness: 0.95, side: DoubleSide }), m, 0, 0);
      drops.push(page);
      group.add(page);
    }
    const order = [4, 17, 9, 25, 13, 30, 2, 21, 7, 28, 15, 11, 24, 6, 19, 33, 12, 35];
    members.push({
      who: "hands", bat: one, x: m, lampAt,
      act(t, a, k, { s, still }) {
        const pose = P(one);
        calm(one);
        // Types all night. Faster when somebody looks.
        const beat = t * (4.2 + k * 3.4);
        const stop = k * ease(between(a, 2.7, 3)) * (1 - ease(between(a, 4.6, 5)));
        const hit = (hand: number): number => Math.max(0, Math.sin(beat * Math.PI + hand * Math.PI)) ** 2 * (1 - stop);
        const at = (hand: number): number => ((order[(Math.floor((beat + hand) / 2) * 2 + hand) % order.length] ?? 0) % 11) * 0.07 - 0.36;
        const top = 1.42;
        pose.left.set(-0.36 + at(0) * 0.5, top + 0.16 - hit(0) * 0.14, 1.05);
        pose.right.set(0.36 + at(1) * 0.5 + stop * 0.25, top + 0.16 - hit(1) * 0.14 + stop * 0.75, 1.05 - stop * 0.1);
        keys.forEach((one2, nth) => {
          const mine = stop < 0.5 && [0, 1].some((hand) => hit(hand) > 0.5 && order[(Math.floor((beat + hand) / 2) * 2 + hand) % order.length] === nth);
          one2.down += ((mine ? 1 : 0) - one2.down) * Math.min(1, s * 26);
          one2.key.position.y = 0.03 - one2.down * 0.05;
        });
        pose.head.pitch = 0.24 - k * 0.2 * (0.5 + stop * 0.5);
        pose.head.yaw = Math.sin(t * 0.8) * 0.08;
        pose.look.y = -0.7 + k * 0.7;
        pose.look.x = Math.sin(t * 2.2) * 0.3 * (1 - k);
        pose.brow = -0.75 + k * 0.4 + stop * 1.3;
        pose.bob = k * 0.02 * Math.abs(Math.sin(beat * Math.PI));
        pose.lean.x = 0.08 - stop * 0.08;
        pose.head.roll = stop * 0.18;
        pose.ears.l = pose.ears.r = k * 0.3 + stop * 0.6;
        pose.flare = stop * 0.7 + hit(0) * 0.05;
        // Someone asks: is it done? The tape moves. No word comes out.
        tape.scale.x = 1 + stop * 0.05 * Math.sin(a * 24);
        drops.forEach((page, p) => {
          const age = (t * 0.16 + p / 4) % 1;
          page.visible = !still;
          const fall = age * age;
          page.position.set(m + 1.2 + Math.sin(age * 9 + p) * 0.22 + age * 0.3, FLOOR + 1.45 + Math.sin(Math.min(1, age * 3) * Math.PI) * 1.1 * (1 - age) - fall * 1.4, -0.5 + age * 0.6);
          if (page.position.y < FLOOR + 0.03) page.position.y = FLOOR + 0.03;
          page.rotation.set(-1.1 - Math.sin(age * 11 + p) * 0.5 * (1 - age), Math.sin(age * 7) * 0.8, age * 3 + p);
          (page.material as MeshStandardMaterial).transparent = true;
          (page.material as MeshStandardMaterial).opacity = Math.min(1, age * 12, (1 - age) * 7);
        });
      },
    });
  }

  // ── Referee: knows no excuses ────────────────────────────────────────────────────────────────────────────
  const marks: { mark: Mesh; sheet: Group }[] = [];
  {
    const n = 4;
    const m = middle(n);
    const kit = new Kit(stuffs);
    kit.box(4.5, 0.08, 0.1, "wood", walnut, [m, 5.2, -DEEP + 0.1]).box(4.5, 0.06, 0.1, "wood", walnut, [m, 4.2, -DEEP + 0.1]);
    // The stand, high enough for somebody small.
    kit.box(2.7, 1.25, 0.95, "wood", c("#7a5539"), [m, FLOOR + 0.62, -0.85], [0, 0, 0], 0.05).box(2.95, 0.14, 1.15, "wood", c("#8f6847"), [m, FLOOR + 1.3, -0.85], [0, 0, 0], 0.05);
    for (const x of [-0.88, 0, 0.88]) kit.box(0.74, 0.86, 0.05, "wood", c("#5c3e29"), [m + x, FLOOR + 0.62, -0.36], [0, 0, 0], 0.03).box(0.56, 0.68, 0.05, "wood", c("#80593b"), [m + x, FLOOR + 0.62, -0.33], [0, 0, 0], 0.03);
    kit.box(1.5, 0.55, 1, "wood", oak, [m, FLOOR + 0.27, -2.1]);
    // A brass bell, an hourglass.
    kit.add(new SphereGeometry(0.17, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), "metal", brass, [m + 1.1, FLOOR + 1.4, -0.75]).add(new CylinderGeometry(0.2, 0.21, 0.04, 24), "metal", brass, [m + 1.1, FLOOR + 1.39, -0.75]).add(ball(0.03, 8), "metal", brass, [m + 1.1, FLOOR + 1.6, -0.75]);
    for (const y of [1.4, 1.86]) kit.add(new CylinderGeometry(0.15, 0.15, 0.04, 20), "wood", walnut, [m - 1.1, FLOOR + y, -0.8]);
    for (let r = 0; r < 3; r += 1) kit.rod([m - 1.1 + Math.cos(r * 2.1) * 0.12, FLOOR + 1.4, -0.8 + Math.sin(r * 2.1) * 0.12], [m - 1.1 + Math.cos(r * 2.1) * 0.12, FLOOR + 1.86, -0.8 + Math.sin(r * 2.1) * 0.12], 0.014, "wood", walnut);
    kit.add(new ConeGeometry(0.09, 0.19, 16), "paper", c("#cdbb92"), [m - 1.1, FLOOR + 1.52, -0.8]);
    group.add(kit.done());
    const sheetMap = drawn(120, 150, (d) => {
      d.fillStyle = "#e6e0cd"; d.fillRect(0, 0, 120, 150);
      d.fillStyle = "#8b8577";
      for (let l = 0; l < 4; l += 1) d.fillRect(14, 16 + l * 12, 60 + ((l * 31) % 32), 4);
    });
    const stampMap = drawn(128, 128, (d) => {
      d.clearRect(0, 0, 128, 128);
      d.strokeStyle = "#2f7a4f"; d.lineCap = "round"; d.lineJoin = "round";
      d.lineWidth = 9; d.beginPath(); d.arc(64, 64, 50, 0.2, Math.PI * 2); d.stroke();
      d.lineWidth = 13; d.beginPath(); d.moveTo(40, 66); d.lineTo(58, 84); d.lineTo(90, 44); d.stroke();
      d.globalCompositeOperation = "destination-out";
      for (let q = 0; q < 60; q += 1) d.fillRect((q * 53) % 128, (q * 37) % 128, 3, 2);
    });
    for (let q = 0; q < 7; q += 1) {
      const hang = add(new Group(), m - 1.83 + q * 0.61, 5.14, -DEEP + 0.2);
      const page = solid(new PlaneGeometry(0.54, 0.72), new MeshStandardMaterial({ map: sheetMap, roughness: 0.95, side: DoubleSide }), 0, -0.38, 0);
      const clip = solid(new BoxGeometry(0.08, 0.13, 0.05), paint(walnut), 0, -0.02, 0.01);
      const mark = new Mesh(new PlaneGeometry(0.44, 0.44), new MeshStandardMaterial({ map: stampMap, transparent: true, roughness: 0.9, depthWrite: false }));
      mark.position.set(0.02, -0.52, 0.015);
      mark.rotation.z = ((q * 5) % 7) * 0.07 - 0.2;
      hang.add(page, clip, mark);
      marks.push({ mark, sheet: hang });
    }
    const lampAt = pendant(n, -0.15, -2.4, 0.5, c("#d8d2be"), 0.44);
    const stripes = fabric("stripes", c("#ded8c8"), 2, 1);
    const one = bat(n, 0, -2, { tall: 2.45, girth: 0.72, head: 0.7, ear: [0.55, 0.45, 0.68], coat: copper.clone().lerp(copperLit, 0.3), belly: copperLit.clone().lerp(bone, 0.25), worn: [0.25, 1.3], sleeve: stripes });
    one.root.position.y = FLOOR + 0.55;
    wear(one, 0.3, 1.34, 0.065, 0, stripes);
    for (const side of [-1, 1]) {
      const wing = solid(new ConeGeometry(0.15, 0.28, 4), paint(c("#1f1b18"), 0.7), side * 0.13, 1.36, one.at.bodyRadius(1.36) + 0.12);
      wing.rotation.z = side * (Math.PI / 2);
      wing.scale.z = 0.45;
      one.body.add(wing);
    }
    one.body.add(solid(ball(0.06, 10), paint(c("#1f1b18"), 0.7), 0, 1.36, one.at.bodyRadius(1.36) + 0.16));
    const whistle = new Group();
    const pipe = solid(new CylinderGeometry(0.075, 0.075, 0.1, 18), paint(brass, 0.2, 0.9));
    pipe.rotation.z = Math.PI / 2;
    whistle.add(pipe, solid(new BoxGeometry(0.08, 0.05, 0.15), paint(brass, 0.2, 0.9), 0, 0.045, 0.07));
    whistle.position.set(0.1, 0.95, one.at.bodyRadius(0.95) * 1.12 + 0.14);
    one.body.add(whistle);
    const stamp = new Group();
    stamp.add(solid(new CylinderGeometry(0.055, 0.075, 0.3, 14), paint(walnut, 0.35), 0, 0, 0), solid(ball(0.1, 14), paint(walnut, 0.35), 0, 0.18, 0), solid(new CylinderGeometry(0.19, 0.19, 0.09, 24), paint(brass, 0.3, 0.8), 0, -0.18, 0), solid(new CylinderGeometry(0.18, 0.18, 0.03, 24), paint(c("#2f7a4f"), 0.8), 0, -0.24, 0));
    stamp.position.set(0, -0.05, 0.1);
    one.hands.right.add(stamp);
    const pad = solid(new PlaneGeometry(0.75, 0.9), new MeshStandardMaterial({ map: sheetMap, roughness: 0.95 }), m + 0.32, FLOOR + 1.385, -0.72);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = 0.1;
    group.add(pad);
    members.push({
      who: "referee", bat: one, x: m, lampAt,
      act(t, a, k, { now }) {
        const pose = P(one);
        calm(one);
        // During the seven checks the arm goes up and down with the scroll, one sheet at a time.
        const busy = now > 1555 && now < 1602;
        const share = between(now, 1562, 1597) * 7;
        const beat = busy ? share % 1 : (t * 0.55) % 1;
        const idle = busy || k > 0.5;
        const up = idle ? ease(between(beat, 0.1, 0.55)) * (1 - ease(between(beat, 0.68, 0.78))) : 0;
        const thump = idle ? ease(between(beat, 0.7, 0.78)) * (1 - ease(between(beat, 0.8, 1))) : 0;
        pose.right.set(0.42, 1.1 + up * 0.98 - thump * 0.02, 1.02 - up * 0.3);
        pose.left.set(-0.6, 0.98, 0.86);
        pose.head.pitch = 0.1 - up * 0.22 + thump * 0.16;
        pose.head.yaw = busy ? 0.1 : Math.sin(t * 0.5) * 0.3 * (1 - k);
        pose.look.y = busy ? -0.4 + up * 0.8 : -0.1;
        pose.brow = -0.65 + up * 0.5;
        pose.smile = 0.05;
        pose.bob = up * 0.09;
        pose.lean.x = thump * 0.12 - up * 0.07;
        pose.mouth = busy ? 0 : k * talk(a, 2.2);
        pose.ears.l = pose.ears.r = up * 0.9 - 0.2;
        pose.flare = up * 0.75;
        whistle.rotation.z = Math.sin(t * 2) * 0.08 + up * 0.2;
        marks.forEach(({ mark, sheet }, q) => {
          const landed = between(share, q + 0.72, q + 0.84);
          mark.visible = landed > 0;
          mark.scale.setScalar(2.3 - 1.3 * ease(landed));
          (mark.material as MeshStandardMaterial).opacity = ease(landed);
          sheet.rotation.x = -0.03 - 0.03 * Math.sin(t * 0.8 + q) - (landed > 0 && landed < 1 ? 0.12 : 0);
        });
      },
    });
  }

  // ── Gate: can't be talked round ──────────────────────────────────────────────────────────────────────────
  const bars = new Group();
  let slam = false;
  const drop = new Spring(1.5, 0.24, 1);
  {
    const n = 5;
    const m = middle(n);
    const kit = new Kit(stuffs);
    // A stone arch, and the slot the gate runs in.
    const stone = c("#6d7067");
    for (const x of [-2.12, 0.62]) for (let y = 0; y < 8; y += 1) kit.box(0.46 + (y % 2) * 0.12, 0.62, 0.7, "plaster", stone.clone().multiplyScalar(0.85 + ((y * 7) % 5) * 0.07), [m + x, FLOOR + 0.32 + y * 0.63, -1.7], [0, 0, 0], 0.06);
    kit.box(3.5, 0.75, 0.72, "plaster", stone, [m - 0.75, 5.75, -1.7], [0, 0, 0], 0.06);
    // Keys on hooks, a stool, a stove-black box.
    kit.box(1.15, 0.8, 0.08, "wood", walnut, [m + 1.7, 4.4, -DEEP + 0.1]);
    for (let q = 0; q < 6; q += 1) kit.add(new TorusGeometry(0.06, 0.017, 6, 14), "metal", brass, [m + 1.3 + (q % 3) * 0.4, 4.58 - Math.floor(q / 3) * 0.4, -DEEP + 0.18]).box(0.025, 0.2, 0.025, "metal", brass, [m + 1.3 + (q % 3) * 0.4, 4.42 - Math.floor(q / 3) * 0.4, -DEEP + 0.18]);
    group.add(kit.done());
    const metal = new Kit(stuffs);
    for (let q = 0; q < 6; q += 1) {
      const x = -1.05 + q * 0.42;
      metal.box(0.13, 4.6, 0.13, "metal", iron, [x, 2.4, 0], [0, 0, 0], 0.03).add(new ConeGeometry(0.1, 0.34, 4), "metal", iron, [x, -0.02, 0], [Math.PI, Math.PI / 4, 0]);
    }
    for (const y of [0.6, 1.7, 2.8, 3.9]) {
      metal.box(2.4, 0.13, 0.1, "metal", iron, [0, y, 0.02], [0, 0, 0], 0.03);
      for (let q = 0; q < 6; q += 1) metal.add(ball(0.055, 8), "metal", c("#565c59"), [-1.05 + q * 0.42, y, 0.09]);
    }
    bars.add(metal.done());
    add(bars, m - 0.75, FLOOR + 0.2, -1.7);
    const lampAt = pendant(n, 1.35, -2.3, 0.9, c("#33423b"), 0.34);
    const uniform = fabric("plain", c("#27463c"), 4, 2);
    const one = bat(n, 1.45, -1.3, { reach: 0.5, tall: 3.2, girth: 0.88, head: 0.62, ear: [0.5, 0.38, 0.72], coat: copperDark.clone().lerp(copper, 0.35), belly: copper, worn: [0.15, 1.75], sleeve: uniform });
    wear(one, 0.22, 1.76, 0.09, 0, uniform, 0.05);
    buttons(one, [0.6, 0.86, 1.12, 1.38], -0.17, 0.12, brass);
    buttons(one, [0.6, 0.86, 1.12, 1.38], 0.17, 0.12, brass);
    const belt = solid(new TorusGeometry(one.at.bodyRadius(0.42) + 0.13, 0.06, 8, 44), paint(c("#1d1916"), 0.4), 0, 0.42, 0.05);
    belt.rotation.x = Math.PI / 2;
    one.body.add(belt);
    // The cap: peak, band, badge.
    const hat = new Group();
    const big = one.at.headTop;
    const crown = solid(new LatheGeometry([new Vector2(big * 0.86, 0), new Vector2(big * 0.88, 0.16), new Vector2(big * 1.1, 0.3), new Vector2(big * 1.06, 0.38), new Vector2(0, 0.42)], 36), uniform);
    const ribbon = solid(new CylinderGeometry(big * 0.89, big * 0.88, 0.15, 36, 1, true), paint(c("#1b1714"), 0.5), 0, 0.08, 0);
    const peak = solid(new CylinderGeometry(big * 1.02, big * 1.06, 0.035, 30, 1, false, -0.95, 1.9), new MeshPhysicalMaterial({ color: c("#14110f"), roughness: 0.18, clearcoat: 1 }), 0, 0, 0.12);
    peak.rotation.x = 0.2;
    const badge = solid(new CylinderGeometry(0.085, 0.085, 0.03, 6), paint(brass, 0.25, 0.9), 0, 0.17, big * 0.96);
    badge.rotation.x = Math.PI / 2;
    hat.add(crown, ribbon, peak, badge);
    hat.position.set(0, big * 0.62, 0.02);
    hat.rotation.x = -0.05;
    one.head.add(hat);
    // The key ring.
    const ring = new Group();
    ring.add(solid(new TorusGeometry(0.19, 0.022, 8, 28), paint(iron.clone().multiplyScalar(1.6), 0.3, 0.8), 0, -0.19, 0));
    const hanging = [-0.5, -0.15, 0.2, 0.55].map((lean, q) => {
      const key = new Group();
      key.add(solid(new CylinderGeometry(0.02, 0.02, 0.32, 8), paint(q % 2 === 0 ? brass : c("#8f9690"), 0.3, 0.8), 0, -0.18, 0), solid(new BoxGeometry(0.1, 0.07, 0.02), paint(brass, 0.3, 0.8), 0.05, -0.3, 0));
      key.position.set(Math.sin(lean) * 0.19, -0.19 - Math.cos(lean) * 0.19, 0);
      ring.add(key);
      return { key, lean, swing: new Spring(1.8 + q * 0.2, 0.07) };
    });
    ring.position.set(0, -0.05, 0.12);
    one.hands.left.add(ring);
    members.push({
      who: "gate", bat: one, x: m + 0.55, lampAt,
      act(t, a, k, { now, s }) {
        const pose = P(one);
        calm(one);
        const story = now > 1598 && now < 1622;
        // First try: shut. Second try: open.
        const want = story ? (now < 1604.5 ? 1 : now < 1613.5 ? 0 : 1) : k > 0.5 && a > 1.1 && a < 3 ? 0 : 0.86;
        const before = drop.x;
        const at = drop.to(want, s * (want < 0.5 ? 1.7 : 0.6));
        if (at < 0.02 && before >= 0.02) slam = true;
        bars.position.y = FLOOR + 0.2 + Math.max(0, at) * 4.3;
        const no = story && now > 1605 && now < 1611 ? 1 : !story && k > 0.5 && a > 1.5 && a < 2.9 ? 1 : 0;
        const yes = story && now > 1614 ? 1 : 0;
        pose.turn = -0.18 - (1 - k) * 0.2 * (story ? 0 : 1);
        pose.head.yaw = no * Math.sin(t * 9) * 0.34 + (1 - k) * Math.sin(t * 0.35) * 0.4 * (story ? 0.2 : 1);
        pose.head.pitch = yes * (0.1 + Math.sin(t * 6) * 0.18) - 0.02;
        pose.brow = no > 0 ? -1 : yes > 0 ? 0.6 : -0.35;
        pose.smile = yes * 0.9 - no * 0.2 + 0.05;
        pose.open = no > 0 ? 0.72 : 0.86;
        const jingle = k * Math.max(0, Math.sin(t * 7)) * (a < 1.2 && k > 0.5 ? 1 : 0.1);
        pose.left.set(-0.92, 1.12 + jingle * 0.12, 0.85);
        pose.right.set(0.86 - no * 0.35, 1.02 + no * 1.05, 0.62 + no * 0.35);
        pose.lean.z = no * -0.03;
        pose.mouth = !story ? k * talk(a, 1.6) : no * talk((t * 0.8) % 3, 1.4) * 0.6;
        pose.ears.l = pose.ears.r = no > 0 ? -0.8 : 0.3;
        pose.flare = no * 0.4 + yes * 0.15;
        hanging.forEach(({ key, lean, swing }) => { key.rotation.z = lean * -0.35 + swing.to(jingle * 0.8 * Math.sign(lean) + Math.sin(t * 1.1 + lean) * 0.08, s); });
      },
    });
  }

  // ── Night Desk: can't write code ─────────────────────────────────────────────────────────────────────────
  {
    const n = 6;
    const m = middle(n);
    const kit = new Kit(stuffs);
    // Books, floor to ceiling.
    for (const x of [-2.1, 0, 2.1]) kit.box(0.1, 5.2, 0.55, "wood", walnut, [m + x, FLOOR + 2.6, -DEEP + 0.3]);
    const tones = ["#6d3528", "#31574a", "#8a8168", "#3b332d", "#7d5b3a", "#4a5f56", "#a39a80", "#572a22"];
    let roll = 5;
    for (let shelf = 0; shelf < 5; shelf += 1) {
      const y = FLOOR + 0.25 + shelf * 1;
      kit.box(4.2, 0.08, 0.55, "wood", walnut, [m, y, -DEEP + 0.3]);
      for (const from of [-2.02, 0.08]) {
        let x = from;
        while (x < from + 1.72) {
          roll = (roll * 16807) % 2147483647;
          const r = roll / 2147483647;
          const w = 0.09 + r * 0.12;
          const h = 0.55 + ((r * 7.3) % 1) * 0.28;
          if (r > 0.08) kit.box(w - 0.012, h, 0.36, "paper", c(tones[Math.floor(r * 97) % tones.length] ?? "#777777").multiplyScalar(0.85), [m + x + w / 2, y + 0.04 + h / 2, -DEEP + 0.3], [0, 0, r > 0.93 ? -0.16 : 0], 0.015);
          x += w + (r < 0.08 ? 0.22 : 0);
        }
      }
    }
    // The desk.
    kit.box(3.6, 0.16, 1.35, "wood", c("#6b4329"), [m, FLOOR + 1.16, -0.95], [0, 0, 0], 0.05).box(3.2, 0.05, 1.05, "felt", c("#2b4a3e"), [m, FLOOR + 1.24, -0.95], [0, 0, 0], 0.02);
    for (const x of [-1.32, 1.32]) {
      kit.box(0.8, 1.08, 1.1, "wood", c("#573522"), [m + x, FLOOR + 0.54, -0.95]);
      for (const y of [0.28, 0.62, 0.93]) kit.box(0.64, 0.25, 0.05, "wood", c("#6b4329"), [m + x, FLOOR + y, -0.38]).add(ball(0.035, 8), "metal", brass, [m + x, FLOOR + y, -0.33]);
    }
    for (let q = 0; q < 9; q += 1) kit.box(0.62, 0.035, 0.8, "paper", bone.clone().multiplyScalar(0.92), [m - 1.25, FLOOR + 1.29 + q * 0.037, -0.95], [0, ((q * 7) % 5) * 0.05 - 0.1, 0], 0.005);
    // The banker's lamp: a brass foot and a green glass.
    kit.add(new CylinderGeometry(0.19, 0.23, 0.07, 24), "metal", brass, [m + 1.15, FLOOR + 1.3, -1.1]).rod([m + 1.15, FLOOR + 1.3, -1.1], [m + 1.15, FLOOR + 2.05, -1.1], 0.028, "metal", brass);
    kit.add(new CylinderGeometry(0.11, 0.09, 0.14, 16), "gloss", c("#1c1916"), [m + 0.62, FLOOR + 1.33, -0.7]);
    group.add(kit.done());
    const green = solid(new CylinderGeometry(0.24, 0.24, 0.95, 26, 1, true, -Math.PI / 2 - 0.25, Math.PI + 0.5), new MeshPhysicalMaterial({ color: c("#1f7a52"), emissive: c("#1c7a4c"), emissiveIntensity: 0.55, roughness: 0.12, clearcoat: 1, side: DoubleSide }), m + 1.15, FLOOR + 2.1, -1.05);
    green.rotation.set(0, 0, Math.PI / 2);
    green.rotation.order = "ZYX";
    green.rotation.set(0, Math.PI / 2, 0);
    green.geometry.rotateX(Math.PI / 2);
    green.geometry.rotateY(Math.PI / 2);
    green.rotation.set(0, 0, 0);
    group.add(green);
    const greenInk = green.material as MeshPhysicalMaterial;
    const ink = lampInk();
    const tube = solid(new CylinderGeometry(0.06, 0.06, 0.7, 12), ink, m + 1.15, FLOOR + 2.04, -1.02);
    tube.rotation.z = Math.PI / 2;
    group.add(tube);
    const halo = new MeshBasicMaterial({ map: fuzz, color: palette.lamp.clone().multiplyScalar(0.55), blending: AdditiveBlending, transparent: true, depthWrite: false });
    const haloAt = add(new Group(), m + 1.15, FLOOR + 1.9, -0.7);
    haloAt.add(new Mesh(new PlaneGeometry(2.4, 1.9), halo));
    lamps.push({ pivot: haloAt, swing: new Spring(1, 1), ink, halo, beam: undefined, n });
    const lampAt = new Vector3(m + 1, FLOOR + 2.3, -0.1);
    // The ledger, and a page that turns.
    const ruled = drawn(160, 200, (d) => {
      d.fillStyle = "#e4dec9"; d.fillRect(0, 0, 160, 200);
      d.fillStyle = "#9c9582";
      for (let l = 0; l < 12; l += 1) d.fillRect(14, 20 + l * 14, 60 + ((l * 41) % 66), 3);
    });
    const leafInk = new MeshStandardMaterial({ map: ruled, roughness: 0.95, side: DoubleSide });
    const book = add(new Group(), m - 0.05, FLOOR + 1.31, -0.72);
    book.rotation.x = 0.06;
    for (const side of [-1, 1]) {
      const page = solid(new PlaneGeometry(0.6, 0.78), leafInk, side * 0.31, 0.03, 0);
      page.rotation.set(-Math.PI / 2, side * 0.08, 0);
      book.add(page, solid(new BoxGeometry(0.64, 0.05, 0.84), paint(c("#6d2f25"), 0.6), side * 0.32, -0.02, 0));
    }
    const leaf = add(new Group(), 0, 0.04, 0, book);
    const leafPage = solid(new PlaneGeometry(0.6, 0.78), leafInk, 0.3, 0, 0);
    leafPage.rotation.x = -Math.PI / 2;
    leaf.add(leafPage);
    const waistcoat = fabric("tweed", c("#5b4a3c"), 3, 2);
    const one = bat(n, -0.05, -2.05, { tall: 2.75, girth: 0.7, head: 0.68, ear: [0.56, 0.42, 0.68], coat: copper.clone().lerp(c("#8d8073"), 0.35), belly: copperLit.clone().lerp(bone, 0.45), worn: [0.25, 1.5], sleepy: 0.55, sleeve: fabric("plain", c("#d6d0be"), 2, 2) });
    wear(one, 0.3, 1.52, 0.05, 0, fabric("plain", c("#d6d0be"), 3, 2));
    wear(one, 0.28, 1.42, 0.085, 0.75, waistcoat);
    buttons(one, [0.7, 0.92, 1.14], 0, 0.07, brass);
    // The visor: green light on the face.
    const big = one.at.headTop;
    const visor = solid(new CylinderGeometry(big * 1.12, big * 1.42, 0.13, 36, 1, true, -1.15, 2.3), new MeshPhysicalMaterial({ color: c("#2f9166"), transparent: true, opacity: 0.62, roughness: 0.1, clearcoat: 1, side: DoubleSide }), 0, big * 0.53, 0.05);
    visor.rotation.x = 0.12;
    const strap = solid(new CylinderGeometry(big * 1.03, big * 1.09, 0.1, 40, 1, true), paint(c("#1c2a24"), 0.6), 0, big * 0.6, 0);
    one.head.add(visor, strap);
    const half = new Group();
    for (const side of [-1, 1]) {
      const rim = solid(new TorusGeometry(one.at.eye * 0.98, 0.022, 8, 30), paint(brass, 0.25, 0.85), side * one.at.eyeX * 0.86, one.at.eyeY - one.at.eye * 0.42, one.at.eyeZ + one.at.eye * 1.5);
      half.add(rim);
    }
    one.head.add(half);
    const pen = solid(new CylinderGeometry(0.02, 0.012, 0.42, 8), paint(c("#1d1916"), 0.3), 0, 0.09, 0.14);
    pen.rotation.set(-0.5, 0, -0.4);
    one.hands.right.add(pen);
    members.push({
      who: "night-desk", bat: one, x: m - 0.05, lampAt,
      act(t, a, k, { power }) {
        greenInk.emissiveIntensity = power ? 0.55 : 0;
        const pose = P(one);
        calm(one);
        const up = k * (a < 3.2 ? 1 : 0.25);
        // Writes a line, starts the next, looks over the glasses when spoken to.
        const line = (t * 0.45) % 1;
        pose.right.set(0.06 + line * 0.34, 1.33 + Math.abs(Math.sin(t * 13)) * 0.025 * (1 - up), 1.12);
        pose.left.set(-0.52, 1.36, 0.95);
        pose.head.pitch = 0.33 - up * 0.36;
        pose.head.yaw = (line - 0.5) * 0.16 * (1 - up);
        pose.look.y = -0.6 + up * 0.75;
        pose.look.x = (line - 0.5) * 0.5 * (1 - up);
        pose.brow = up * 0.85 - 0.05;
        pose.open = 0.85 + up * 0.35;
        pose.mouth = k * talk(a, 2.8);
        pose.smile = 0.55 + up * 0.25;
        pose.lean.x = 0.1 - up * 0.08;
        pose.ears.l = pose.ears.r = -0.45 + up * 0.7;
        pose.flare = up * 0.2;
        const turn = ease(between((t * 0.14) % 1, 0.8, 0.95));
        leaf.rotation.z = turn * Math.PI * 0.96 + 0.04;
        leaf.visible = turn < 0.99;
      },
    });
  }

  // The change, on its way to the gate.
  const note = new Group();
  const noteInk = new MeshStandardMaterial({ map: drawn(100, 130, (d) => {
    d.fillStyle = "#e9e3d0"; d.fillRect(0, 0, 100, 130);
    d.fillStyle = "#93493a"; for (const y of [20, 34]) d.fillRect(14, y, 46, 5);
    d.fillStyle = "#3f7f59"; for (const y of [52, 66, 80, 94]) d.fillRect(14, y, 64 - (y % 3) * 9, 5);
  }), roughness: 0.95, side: DoubleSide });
  const folds = [-1, 1].map((side) => {
    const half = new Group();
    const page = solid(new PlaneGeometry(0.36, 0.86), noteInk, side * 0.18, 0, 0);
    half.add(page);
    note.add(half);
    return { half, side };
  });
  group.add(note);
  const noteX = new Spring(1.3, 0.55);
  const noteY = new Spring(1.5, 0.45);

  const since = members.map(() => -99);
  const forced = members.map(() => -99);
  const turnOf = members.map(() => new Spring(1.6, 0.9));
  let last = -1;
  return {
    group,
    members,
    start(who, time) {
      const n = WHO.indexOf(who as Who);
      if (n >= 0) {
        forced[n] = time / 1000;
        since[n] = time / 1000;
      }
    },
    shake(strong) {
      lamps.forEach(({ swing, n }) => { swing.v += strong * (n % 2 === 0 ? 1 : -0.8) * (0.8 + (n % 3) * 0.25); });
    },
    headTop(n, into) {
      const member = members[n];
      if (member === undefined) return into.set(0, 0, 0);
      member.bat.head.getWorldPosition(into);
      into.y += member.bat.at.headTop * 0.95;
      return into;
    },
    slammed() {
      const was = slam;
      slam = false;
      return was;
    },
    tick(moment, near) {
      const t = moment.time / 1000;
      if (moment.focus !== last) {
        if (moment.focus >= 0) since[moment.focus] = t;
        last = moment.focus;
      }
      members.forEach((member, n) => {
        const mine = n === moment.focus || t - (forced[n] ?? -99) < 5 ? 1 : 0;
        const k = moment.still ? mine : (turnOf[n]?.to(mine, moment.s) ?? 0);
        const close = near(member.x);
        member.bat.detail(1 + close * 13);
        // Nobody acts for an empty street.
        if (close < 0.02 && !moment.still) return;
        member.act(t, moment.still ? 1.2 : t - (since[n] ?? 0), k, moment);
        if (!moment.power) {
          member.bat.pose.mouth = 0;
          member.bat.pose.open = 1.15;
          member.bat.pose.ears.l = member.bat.pose.ears.r = 1;
        }
        if (moment.still) member.bat.rest();
        member.bat.update(moment.s, moment.time);
      });
      for (const { pivot, swing, ink, halo, beam } of lamps) {
        pivot.rotation.z = swing.to(Math.sin(t * 0.7 + pivot.position.x) * 0.012, moment.s);
        const on = moment.power ? 1 : 0;
        ink.color.copy(palette.lamp).multiplyScalar(on > 0 ? 1.45 : 0.04);
        halo.visible = on > 0;
        if (beam !== undefined) beam.opacity = on;
      }
      // The note: to the gate, thrown back, and through at the second try.
      const { now } = moment;
      const m = middle(5) - 0.75;
      note.visible = now > 1597 && now < 1622;
      const go = now < 1604 ? { x: m - 3.4 + between(now, 1598, 1604) * 3.2, y: 2.5 } : now < 1609 ? { x: m - 0.9, y: 1.1 } : now < 1614 ? { x: m - 0.1, y: 2.3 } : { x: m + 0.1 + between(now, 1614, 1619) * 2.6, y: 2.7 };
      note.position.set(noteX.to(go.x, moment.s), noteY.to(go.y + Math.sin(t * 1.9) * 0.08, moment.s), now > 1614 ? -2.6 : -0.75);
      note.rotation.set(0.1 * Math.sin(t * 1.4), 0.25, noteX.v * -0.06);
      for (const { half, side } of folds) half.rotation.y = side * (0.45 + 0.12 * Math.sin(t * 6) + Math.min(0.5, Math.abs(noteX.v) * 0.05));
    },
  };
}

