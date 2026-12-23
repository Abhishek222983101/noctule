// Wing skin: a few triangles between the fingers, pulled in at the free edge and full of air. Folded or spread.
import { BufferAttribute, BufferGeometry, CapsuleGeometry, type Material, Mesh, type Object3D, Vector3 } from "three";

export type Joint = readonly [number, number, number];
// 0 shoulder, 1 elbow, 2 wrist, 3–5 fingertips, 6 hip.
const PANELS = [[2, 3, 4], [2, 4, 5], [2, 5, 1], [1, 5, 6], [0, 1, 6]] as const;
const BONES = [[0, 1, 0.1], [1, 2, 0.08], [2, 3, 0.04], [2, 4, 0.034], [2, 5, 0.03]] as const;
const FINE = 7;
const UP = new Vector3(0, 1, 0);

export type Wing = { side: number; joints: Vector3[]; settle(air: number): void };

export function makeWing(side: number, skin: Material, bone: Material, to: Object3D, thick = 1): Wing {
  const shape = new BufferGeometry();
  const each = ((FINE + 1) * (FINE + 2)) / 2;
  const points = new Float32Array(PANELS.length * each * 3);
  const index: number[] = [];
  PANELS.forEach((_, panel) => {
    const spot = (i: number, j: number): number => panel * each + (i * (i + 1)) / 2 + j;
    for (let i = 0; i < FINE; i += 1) for (let j = 0; j <= i; j += 1) {
      index.push(spot(i, j), spot(i + 1, j), spot(i + 1, j + 1));
      if (j < i) index.push(spot(i, j), spot(i + 1, j + 1), spot(i, j + 1));
    }
  });
  shape.setAttribute("position", new BufferAttribute(points, 3));
  shape.setIndex(index);
  const mesh = new Mesh(shape, skin);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const bones = BONES.map(([, , wide]) => {
    const one = new Mesh(new CapsuleGeometry(wide * thick, 1, 4, 8), bone);
    one.castShadow = true;
    to.add(one);
    return one;
  });
  to.add(mesh);
  const joints = Array.from({ length: 7 }, () => new Vector3());
  const line = new Vector3();
  const pull = new Vector3();
  return {
    side,
    joints,
    settle(air) {
      bones.forEach((one, n) => {
        const [from, till] = BONES[n] ?? [0, 1];
        const a = joints[from];
        const b = joints[till];
        if (a === undefined || b === undefined) return;
        one.position.copy(a).add(b).multiplyScalar(0.5);
        line.copy(b).sub(a);
        one.scale.y = line.length();
        one.quaternion.setFromUnitVectors(UP, line.normalize());
      });
      let at = 0;
      for (const [p, q, r] of PANELS) {
        const a = joints[p];
        const b = joints[q];
        const d = joints[r];
        if (a === undefined || b === undefined || d === undefined) return;
        for (let i = 0; i <= FINE; i += 1) for (let j = 0; j <= i; j += 1) {
          const u = i / FINE;
          const v = i === 0 ? 0 : j / i;
          const round = Math.sin(v * Math.PI);
          pull.copy(b).lerp(d, v).sub(a).multiplyScalar(u * (1 - round * u * u * 0.22)).add(a);
          points[at] = pull.x;
          points[at + 1] = pull.y;
          points[at + 2] = pull.z + round * u * air;
          at += 3;
        }
      }
      shape.getAttribute("position").needsUpdate = true;
      shape.computeVertexNormals();
    },
  };
}
