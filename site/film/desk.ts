// The desk at seven in the morning, from above: what the report lies on. Rendered once by film/desk.mjs.
import {
  ACESFilmicToneMapping, Color, CylinderGeometry, DirectionalLight, DoubleSide, HemisphereLight, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Scene, TorusGeometry, Vector2, WebGLRenderer,
} from "three";
import { makeBat } from "../src/night/bat.ts";
import { Kit, makeStuffs } from "../src/night/kit.ts";
import { setLight } from "../src/night/light.ts";
import { dice } from "../src/night/surfaces.ts";

const wish = new URLSearchParams(location.search);
const tall = wish.get("set") === "tall";
const [w, h] = tall ? [900, 1950] : [1920, 1080];
const css = getComputedStyle(document.documentElement);
const ink = (name: string): Color => new Color(css.getPropertyValue(name).trim());

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(tall ? 1.4 : 1.5);
renderer.setSize(w, h);
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
document.body.append(renderer.domElement);
const scene = new Scene();
scene.background = new Color("#120c09");
scene.environment = setLight(renderer);
scene.environmentIntensity = 0.5;
const camera = new PerspectiveCamera(tall ? 46 : 30, w / h, 0.5, 80);
camera.position.set(0, 21, tall ? 9 : 7.5);
camera.lookAt(0, 0, 0.2);

const stuffs = makeStuffs();
const kit = new Kit(stuffs);
const walnut = new Color("#64452f");
const brass = new Color("#c39a55");
const roll = dice(17);
// Boards, each a little different.
for (let n = -7; n <= 7; n += 1) kit.box(34, 0.6, 2.36, "wood", walnut.clone().multiplyScalar(0.8 + roll() * 0.42), [roll() * 3 - 1.5, -0.32 - roll() * 0.012, n * 2.4], [0, 0, 0], 0.05);
const at = tall ? { mug: [2.7, 0, -7.4], pen: [-2.4, 0, -6.2], stamp: [-3.2, 0, 7.2], bat: [2.4, 0, 6.9], pile: [-2.2, 0, 9.6] } : { mug: [2.9, 0, -4.1], pen: [-1.3, 0, 3.6], stamp: [-8.6, 0, -3.9], bat: [-5.6, 0, 5.1], pile: [9.1, 0, 4.7] };
type Place = [number, number, number];
const on = (place: number[], x: number, y: number, z: number): Place => [(place[0] ?? 0) + x, y, (place[2] ?? 0) + z];
// Pencils.
kit.rod(on(at.pen, -0.5, 0.1, -1.1), on(at.pen, 0.45, 0.1, 1.3), 0.085, "gloss", ink("--lamp"), 6).rod(on(at.pen, 0.45, 0.1, 1.3), on(at.pen, 0.53, 0.1, 1.5), 0.05, "paper", new Color("#e8cda4"), 8);
kit.rod(on(at.pen, -0.5, 0.1, -1.1), on(at.pen, -0.56, 0.1, -1.26), 0.09, "metal", brass, 10);
// The stamp of the Gate and its pad.
kit.box(2.1, 0.22, 1.5, "metal", new Color("#39443f"), on(at.stamp, 0, 0.12, 0), [0, 0.3, 0], 0.08).box(1.7, 0.06, 1.1, "felt", new Color("#7e2a22"), on(at.stamp, 0, 0.25, 0), [0, 0.3, 0], 0.02);
kit.box(1.15, 0.32, 0.62, "wood", new Color("#8d5a34"), on(at.stamp, 1.9, 0.18, 1.1), [0, -0.5, 0], 0.06).rod(on(at.stamp, 1.9, 0.3, 1.1), on(at.stamp, 1.9, 1.05, 1.1), 0.15, "wood", new Color("#8d5a34"), 18);
// Loose sheets.
for (let n = 0; n < 5; n += 1) kit.box(3.6, 0.03, 4.8, "paper", new Color("#efe9da").multiplyScalar(0.93 + roll() * 0.07), on(at.pile, roll() * 0.4, 0.03 + n * 0.035, roll() * 0.4), [0, -0.3 + roll() * 0.34, 0], 0.01);
scene.add(kit.done());

// Coffee. It was a long night.
const glaze = new MeshPhysicalMaterial({ color: ink("--night").lerp(new Color("#3b5f52"), 0.6), roughness: 0.24, clearcoat: 0.7, side: DoubleSide });
const cup = new Mesh(new LatheGeometry([[0, 0.02], [0.78, 0.02], [0.86, 0.1], [0.92, 1.5], [0.99, 1.56], [0.92, 1.6], [0.84, 1.5], [0.8, 0.3], [0, 0.26]].map(([x = 0, y = 0]) => new Vector2(x, y)), 64), glaze);
const handle = new Mesh(new TorusGeometry(0.46, 0.12, 16, 40), glaze);
handle.position.set(1.12, 0.84, 0);
const coffee = new Mesh(new CylinderGeometry(0.85, 0.85, 0.02, 48), new MeshPhysicalMaterial({ color: "#2a1409", roughness: 0.12, clearcoat: 1 }));
coffee.position.y = 1.24;
cup.add(handle, coffee);
cup.position.set(...on(at.mug, 0, 0, 0));
cup.rotation.y = -0.7;
const mat = new Mesh(new CylinderGeometry(1.36, 1.36, 0.08, 56), stuffs.felt.clone());
mat.material.vertexColors = false;
mat.material.color = ink("--copper-dark");
mat.position.set(...on(at.mug, 0, 0.04, 0));
scene.add(cup, mat);
for (const one of [cup, handle, mat, coffee]) {
  one.castShadow = one !== coffee;
  one.receiveShadow = true;
}

// Somebody fell asleep on the job, after it was done.
const bat = makeBat({ tall: 2.5, girth: 0.86, head: 0.92, ear: [1.05, 0.62, 0.62], coat: new Color("#b0623a"), belly: new Color("#d99d72"), sleepy: 1 }, 26);
bat.detail(26);
bat.rest();
bat.pose.open = 0;
bat.pose.smile = 0.7;
bat.pose.brow = 0.1;
bat.pose.ears.l = -0.3;
bat.pose.ears.r = -0.5;
bat.pose.head.roll = 0.2;
for (let n = 0; n < 240; n += 1) bat.update(1 / 30, 4000 + n * 33);
bat.root.position.set(...on(at.bat, 0, 0.1, 0));
// On its back, face to the light.
bat.root.rotation.set(-Math.PI / 2 + 0.42, 0, 0.32);
bat.root.position.y = 0.95;
bat.root.position.z += 1.4;
bat.root.traverse((one) => {
  if (one instanceof Mesh && one.castShadow === false && !("isInstancedMesh" in one)) one.castShadow = true;
});
scene.add(bat.root);

// The sun comes in low, through a window with bars.
const sun = new DirectionalLight(new Color("#ffd0a0"), 5.4);
sun.position.set(-15, 13, -11);
sun.target.position.set(0, 0, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.radius = 7;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 60 });
scene.add(sun, sun.target, new HemisphereLight(new Color("#8fa7a0"), new Color("#5a3522"), 0.95));
const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide });
const pane = (x: number, y: number, wide: number, high: number): void => {
  const one = new Mesh(new PlaneGeometry(wide, high), unseen);
  // It stands across the light, half way to the sun.
  one.position.copy(sun.position).multiplyScalar(0.6);
  one.lookAt(0, 0, 0);
  one.translateX(x);
  one.translateY(y);
  one.castShadow = true;
  scene.add(one);
};
const [half, tallPane] = tall ? [6.2, 8.6] : [8.8, 5.4];
for (const x of [-half * 0.34, half * 0.34]) pane(x, 0, 0.42, 40);
for (const y of [0.4]) pane(0, y, 60, 0.42);
pane(-half - 20, 0, 40, 60);
pane(half + 20, 0, 40, 60);
pane(0, tallPane + 20, 60, 40);
pane(0, -tallPane - 20, 60, 40);
renderer.compile(scene, camera);
renderer.render(scene, camera);
renderer.render(scene, camera);
document.title = "ready";
