// The ground floor, open like a doll's house. Seven rooms, one for each of the crew, drawn from folded paper.
// Nothing in here glows: light means "a keyboard gets there", and these are rooms, not controls.
import {
  BoxGeometry, BufferGeometry, type Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SphereGeometry, TorusGeometry,
} from "three";
import { DEPTH, GROUND, type Palette, WIDTH } from "./building.ts";

export const ROOM = WIDTH / 7;

export function makeRooms(palette: Palette): { group: Group; tick(time: number): void } {
  const group = new Group();
  const deep = palette.deep.clone();
  const add = (shape: BufferGeometry, color: Color, x: number, y: number, z: number, turn = [0, 0, 0]): Mesh => {
    const mesh = new Mesh(shape, new MeshBasicMaterial({ color, side: DoubleSide }));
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
  add(new PlaneGeometry(WIDTH, deepRoom), floor, 0, 0.05, -deepRoom / 2, [-Math.PI / 2, 0, 0]);
  const middle = (n: number): number => -WIDTH / 2 + ROOM * (n + 0.5);
  for (let n = 0; n < 7; n += 1) {
    // Every other room a shade lighter, so that seven can be counted.
    add(new PlaneGeometry(ROOM, GROUND), n % 2 === 0 ? back : back.clone().multiplyScalar(1.22), middle(n), GROUND / 2, -deepRoom + 0.02);
  }
  for (let n = 0; n <= 7; n += 1) {
    add(new BoxGeometry(0.22, GROUND, deepRoom), side, -WIDTH / 2 + ROOM * n, GROUND / 2, -deepRoom / 2);
  }
  add(new BoxGeometry(WIDTH + 0.3, 0.4, 0.5), palette.wall.clone().multiplyScalar(1.25), 0, GROUND, 0.1);

  // Each of the crew: a small paper figure, copper coat, a head.
  const person = (n: number, x = 0, z = -2.2): Group => {
    const body = new Group();
    const coat = new Mesh(new ConeGeometry(0.62, 2.1, 5), new MeshBasicMaterial({ color: n % 2 === 0 ? wood : palette.copperDark }));
    coat.position.y = 1.1;
    const head = new Mesh(new SphereGeometry(0.4, 6, 5), new MeshBasicMaterial({ color: palette.copperLit }));
    head.position.y = 2.35;
    body.add(coat, head);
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
  for (let stamp = 0; stamp < 7; stamp += 1) {
    add(new PlaneGeometry(0.42, 0.42), stamp === 6 ? line : palette.moon, middle(4) - 1.65 + stamp * 0.55, 4.5, -deepRoom + 0.06);
  }
  add(new BoxGeometry(2.6, 1.2, 0.7), wood, middle(4), 0.6, -1.2);
  // Gate: bars.
  for (let bar = 0; bar < 6; bar += 1) add(new CylinderGeometry(0.07, 0.07, 4.4, 5), line, middle(5) - 1.7 + bar * 0.5, 2.2, -1.5);
  add(new BoxGeometry(3, 0.16, 0.16), line, middle(5) - 0.45, 4.1, -1.5);
  add(new BoxGeometry(3, 0.16, 0.16), line, middle(5) - 0.45, 0.7, -1.5);
  // Night Desk: a desk and the pile of finished pages.
  add(new BoxGeometry(2.4, 0.18, 1.3), wood, middle(6) + 0.8, 1.4, -2.4);
  for (let page = 0; page < 6; page += 1) {
    add(new BoxGeometry(0.9, 0.06, 0.65), palette.moon, middle(6) + 0.9, 1.54 + page * 0.09, -2.4, [0, page * 0.17, 0]);
  }
  return {
    group,
    tick(time) {
      rings.forEach((ring, n) => {
        ring.scale.setScalar(1 + 0.12 * Math.sin(time / 420 - n * 0.9));
      });
      people.forEach((body, n) => {
        body.rotation.y = 0.35 * Math.sin(time / 1700 + n * 1.3);
      });
    },
  };
}
