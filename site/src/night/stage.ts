// The one fixed picture behind the page. It reads where you are in the night and never takes the scroll over.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, RingGeometry, Scene, type Texture, Vector3, WebGLRenderer,
} from "three";
import { makeBuilding, type Palette, WIDTH } from "./building.ts";
import { makeNox } from "./nox.ts";
import { beamFade, cloud, dice, glow, moonFace, sheet, skyline, wetStreet } from "./paper.ts";
import { makeRooms } from "./rooms.ts";

type View = { at: number; from: [number, number, number]; to: [number, number, number] };

const START = 23 * 60;
const END = 31 * 60;

const readPalette = (): Palette => {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string): Color => new Color(css.getPropertyValue(name).trim());
  return {
    night: read("--night"), deep: read("--night-deep"), wall: read("--wall"), lamp: read("--lamp"), copper: read("--copper"), copperDark: read("--copper-dark"),
    copperLit: read("--copper-lit"), dawn: read("--dawn"), moon: read("--moon"), moonSoft: read("--moon-soft"), refuse: read("--refuse-night"),
  };
};

export function startStage(box: HTMLElement, floors: string[], nightTime: () => number, forced: boolean): void {
  const palette = readPalette();
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = document.createElement("canvas");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: !forced });
  } catch {
    return; // No 3D here: the flat building stays.
  }
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.5, 400);
  const building = makeBuilding(floors, palette);
  const tall = building.height;
  const rooms = makeRooms(palette);
  const nox = makeNox(palette, tall);
  scene.add(building.group, rooms.group, nox.group);

  // Behind the house: three rows of roofs cut from paper, a moon, clouds. The further away, the closer to the sky.
  const picture = (map: Texture, w: number, h: number, color = new Color(1, 1, 1)): Mesh<PlaneGeometry, MeshBasicMaterial> =>
    new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, color, transparent: true, depthWrite: false }));
  const town = [
    { z: -88, h: 62, w: 330, y: 14, tone: 0.62, seed: 91 },
    { z: -56, h: 46, w: 270, y: 10, tone: 0.36, seed: 57 },
    { z: -30, h: 32, w: 220, y: 5.5, tone: 0.1, seed: 33 },
  ].map(({ z, h, w, y, tone, seed }, n) => {
    const row = picture(skyline(seed, palette.night.clone().lerp(palette.wall, 0.75 - tone * 0.4), palette.night.clone().lerp(palette.deep, 0.5 - tone * 0.4)), w, h);
    row.position.set(n * 14 - 10, y, z);
    row.renderOrder = -6 + n;
    scene.add(row);
    return row;
  });
  const moon = new Mesh(new CircleGeometry(6.6, 48), new MeshBasicMaterial({ map: moonFace(), color: palette.moon, transparent: true, depthWrite: false }));
  moon.renderOrder = -9;
  const softLight = glow();
  const halo = (color: Color, size: number, strength: number): Mesh<PlaneGeometry, MeshBasicMaterial> =>
    new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: softLight, color: color.clone().multiplyScalar(strength), blending: AdditiveBlending, transparent: true, depthWrite: false }));
  const moonlight = halo(palette.moonSoft, 74, 0.34);
  moonlight.renderOrder = -10;
  const sun = new Mesh(new CircleGeometry(13, 56), new MeshBasicMaterial({ map: sheet(77), color: palette.dawn.clone().lerp(palette.lamp, 0.12), transparent: true, depthWrite: false }));
  sun.renderOrder = -8;
  const sunlight = halo(palette.dawn, 190, 0.7);
  sunlight.renderOrder = -11;
  scene.add(moon, moonlight, sun, sunlight);
  const clouds = [
    [-38, 58, -84, 62, 0.5], [44, 44, -78, 74, 0.42], [2, 71, -92, 90, 0.34], [70, 63, -70, 52, 0.4],
  ].map(([x = 0, y = 0, z = 0, w = 1, tone = 1], n) => {
    const one = picture(cloud(13 + n * 8), w, w / 4, palette.wall.clone().lerp(palette.moonSoft, tone * 0.42));
    one.position.set(x, y, z);
    one.renderOrder = -7;
    scene.add(one);
    return { one, x, own: one.material.color.clone() };
  });

  // Street, lamp post, fuse box. The street is wet: the lights of the house lie in it.
  const card = sheet(29);
  const flat = (color: Color): MeshBasicMaterial => new MeshBasicMaterial({ color, map: card });
  const stones = wetStreet(palette.deep.clone().lerp(palette.night, 0.55));
  stones.repeat.set(7, 1.5);
  const under = new Mesh(new PlaneGeometry(400, 260), new MeshBasicMaterial({ color: palette.deep.clone().multiplyScalar(0.8) }));
  under.position.set(0, -130.2, -0.6);
  const street = new Mesh(new PlaneGeometry(400, 70), new MeshBasicMaterial({ map: stones, transparent: true }));
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, -0.02, 30);
  street.renderOrder = 1;
  scene.add(under);
  const kerb = new Mesh(new BoxGeometry(400, 0.25, 0.8), flat(palette.wall));
  kerb.position.set(0, 0.1, 6.5);
  const post = new Group();
  const pole = new Mesh(new CylinderGeometry(0.14, 0.22, 13, 6), flat(palette.moonSoft.clone().multiplyScalar(0.55)));
  pole.position.y = 6.5;
  const shade = new Mesh(new ConeGeometry(1.5, 1.3, 7), flat(palette.moonSoft.clone().multiplyScalar(0.7)));
  shade.position.y = 13.2;
  const bulb = new Mesh(new CylinderGeometry(1.1, 1.25, 0.25, 7), flat(palette.deep));
  bulb.position.y = 12.5;
  post.add(pole, shade, bulb);
  post.position.set(-WIDTH / 2 - 4, 0, 5);
  const fuse = new Group();
  const door = new Mesh(new BoxGeometry(3, 4.2, 0.6), flat(palette.copperDark));
  const plate = new Mesh(new BoxGeometry(2.4, 3.5, 0.2), flat(palette.night));
  plate.position.z = 0.35;
  const lever = new Group();
  const arm = new Mesh(new BoxGeometry(0.32, 1.7, 0.3), flat(palette.moon));
  arm.position.y = 0.7;
  const knob = new Mesh(new BoxGeometry(0.9, 0.42, 0.45), flat(palette.refuse));
  knob.position.y = 1.5;
  lever.add(arm, knob);
  lever.position.set(0, -0.3, 0.6);
  fuse.add(door, plate, lever);
  fuse.position.set(WIDTH / 2 + 3.4, 3.4, 1);
  const wire = new Mesh(new BoxGeometry(3.4, 0.16, 0.16), flat(palette.copperDark));
  wire.position.set(WIDTH / 2 + 1.2, 5.2, 0.6);
  scene.add(street, kerb, post, fuse, wire);
  // The street lamp is the lamp of the first screen: on, everything looks fine.
  const beam = new Mesh(
    new ConeGeometry(6.4, 12.4, 28, 1, true),
    new MeshBasicMaterial({ map: beamFade(), color: palette.lamp.clone().multiplyScalar(0.2), blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide }),
  );
  beam.position.set(post.position.x, 6.3, post.position.z);
  const bright = halo(palette.lamp, 11, 0.8);
  bright.position.set(post.position.x, 12.3, post.position.z + 0.8);
  const pool = halo(palette.lamp, 19, 0.42);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(post.position.x, 0.06, post.position.z + 1);
  const lit = [beam, bright, pool];
  for (const one of lit) one.renderOrder = 3;
  scene.add(...lit);

  // Trees and a fence close to the reader, so that the street has a near side.
  const bush = (x: number, z: number, tall: number, seed: number): Mesh[] => {
    const next = dice(seed);
    const trunk = new Mesh(new CylinderGeometry(0.12, 0.3, tall, 5), flat(palette.deep.clone().lerp(palette.wall, 0.3)));
    trunk.position.set(x, tall / 2, z);
    return [
      trunk,
      ...Array.from({ length: 5 }, (_, n) => {
        const leaf = new Mesh(new ConeGeometry(2.7 - n * 0.4, 3.1, 6), flat(palette.night.clone().lerp(palette.wall, 0.18 + n * 0.13)));
        leaf.position.set(x + (next() - 0.5) * 0.4, tall * 0.42 + n * 1.65, z);
        leaf.rotation.y = next() * 3;
        return leaf;
      }),
    ];
  };
  scene.add(...bush(WIDTH / 2 + 11, 4, 5, 5), ...bush(-WIDTH / 2 - 13, 1, 6.2, 8), ...bush(WIDTH / 2 + 17, -4, 7, 21));

  // The bat listens: rings of sound go out from it, and one dark window answers.
  const rings = [0, 1, 2].map((n) => {
    const ring = new Mesh(new RingGeometry(0.96, 1, 56), new MeshBasicMaterial({ color: palette.moonSoft, transparent: true, depthWrite: false, side: DoubleSide }));
    ring.renderOrder = 4;
    scene.add(ring);
    return { ring, n };
  });

  // Paper dust in the air.
  const flecks = 90;
  const drift = new Float32Array(flecks * 3);
  const roll = dice(63);
  for (let n = 0; n < flecks; n += 1) drift.set([(roll() - 0.5) * 70, roll() * (tall + 8), 2 + roll() * 26], n * 3);
  const dust = new BufferGeometry();
  dust.setAttribute("position", new BufferAttribute(drift, 3));
  const dustInk = new PointsMaterial({ color: palette.moonSoft, size: 0.13, transparent: true, opacity: 0.5, depthWrite: false });
  const air = new Points(dust, dustInk);
  scene.add(air);

  // Three handfuls of stars, each with its own size and its own slow blink. A fixed pattern: the sky is the same on every visit.
  const throwStar = dice(101);
  const stars = [1.3, 1.9, 2.8].map((size, n) => {
    const count = [230, 110, 34][n] ?? 0;
    const dots = new Float32Array(count * 3);
    for (let star = 0; star < count; star += 1) dots.set([(throwStar() - 0.5) * 330, 14 + throwStar() * 120, -118], star * 3);
    const field = new BufferGeometry();
    field.setAttribute("position", new BufferAttribute(dots, 3));
    const ink = new PointsMaterial({ color: n === 2 ? palette.moon : palette.moonSoft, size: size * Math.min(2, devicePixelRatio), sizeAttenuation: false, transparent: true, depthWrite: false });
    const points = new Points(field, ink);
    points.renderOrder = -12;
    scene.add(points);
    return ink;
  });

  const spot = building.darkSpot;
  const middle = tall / 2;
  const far = Math.max(74, tall * 2.12);
  const views: View[] = [
    { at: 23 * 60, from: [-24, middle * 0.8, far], to: [0, middle + 0.6, 0] },
    { at: 23.5 * 60, from: [16, middle, far * 0.93], to: [0, middle, 0] },
    { at: 24.1 * 60, from: [spot.x + 3, spot.y + 1, 17], to: [spot.x, spot.y, 0] },
    { at: 25.1 * 60, from: [-15, 5, 30], to: [-9, 4.6, -2] },
    { at: 25.9 * 60, from: [15, 5, 30], to: [9, 4.6, -2] },
    { at: 26.2 * 60, from: [4, 5.4, 25], to: [1, 4.4, -2] },
    { at: 26.8 * 60, from: [9.5, 4.4, 19], to: [9.8, 3.6, -2] },
    { at: 27.2 * 60, from: [WIDTH / 2 + 9, 5, 25], to: [WIDTH / 2, 6, 0] },
    { at: 28.7 * 60, from: [34, middle * 1.1, far * 0.86], to: [0, middle, 0] },
    { at: 30 * 60, from: [0, middle * 0.9, far], to: [0, middle, 0] },
    { at: END, from: [-12, middle * 1.2, far * 1.05], to: [0, middle * 1.15, 0] },
  ];
  const eye = new Vector3();
  const aim = new Vector3();
  const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
  const look = (now: number): void => {
    const next = Math.max(1, views.findIndex((view) => view.at >= now));
    const a = views[next - 1];
    const b = views[next];
    if (a === undefined || b === undefined) return;
    const raw = Math.min(1, Math.max(0, (now - a.at) / (b.at - a.at)));
    const share = raw * raw * (3 - 2 * raw);
    eye.set(mix(a.from[0], b.from[0], share), mix(a.from[1], b.from[1], share), mix(a.from[2], b.from[2], share));
    aim.set(mix(a.to[0], b.to[0], share), mix(a.to[1], b.to[1], share), mix(a.to[2], b.to[2], share));
    // The picture leans a little towards the hand that moves the mouse.
    const reach = eye.z / 74;
    camera.position.set(eye.x + hand.x * 3.4 * reach, eye.y - hand.y * 1.8 * reach, eye.z);
    camera.lookAt(aim);
  };
  const hand = { x: 0, y: 0 };
  const wish = { x: 0, y: 0 };
  if (matchMedia("(hover: hover) and (pointer: fine)").matches && !still.matches) {
    addEventListener(
      "pointermove",
      (event) => {
        wish.x = event.clientX / innerWidth - 0.5;
        wish.y = event.clientY / innerHeight - 0.5;
      },
      { passive: true },
    );
  }

  let daylight = 0;
  const warm = new Color(1.9, 1.22, 1.2);
  const sky = new Color();
  const low = new Color();
  const paintSky = (now: number): void => {
    const light = Math.min(1, Math.max(0, (now - 29 * 60) / 110));
    daylight = light;
    building.daylight(light * light);
    // The moon goes down as the night goes on; the sun comes up behind the roofs.
    const gone = (now - START) / (END - START);
    moon.position.set(-26 + gone * 66, tall * 0.62 + 34 * Math.sin(Math.PI * (0.3 + gone * 0.72)), -104);
    moonlight.position.copy(moon.position).setZ(-106);
    moon.material.opacity = 1 - light * 0.8;
    moonlight.material.color.copy(palette.moonSoft).multiplyScalar(0.34 * (1 - light));
    sun.position.set(-24, -10 + light * 38, -100);
    sun.material.opacity = Math.min(1, light * 2.2);
    sunlight.position.copy(sun.position).setZ(-108);
    sunlight.material.color.copy(palette.dawn).multiplyScalar(0.75 * light);
    town.forEach((row, n) => row.material.color.setRGB(1, 1, 1).lerp(warm, light * (0.85 - n * 0.2)));
    for (const { one, own } of clouds) one.material.color.copy(own).lerp(palette.dawn, light * 0.8);
    sky.copy(palette.deep).lerp(palette.night, Math.min(1, light * 1.4));
    low.copy(palette.night).lerp(palette.dawn, light * 0.75);
    box.style.background = `linear-gradient(#${sky.getHexString()} 45%, #${low.getHexString()})`;
  };

  let wide = true;
  const size = (): void => {
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (w === 0 || h === 0) return;
    wide = w > 960;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // The words are on the left, so the middle of the picture moves to the right.
    if (wide) camera.setViewOffset(w, h, -w * 0.235, 0, w, h);
    // On a phone the words come up from below, so it moves to the upper half.
    else camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    camera.fov = wide ? 32 : 58;
    camera.updateProjectionMatrix();
    dirty = true;
  };

  let lamp = document.documentElement.hasAttribute("data-lamp-on");
  let power = true;
  let earned = 0;
  let dirty = true;
  let last = 0;
  let seen = -1;
  let slow = 0;
  let frames = 0;
  let lever0 = 0;
  const lights = (instant = false): void => {
    building.set({ lamp, power, earned }, instant || still.matches);
    bulb.material.color.copy(lamp && power ? palette.lamp : palette.deep);
    for (const one of lit) one.visible = lamp && power;
    dirty = true;
  };
  addEventListener("noctule:lamp", (event) => {
    lamp = (event as CustomEvent<boolean>).detail;
    lights();
  });
  addEventListener("noctule:power", (event) => {
    power = (event as CustomEvent<boolean>).detail;
    lights();
  });
  addEventListener("resize", size);

  let now = nightTime();
  const frame = (time: number): void => {
    if (!canvas.isConnected) return;
    requestAnimationFrame(frame);
    const ms = Math.min(60, time - last);
    last = time;
    const goal = still.matches ? START : nightTime();
    // The report covers the picture: nothing to draw.
    if (document.hidden || nightTime() >= END - 1) return;
    now = still.matches ? goal : now + (goal - now) * Math.min(1, ms / 170);
    if (Math.abs(goal - now) < 0.02) now = goal;
    const share = Math.min(1, Math.max(0, (nightTime() - 29.7 * 60) / 40));
    if (Math.abs(share - earned) > 0.01 || (share === 1 && earned !== 1) || (share === 0 && earned !== 0)) {
      earned = share;
      lights();
    }
    const moving = building.tick(ms);
    const wants = power ? 0 : 2.3;
    if (Math.abs(lever0 - wants) > 0.01) {
      lever0 += (wants - lever0) * Math.min(1, ms / 60);
      lever.rotation.z = lever0;
      dirty = true;
    }
    if (still.matches && !moving && !dirty && seen === now) return;
    const leanX = (wish.x - hand.x) * Math.min(1, ms / 260);
    const leanY = (wish.y - hand.y) * Math.min(1, ms / 260);
    hand.x += leanX;
    hand.y += leanY;
    if (seen !== now || dirty || Math.abs(leanX) + Math.abs(leanY) > 0.0004) {
      look(now);
      paintSky(now);
      seen = now;
    }
    dirty = false;
    nox.tick(time, (now - START) / (END - START), still.matches);
    if (power) rooms.tick(still.matches ? 0 : time, now);
    const calm = still.matches ? 0 : time;
    stars.forEach((ink, n) => {
      ink.opacity = Math.max(0, 1 - daylight * 1.3) * (0.8 + 0.2 * Math.sin(calm / (900 + n * 420) + n * 2));
    });
    for (const [n, { one, x }] of clouds.entries()) one.position.x = x + 7 * Math.sin(calm / (31000 + n * 7000) + n);
    air.position.set(Math.sin(calm / 9000) * 2, Math.sin(calm / 6200) * 0.9, 0);
    // Listening: from half past eleven until one.
    const listens = Math.max(0, 1 - Math.abs(now - 24.1 * 60) / 45);
    for (const { ring, n } of rings) {
      const age = (calm / 2600 + n / 3) % 1;
      ring.visible = listens > 0 && !still.matches && power;
      ring.position.copy(nox.group.position);
      ring.lookAt(spot.x, spot.y, 0);
      ring.scale.setScalar(0.8 + age * 9);
      ring.material.opacity = listens * (1 - age) * 0.75;
    }
    renderer.render(scene, camera);
    // Too slow for this machine: the flat building takes over.
    frames += 1;
    if (frames > 20 && ms > 45) slow += 1;
    if (!forced && frames === 140 && slow > 70) {
      delete box.dataset.three;
      box.style.background = "";
      canvas.remove();
      renderer.dispose();
    }
  };
  box.prepend(canvas);
  box.dataset.three = "";
  size();
  lights(true);
  requestAnimationFrame(frame);
}
