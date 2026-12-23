// Nox: the bat of the house. Hangs under the street lamp, flies ahead through the night, and goes home at dawn.
import { DoubleSide, Group, MeshPhysicalMaterial, Vector3 } from "three";
import { type Bat, makeBat } from "./bat.ts";
import type { Palette } from "./house.ts";
import { between, ease, Spring } from "./spring.ts";
import { type Joint, makeWing } from "./wing.ts";

const SPREAD: Joint[] = [[0.42, 1.5, 0], [1.15, 1.95, -0.15], [1.95, 2.2, 0.05], [3.75, 1.75, -0.35], [3.2, 0.62, -0.45], [2.05, 0.22, -0.4], [0.35, 0.42, -0.12]];
const WRAPPED: Joint[] = [[0.42, 1.5, 0], [0.86, 0.85, 0.1], [0.74, 1.72, 0.42], [0.1, 0.12, 0.72], [0.42, 0.05, 0.66], [0.74, 0.2, 0.4], [0.35, 0.42, -0.12]];
export type Nox = { group: Group; bat: Bat; tick(s: number, time: number, now: number, still: boolean, eye: Vector3): void };

export function makeNox(palette: Palette, places: { lamp: Vector3; fuse: Vector3; home: Vector3; height: number }): Nox {
  const group = new Group();
  const bat = makeBat({ tall: 2.7, girth: 0.6, head: 0.68, ear: [0.74, 0.46, 0.62], coat: palette.copper.clone().lerp(palette.copperLit, 0.1), belly: palette.copperLit, arms: false });
  const inner = new Group();
  // It turns round its middle, not round its feet.
  bat.root.position.y = -1.4;
  inner.add(bat.root);
  group.add(inner);
  const skin = new MeshPhysicalMaterial({ color: palette.copper.clone().multiplyScalar(0.42), roughness: 0.55, side: DoubleSide, sheen: 1, sheenRoughness: 0.35, sheenColor: palette.copper.clone() });
  const boneInk = new MeshPhysicalMaterial({ color: palette.copper.clone().multiplyScalar(0.6), roughness: 0.6 });
  const wings = [-1, 1].map((side) => makeWing(side, skin, boneInk, bat.body));
  const wing = (fold: number, flap: number): void => {
    for (const one of wings) {
      const { side, joints } = one;
      joints.forEach((joint, n) => {
        const a = SPREAD[n] ?? [0, 0, 0];
        const b = WRAPPED[n] ?? [0, 0, 0];
        const far = Math.max(0, a[0] - 0.42);
        // The tip comes after the wrist: a wing bends, it is not a board.
        const beat = Math.sin(flap - far * 0.28) * far * 0.42;
        const pinch = 1 - 0.12 * Math.max(0, Math.cos(flap)) * Math.min(1, far);
        const x = a[0] * pinch * (1 - fold) + b[0] * fold;
        const y = a[1] * (1 - fold) + b[1] * fold;
        const z = (a[2] + beat) * (1 - fold) + b[2] * fold;
        joint.set(x * side, y, z);
      });
      one.settle(fold > 0.5 ? 0.06 : -Math.cos(flap) * 0.18 - 0.07);
    }
  };

  const { lamp, fuse, home, height } = places;
  // Where it is at which minute of the night. Between two places it flies.
  const stops: { at: number; till: number; to: Vector3; hang: boolean; perch: boolean; size: number }[] = [
    { at: 1380, till: 1393, to: lamp, hang: true, perch: false, size: 2.15 },
    { at: 1409, till: 1412, to: new Vector3(-12, height * 0.72, 12), hang: false, perch: false, size: 2.2 },
    { at: 1432, till: 1433, to: new Vector3(24, height * 0.5, 18), hang: false, perch: false, size: 1.6 },
    { at: 1470, till: 1560, to: new Vector3(34, 20, 6), hang: false, perch: false, size: 1.2 },
    { at: 1628, till: 1692, to: fuse, hang: false, perch: true, size: 0.92 },
    { at: 1712, till: 1716, to: new Vector3(4, 11, 9), hang: false, perch: false, size: 1.3 },
    { at: 1775, till: 1776, to: new Vector3(-24, height * 0.6, 20), hang: false, perch: false, size: 2 },
    { at: 1806, till: 1807, to: new Vector3(18, height * 0.55, 22), hang: false, perch: false, size: 2.3 },
    { at: 1836, till: 1900, to: home, hang: true, perch: false, size: 2.1 },
  ];
  const x = new Spring(0.7, 0.85, lamp.x);
  const y = new Spring(0.7, 0.8, lamp.y);
  const z = new Spring(0.7, 0.85, lamp.z);
  const fold = new Spring(1.3, 0.75, 1);
  const over = new Spring(0.9, 0.62, 1);
  const face = new Spring(0.9, 0.8, 0);
  const tilt = new Spring(1, 0.7, 0);
  const swing = new Spring(0.55, 0.06, 0);
  const size = new Spring(0.8, 1, 2.15);
  const want = new Vector3();
  let beat = 0;
  let begun = false;
  return {
    group,
    bat,
    tick(s, time, now, still, eye) {
      const t = time / 1000;
      const after = stops.findIndex((stop) => stop.at > now);
      const here = stops[after === -1 ? stops.length - 1 : Math.max(0, after - 1)];
      const next = after === -1 ? here : stops[after];
      if (here === undefined || next === undefined) return;
      const resting = now <= here.till || here === next;
      const share = resting ? 0 : ease(between(now, here.till, next.at));
      want.copy(here.to).lerp(next.to, share);
      if (!resting) want.y += Math.sin(share * Math.PI) * 5;
      const hang = resting ? here.hang : share > 0.93 && next.hang;
      const perch = resting ? here.perch : share > 0.93 && next.perch;
      const sits = hang || perch;
      if (!sits) {
        want.x += Math.sin(t * 0.8) * 2;
        want.y += Math.sin(t * 1.25) * 1.1;
      }
      if (still || !begun) {
        x.at(want.x); y.at(want.y); z.at(want.z);
        begun = true;
      }
      group.position.set(x.to(want.x, s), y.to(want.y, s), z.to(want.z, s));
      group.scale.setScalar(size.to(here.size + (next.size - here.size) * share, s));
      const fast = Math.hypot(x.v, y.v, z.v);
      const near = group.position.distanceTo(want) < 1.2;
      const rest = sits && near;
      const wrapped = fold.to(rest ? 1 : 0, s);
      const upside = over.to(hang && near ? 1 : 0, s);
      const toReader = Math.atan2(eye.x - group.position.x, eye.z - group.position.z);
      const along = Math.max(-1, Math.min(1, x.v / 9)) * 1.15;
      const heading = face.to(rest ? toReader : along + toReader * 0.4, s);
      if (rest && Math.sin(t * 0.31) > 0.995) swing.v += 0.02;
      const sway = swing.to(Math.sin(t * 0.9) * 0.05, s);
      inner.rotation.set(tilt.to(rest ? 0 : 0.45 + Math.min(0.4, fast * 0.03), s), heading * (1 - upside * 2), Math.PI * upside + sway - (rest ? 0 : x.v * 0.018), "ZYX");
      beat += s * (rest ? 0 : 8.5 + Math.max(-2, Math.min(4, y.v * 0.5)));
      wing(Math.min(1, Math.max(0, wrapped)), beat);
      const pose = bat.pose;
      pose.bob = rest ? 0 : Math.cos(beat) * 0.12;
      pose.head.pitch = rest ? (hang ? 0.12 : 0.05) : -0.35;
      pose.head.yaw = Math.sin(t * 0.5) * 0.18;
      pose.head.roll = Math.sin(t * 0.37) * 0.14;
      pose.look.x = Math.sin(t * 0.7) * 0.25;
      pose.ears.l = 0.3 + Math.max(0, Math.sin(t * 0.9)) * 0.6;
      pose.ears.r = 0.3 + Math.max(0, Math.sin(t * 0.9 + 2)) * 0.6;
      pose.brow = 0.3 * Math.sin(t * 0.33);
      pose.smile = 0.85;
      if (still) bat.rest();
      bat.update(s, time);
    },
  };
}
