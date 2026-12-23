// The ground floor, open like a doll's house. Seven rooms, one for each of the crew, drawn from folded paper.
// Nothing in here glows: light means "a keyboard gets there", and these are rooms, not controls.
import {
  BoxGeometry, BufferGeometry, type Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SphereGeometry, TorusGeometry,
} from "three";
import { DEPTH, GROUND, type Palette, WIDTH } from "./building.ts";
import { boards, glow, sheet, wallpaper } from "./paper.ts";

export const ROOM = WIDTH / 7;

export function makeRooms(palette: Palette): { group: Group; tick(time: number, now: number): void } {
  const group = new Group();
  const deep = palette.deep.clone();
  const card = sheet(47);
  const add = (shape: BufferGeometry, color: Color, x: number, y: number, z: number, turn = [0, 0, 0]): Mesh => {
    const mesh = new Mesh(shape, new MeshBasicMaterial({ color, map: card, side: DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.rotation.set(turn[0] ?? 0, turn[1] ?? 0, turn[2] ?? 0);
    group.add(mesh);
    return mesh;
  };
  const back = palette.wall.clone().lerp(deep, 0.45);
  const floor = palette.wall.clone().multiplyScalar(1.35);
  const side = palette.wall.clone().lerp(deep, 0.2);
  const line = palette.moonSoft;
  const wood = palette.copper;
  const deepRoom = 4.6;
  add(new BoxGeometry(WIDTH, GROUND, DEPTH - deepRoom), palette.wall.clone().multiplyScalar(0.62), 0, GROUND / 2, -deepRoom - (DEPTH - deepRoom) / 2);
  const ground = add(new PlaneGeometry(WIDTH, deepRoom), floor, 0, 0.05, -deepRoom / 2, [-Math.PI / 2, 0, 0]);
  (ground.material as MeshBasicMaterial).map = boards();
  const middle = (n: number): number => -WIDTH / 2 + ROOM * (n + 0.5);
  for (let n = 0; n < 7; n += 1) {
    // Every other room a shade lighter, so that seven can be counted.
    const wall = add(new PlaneGeometry(ROOM, GROUND), back.clone().multiplyScalar(n % 2 === 0 ? 1.25 : 1.6), middle(n), GROUND / 2, -deepRoom + 0.02);
    (wall.material as MeshBasicMaterial).map = wallpaper(n);
  }
  for (let n = 0; n <= 7; n += 1) {
    add(new BoxGeometry(0.22, GROUND, deepRoom), side, -WIDTH / 2 + ROOM * n, GROUND / 2, -deepRoom / 2);
  }
  add(new BoxGeometry(WIDTH + 0.3, 0.4, 0.5), palette.wall.clone().multiplyScalar(1.25), 0, GROUND, 0.1);

  // Each of the crew: a hood with two folded ears, a coat with a light and a dark side, two arms. What each one lacks
  // can be seen on it: the Ear wears a band over the eyes, the Hands one over the mouth.
  const shadow = glow();
  const cut = (shape: BufferGeometry, color: Color, at: [number, number, number], turn: [number, number, number] = [0, 0, 0]): Mesh => {
    const mesh = new Mesh(shape, new MeshBasicMaterial({ color, map: card, side: DoubleSide }));
    mesh.position.set(...at);
    mesh.rotation.set(...turn);
    return mesh;
  };
  const person = (n: number, x = 0, z = -2.2): Group => {
    const body = new Group();
    const coat = n % 2 === 0 ? wood : palette.copperDark.clone().lerp(wood, 0.35);
    const shade = coat.clone().multiplyScalar(0.62);
    const face = palette.copperLit;
    // Half a cone in the light, half in the dark: a folded sheet.
    body.add(
      cut(new ConeGeometry(0.78, 2.2, 7, 1, false, 0, Math.PI), coat, [0, 1.1, 0], [0, -0.5, 0]),
      cut(new ConeGeometry(0.78, 2.2, 7, 1, false, Math.PI, Math.PI), shade, [0, 1.1, 0], [0, -0.5, 0]),
      cut(new ConeGeometry(0.56, 0.42, 7), shade.clone().multiplyScalar(0.8), [0, 1.86, 0], [Math.PI, 0, 0]),
      cut(new SphereGeometry(0.45, 7, 6), coat, [0, 2.34, -0.06]),
      cut(new SphereGeometry(0.34, 7, 6), face, [0, 2.3, 0.16]),
      cut(new ConeGeometry(0.2, 0.72, 3), coat, [-0.27, 2.86, -0.04], [0, 0.5, 0.26]),
      cut(new ConeGeometry(0.2, 0.72, 3), shade, [0.27, 2.86, -0.04], [0, -0.5, -0.26]),
      cut(new ConeGeometry(0.1, 0.46, 3), face, [-0.26, 2.8, 0.09], [0, 0.5, 0.26]),
      cut(new BoxGeometry(0.17, 0.95, 0.2), coat, [-0.55, 1.42, 0.16], [-0.5, 0, -0.5]),
      cut(new BoxGeometry(0.17, 0.95, 0.2), shade, [0.55, 1.42, 0.16], [-0.5, 0, 0.5]),
      cut(new SphereGeometry(0.12, 5, 4), face, [-0.75, 1.06, 0.38]),
      cut(new SphereGeometry(0.12, 5, 4), face, [0.75, 1.06, 0.38]),
      cut(new ConeGeometry(0.06, 0.14, 4), shade, [0, 2.24, 0.52], [Math.PI / 2, 0, 0]),
    );
    if (n === 1) body.add(cut(new CylinderGeometry(0.37, 0.37, 0.2, 9, 1, true), palette.deep, [0, 2.4, 0.15]));
    else for (const eye of [-0.13, 0.13]) body.add(cut(new SphereGeometry(n === 0 ? 0.075 : 0.05, 5, 4), palette.deep, [eye, 2.4, 0.47]));
    if (n === 0) for (const eye of [-0.14, 0.14]) body.add(cut(new TorusGeometry(0.13, 0.026, 4, 12), palette.moon, [eye, 2.4, 0.5]));
    if (n === 3) body.add(cut(new BoxGeometry(0.42, 0.14, 0.05), palette.moon, [0, 2.12, 0.47], [0.1, 0, 0.06]));
    if (n === 4) body.add(cut(new ConeGeometry(0.16, 0.32, 4), palette.moon, [0, 1.92, 0.42], [Math.PI, 0, 0]));
    if (n === 5) body.add(cut(new CylinderGeometry(0.42, 0.46, 0.14, 8), palette.deep, [0, 2.62, 0.02]));
    // It stands on the floor, it does not float.
    const foot = new Mesh(new PlaneGeometry(2.7, 1.9), new MeshBasicMaterial({ map: shadow, color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false }));
    foot.rotation.x = -Math.PI / 2;
    foot.position.y = 0.07;
    body.add(foot);
    body.position.set(middle(n) + x, 0, z);
    group.add(body);
    return body;
  };
  const people = [person(0, -1), person(1, 0.9), person(2, -1), person(3, -0.9), person(4, 0), person(5, 1.4), person(6, -1)];

  // Eye: a window to look out of, and a mouse on a stand.
  add(new PlaneGeometry(1.8, 1.8), line, middle(0) + 0.9, 3.7, -deepRoom + 0.05);
  add(new PlaneGeometry(1.5, 1.5), deep, middle(0) + 0.9, 3.7, -deepRoom + 0.08);
  add(new BoxGeometry(1.7, 0.16, 1.2), wood, middle(0) + 0.9, 1.3, -2.2);
  add(new SphereGeometry(0.36, 7, 5), palette.moon, middle(0) + 0.9, 1.55, -2.1).scale.set(1, 0.6, 1.4);
  // Ear: no window. Rings where the sound comes from.
  const rings = [0.5, 1, 1.5].map((r) => add(new RingGeometry(r, r + 0.09, 28), line, middle(1) - 0.9, 3.1, -deepRoom + 0.06));
  add(new TorusGeometry(0.46, 0.08, 5, 12, Math.PI), palette.moon, middle(1) + 0.9, 2.45, -2.2);
  // Scout: a wall of papers joined by strings, behind glass: look, don't touch.
  for (const [x, y] of [[0.2, 4.6], [1.4, 4.3], [0.7, 3.3], [1.7, 2.9]] as const) {
    add(new PlaneGeometry(0.75, 0.55), palette.moon, middle(2) + x, y, -deepRoom + 0.06, [0, 0, (x - 1) * 0.12]);
  }
  add(new BoxGeometry(0.05, 1.7, 0.02), palette.refuse, middle(2) + 0.9, 3.9, -deepRoom + 0.09, [0, 0, 0.9]);
  // Hands: a bench with a keyboard, and a door that is shut.
  add(new BoxGeometry(2.4, 0.18, 1.4), wood, middle(3) + 0.8, 1.4, -2.4);
  for (let key = 0; key < 8; key += 1) {
    add(new BoxGeometry(0.2, 0.1, 0.2), palette.moon, middle(3) + 0.2 + (key % 4) * 0.32, 1.55, -2.2 - Math.floor(key / 4) * 0.32);
  }
  add(new PlaneGeometry(1.2, 2.6), side, middle(3) + 1.5, 3.1, -deepRoom + 0.05);
  // Referee: seven stamps in a row on the wall.
  const stamps = Array.from({ length: 7 }, (_, stamp) => {
    const x = middle(4) - 1.65 + stamp * 0.55;
    add(new PlaneGeometry(0.46, 0.5), palette.moon, x, 4.5, -deepRoom + 0.06, [0, 0, ((stamp * 5) % 7) * 0.02 - 0.06]);
    return add(new RingGeometry(0.1, 0.17, 14), palette.copperDark, x, 4.5, -deepRoom + 0.12);
  });
  add(new BoxGeometry(2.6, 1.2, 0.7), wood, middle(4), 0.6, -1.2);
  // Gate: bars.
  const bars = [
    ...Array.from({ length: 6 }, (_, bar) => add(new CylinderGeometry(0.07, 0.07, 4.4, 6), line, middle(5) - 1.7 + bar * 0.5, 2.2, -1.5)),
    ...Array.from({ length: 6 }, (_, bar) => add(new ConeGeometry(0.11, 0.3, 5), line, middle(5) - 1.7 + bar * 0.5, 0.1, -1.5, [Math.PI, 0, 0])),
    add(new BoxGeometry(3, 0.16, 0.16), line, middle(5) - 0.45, 4.1, -1.5),
    add(new BoxGeometry(3, 0.16, 0.16), line, middle(5) - 0.45, 0.7, -1.5),
  ].map((mesh) => ({ mesh, y: mesh.position.y }));
  // Night Desk: a desk and the pile of finished pages.
  add(new BoxGeometry(2.4, 0.18, 1.3), wood, middle(6) + 0.8, 1.4, -2.4);
  for (let page = 0; page < 6; page += 1) {
    add(new BoxGeometry(0.9, 0.06, 0.65), palette.moon, middle(6) + 0.9, 1.54 + page * 0.09, -2.4, [0, page * 0.17, 0]);
  }
  // The change on its way: a folded note, from the Hands to the Referee, to the Gate, to the Night Desk.
  const note = new Group();
  note.add(cut(new PlaneGeometry(0.62, 0.8), palette.moon, [-0.29, 0, 0], [0, 0.5, 0]), cut(new PlaneGeometry(0.62, 0.8), line, [0.27, 0, 0], [0, -0.5, 0]));
  group.add(note);
  const stops = [
    { at: 25.6, x: middle(3) + 0.8, y: 2 }, { at: 26, x: middle(4) - 0.2, y: 3 }, { at: 26.55, x: middle(4) + 0.6, y: 2.1 },
    { at: 26.7, x: middle(5) - 2, y: 2.6 }, { at: 26.95, x: middle(5) - 2, y: 2.4 }, { at: 27.15, x: middle(6) + 0.9, y: 2.5 },
  ];
  return {
    group,
    tick(time, now) {
      const hour = now / 60;
      stamps.forEach((stamp, n) => {
        const landed = Math.min(1, Math.max(0, (hour - 25.95 - n * 0.075) / 0.05));
        stamp.visible = landed > 0;
        stamp.scale.setScalar(2.4 - 1.4 * landed);
      });
      // Shut while SonarQube says no, up once it says yes.
      const shut = Math.min(1, Math.max(0, (hour - 26.55) / 0.08)) * (1 - Math.min(1, Math.max(0, (hour - 26.92) / 0.12)));
      const open = hour < 26 ? 0 : 1 - shut;
      for (const { mesh, y } of bars) mesh.position.y = y + open * 3.6;
      const next = stops.findIndex((stop) => stop.at > hour);
      const b = stops[next === -1 ? stops.length - 1 : next];
      const a = stops[Math.max(0, (next === -1 ? stops.length : next) - 1)];
      if (a !== undefined && b !== undefined) {
        const share = a === b ? 1 : Math.min(1, Math.max(0, (hour - a.at) / (b.at - a.at)));
        const soft = share * share * (3 - 2 * share);
        note.position.set(a.x + (b.x - a.x) * soft, a.y + (b.y - a.y) * soft + Math.sin(share * Math.PI) * 0.7, -0.7);
        note.rotation.set(0, Math.sin(time / 800) * 0.35, Math.sin(share * Math.PI * 2) * 0.35);
      }
      rings.forEach((ring, n) => {
        ring.scale.setScalar(1 + 0.12 * Math.sin(time / 420 - n * 0.9));
      });
      people.forEach((body, n) => {
        body.rotation.y = 0.3 * Math.sin(time / 1700 + n * 1.3);
        body.position.y = 0.05 * Math.max(0, Math.sin(time / 520 + n * 2.1));
      });
    },
  };
}
