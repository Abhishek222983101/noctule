// The one fixed picture behind the page. It reads where you are in the night and never takes the scroll over.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, Scene, Vector3, WebGLRenderer,
} from "three";
import { makeBuilding, type Palette, WIDTH } from "./building.ts";
import { makeNox } from "./nox.ts";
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

  // Street, lamp post, fuse box.
  const flat = (color: Color): MeshBasicMaterial => new MeshBasicMaterial({ color });
  const street = new Mesh(new PlaneGeometry(400, 90), flat(palette.deep.clone().lerp(palette.night, 0.55)));
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, -0.02, 10);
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

  const stars = new BufferGeometry();
  const dots = new Float32Array(180 * 3);
  for (let n = 0; n < 180; n += 1) {
    // A fixed pattern: the sky is the same on every visit.
    dots.set([((n * 73.13) % 260) - 130, 12 + ((n * 41.7) % 105), -110], n * 3);
  }
  stars.setAttribute("position", new BufferAttribute(dots, 3));
  const starInk = new PointsMaterial({ color: palette.moonSoft, size: 1.6, sizeAttenuation: false, transparent: true });
  scene.add(new Points(stars, starInk));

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
    camera.position.copy(eye);
    camera.lookAt(aim);
  };

  const sky = new Color();
  const low = new Color();
  const paintSky = (now: number): void => {
    const light = Math.min(1, Math.max(0, (now - 29 * 60) / 110));
    sky.copy(palette.deep).lerp(palette.night, Math.min(1, light * 1.4));
    low.copy(palette.night).lerp(palette.dawn, light * 0.75);
    box.style.background = `linear-gradient(#${sky.getHexString()} 45%, #${low.getHexString()})`;
    starInk.opacity = 1 - light;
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
    else camera.clearViewOffset();
    camera.fov = wide ? 32 : 46;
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
    now = still.matches ? goal : now + (goal - now) * Math.min(1, ms / 110);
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
    if (seen !== now || dirty) {
      look(now);
      paintSky(now);
      seen = now;
    }
    dirty = false;
    nox.tick(time, (now - START) / (END - START), still.matches);
    if (power) rooms.tick(still.matches ? 0 : time);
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
