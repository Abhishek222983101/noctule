// The street behind the page, as film. Every stop of the night is a short loop, and the camera's way between two stops is a row of
// pictures that follows the scroll. The computer only shows pictures: no 3D is drawn here. film/record.mjs makes them.
import plan from "../../film/stops.json";
import wideHeads from "../../public/film/wide/heads.json";
import tallHeads from "../../public/film/tall/heads.json";

type Stop = { id: string; at: number; from: number; to: number; variants?: string[] };
const STOPS: Stop[] = plan.stops;
const SIZE = { wide: [1600, 900], tall: [720, 1560] } as const;
type Heads = Record<string, number[]>;

/** Where we are: at a stop, or a share of the way from stop `n` to the next one. */
export const whereAt = (now: number): { n: number; share: number } => {
  for (const [n, stop] of STOPS.entries()) {
    if (now <= stop.to) {
      const before = STOPS[n - 1];
      if (now >= stop.from || before === undefined) return { n, share: 0 };
      return { n: n - 1, share: (now - before.to) / (stop.from - before.to) };
    }
  }
  return { n: STOPS.length - 1, share: 0 };
};

/** Pictures decoded a moment ago. A handful stays, the rest is let go: a decoded picture is a hundred times its file. */
class Shelf {
  private readonly held = new Map<string, ImageBitmap | null>();
  private readonly room: number;
  private readonly onReady: () => void;
  constructor(room: number, onReady: () => void) {
    this.room = room;
    this.onReady = onReady;
  }
  get(key: string): ImageBitmap | null {
    const one = this.held.get(key) ?? null;
    if (one !== null) {
      this.held.delete(key);
      this.held.set(key, one);
    }
    return one;
  }
  ask(key: string, file: Blob): void {
    if (this.held.has(key)) return;
    this.held.set(key, null);
    createImageBitmap(file).then(
      (picture) => {
        this.held.set(key, picture);
        for (const [old, kept] of this.held) {
          if (this.held.size <= this.room) break;
          if (old === key) continue;
          kept?.close();
          this.held.delete(old);
        }
        this.onReady();
      },
      () => this.held.delete(key),
    );
  }
}

/** One file for one way of the camera: a list of lengths, then the pictures. */
const unpack = (file: ArrayBuffer): Blob[] => {
  const count = new DataView(file).getUint32(0, true);
  const sizes = new Uint32Array(file, 4, count);
  let at = 4 + count * 4;
  return [...sizes].map((size) => {
    const one = new Blob([new Uint8Array(file, at, size)], { type: "image/webp" });
    at += size;
    return one;
  });
};

export function startFilms(box: HTMLElement, nightTime: () => number): void {
  const root = document.documentElement;
  const calmly = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 960px)");
  const thrifty = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  let set: "wide" | "tall" = narrow.matches ? "tall" : "wide";
  const canvas = document.createElement("canvas");
  canvas.className = "film-still";
  const pen = canvas.getContext("2d", { alpha: false });
  const first = box.querySelector(".film-first");
  if (pen === null || first === null) return;
  const reel = document.createElement("div");
  reel.className = "film-reel";
  first.after(canvas, reel);

  let lamp = root.hasAttribute("data-lamp-on");
  let power = true;
  const nameOf = (stop: Stop): string => (stop.id === "street" && !lamp) || (stop.id === "fuse" && !power) ? `${stop.id}-off` : stop.id;
  const url = (name: string): string => `/film/${set}/${name}`;

  // Files: asked for once, kept as they came.
  const files = new Map<string, Blob[] | null>();
  const load = (name: string): Blob[] | null => {
    const path = url(name);
    const held = files.get(path);
    if (held !== undefined) return held;
    files.set(path, null);
    fetch(path)
      .then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error(String(answer.status)))))
      .then((file) => {
        files.set(path, name.endsWith(".pack") ? unpack(file) : [new Blob([file], { type: "image/webp" })]);
        wake();
      })
      .catch(() => setTimeout(() => files.delete(path), 4000));
    return null;
  };
  const shelf = new Shelf(14, () => wake());

  // Only the loop on the screen and the next one exist.
  const loops = new Map<string, HTMLVideoElement>();
  const loopOf = (name: string): HTMLVideoElement => {
    const path = url(`${name}.webm`);
    let one = loops.get(path);
    if (one === undefined) {
      one = document.createElement("video");
      Object.assign(one, { muted: true, loop: true, playsInline: true, preload: "auto", src: path });
      one.setAttribute("muted", "");
      one.addEventListener("playing", () => wake());
      reel.append(one);
      loops.set(path, one);
    }
    return one;
  };
  const keepLoops = (names: string[]): void => {
    const paths = new Set(names.map((name) => url(`${name}.webm`)));
    for (const [path, one] of loops) {
      if (paths.has(path)) continue;
      one.pause();
      one.removeAttribute("src");
      one.load();
      one.remove();
      loops.delete(path);
    }
  };

  let shown = "";
  const paint = (key: string, picture: ImageBitmap): void => {
    if (shown === key) return;
    if (canvas.width !== picture.width || canvas.height !== picture.height) {
      canvas.width = picture.width;
      canvas.height = picture.height;
    }
    pen.drawImage(picture, 0, 0);
    shown = key;
    if (box.dataset.film === undefined) box.dataset.film = "";
  };
  const still = (stop: Stop): boolean => {
    const name = `${nameOf(stop)}.webp`;
    const file = load(name)?.[0];
    if (file === undefined) return false;
    const key = url(name);
    const picture = shelf.get(key);
    if (picture === null) {
      shelf.ask(key, file);
      return false;
    }
    paint(key, picture);
    return true;
  };

  let now = nightTime();
  let last = 0;
  let asleep = true;
  let here = -1;
  const step = (time: number): void => {
    const goal = nightTime();
    const ms = Math.min(50, time - last);
    last = time;
    // A jump is a cut. A scroll is followed softly.
    now = calmly.matches || Math.abs(goal - now) > 90 ? goal : now + (goal - now) * (1 - Math.exp(-ms / 90));
    if (Math.abs(goal - now) < 0.01) now = goal;
    let { n, share } = whereAt(now);
    if (calmly.matches && share > 0) {
      n += share > 0.5 ? 1 : 0;
      share = 0;
    }
    const stop = STOPS[n];
    const next = STOPS[n + 1];
    if (stop === undefined) return;
    if (n !== here) {
      here = n;
      if (next !== undefined) load(`${nameOf(next)}.webp`);
      if (!calmly.matches) for (const way of [n, n - 1, n + 1]) if (way >= 0 && way < STOPS.length - 1) load(`${way}.pack`);
    }
    let name = "";
    if (share === 0) {
      name = nameOf(stop);
      still(stop);
    } else {
      const pictures = load(`${n}.pack`);
      if (pictures === null) {
        const near = share > 0.5 ? next : stop;
        if (near !== undefined) still(near);
      } else {
        const want = Math.min(pictures.length - 1, Math.floor(share * pictures.length));
        const key = (at: number): string => `${set}/${n}/${at}`;
        for (const at of [want, want + 1, want - 1, want + 2, want + 3, want - 2]) {
          const file = pictures[at];
          if (file !== undefined) shelf.ask(key(at), file);
        }
        // The nearest one that is ready. There is always a picture.
        for (let far = 0; far < pictures.length; far += 1) {
          const at = [want - far, want + far].find((one) => shelf.get(key(one)) !== null);
          const picture = at === undefined ? null : shelf.get(key(at));
          if (at !== undefined && picture !== null) {
            paint(key(at), picture);
            break;
          }
        }
      }
    }
    if (!calmly.matches && !thrifty) {
      const ahead = share > 0.5 && next !== undefined ? nameOf(next) : "";
      const names = [name, ahead].filter((one) => one !== "");
      if (names.length > 0) keepLoops([...names, ...(stop.variants ?? []).map((variant) => (variant === "" ? stop.id : `${stop.id}-${variant}`))]);
      for (const one of names) loopOf(one);
      for (const [path, one] of loops) {
        const front = name !== "" && path === url(`${name}.webm`) && !box.hasAttribute("data-covered");
        if (front && one.paused) void one.play().catch(() => undefined);
        // It is shown once it moves and the still under it is the same picture.
        one.toggleAttribute("data-on", front && !one.paused && one.readyState >= 2 && one.currentTime > 0.02);
        if (!front && !one.paused && getComputedStyle(one).opacity === "0") one.pause();
      }
    }
    // A slow push towards the picture while you read.
    const push = share === 0 && !calmly.matches ? 1 + 0.03 * Math.min(1, Math.max(0, (now - stop.from) / Math.max(1, stop.to - stop.from))) : 1 + (share > 0 ? 0.03 * (1 - share) : 0);
    box.style.setProperty("--push", push.toFixed(4));
    tellHead(stop, push);
    const busy = now !== goal || !box.hasAttribute("data-covered") && [...loops].some(([path, one]) => name !== "" && path === url(`${name}.webm`) && !one.hasAttribute("data-on"));
    if (busy && !document.hidden) requestAnimationFrame(step);
    else asleep = true;
  };
  const wake = (): void => {
    if (!asleep) return;
    asleep = false;
    last = performance.now();
    requestAnimationFrame(step);
  };

  /** Where the head of the one who speaks is on the screen: the picture covers the screen, so its edges may be cut off. */
  const tellHead = (stop: Stop, push: number): void => {
    const head = ((set === "wide" ? wideHeads : tallHeads) as Heads)[stop.id];
    if (head === undefined) return;
    const [w, h] = SIZE[set];
    const zoom = Math.max(box.clientWidth / w, box.clientHeight / h) * push;
    box.style.setProperty("--head-x", `${(box.clientWidth / 2 + ((head[0] ?? 0.5) - 0.5) * w * zoom).toFixed(1)}px`);
    box.style.setProperty("--head-y", `${(box.clientHeight / 2 + ((head[1] ?? 0.3) - 0.5) * h * zoom).toFixed(1)}px`);
  };

  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", wake);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) for (const one of loops.values()) one.pause();
    else wake();
  });
  narrow.addEventListener("change", () => {
    set = narrow.matches ? "tall" : "wide";
    here = -1;
    shown = "";
    keepLoops([]);
    wake();
  });
  calmly.addEventListener("change", () => {
    keepLoops([]);
    wake();
  });
  addEventListener("noctule:lamp", (event) => {
    lamp = (event as CustomEvent<boolean>).detail;
    wake();
  });
  addEventListener("noctule:power", (event) => {
    power = (event as CustomEvent<boolean>).detail;
    wake();
  });
  // The report lies over the picture at the end of the page: nothing has to play behind it.
  const day = document.querySelector(".day");
  if (day !== null) {
    new IntersectionObserver(
      ([entry]) => {
        if (entry === undefined) return;
        const covered = entry.boundingClientRect.top <= 0;
        if (covered) for (const one of loops.values()) one.pause();
        else wake();
      },
      { threshold: [0, 0.01, 0.05] },
    ).observe(day);
  }
  // The pull of the cord and the power cut have to answer at once.
  load("street-off.webp");
  load("fuse-off.webp");
  wake();
}
