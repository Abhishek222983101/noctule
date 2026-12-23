// The set behind the page, lit like a miniature. It reads where you are in the night and never takes the scroll over.
import {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Points, PointsMaterial, RingGeometry, Scene, ShaderMaterial, SphereGeometry, type Texture, Vector3, WebGLRenderer,
} from "three";
import { makeCrew, ROOM } from "./crew.ts";
import { GROUND, makeHouse, type Palette, WIDTH } from "./house.ts";
import { Kit, makeStuffs } from "./kit.ts";
import { setLight } from "./light.ts";
import { makeNox } from "./nox.ts";
import { between, ease, Spring } from "./spring.ts";
import { makeStreet } from "./street.ts";
import { cloudBank, dice, glow, moonFace, skyline, softBeam } from "./surfaces.ts";

const FLOOR_EYE = 2.75;
const START = 23 * 60;
const END = 31 * 60;

type Place = [number, number, number];
/** `aside`: how far the middle of the picture moves to the right (or down), as a share of the screen. */
type View = { at: number; from: Place; to: Place; aside: [number, number]; fov: number; key: { from: Place; strong: number; warm: number; span: number }; tallFrom?: Place; tallTo?: Place };

const readPalette = (): Palette => {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string): Color => new Color(css.getPropertyValue(name).trim());
  return {
    night: read("--night"), deep: read("--night-deep"), wall: read("--wall"), lamp: read("--lamp"), copper: read("--copper"), copperDark: read("--copper-dark"),
    copperLit: read("--copper-lit"), dawn: read("--dawn"), moon: read("--moon"), moonSoft: read("--moon-soft"), refuse: read("--refuse-night"), paper: read("--paper"),
  };
};

const filmed = (): boolean => (window as { noctuleHour?: number }).noctuleHour !== undefined;

export function startStage(box: HTMLElement, floors: string[], nightTime: () => number, forced: boolean): void {
  const palette = readPalette();
  const calmly = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = document.createElement("canvas");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: !forced });
  } catch {
    return; // No 3D here: the flat building stays.
  }
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new Scene();
  scene.environment = setLight(renderer);
  scene.environmentIntensity = 0.42;
  const fog = new Fog(palette.night.clone(), 60, 330);
  scene.fog = fog;
  const camera = new PerspectiveCamera(32, 1, 0.5, 600);
  const stuffs = makeStuffs();
  const house = makeHouse(floors, palette, stuffs);
  const tall = house.height;
  const crew = makeCrew(palette, stuffs);
  const phone = innerWidth <= 960;
  const street = makeStreet(palette, stuffs, phone ? 0.35 : 0.5);
  scene.add(house.group, crew.group, street.group);
  // Buttons, claws and pencils: from across the street they are smaller than a dot, so they are only drawn near by.
  const SMALL = 1;
  crew.group.updateMatrixWorld(true);
  const scale = new Vector3();
  crew.group.traverse((one) => {
    if (!(one instanceof Mesh) || one instanceof InstancedMesh) return;
    one.geometry.computeBoundingSphere();
    if ((one.geometry.boundingSphere?.radius ?? 1) * Math.max(...one.getWorldScale(scale).toArray()) < 0.125) one.layers.set(SMALL);
  });

  // Lights: the moon (the one that throws shadows), the sky, the lamps of the rooms that are near.
  const key = new DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.05;
  key.shadow.radius = 5;
  const sky = new HemisphereLight(palette.moonSoft, palette.wall, 0.5);
  const rim = new DirectionalLight(new Color("#9cc7ba"), 0.6);
  const roomLights = [0, 1].map(() => new PointLight(palette.lamp, 0, 12, 1.7));
  const flood = new PointLight(palette.lamp, 0, 46, 1.4);
  flood.position.set(0, 4.4, 1.2);
  const post = new PointLight(palette.lamp, 0, 60, 1.6);
  post.position.copy(street.lampAt).add(new Vector3(0, -0.8, 0.9));
  scene.add(key, key.target, sky, rim, rim.target, ...roomLights, flood, post);

  // The sky.
  const heaven = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { top: { value: palette.deep.clone() }, low: { value: palette.night.clone() }, day: { value: 0 }, dawn: { value: palette.dawn.clone() }, paper: { value: palette.paper.clone() }, city: { value: palette.wall.clone() } },
    vertexShader: "varying vec3 vAt; void main() { vAt = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 low; uniform vec3 dawn; uniform vec3 paper; uniform vec3 city; uniform float day; varying vec3 vAt;
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float h = clamp(vAt.y * 1.9, -.2, 1.);
        vec3 night = mix(low, top, smoothstep(0., .75, h)) + city * .34 * exp(-max(h, 0.) * 7.);
        vec3 morning = mix(mix(dawn, paper, .12), mix(paper, dawn, .2) * .86, smoothstep(-.02, .8, h));
        vec3 rose = mix(dawn * vec3(.62, .4, .4), low * 2.4 + dawn * .1, smoothstep(0., .8, h));
        vec3 ink = day < .5 ? mix(night, rose, day * 2.) : mix(rose, morning, day * 2. - 1.);
        gl_FragColor = vec4(ink, 1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (grain(gl_FragCoord.xy) - .5) / 150.;
      }`,
  });
  const dome = new Mesh(new SphereGeometry(420, 32, 20), heaven);
  dome.renderOrder = -20;
  scene.add(dome);
  const picture = (map: Texture, w: number, h: number, color: Color, opacity = 1): Mesh<PlaneGeometry, MeshBasicMaterial> =>
    new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false }));
  const town = [
    { z: -150, h: 74, w: 400, y: 33, haze: 0.86, seed: 91 },
    { z: -95, h: 56, w: 320, y: 24, haze: 0.62, seed: 57 },
    { z: -48, h: 40, w: 260, y: 15, haze: 0.34, seed: 33 },
  ].map(({ z, h, w, y, haze, seed }, n) => {
    const own = palette.deep.clone().lerp(palette.night.clone().lerp(palette.wall, 0.12), haze);
    const row = picture(skyline(seed), w, h, own);
    row.position.set(n * 14 - 10, y, z);
    row.renderOrder = -6 + n;
    scene.add(row);
    return { row, own: own.clone(), haze };
  });
  const moon = new Mesh(new CircleGeometry(9, 56), new MeshBasicMaterial({ map: moonFace(), color: palette.moon, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  moon.renderOrder = -10;
  const moonlight = new Mesh(new PlaneGeometry(120, 120), new MeshBasicMaterial({ map: glow(0.3), color: palette.moonSoft.clone().multiplyScalar(0.3), blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  moonlight.renderOrder = -11;
  scene.add(moon, moonlight);
  const clouds = [[-60, 74, -170, 150, 0.2], [66, 52, -165, 170, 0.16], [6, 98, -180, 210, 0.13], [120, 88, -170, 140, 0.18]].map(([x = 0, y = 0, z = 0, w = 1, thick = 1], n) => {
    const own = palette.night.clone().lerp(palette.moonSoft, 0.42);
    const one = picture(cloudBank(13 + n * 8), w, w * 0.36, own, thick * 2.4);
    one.position.set(x, y, z);
    one.renderOrder = -8;
    scene.add(one);
    return { one, x, own: own.clone() };
  });
  // A fixed handful of stars: the sky is the same on every visit.
  const throwStar = dice(101);
  const stars = [1.2, 1.7, 2.4].map((size, n) => {
    const count = [260, 110, 30][n] ?? 0;
    const dots = new Float32Array(count * 3);
    for (let star = 0; star < count; star += 1) dots.set([(throwStar() - 0.5) * 560, 40 + throwStar() * 200, -260], star * 3);
    const field = new BufferGeometry();
    field.setAttribute("position", new BufferAttribute(dots, 3));
    const ink = new PointsMaterial({ color: palette.moon, size: size * Math.min(2, devicePixelRatio), sizeAttenuation: false, transparent: true, depthWrite: false, fog: false, toneMapped: false });
    const points = new Points(field, ink);
    points.renderOrder = -12;
    scene.add(points);
    return ink;
  });

  // The edges of the picture fall into the dark, and so does the side where the page has its words.
  const shade = new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { ink: { value: palette.deep.clone() }, side: { value: 0 }, edge: { value: 0.5 } },
    vertexShader: "varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: /* glsl */ `
      uniform vec3 ink; uniform float side; uniform float edge; varying vec2 vAt;
      void main() {
        float x = side > 0. ? vAt.x : 1. - vAt.x;
        float words = abs(side) * (1. - smoothstep(.2, .56, x));
        float rim = edge * smoothstep(.42, .95, length((vAt - .5) * vec2(1.05, 1.15)));
        gl_FragColor = vec4(ink, 1. - (1. - words) * (1. - rim));
        #include <colorspace_fragment>
      }`,
  });
  const veil = new Mesh(new PlaneGeometry(2, 2), shade);
  veil.frustumCulled = false;
  veil.renderOrder = 50;
  scene.add(veil);

  // The cone of the street lamp, and what floats in it.
  const beamInk = new MeshBasicMaterial({ map: softBeam(0.06, 0.48), color: palette.lamp.clone(), blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const beam = new Mesh(new PlaneGeometry(17, 14.5), beamInk);
  beam.position.copy(street.lampAt).add(new Vector3(0, -7.2, 0));
  beam.renderOrder = 3;
  scene.add(beam);
  const flecks = 220;
  const drift = new Float32Array(flecks * 3);
  const roll = dice(63);
  for (let n = 0; n < flecks; n += 1) {
    if (n < 130) drift.set([(roll() - 0.5) * WIDTH, 0.6 + roll() * 5.4, -3.6 + roll() * 4.6], n * 3);
    else drift.set([street.lampAt.x + (roll() - 0.5) * 8, roll() * 13, street.lampAt.z + (roll() - 0.5) * 8], n * 3);
  }
  const dust = new BufferGeometry();
  dust.setAttribute("position", new BufferAttribute(drift, 3));
  const air = new Points(dust, new PointsMaterial({ color: palette.lamp.clone().lerp(palette.moon, 0.5), size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }));
  scene.add(air);

  // The fuse box on the wall of the lean-to, and the lever everybody wants to pull.
  const fuseAt = new Vector3(WIDTH / 2 + 3.5, 2.75, -0.42);
  const lever = new Group();
  {
    const kit = new Kit(stuffs);
    const iron = new Color("#39443f");
    const brass = new Color("#b08d4f");
    kit.box(2.5, 3.3, 0.5, "metal", iron, [0, 0, 0], [0, 0, 0], 0.1).box(2.2, 3, 0.1, "metal", new Color("#1b221f"), [0, 0, 0.24], [0, 0, 0], 0.05);
    for (const [bx, by] of [[-1.05, -1.45], [1.05, -1.45], [-1.05, 1.45], [1.05, 1.45]] as const) kit.add(new SphereGeometry(0.07, 10, 8), "metal", brass, [bx, by, 0.27]);
    // The slot, brass jaws, three glass fuses, a dial plate, pipes to the house.
    kit.box(0.34, 2, 0.12, "metal", new Color("#0c100e"), [0.42, 0.18, 0.28], [0, 0, 0], 0.05);
    for (const y of [0.95, -0.62]) for (const x of [0.17, 0.67]) kit.box(0.12, 0.34, 0.26, "metal", brass, [x, y, 0.38], [0, 0, 0], 0.03);
    for (let n = 0; n < 3; n += 1) kit.box(0.62, 0.42, 0.12, "gloss", new Color("#dcd6c4"), [-0.52, 0.9 - n * 0.6, 0.3], [0, 0, 0], 0.05).rod([-0.72, 0.9 - n * 0.6, 0.42], [-0.32, 0.9 - n * 0.6, 0.42], 0.075, "metal", brass, 14);
    kit.box(1.7, 0.42, 0.05, "gloss", new Color("#dcd6c4"), [-0.05, -1.18, 0.3], [0, 0, 0], 0.03);
    for (const [x, w] of [[-0.55, 0.5], [0.02, 0.44], [0.46, 0.3]] as const) kit.box(w, 0.07, 0.02, "paper", new Color("#2a2521"), [x, -1.12, 0.33], [0, 0, 0], 0.005);
    kit.rod([-0.6, 1.6, -0.1], [-0.6, 2.6, -0.1], 0.1, "metal", iron, 12).rod([-0.6, 2.35, -0.1], [-6.4, 2.35, -0.1], 0.1, "metal", iron, 12).rod([0.4, 1.6, -0.1], [0.4, 2.9, -0.1], 0.07, "metal", iron, 10);
    const fixed = kit.done();
    fixed.position.copy(fuseAt);
    const grip = new Kit(stuffs);
    grip.rod([-0.25, 0, 0.1], [-0.25, 1.15, 0.24], 0.055, "metal", brass, 10).rod([0.25, 0, 0.1], [0.25, 1.15, 0.24], 0.055, "metal", brass, 10).rod([-0.34, 0, 0.1], [0.34, 0, 0.1], 0.1, "metal", new Color("#8f9690"), 14);
    grip.rod([-0.42, 1.2, 0.26], [0.42, 1.2, 0.26], 0.13, "gloss", palette.refuse.clone().lerp(new Color("#9d2f27"), 0.7), 18);
    lever.add(grip.done());
    lever.position.copy(fuseAt).add(new Vector3(0.42, -0.55, 0.42));
    scene.add(fixed, lever);
  }
  // A small lamp in a cage over the box, so that it can be found at three in the morning.
  const alarm = new Mesh(new SphereGeometry(0.17, 14, 10), new MeshBasicMaterial({ color: palette.lamp }));
  alarm.position.copy(fuseAt).add(new Vector3(0, 2.2, 0.75));
  const alarmGlow = new Mesh(new PlaneGeometry(5, 5), new MeshBasicMaterial({ map: glow(0.35), color: palette.lamp.clone().multiplyScalar(0.5), blending: AdditiveBlending, transparent: true, depthWrite: false }));
  alarmGlow.position.copy(alarm.position).add(new Vector3(0, 0, 0.2));
  const alarmLight = new PointLight(palette.lamp, 0, 14, 1.7);
  alarmLight.position.copy(alarm.position).add(new Vector3(0, 0, 0.7));
  scene.add(alarm, alarmGlow, alarmLight);

  const nox = makeNox(palette, { lamp: street.hook, fuse: fuseAt.clone().add(new Vector3(-1.95, -0.65, 1.8)), home: new Vector3(0, tall - 4.2, 2.6), height: tall });
  scene.add(nox.group);
  // Listening out: rings go from the bat to the dark windows.
  const rings = [0, 1, 2].map((n) => {
    const ring = new Mesh(new RingGeometry(0.975, 1, 72), new MeshBasicMaterial({ color: palette.moonSoft, transparent: true, depthWrite: false, side: DoubleSide, fog: false }));
    ring.renderOrder = 4;
    scene.add(ring);
    return { ring, n };
  });

  const roomX = (n: number): number => crew.members[n]?.x ?? 0;
  const ear = crew.members[1];
  const earX = ear?.x ?? 0;
  const refX = roomX(4);
  const gateX = roomX(5) - 0.75;
  const moonKey = (span: number, strong = 1.5): View["key"] => ({ from: [-0.62, 0.72, 0.9], strong, warm: 0, span });
  const inside = (strong = 1.5): View["key"] => ({ from: [-0.16, 0.42, 1.2], strong: strong * 0.72, warm: 0.35, span: 6.5 });
  const crewView = (n: number, at: number): View => ({
    at, from: [roomX(n) + 0.3, FLOOR_EYE, 8.6], to: [roomX(n), 2.35, -1.7], aside: [0, -0.085], fov: 31, key: inside(), tallFrom: [roomX(n), 2.9, 10.6], tallTo: [roomX(n), 2.3, -1.7],
  });

  const views: View[] = [
    { at: 1380, from: [-46, 9, 92], to: [0, 26.5, -4], aside: [0.205, 0], fov: 34, key: moonKey(48), tallFrom: [-50, 9, 104], tallTo: [-6, 27, 0] },
    { at: 1393, from: [-43, 11, 90], to: [0, 27, -4], aside: [0.205, 0], fov: 34, key: moonKey(48), tallFrom: [-48, 10, 102], tallTo: [-6, 27, 0] },
    { at: 1410, from: [-26, 24, 84], to: [-3, 29, 0], aside: [-0.24, 0], fov: 33, key: moonKey(48, 1), tallFrom: [-20, 24, 100], tallTo: [0, 28, 0] },
    { at: 1426, from: [-20, 25, 80], to: [-2, 29, 0], aside: [-0.24, 0], fov: 33, key: moonKey(48, 1), tallFrom: [-14, 24, 96], tallTo: [0, 28, 0] },
    { at: 1440, from: [earX - 1.2, 2.9, 6.3], to: [earX, 2.55, -1.8], aside: [0.22, 0], fov: 31, key: inside(1.6), tallFrom: [earX - 0.6, 3, 8.2], tallTo: [earX, 2.6, -1.8] },
    { at: 1478, from: [earX + 0.6, 2.8, 5.8], to: [earX, 2.6, -1.8], aside: [0.22, 0], fov: 31, key: inside(1.6), tallFrom: [earX + 0.4, 2.9, 7.8], tallTo: [earX, 2.6, -1.8] },
    crewView(0, 1499),
    crewView(6, 1561),
    { at: 1569, from: [refX - 1.6, 3.4, 7.1], to: [refX + 0.1, 3.25, -2.2], aside: [0.215, 0], fov: 33, key: inside(1.7), tallFrom: [refX, 3.4, 10], tallTo: [refX, 3.1, -2.2] },
    { at: 1596, from: [refX - 0.4, 3.3, 6.5], to: [refX + 0.1, 3.25, -2.2], aside: [0.215, 0], fov: 33, key: inside(1.7), tallFrom: [refX, 3.4, 9.6], tallTo: [refX, 3.1, -2.2] },
    { at: 1602, from: [gateX - 1.4, 3.1, 7.6], to: [gateX, 2.9, -1.6], aside: [0.215, 0], fov: 33, key: inside(1.6), tallFrom: [gateX, 3.1, 10.8], tallTo: [gateX, 2.8, -1.6] },
    { at: 1617, from: [gateX + 0.2, 3, 7.2], to: [gateX, 2.9, -1.6], aside: [0.215, 0], fov: 33, key: inside(1.6), tallFrom: [gateX, 3.1, 10.4], tallTo: [gateX, 2.8, -1.6] },
    { at: 1627, from: [fuseAt.x - 1.6, 3.1, 11.8], to: [fuseAt.x - 0.9, 3.3, 0], aside: [0.22, 0], fov: 32, key: { from: [-0.4, 0.7, 1.1], strong: 1.3, warm: 0.1, span: 9 }, tallFrom: [fuseAt.x - 0.6, 3.2, 14], tallTo: [fuseAt.x - 0.6, 3.1, 0] },
    { at: 1690, from: [fuseAt.x - 4.6, 4.2, 22], to: [fuseAt.x - 5.4, 4.6, 0], aside: [0.22, 0], fov: 32, key: { from: [-0.4, 0.7, 1.1], strong: 1.3, warm: 0.1, span: 15 }, tallFrom: [fuseAt.x - 4, 4.4, 26], tallTo: [fuseAt.x - 5, 4.4, 0] },
    { at: 1712, from: [-19, 5.2, 33], to: [-2.4, 6.2, -1], aside: [0.215, 0], fov: 34, key: moonKey(24, 1.5), tallFrom: [-16, 5.4, 42], tallTo: [-2, 6.6, 0] },
    { at: 1778, from: [-8, 6, 35], to: [1, 6.6, -1], aside: [0.215, 0], fov: 34, key: moonKey(24, 1.5), tallFrom: [-8, 6, 44], tallTo: [1, 6.6, 0] },
    { at: 1804, from: [22, 14, 116], to: [0, 37, 0], aside: [0, 0], fov: 36, key: { from: [-0.9, 0.42, 0.75], strong: 1.7, warm: 0.5, span: 48 }, tallFrom: [16, 14, 122], tallTo: [0, 29, 0] },
    { at: END, from: [-6, 17, 122], to: [0, 38, 0], aside: [0, 0], fov: 36, key: { from: [-0.95, 0.34, 0.7], strong: 2.6, warm: 0.9, span: 48 }, tallFrom: [-4, 16, 126], tallTo: [0, 30, 0] },
  ];
  type Shot = { from: Vector3; to: Vector3; aside: [number, number]; fov: number; keyFrom: Vector3; strong: number; warm: number; span: number };
  const shot: Shot = { from: new Vector3(), to: new Vector3(), aside: [0, 0], fov: 32, keyFrom: new Vector3(), strong: 1, warm: 0, span: 40 };
  const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
  const point = (out: Vector3, a: Place, b: Place, share: number): Vector3 => out.set(mix(a[0], b[0], share), mix(a[1], b[1], share), mix(a[2], b[2], share));
  let wide = true;
  const frameAt = (now: number): void => {
    let a = views[0];
    let b = views[0];
    let share = 0;
    if (now > 1499 && now < 1561) {
      // Along the rooms: go, arrive, stay, go on.
      const along = Math.min(6, Math.max(0, ((now - 1500) / 60) * 7 - 0.5));
      const n = Math.min(5, Math.floor(along));
      a = crewView(n, 0);
      b = crewView(n + 1, 0);
      share = ease(between(along - n, 0.28, 0.72));
    } else {
      const next = Math.max(1, views.findIndex((view) => view.at >= now));
      a = views[next - 1];
      b = views[next];
      if (a !== undefined && b !== undefined) share = ease(between(now, a.at, b.at));
    }
    if (a === undefined || b === undefined) return;
    point(shot.from, wide ? a.from : (a.tallFrom ?? a.from), wide ? b.from : (b.tallFrom ?? b.from), share);
    point(shot.to, wide ? a.to : (a.tallTo ?? a.to), wide ? b.to : (b.tallTo ?? b.to), share);
    shot.aside = wide ? [mix(a.aside[0], b.aside[0], share), mix(a.aside[1], b.aside[1], share)] : [0, -0.22];
    shot.fov = wide ? mix(a.fov, b.fov, share) : 44;
    point(shot.keyFrom, a.key.from, b.key.from, share);
    shot.strong = mix(a.key.strong, b.key.strong, share);
    shot.warm = mix(a.key.warm, b.key.warm, share);
    shot.span = Math.exp(mix(Math.log(a.key.span), Math.log(b.key.span), share));
  };

  const hand = { x: new Spring(0.9, 0.9), y: new Spring(0.9, 0.9) };
  const wish = { x: 0, y: 0 };
  if (matchMedia("(hover: hover) and (pointer: fine)").matches && !calmly.matches) {
    addEventListener(
      "pointermove",
      (event) => {
        wish.x = event.clientX / innerWidth - 0.5;
        wish.y = event.clientY / innerHeight - 0.5;
      },
      { passive: true },
    );
  }
  const quake = { x: new Spring(7, 0.12), y: new Spring(8.3, 0.12) };

  const moonInk = palette.moon.clone().lerp(new Color("#a9cfc4"), 0.45);
  const warmInk = palette.lamp.clone().lerp(palette.moon, 0.5);
  const sunInk = palette.dawn.clone().lerp(palette.lamp, 0.2);
  const ground = new Color();
  const fogInk = new Color();
  const morning = palette.dawn.clone().lerp(palette.paper, 0.45);
  const on = new Spring(2.4, 1, 1);
  let light = 0;
  const lightUp = (now: number, power: number): void => {
    light = between(now, 1786, 1852);
    const day = ease(light);
    house.daylight(day);
    (heaven.uniforms.day as { value: number }).value = day;
    // The moon goes down as the night goes on.
    const gone = (now - START) / (END - START);
    moon.position.set(-78 + gone * 130, 62 + 46 * Math.sin(Math.PI * (0.32 + gone * 0.7)), -230);
    // Far from the middle a lens pulls a disc wide: this keeps the moon round.
    moon.scale.x = 1 - Math.abs(shot.aside[0]) * 0.7;
    moonlight.position.copy(moon.position).setZ(-232);
    moon.material.opacity = Math.max(0, 1 - day * 1.3);
    moonlight.material.color.copy(palette.moonSoft).multiplyScalar(0.3 * (1 - day));
    for (const { row, own, haze } of town) row.material.color.copy(morning).multiplyScalar(0.34 + 0.6 * day).lerp(own, 1 - Math.min(1, day * 2) * (0.35 + haze * 0.5));
    for (const { one, own } of clouds) one.material.color.copy(own).lerp(palette.dawn, day * 0.9);
    fogInk.copy(palette.night).lerp(morning, day);
    fog.color.copy(fogInk);
    key.color.copy(moonInk).lerp(warmInk, shot.warm * (1 - day)).lerp(sunInk, day);
    // The crew's own lamps are out: only the moon is left.
    key.intensity = shot.strong * (0.34 + 0.66 * power) * (1 + day * 0.8);
    sky.intensity = 0.62 * (0.55 + 0.45 * power) + day * 1.5;
    sky.color.copy(palette.moonSoft).lerp(palette.paper, day);
    sky.groundColor.copy(palette.wall).lerp(palette.dawn, day * 0.6);
    rim.intensity = 0.7 * (1 - day * 0.7);
    key.target.position.copy(shot.to);
    key.position.copy(shot.to).addScaledVector(shot.keyFrom, shot.span * 1.7);
    rim.target.position.copy(shot.to);
    rim.position.copy(shot.to).add(new Vector3(shot.span, shot.span * 0.8, -shot.span * 0.35));
    const cam = key.shadow.camera;
    const span = shot.span;
    if (Math.abs(cam.right - span) > 0.02) {
      cam.left = -span;
      cam.right = span;
      cam.top = span;
      cam.bottom = -span;
      cam.near = 0.5;
      cam.far = span * 4.6;
      cam.updateProjectionMatrix();
    }
    const nearest = crew.members.map((member) => ({ member, far: Math.abs(member.x - shot.to.x) })).sort((p, q) => p.far - q.far);
    const inner = 1 - between(shot.from.z, 12, 30);
    roomLights.forEach((lamp, n) => {
      const one = nearest[n];
      if (one === undefined) return;
      lamp.position.copy(one.member.lampAt);
      lamp.intensity = 34 * Math.max(0, 1 - one.far / ROOM) * power * inner;
    });
    flood.intensity = 150 * power * (1 - inner);
    ground.copy(palette.moonSoft).multiplyScalar(0.75).lerp(palette.paper, day).multiplyScalar(1 + day * 0.9);
  };

  let lamp = document.documentElement.hasAttribute("data-lamp-on");
  let power = true;
  let earned = 0;
  const lampOn = new Spring(3, 0.8, lamp ? 1 : 0);
  let stale = true;
  const lights = (instant = false): void => {
    house.set({ lamp, power, earned }, instant || calmly.matches);
    stale = true;
  };
  addEventListener("noctule:lamp", (event) => {
    lamp = (event as CustomEvent<boolean>).detail;
    lights();
  });
  addEventListener("noctule:power", (event) => {
    power = (event as CustomEvent<boolean>).detail;
    crew.shake(power ? 0.5 : 1.6);
    quake.y.v += power ? 0.4 : 1.6;
    lights();
  });
  let clock = 0;
  addEventListener("noctule:act", (event) => crew.start((event as CustomEvent<{ who: string }>).detail.who, clock));

  let sharp = Math.min(phone ? 1.6 : 1.75, devicePixelRatio);
  let screen = { w: 0, h: 0 };
  const size = (): void => {
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (w === 0 || h === 0) return;
    screen = { w, h };
    wide = w > 960;
    renderer.setPixelRatio(sharp);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    seen = -1;
  };
  let seen = -1;
  addEventListener("resize", size);

  const top = new Vector3();
  const told = { x: -9, y: -9 };
  const tellHead = (focus: number): void => {
    if (focus < 0) return;
    crew.headTop(focus, top).project(camera);
    const x = (top.x * 0.5 + 0.5) * screen.w;
    const y = (0.5 - top.y * 0.5) * screen.h;
    if (Math.abs(x - told.x) < 0.5 && Math.abs(y - told.y) < 0.5) return;
    told.x = x;
    told.y = y;
    box.style.setProperty("--head-x", `${x.toFixed(1)}px`);
    box.style.setProperty("--head-y", `${y.toFixed(1)}px`);
  };

  let last = 0;
  let frames = 0;
  let pace = 16;
  let now = nightTime();
  const pull = new Spring(2.2, 0.32, 0);
  /** `at`: a picture of another hour, drawn once so that everything in it is ready. */
  const draw = (time: number, ms: number, at?: number): void => {
    const still = calmly.matches || at !== undefined;
    const s = Math.min(0.06, ms / 1000);
    clock = time;
    const goal = at ?? (calmly.matches ? START : nightTime());
    // While it is filmed the camera is exactly where the hour says.
    now = still || filmed() ? goal : now + (goal - now) * Math.min(1, ms / 150);
    if (Math.abs(goal - now) < 0.02) now = goal;
    const share = still ? 0 : between(nightTime(), 1808, 1848);
    if (Math.abs(share - earned) > 0.004 || (share === 1 && earned !== 1) || (share === 0 && earned !== 0)) {
      earned = share;
      lights();
    }
    house.tick(ms);
    if (still) {
      on.at(power ? 1 : 0);
      lampOn.at(lamp && power ? 1 : 0);
    }
    const bright = on.to(power ? 1 : 0, still ? 1 : s * (power ? 0.5 : 2));
    // The street lamp goes out when the day comes.
    const lit = lampOn.to(lamp && power ? 1 : 0, still ? 1 : s) * (1 - ease(between(now, 1806, 1836)));
    frameAt(now);
    if (crew.slammed()) {
      quake.x.v += 1.4;
      quake.y.v -= 3.6;
      crew.shake(1.1);
    }
    const reach = shot.from.distanceTo(shot.to) / 90;
    const away = Math.min(1, reach * 2.6);
    camera.position.copy(shot.from);
    camera.position.x += hand.x.to(wish.x, s) * 9 * Math.max(reach, 0.09) + quake.x.to(0, s) * 0.12 * away;
    camera.position.y += -hand.y.to(wish.y, s) * 4 * Math.max(reach, 0.09) + quake.y.to(0, s) * 0.12 * Math.max(0.3, away);
    camera.fov = shot.fov;
    const { w, h } = screen;
    camera.setViewOffset(w, h, -w * shot.aside[0], -h * shot.aside[1], w, h);
    camera.updateProjectionMatrix();
    camera.lookAt(shot.to);
    lightUp(now, bright);
    const words = shot.aside[0] / 0.215;
    (shade.uniforms.side as { value: number }).value = Math.max(-1, Math.min(1, words)) * mix(0.93, 0.34, between(shot.from.z, 12, 34));
    (shade.uniforms.edge as { value: number }).value = 0.55 * (1 - light);

    const focus = now > 1499 && now < 1561 ? Math.min(6, Math.floor(((now - 1500) / 60) * 7)) : now >= 1561 && now < 1599 ? 4 : now >= 1599 && now < 1623 ? 5 : -1;
    crew.tick({ s, time: still ? 4000 : time, now, focus: Math.max(-1, focus), power, still }, (x) => {
      const far = Math.hypot(x - camera.position.x, camera.position.z + 1.8, camera.position.y - 2.5);
      const beside = Math.abs(x - shot.to.x) / ROOM;
      return far > 60 ? 0.03 : far > 26 ? 0.12 : beside > 1.7 ? 0.1 : beside > 0.7 ? 0.7 : 1;
    });
    for (const { bat } of crew.members) bat.glint((1 - bright) * 0.95);
    nox.tick(s, still ? 4000 : time, now, still, camera.position);
    nox.bat.detail(camera.position.distanceTo(nox.group.position) < 75 ? 13 : 5);
    nox.bat.glint((1 - bright) * 0.95);
    const drop = pull.to(power ? 0 : 1, s);
    lever.rotation.x = 0.12 + drop * 2.45;
    // The street lamp gives the first picture its warm side.
    const t = still ? 4 : time / 1000;
    const hum = 1 + 0.025 * Math.sin(t * 31) * Math.sin(t * 2.7);
    post.intensity = 520 * lit * hum;
    beam.visible = lit > 0.02;
    beamInk.color.copy(palette.lamp).multiplyScalar(0.42 * lit * hum);
    const small = bright * (now > 1600 && now < 1790 ? 1 : 0.6);
    alarm.material.color.copy(palette.lamp).multiplyScalar(0.012 + 1.4 * small);
    alarmGlow.material.color.copy(palette.lamp).multiplyScalar(0.42 * small);
    alarmLight.intensity = now > 1600 && now < 1790 ? 42 * bright : 0;
    stars.forEach((ink, n) => {
      ink.opacity = Math.max(0, 1 - light * 1.6) * (0.62 + 0.2 * Math.sin(t / (0.9 + n * 0.42) + n * 2));
    });
    for (const [n, { one, x }] of clouds.entries()) one.position.x = x + 12 * Math.sin(t / (41 + n * 9) + n);
    air.position.set(Math.sin(t / 9) * 0.6, Math.sin(t / 6.2) * 0.35, 0);
    air.material.opacity = 0.55 * bright;
    const listens = Math.max(0, 1 - Math.abs(now - 1412) / 14);
    for (const { ring, n } of rings) {
      const age = (t / 2.6 + n / 3) % 1;
      ring.visible = listens > 0 && !still;
      ring.position.copy(nox.group.position);
      ring.lookAt(house.darkSpot.x, house.darkSpot.y, 0);
      ring.scale.setScalar(2 + age * 13);
      ring.material.opacity = listens * (1 - age) * 0.5;
    }
    const open = shot.from.z > 18;
    if (shot.from.z > 27) camera.layers.disable(SMALL);
    else camera.layers.enable(SMALL);
    house.above(open || shot.to.x > WIDTH / 2 - 3);
    for (const { bat, x } of crew.members) bat.root.visible = open || Math.abs(x - shot.to.x) < ROOM * (1.4 + shot.from.z * 0.05);
    street.mirror(open);
    street.light({ lamp: lit * hum, ground, sky: fogInk, fog: fogInk, rooms: bright });
    // Shadows: once for a still house, every time where somebody moves.
    renderer.shadowMap.needsUpdate = at !== undefined || frames % (open ? 4 : 2) === 0;
    renderer.render(scene, camera);
    tellHead(focus);
    seen = now;
  };
  let paused = false;
  const frame = (time: number): void => {
    if (!canvas.isConnected) return;
    requestAnimationFrame(frame);
    // The report covers the picture: nothing to draw.
    if (document.hidden || (nightTime() >= END - 1 && now >= END - 1)) {
      paused = true;
      return;
    }
    const gap = time - last;
    last = time;
    if (calmly.matches && seen === START && !stale && frames > 3) return;
    stale = false;
    draw(time, Math.min(60, paused ? 16 : gap));
    frames += 1;
    if (!paused) pace += (Math.min(gap, 250) - pace) * 0.05;
    paused = false;
    // Too slow for this machine: fewer dots first, then the flat building takes over.
    if (frames % 45 === 44 && pace > 25 && pace < 90 && sharp > 0.8) {
      sharp = Math.max(0.8, sharp * 0.78);
      size();
    } else if (!forced && ((frames > 140 && pace > 48) || (frames > 7 && pace > 90))) {
      delete box.dataset.three;
      box.style.background = "";
      canvas.remove();
      renderer.dispose();
    }
  };
  box.style.background = `linear-gradient(#${palette.deep.getHexString()}, #${palette.night.getHexString()})`;
  size();
  lights(true);
  now = calmly.matches ? START : nightTime();
  // Everything is made ready before the first picture, so the first scroll does not stop.
  const ready = async (): Promise<boolean> => {
    const from = performance.now();
    await renderer.compileAsync(scene, camera);
    renderer.setSize(96, 60, false);
    for (const at of calmly.matches ? [] : [1455, 1505, 1522, 1540, 1584, 1606, 1640, 1740, 1840]) {
      draw(4000, 16, at);
      await new Promise(requestAnimationFrame);
      // No graphics card behind this browser: the flat building is the better picture.
      if (!forced && performance.now() - from > 9000) return false;
    }
    crew.slammed();
    size();
    draw(4000, 16, calmly.matches ? START : nightTime());
    return true;
  };
  void ready().then((fine) => {
    if (!fine) {
      box.style.background = "";
      renderer.dispose();
      return;
    }
    box.prepend(canvas);
    box.dataset.three = "";
    requestAnimationFrame((time) => {
      last = time - 16;
      frame(time);
    });
  });
  if (forced) Object.assign(window, { noctuleStage: { draw, pace: () => pace, info: renderer.info, scene, renderer, camera, crew, house, street, lights: { roomLights, flood, post, alarmLight, key } } });
}
