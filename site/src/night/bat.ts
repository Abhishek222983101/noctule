// One bat, as a puppet: a furry body, a face that can feel something, ears and wing arms with weight.
// Whoever animates it only says what it wants (look there, hand here, ears up). The springs do the rest.
import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, type CanvasTexture, CatmullRomCurve3, Color, ConeGeometry, DoubleSide, Group, LatheGeometry, type Material, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, SphereGeometry, TubeGeometry, Vector2, Vector3,
} from "three";
import { type Fur, fur } from "./fur.ts";
import { Spring } from "./spring.ts";
import { drawn } from "./surfaces.ts";

export type Shape = {
  tall: number;
  girth: number;
  head: number;
  /** Height, width and how far they stand apart. */
  ear: [number, number, number];
  coat: Color;
  belly: Color;
  /** No hair between these heights: something is worn there. */
  worn?: [number, number];
  arms?: boolean;
  /** What the arms wear. Without it, short fur. */
  sleeve?: Material;
  /** Half-closed eyes when at rest, 0 to 1. */
  sleepy?: number;
};

export type Pose = {
  head: { yaw: number; pitch: number; roll: number };
  lean: { x: number; z: number };
  turn: number;
  bob: number;
  look: { x: number; y: number };
  open: number;
  brow: number;
  mouth: number;
  smile: number;
  ears: { l: number; r: number };
  left: Vector3;
  right: Vector3;
};

export type Bat = {
  root: Group;
  body: Group;
  head: Group;
  hands: { left: Group; right: Group };
  pose: Pose;
  /** Where things on the face and body are, for whoever dresses it. */
  at: { shoulder: number; hip: number; eyeX: number; eyeY: number; eyeZ: number; eye: number; nose: Vector3; headTop: number; bodyRadius(y: number): number };
  detail(layers: number): void;
  glint(strong: number): void;
  update(s: number, time: number): void;
  rest(): void;
};

let iris: CanvasTexture | undefined;
const eyeball = (): CanvasTexture => {
  iris ??= drawn(512, 256, (ink) => {
    ink.fillStyle = "#1b0f0a";
    ink.fillRect(0, 0, 512, 256);
    const round = ink.createRadialGradient(128, 128, 14, 128, 128, 54);
    round.addColorStop(0, "#050302");
    round.addColorStop(0.58, "#0a0503");
    round.addColorStop(0.63, "#7a3f17");
    round.addColorStop(0.84, "#c07a34");
    round.addColorStop(0.95, "#4a2410");
    round.addColorStop(1, "#1b0f0a");
    ink.fillStyle = round;
    ink.beginPath();
    ink.arc(128, 128, 54, 0, Math.PI * 2);
    ink.fill();
    ink.globalAlpha = 0.3;
    ink.strokeStyle = "#f0b468";
    for (let ray = 0; ray < 46; ray += 1) {
      const a = (ray / 46) * Math.PI * 2;
      ink.beginPath();
      ink.moveTo(128 + Math.cos(a) * 29, 128 + Math.sin(a) * 29);
      ink.lineTo(128 + Math.cos(a) * 42, 128 + Math.sin(a) * 42);
      ink.stroke();
    }
  });
  return iris;
};

const bump = (x: number, y: number, z: number, cx: number, cy: number, cz: number, wide: number): number =>
  Math.exp(-((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / (wide * wide));

/** One ear: a cupped leaf, the inside bare. */
function ear(high: number, wide: number, side: number, inside: boolean, coat: Color, skin: Color): BufferGeometry {
  const across = 14;
  const up = 14;
  const at: number[] = [];
  const tint: number[] = [];
  const index: number[] = [];
  const mixed = new Color();
  for (let j = 0; j <= up; j += 1) {
    const v = j / up;
    const half = wide * (1 - v) ** 0.52 * (0.5 + 1.15 * v) * (inside ? 0.93 : 1);
    for (let i = 0; i <= across; i += 1) {
      const u = (i / across) * 2 - 1;
      const fold = 0.03 * Math.sin(v * 26) * (1 - Math.abs(u)) * (inside ? 1 : 0) * high;
      at.push(u * half * (1 - 0.1 * u * side) + side * 0.12 * v * v * high, v * high, half * (0.95 * u * u - 0.5) - 0.18 * v * v * high + (inside ? 0.022 : -0.012) + fold * 0.35);
      const rim = Math.abs(u) ** 4;
      if (inside) mixed.copy(skin).multiplyScalar(0.5 + 0.55 * v + 0.12 * Math.sin(v * 26)).lerp(coat, rim * 0.6);
      else mixed.copy(coat).multiplyScalar(0.82 + 0.2 * v);
      tint.push(mixed.r, mixed.g, mixed.b);
      if (i < across && j < up) {
        const a = j * (across + 1) + i;
        index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
      }
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  shape.setAttribute("color", new BufferAttribute(new Float32Array(tint), 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

export function makeBat(shape: Shape, layers = 14): Bat {
  const { tall, girth, head: big, coat, belly } = shape;
  const root = new Group();
  const body = new Group();
  const head = new Group();
  root.add(body);
  body.add(head);
  const skin = new MeshPhysicalMaterial({ color: coat.clone().multiplyScalar(0.42), roughness: 0.55, sheen: 0.4, sheenRoughness: 0.5, sheenColor: new Color(0.7, 0.4, 0.28) });
  const cast = <T extends Object3D>(one: T): T => {
    one.traverse((part) => {
      part.castShadow = true;
      part.receiveShadow = true;
    });
    return one;
  };
  const part = (geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0): Mesh => {
    const mesh = cast(new Mesh(geometry, material));
    mesh.position.set(x, y, z);
    return mesh;
  };
  const furs: Fur[] = [];

  // The body: a pear, a little deeper than it is wide at the belly.
  const neck = tall * 0.6;
  const profile = (y: number): number => {
    const v = Math.min(1, Math.max(0, (y - 0.1) / (neck + 0.12 - 0.1)));
    return girth * (Math.sin(Math.PI * Math.min(1, 0.16 + v * 0.86) ** 0.86) ** 0.62 * (1.02 - v * 0.42));
  };
  const outline = Array.from({ length: 19 }, (_, n) => {
    const v = n / 18;
    const y = 0.1 + v * (neck + 0.12 - 0.1);
    return new Vector2(n === 0 || n === 18 ? 0.001 : profile(y), y);
  });
  const pear = new LatheGeometry(outline, 34);
  {
    const p = pear.getAttribute("position");
    const colours = new Float32Array(p.count * 3);
    const long = new Float32Array(p.count);
    const tint = new Color();
    for (let n = 0; n < p.count; n += 1) {
      const x = p.getX(n);
      const y = p.getY(n);
      const z = p.getZ(n);
      const low = Math.max(0, 1 - y / neck);
      p.setZ(n, z * (z > 0 ? 1.02 + low * 0.14 : 0.94));
      const front = Math.max(0, z / (Math.hypot(x, z) + 0.001));
      tint.copy(coat).multiplyScalar(0.72 + 0.3 * (y / neck)).lerp(belly, front ** 2.2 * 0.85);
      colours.set([tint.r, tint.g, tint.b], n * 3);
      const worn = shape.worn;
      const covered = worn !== undefined && y > worn[0] && y < worn[1];
      long[n] = covered ? 0 : 0.8 + 0.25 * Math.max(0, y / neck - 0.6);
    }
    pear.computeVertexNormals();
    const one = fur(pear, colours, long, 0.13, layers);
    furs.push(one);
    body.add(one.mesh);
  }

  // The head: round, wide in the cheeks, with a short snout.
  const ball = new SphereGeometry(1, 44, 32);
  {
    const p = ball.getAttribute("position");
    const colours = new Float32Array(p.count * 3);
    const long = new Float32Array(p.count);
    const tint = new Color();
    const dark = coat.clone().multiplyScalar(0.55);
    for (let n = 0; n < p.count; n += 1) {
      const x = p.getX(n);
      const y = p.getY(n);
      const z = p.getZ(n);
      const snout = bump(x, y, z, 0, -0.24, 0.97, 0.42);
      const cheek = bump(Math.abs(x), y, z, 0.78, -0.4, 0.42, 0.5);
      const socket = bump(Math.abs(x), y, z, 0.4, 0.14, 0.9, 0.27);
      const by = 1 + snout * 0.46 + cheek * 0.13 - socket * 0.1;
      p.setXYZ(n, x * by * 1.07 * big, (y * by * 0.94 - snout * 0.05) * big, z * by * 0.95 * big);
      tint.copy(coat).multiplyScalar(0.92 + 0.2 * y);
      tint.lerp(belly, Math.min(1, snout * 0.95 + cheek * 0.55));
      tint.lerp(dark, bump(x, y, z, 0, 0.75, 0.62, 0.42) * 0.45 + socket * 0.35);
      colours.set([tint.r, tint.g, tint.b], n * 3);
      const bare = Math.max(bump(x, y, z, 0, -0.24, 0.97, 0.3), bump(Math.abs(x), y, z, 0.4, 0.14, 0.9, 0.22) * 0.9);
      long[n] = Math.max(0.05, (0.62 + cheek * 0.6) * (1 - bare * 0.92));
    }
    ball.computeVertexNormals();
    const one = fur(ball, colours, long, 0.12 * (big / 0.62), layers, 50);
    furs.push(one);
    head.add(one.mesh);
  }
  head.position.y = neck + big * 0.62;

  // The face.
  const eyeX = big * 0.42;
  const eyeY = big * 0.15;
  const eyeZ = big * 0.79;
  const eye = big * 0.28;
  const wet = new MeshPhysicalMaterial({ map: eyeball(), roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 });
  const lidInk = new MeshStandardMaterial({ color: coat.clone().multiplyScalar(0.72), roughness: 0.8 });
  const shine = new MeshBasicMaterial({ color: 0xffffff });
  const glintInk = new MeshBasicMaterial({ color: new Color(1, 0.72, 0.4), transparent: true, opacity: 0 });
  const lidTop = new SphereGeometry(eye * 1.09, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const lidLow = new SphereGeometry(eye * 1.07, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  lidInk.side = DoubleSide;
  const eyes = [-1, 1].map((side) => {
    const hole = new Group();
    hole.position.set(side * eyeX, eyeY, eyeZ);
    hole.rotation.y = side * 0.22;
    const globe = part(new SphereGeometry(eye, 24, 18), wet);
    globe.castShadow = false;
    const top = part(lidTop, lidInk);
    const low = part(lidLow, lidInk);
    const spark = new Mesh(new SphereGeometry(eye * 0.15, 8, 6), shine);
    spark.position.set(-eye * 0.34, eye * 0.4, eye * 0.86);
    const small = new Mesh(new SphereGeometry(eye * 0.07, 6, 5), shine);
    small.position.set(eye * 0.32, -eye * 0.3, eye * 0.91);
    const ghost = new Mesh(new SphereGeometry(eye * 0.42, 10, 8), glintInk);
    ghost.position.z = eye * 0.68;
    hole.add(globe, top, low, spark, small, ghost);
    head.add(hole);
    // A brow: a tuft that says most of what the face says.
    const brow = part(new CapsuleGeometry(big * 0.045, big * 0.24, 4, 8), new MeshStandardMaterial({ color: coat.clone().multiplyScalar(0.34), roughness: 1 }));
    brow.rotation.z = Math.PI / 2;
    const arch = new Group();
    arch.position.set(side * eyeX * 1.02, eyeY + eye * 1.42, eyeZ * 0.98);
    arch.add(brow);
    head.add(arch);
    return { side, globe, top, low, arch, hole };
  });
  const nose = new Vector3(0, -big * 0.2, big * 1.4);
  const nosePart = part(new SphereGeometry(big * 0.105, 14, 10), new MeshPhysicalMaterial({ color: new Color(0.09, 0.045, 0.035), roughness: 0.28, clearcoat: 0.7 }), nose.x, nose.y, nose.z);
  nosePart.scale.set(1.35, 0.85, 0.8);
  head.add(nosePart);
  const dark = new MeshStandardMaterial({ color: new Color(0.1, 0.03, 0.025), roughness: 0.6 });
  const lip = new Group();
  lip.position.set(0, -big * 0.38, big * 1.27);
  for (const side of [-1, 1]) {
    const curve = new CatmullRomCurve3([new Vector3(0, big * 0.07, big * 0.075), new Vector3(side * big * 0.07, -big * 0.005, big * 0.05), new Vector3(side * big * 0.17, 0, -big * 0.02), new Vector3(side * big * 0.25, big * 0.075, -big * 0.14)]);
    const line = part(new TubeGeometry(curve, 14, big * 0.0135, 5), dark);
    line.name = "smile";
    lip.add(line);
    const fang = part(new ConeGeometry(big * 0.026, big * 0.085, 7), new MeshStandardMaterial({ color: new Color(0.92, 0.88, 0.78), roughness: 0.35 }), side * big * 0.085, -big * 0.035, big * 0.045);
    fang.rotation.x = Math.PI;
    lip.add(fang);
  }
  const jaw = new Group();
  const gape = part(new SphereGeometry(big * 0.13, 14, 10), dark);
  const tongue = part(new SphereGeometry(big * 0.08, 10, 8), new MeshStandardMaterial({ color: new Color(0.55, 0.16, 0.13), roughness: 0.5 }), 0, -big * 0.055, big * 0.04);
  jaw.add(gape, tongue);
  jaw.position.set(0, -big * 0.42, big * 1.19);
  head.add(lip, jaw);

  // Ears.
  const earSkin = new Color(0.62, 0.32, 0.24);
  const leather = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: DoubleSide });
  const velvet = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide, sheen: 1, sheenRoughness: 0.4, sheenColor: coat.clone().multiplyScalar(0.8) });
  const ears = [-1, 1].map((side) => {
    const pivot = new Group();
    pivot.position.set(side * big * shape.ear[2], big * 0.6, -big * 0.02);
    const leaf = new Group();
    leaf.add(cast(new Mesh(ear(shape.ear[0], shape.ear[1], side, false, coat, earSkin), velvet)), cast(new Mesh(ear(shape.ear[0], shape.ear[1], side, true, coat, earSkin), leather)));
    pivot.add(leaf);
    head.add(pivot);
    return { side, pivot, swing: new Spring(3.4, 0.28), turn: new Spring(4.2, 0.35) };
  });

  // Feet: three toes each.
  const claw = new MeshStandardMaterial({ color: new Color(0.16, 0.1, 0.08), roughness: 0.4 });
  for (const side of [-1, 1]) {
    const foot = new Group();
    foot.position.set(side * girth * 0.46, 0.07, girth * 0.72);
    foot.rotation.y = side * 0.25;
    for (const toe of [-1, 0, 1]) {
      const one = part(new CapsuleGeometry(0.052, 0.13, 4, 8), skin, toe * 0.085, 0, 0.05 - Math.abs(toe) * 0.02);
      one.rotation.set(Math.PI / 2, 0, -toe * 0.25);
      const nail = part(new ConeGeometry(0.026, 0.08, 6), claw, toe * 0.105, -0.01, 0.18 - Math.abs(toe) * 0.02);
      nail.rotation.x = Math.PI / 2 + 0.3;
      foot.add(one, nail);
    }
    root.add(foot);
  }

  // Wing arms: two bones and a hand, and the skin that hangs from them.
  const shoulder = neck * 0.86;
  const reach = tall * 0.235;
  const membrane = new MeshPhysicalMaterial({ color: coat.clone().multiplyScalar(0.36), roughness: 0.62, side: DoubleSide, sheen: 0.7, sheenRoughness: 0.35, sheenColor: coat.clone().multiplyScalar(0.7) });
  const sleeve = shape.sleeve ?? new MeshPhysicalMaterial({ color: coat.clone().multiplyScalar(0.62), roughness: 0.95, sheen: 1, sheenRoughness: 0.45, sheenColor: coat.clone() });
  const ACROSS = 9;
  const DOWN = 6;
  const hands = { left: new Group(), right: new Group() };
  const arms = (shape.arms === false ? [] : [-1, 1]).map((side) => {
    const from = new Vector3(side * profile(shoulder) * 0.86, shoulder, 0.02);
    const upper = part(new CapsuleGeometry(0.115, reach - 0.06, 5, 12), sleeve);
    const lower = part(new CapsuleGeometry(0.082, reach - 0.02, 5, 12), sleeve);
    const elbowBall = part(new SphereGeometry(0.108, 12, 10), sleeve);
    const hand = side < 0 ? hands.left : hands.right;
    hand.add(part(new SphereGeometry(0.085, 12, 9), skin));
    for (const [n, turn] of [[0, -0.5], [1, 0], [2, 0.45]] as const) {
      const finger = part(new CapsuleGeometry(0.03, 0.12, 3, 7), skin, (n - 1) * 0.055, -0.01, 0.12);
      finger.rotation.set(Math.PI / 2 + 0.25, 0, turn * -0.5);
      hand.add(finger);
    }
    const thumb = part(new CapsuleGeometry(0.03, 0.085, 3, 7), skin, -side * 0.085, 0.04, 0.06);
    thumb.rotation.set(1, 0, side * 0.7);
    hand.add(thumb);
    const sheetShape = new BufferGeometry();
    const points = new Float32Array((ACROSS + 1) * (DOWN + 1) * 3);
    const index: number[] = [];
    for (let j = 0; j < DOWN; j += 1) for (let i = 0; i < ACROSS; i += 1) {
      const a = j * (ACROSS + 1) + i;
      index.push(a, a + 1, a + ACROSS + 1, a + 1, a + ACROSS + 2, a + ACROSS + 1);
    }
    sheetShape.setAttribute("position", new BufferAttribute(points, 3));
    sheetShape.setIndex(index);
    const skinSheet = cast(new Mesh(sheetShape, membrane));
    skinSheet.frustumCulled = false;
    // The long finger, folded back along the arm.
    const rod = part(new CapsuleGeometry(0.026, 1, 3, 6), skin);
    body.add(upper, lower, elbowBall, hand, skinSheet, rod);
    const speed = 3 + side * 0.15;
    return {
      side, from, upper, lower, elbowBall, hand, sheetShape, points, rod,
      x: new Spring(speed, 0.62), y: new Spring(speed, 0.62), z: new Spring(speed, 0.62), hang: new Spring(1.6, 0.3), aft: new Spring(1.7, 0.26),
      elbow: new Vector3(), tip: new Vector3(),
    };
  });

  const relaxed = (side: number): Vector3 => new Vector3(side * girth * 1.02, neck * 0.46, girth * 0.6);
  const pose: Pose = {
    head: { yaw: 0, pitch: 0, roll: 0 }, lean: { x: 0, z: 0 }, turn: 0, bob: 0, look: { x: 0, y: 0 }, open: 1, brow: 0, mouth: 0, smile: 0.4,
    ears: { l: 0, r: 0 }, left: relaxed(-1), right: relaxed(1),
  };
  const s = {
    yaw: new Spring(1.9, 0.6), pitch: new Spring(2.1, 0.6), roll: new Spring(1.8, 0.5), leanX: new Spring(1.5, 0.5), leanZ: new Spring(1.3, 0.5), turn: new Spring(1.4, 0.7), bob: new Spring(3, 0.4),
    lookX: new Spring(6, 0.8), lookY: new Spring(6, 0.8), brow: new Spring(4, 0.7), mouth: new Spring(9, 0.8), smile: new Spring(4, 0.8), open: new Spring(7, 0.9),
  };
  const own = tall * 7.3 + girth * 11.1;
  const up = new Vector3(0, 1, 0);
  const goal = new Vector3();
  const line = new Vector3();
  const pole = new Vector3();
  const bone = (mesh: Mesh, a: Vector3, b: Vector3, long: number): void => {
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    line.copy(b).sub(a);
    mesh.scale.y = line.length() / long;
    mesh.quaternion.setFromUnitVectors(up, line.normalize());
  };
  const reachTo = (arm: (typeof arms)[number], swing: number): void => {
    goal.set(arm.x.x, arm.y.x, arm.z.x);
    const long = Math.min(reach * 2.18, goal.distanceTo(arm.from));
    line.copy(goal).sub(arm.from).normalize();
    goal.copy(arm.from).addScaledVector(line, long);
    const each = reach * 1.12;
    const out = Math.sqrt(Math.max(0.0004, each * each - (long / 2) ** 2));
    // The elbow points out, down and back, like a folded wing.
    pole.set(arm.side * 0.9, -0.55, -0.75).addScaledVector(line, -pole.dot(line)).normalize();
    arm.elbow.copy(arm.from).addScaledVector(line, long / 2).addScaledVector(pole, out);
    bone(arm.upper, arm.from, arm.elbow, reach + 0.1);
    bone(arm.lower, arm.elbow, goal, reach + 0.06);
    arm.elbowBall.position.copy(arm.elbow);
    arm.hand.position.copy(goal);
    // The tip of the folded wing hangs behind the elbow and swings after it.
    arm.tip.set(arm.elbow.x + arm.side * (0.05 + swing * 0.2), Math.max(0.12, arm.elbow.y - reach * 1.7), arm.elbow.z - 0.12 + arm.aft.x * 0.25);
    bone(arm.rod, goal, arm.tip, 1.05);
    const hipY = neck * 0.2;
    for (let j = 0; j <= DOWN; j += 1) {
      const t = j / DOWN;
      for (let i = 0; i <= ACROSS; i += 1) {
        const u = i / ACROSS;
        const a = u < 0.5 ? arm.from : arm.elbow;
        const b = u < 0.5 ? arm.elbow : goal;
        const k = u < 0.5 ? u * 2 : u * 2 - 1;
        const topX = a.x + (b.x - a.x) * k;
        const topY = a.y + (b.y - a.y) * k;
        const topZ = a.z + (b.z - a.z) * k;
        const scallop = 0.2 * Math.abs(Math.sin(u * Math.PI * 2)) * tall * 0.3;
        const hipX = arm.side * profile(hipY) * 0.9;
        const lowX = hipX + (arm.tip.x - hipX) * Math.sin((u * Math.PI) / 2);
        const lowY = hipY + (arm.tip.y - hipY) * u + scallop;
        const lowZ = -0.12 + (arm.tip.z + 0.12) * u;
        const sag = Math.sin(t * Math.PI) * 0.1;
        const at = (j * (ACROSS + 1) + i) * 3;
        arm.points[at] = topX + (lowX - topX) * t + arm.side * sag * (0.6 + swing);
        arm.points[at + 1] = topY + (lowY - topY) * t - 0.02;
        arm.points[at + 2] = topZ + (lowZ - topZ) * t ** 0.8 - sag;
      }
    }
    const position = arm.sheetShape.getAttribute("position");
    position.needsUpdate = true;
    arm.sheetShape.computeVertexNormals();
  };

  let lastYaw = 0;
  let lastX = 0;
  const update = (by: number, time: number): void => {
    const t = time / 1000;
    const breath = Math.sin(t * 1.7 + own);
    const sway = Math.sin(t * 0.55 + own * 2);
    const yaw = s.yaw.to(pose.head.yaw + sway * 0.05, by);
    const pitch = s.pitch.to(pose.head.pitch + breath * 0.012, by);
    const roll = s.roll.to(pose.head.roll + sway * 0.03, by);
    head.rotation.set(pitch, yaw, roll);
    body.rotation.set(s.leanX.to(pose.lean.x, by), 0, s.leanZ.to(pose.lean.z + sway * 0.022, by));
    root.rotation.y = s.turn.to(pose.turn, by);
    const bob = s.bob.to(pose.bob, by);
    body.position.y = Math.max(0, bob);
    const squash = 1 + breath * 0.012 - Math.max(-0.06, Math.min(0.06, s.bob.v * -0.02));
    body.scale.set(2 - squash, squash, 2 - squash);
    // Ears, hair and skin come after the head: that is what makes it heavy.
    const jerk = by > 0 ? (yaw - lastYaw) / by : 0;
    const drift = by > 0 ? (body.rotation.z - lastX) / by : 0;
    lastYaw = yaw;
    lastX = body.rotation.z;
    for (const one of ears) {
      const twitch = Math.sin(t * 0.83 + own + one.side * 1.7) > 0.965 ? Math.sin(t * 38) * 0.2 : 0;
      const perk = one.side < 0 ? pose.ears.l : pose.ears.r;
      one.pivot.rotation.z = one.side * -0.3 + one.swing.to(one.side * (perk < 0 ? perk * 0.9 : perk * -0.14) * -1 - jerk * 0.1 + twitch * 0.4, by) * (perk < 0 ? 1 : 1);
      one.pivot.rotation.x = -0.12 + perk * 0.16;
      one.pivot.rotation.y = one.turn.to(one.side * -0.22 + one.side * perk * 0.25 + twitch, by);
    }
    for (const one of furs) one.sway.set(-jerk * 0.12, 0, 0);
    // Eyes: blink now and then, twice sometimes.
    const beat = (t * 0.27 + own) % 1;
    const blink = beat < 0.035 || (beat > 0.06 && beat < 0.085 && Math.floor(t * 0.27 + own) % 3 === 0) ? 0 : 1;
    const open = s.open.to(pose.open * blink * (1 - (shape.sleepy ?? 0) * 0.45), by);
    const lookX = s.lookX.to(pose.look.x, by);
    const lookY = s.lookY.to(pose.look.y, by);
    const brow = s.brow.to(pose.brow, by);
    for (const one of eyes) {
      one.globe.rotation.set(-lookY * 0.42, lookX * 0.48 - one.side * 0.2, 0);
      one.top.rotation.set(0.42 - open * 1.2 + Math.max(0, -brow) * 0.25, 0, one.side * Math.min(0, brow) * -0.32);
      one.low.rotation.x = -0.35 + open * 0.95 - Math.max(0, s.smile.x - 0.5) * 0.4;
      one.arch.position.y = eyeY + eye * (1.38 + brow * 0.3);
      one.arch.rotation.z = one.side * (brow < 0 ? -brow * 0.5 : -0.12 - brow * 0.22);
    }
    const mouth = Math.max(0, s.mouth.to(pose.mouth, by));
    jaw.scale.set(0.75 + mouth * 0.35, 0.05 + mouth * 0.95, 0.75);
    jaw.visible = mouth > 0.06;
    jaw.position.y = -big * (0.4 + mouth * 0.05);
    const smile = s.smile.to(pose.smile, by);
    lip.scale.set(0.8 + smile * 0.35, 0.35 + smile * 1.1, 1);
    for (const arm of arms) {
      const want = arm.side < 0 ? pose.left : pose.right;
      arm.x.to(want.x, by);
      arm.y.to(want.y + breath * 0.015, by);
      arm.z.to(want.z, by);
      arm.aft.to(-arm.z.v * 0.25, by);
      reachTo(arm, arm.hang.to(-drift * 0.3 - jerk * 0.05, by));
    }
  };
  const rest = (): void => {
    s.yaw.at(pose.head.yaw); s.pitch.at(pose.head.pitch); s.roll.at(pose.head.roll); s.leanX.at(pose.lean.x); s.leanZ.at(pose.lean.z); s.turn.at(pose.turn); s.bob.at(pose.bob);
    s.lookX.at(pose.look.x); s.lookY.at(pose.look.y); s.brow.at(pose.brow); s.mouth.at(pose.mouth); s.smile.at(pose.smile); s.open.at(pose.open);
    lastYaw = pose.head.yaw;
    for (const arm of arms) {
      const want = arm.side < 0 ? pose.left : pose.right;
      arm.x.at(want.x); arm.y.at(want.y); arm.z.at(want.z);
    }
  };
  rest();
  return {
    root, body, head, hands, pose,
    at: { shoulder, hip: neck * 0.2, eyeX, eyeY, eyeZ, eye, nose, headTop: big, bodyRadius: profile },
    detail(count) {
      for (const one of furs) one.layers(count);
    },
    glint(strong) {
      glintInk.opacity = strong;
      glintInk.visible = strong > 0.01;
    },
    update, rest,
  };
}
