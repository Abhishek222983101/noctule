// Nox: a bat folded from copper paper. Flies ahead of the reader along one line through the night.
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, type Color, DoubleSide, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import type { Palette } from "./building.ts";

function folded(points: number[][], faces: number[][], colours: Color[]): Mesh {
  const at: number[] = [];
  const tint: number[] = [];
  faces.forEach((face, n) => {
    const colour = colours[n % colours.length];
    for (const corner of face) {
      at.push(...(points[corner] ?? [0, 0, 0]));
      tint.push(colour?.r ?? 0, colour?.g ?? 0, colour?.b ?? 0);
    }
  });
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  shape.setAttribute("color", new BufferAttribute(new Float32Array(tint), 3));
  return new Mesh(shape, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
}

export function makeNox(palette: Palette, height: number): { group: Group; tick(time: number, share: number, still: boolean): void } {
  const group = new Group();
  const { copper, copperDark, copperLit } = palette;
  const body = folded(
    [[0, 0.25, 1], [0.32, 0, 0.2], [-0.32, 0, 0.2], [0, -0.28, 0.1], [0, 0.1, -1.1], [0.3, 0.75, 0.75], [-0.3, 0.75, 0.75], [0, 0.35, 0.5]],
    [[0, 1, 7], [0, 7, 2], [0, 3, 1], [0, 2, 3], [7, 1, 4], [7, 4, 2], [1, 3, 4], [2, 4, 3], [0, 5, 7], [0, 7, 6]],
    [copperLit, copper, copperDark, copperDark, copper, copperDark, copperDark, copperDark, copperLit, copper],
  );
  const wing = (way: number): Mesh =>
    folded(
      [[0, 0, 0.45], [way * 1.5, 0.25, 0.75], [way * 3, 0, 0.1], [way * 2.3, -0.05, -0.75], [way * 1.4, 0, -0.45], [way * 0.7, -0.05, -0.85], [0, 0, -0.35]],
      [[0, 1, 4], [1, 2, 3], [1, 3, 4], [0, 4, 5], [0, 5, 6]],
      [copper, copperLit, copperDark, copperDark, copper],
    );
  const left = wing(-1);
  const right = wing(1);
  group.add(body, left, right);
  group.scale.setScalar(1.15);
  const path = new CatmullRomCurve3(
    [[-4, 0.97, 12], [12, 0.8, 11], [20, 0.62, 5], [7, 0.4, 7], [14, 0.24, 7], [6, 0.2, 9], [21, 0.27, 5], [12, 0.6, 12], [3, 0.86, 10], [14, 1.08, 3], [24, 1.16, -4]].map(
      ([x = 0, y = 0, z = 0]) => new Vector3(x, y * height, z),
    ),
  );
  const ahead = new Vector3();
  return {
    group,
    tick(time, share, still) {
      const at = Math.min(0.985, Math.max(0, share));
      path.getPoint(at, group.position);
      path.getPoint(at + 0.015, ahead);
      if (!still) {
        group.position.y += 0.35 * Math.sin(time / 640);
        ahead.y += 0.35 * Math.sin(time / 640);
      }
      group.lookAt(ahead);
      const flap = still ? 0.25 : 0.15 + 0.6 * Math.sin(time / 105);
      left.rotation.z = -flap;
      right.rotation.z = flap;
    },
  };
}
