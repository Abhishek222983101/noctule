// The workshop: small parts are made here, painted, and joined into a few big ones, so a room costs a few draws.
import {
  BufferAttribute, type BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, Vector2, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { brick, cloth, plaster, type Surface, wood } from "./surfaces.ts";

export type Stuff = "wood" | "plaster" | "metal" | "paper" | "brick" | "gloss" | "felt";
type Place = [number, number, number];

export type Stuffs = Record<Stuff, MeshStandardMaterial>;

export function makeStuffs(): Stuffs {
  const of = (surface: Surface | undefined, roughness: number, metalness = 0, relief = 1): MeshStandardMaterial =>
    new MeshStandardMaterial({ vertexColors: true, roughness, metalness, ...(surface === undefined ? {} : { map: surface.map, normalMap: surface.normalMap, normalScale: new Vector2(relief, relief) }) });
  const rough = plaster();
  const boards = wood();
  return {
    wood: of(boards, 0.62, 0, 0.8),
    plaster: of(rough, 0.95, 0, 0.7),
    metal: of(rough, 0.38, 0.85, 0.25),
    paper: of(undefined, 0.9),
    brick: of(brick(), 0.92, 0, 1.4),
    gloss: of(undefined, 0.22, 0),
    felt: of(cloth("tweed"), 1, 0, 0.8),
  };
}
/** How many units one tile of each surface covers. */
const TILE: Record<Stuff, number> = { wood: 2.4, plaster: 3, metal: 2, paper: 1, brick: 2.7, gloss: 1, felt: 0.8 };

/** Lays the picture on by the size of the thing, so a plank is a plank on a shelf and on a floor. */
function wrap(shape: BufferGeometry, tile: number): void {
  const p = shape.getAttribute("position");
  const n = shape.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let at = 0; at < p.count; at += 1) {
    const x = Math.abs(n.getX(at));
    const y = Math.abs(n.getY(at));
    const z = Math.abs(n.getZ(at));
    const [u, v] = z >= x && z >= y ? [p.getX(at), p.getY(at)] : x >= y ? [p.getZ(at), p.getY(at)] : [p.getX(at), p.getZ(at)];
    uv.set([u / tile, v / tile], at * 2);
  }
  shape.setAttribute("uv", new BufferAttribute(uv, 2));
}

export class Kit {
  private readonly parts = new Map<Stuff, BufferGeometry[]>();
  private readonly stuffs: Stuffs;
  constructor(stuffs: Stuffs) {
    this.stuffs = stuffs;
  }
  add(shape: BufferGeometry, stuff: Stuff, color: Color, at: Place = [0, 0, 0], turn: Place = [0, 0, 0], size: Place = [1, 1, 1]): this {
    const one = shape.index === null ? shape.clone() : shape.toNonIndexed();
    const holder = new Object3D();
    holder.position.set(...at);
    holder.rotation.set(...turn);
    holder.scale.set(...size);
    holder.updateMatrix();
    // The grain runs along the thing, not along the room.
    wrap(one, TILE[stuff]);
    one.applyMatrix4(holder.matrix);
    const tint = new Float32Array(one.getAttribute("position").count * 3);
    for (let n = 0; n < tint.length; n += 3) tint.set([color.r, color.g, color.b], n);
    one.setAttribute("color", new BufferAttribute(tint, 3));
    for (const name of Object.keys(one.attributes)) if (!["position", "normal", "uv", "color"].includes(name)) one.deleteAttribute(name);
    const list = this.parts.get(stuff) ?? [];
    list.push(one);
    this.parts.set(stuff, list);
    return this;
  }
  box(w: number, h: number, d: number, stuff: Stuff, color: Color, at: Place, turn: Place = [0, 0, 0], round = 0.04): this {
    return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(round, w / 2.1, h / 2.1, d / 2.1)), stuff, color, at, turn);
  }
  rod(a: Place, b: Place, thick: number, stuff: Stuff, color: Color, sides = 8): this {
    const from = new Vector3(...a);
    const to = new Vector3(...b);
    const long = from.distanceTo(to);
    const shape = new CylinderGeometry(thick, thick, long, sides);
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
    shape.applyMatrix4(new Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, new Vector3(1, 1, 1)));
    return this.add(shape, stuff, color);
  }
  done(shadow = true): Group {
    const group = new Group();
    for (const [stuff, list] of this.parts) {
      const joined = mergeGeometries(list);
      if (joined === null) continue;
      const mesh = new Mesh(joined, this.stuffs[stuff]);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

export const fabric = (kind: Parameters<typeof cloth>[0], color: Color, across = 3, up = 2): MeshPhysicalMaterial => {
  const { map, normalMap } = cloth(kind);
  for (const one of [map, normalMap]) one.repeat.set(across, up);
  return new MeshPhysicalMaterial({ color, map, normalMap, roughness: 0.95, side: DoubleSide, sheen: 0.5, sheenRoughness: 0.6, sheenColor: color.clone().lerp(new Color(1, 1, 1), 0.3) });
};

/** A cord that hangs, swings and is pulled along: points joined by lengths that do not stretch. */
export class Rope {
  readonly mesh: InstancedMesh;
  private readonly now: Vector3[];
  private readonly was: Vector3[];
  private readonly each: number;
  private readonly holder = new Object3D();
  private readonly step = new Vector3();
  constructor(a: Vector3, b: Vector3, long: number, pieces: number, thick: number, material: Material) {
    this.each = long / pieces;
    this.now = Array.from({ length: pieces + 1 }, (_, n) => a.clone().lerp(b, n / pieces));
    this.was = this.now.map((one) => one.clone());
    this.mesh = new InstancedMesh(new CylinderGeometry(thick, thick, 1, 6), material, pieces);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }
  tick(a: Vector3, b: Vector3, s: number, floor: number): void {
    const fall = -9 * Math.min(0.033, s) ** 2;
    this.now.forEach((one, n) => {
      const old = this.was[n];
      if (old === undefined) return;
      this.step.copy(one).sub(old).multiplyScalar(0.95);
      old.copy(one);
      one.add(this.step);
      one.y = Math.max(floor, one.y + fall);
    });
    for (let round = 0; round < 10; round += 1) {
      this.now[0]?.copy(a);
      this.now.at(-1)?.copy(b);
      for (let n = 1; n < this.now.length; n += 1) {
        const p = this.now[n - 1];
        const q = this.now[n];
        if (p === undefined || q === undefined) continue;
        this.step.copy(q).sub(p);
        const long = this.step.length() || 0.001;
        this.step.multiplyScalar((long - this.each) / long / 2);
        p.add(this.step);
        q.sub(this.step);
      }
    }
    this.now[0]?.copy(a);
    this.now.at(-1)?.copy(b);
    for (let n = 1; n < this.now.length; n += 1) {
      const p = this.now[n - 1];
      const q = this.now[n];
      if (p === undefined || q === undefined) continue;
      this.holder.position.copy(p).add(q).multiplyScalar(0.5);
      this.step.copy(q).sub(p);
      this.holder.scale.set(1, this.step.length() * 1.06, 1);
      this.holder.quaternion.setFromUnitVectors(Object3D.DEFAULT_UP, this.step.normalize());
      this.holder.updateMatrix();
      this.mesh.setMatrixAt(n - 1, this.holder.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export const ball = (r: number, detail = 16): SphereGeometry => new SphereGeometry(r, detail, Math.ceil(detail * 0.7));
