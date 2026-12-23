// The street behind the page, as film. Every stop of the night is a short loop, and the camera's way between two stops is a film that
// follows the scroll. No 3D is drawn here. film/record.mjs makes the films.
// The page decodes them itself, picture by picture, and not with a <video>: on some computers the video chip gives up on them, and then
// the whole street stands still.
import plan from "../../film/stops.json";
import wideHeads from "../../public/film/wide/heads.json";
import tallHeads from "../../public/film/tall/heads.json";

type Stop = { id: string; at: number; from: number; to: number; variants?: string[] };
const STOPS: Stop[] = plan.stops;
const SIZE = { wide: [1760, 900], tall: [720, 1560] } as const;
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

const FPS = 24;
/** All films have the same shape. The colours are said out loud, so that a film and its still look the same. */
const PLAIN: VideoDecoderConfig = { codec: "vp09.00.40.08", optimizeForLatency: true, colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "smpte170m", fullRange: false } };
/** The processor first: it plays them everywhere. The chip only where there is no other way. */
const findDecoder = async (): Promise<VideoDecoderConfig | null> => {
  if (!("VideoDecoder" in window)) return null;
  for (const hardwareAcceleration of ["prefer-software", "no-preference"] as const) {
    const config = { ...PLAIN, hardwareAcceleration };
    if ((await VideoDecoder.isConfigSupported(config).catch(() => null))?.supported === true) return config;
  }
  return null;
};

/**
 * A .film file: how many pictures, how long each one is, then the pictures. Only the first one stands on its own.
 * It is played while it is still coming: a scene moves after its first pictures, not after a whole megabyte.
 */
type Reel = { count: number; parts: Uint8Array[]; failed: boolean };
const receive = async (answer: Response, onStart: (reel: Reel) => void, onMore: () => void): Promise<void> => {
  const reader = answer.body?.getReader();
  if (reader === undefined) throw new Error("no body");
  let file = new Uint8Array(0);
  let filled = 0;
  let sizes = new Uint32Array(0);
  let at = 0;
  const reel: Reel = { count: 0, parts: [], failed: false };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (filled + value.length > file.length) {
        const wider = new Uint8Array(filled + value.length);
        wider.set(file.subarray(0, filled));
        file = wider;
      }
      file.set(value, filled);
      filled += value.length;
      if (reel.count === 0) {
        if (filled < 4) continue;
        const count = new DataView(file.buffer).getUint32(0, true);
        at = 4 + count * 4;
        if (filled < at) continue;
        sizes = new Uint32Array(file.slice(4, at).buffer);
        reel.count = count;
        // From here on the length is known: one piece of memory, and nothing is copied again.
        const whole = new Uint8Array(sizes.reduce((sum, size) => sum + size, at));
        whole.set(file.subarray(0, filled));
        file = whole;
        onStart(reel);
      }
      for (let size = sizes[reel.parts.length]; size !== undefined && at + size <= filled; size = sizes[reel.parts.length]) {
        reel.parts.push(file.subarray(at, at + size));
        at += size;
      }
      onMore();
    }
    if (reel.count === 0 || reel.parts.length < reel.count) throw new Error("the film is cut short");
  } catch (error) {
    reel.failed = true;
    throw error;
  }
};

/** One film with its decoder. `loop` keeps a few pictures ahead, a camera's way keeps all of its pictures while it is near. */
class Film {
  readonly key: string;
  broken = false;
  readonly reel: Reel;
  private readonly ready = new Map<number, VideoFrame>();
  private readonly loop: boolean;
  private readonly decoder: VideoDecoder;
  private fed = 0;
  private start = -1;
  private at = -1;
  constructor(key: string, reel: Reel, loop: boolean, config: VideoDecoderConfig, onPicture: () => void) {
    this.key = key;
    this.reel = reel;
    this.loop = loop;
    this.decoder = new VideoDecoder({
      output: (picture) => {
        this.ready.set(picture.timestamp, picture);
        onPicture();
      },
      error: () => {
        this.broken = true;
        onPicture();
      },
    });
    this.decoder.configure(config);
    this.feed(loop ? 3 : reel.count);
  }
  private feed(upTo: number): void {
    while (!this.broken && this.fed < upTo) {
      const n = this.fed % this.reel.count;
      const data = this.reel.parts[n];
      if (data === undefined) return;
      this.decoder.decode(new EncodedVideoChunk({ type: n === 0 ? "key" : "delta", timestamp: this.fed, data }));
      this.fed += 1;
    }
  }
  /** The next picture of a loop, if its time has come and it is ready. */
  play(time: number): VideoFrame | null {
    this.feed(this.at + 5);
    if (this.start < 0) {
      if (!this.ready.has(0)) return null;
      this.start = time;
    }
    let due = Math.floor(((time - this.start) * FPS) / 1000);
    // After a pause it goes on where it was. It never runs to catch up.
    if (due > this.at + 3) {
      this.start = time - ((this.at + 1) * 1000) / FPS;
      due = this.at + 1;
    }
    if (due <= this.at) return null;
    const next = this.at + 1;
    const picture = this.ready.get(next);
    if (picture === undefined) return null;
    this.ready.get(this.at)?.close();
    this.ready.delete(this.at);
    this.at = next;
    return picture;
  }
  /** The picture at a share of the way, or the nearest one that is ready. */
  pick(share: number): [number, VideoFrame] | null {
    this.feed(this.reel.count);
    const want = Math.min(this.reel.count - 1, Math.floor(share * this.reel.count));
    for (let far = 0; far < 8; far += 1) {
      for (const at of [want - far, want + far]) {
        const picture = this.ready.get(at);
        if (picture !== undefined) return [at, picture];
      }
    }
    return null;
  }
  end(): void {
    if (this.decoder.state !== "closed") this.decoder.close();
    for (const picture of this.ready.values()) picture.close();
    this.ready.clear();
  }
}

export function startFilms(box: HTMLElement, nightTime: () => number): void {
  const root = document.documentElement;
  const calmly = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 960px)");
  const thrifty = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  let set: "wide" | "tall" = narrow.matches ? "tall" : "wide";
  const canvas = document.createElement("canvas");
  canvas.className = "film-still";
  const pen = canvas.getContext("2d", { alpha: false });
  const before = document.createElement("canvas");
  const beforePen = before.getContext("2d", { alpha: false });
  const first = box.querySelector(".film-first");
  if (pen === null || beforePen === null || first === null) return;
  first.after(canvas);
  const fit = (): void => {
    for (const one of [canvas, before]) [one.width, one.height] = SIZE[set];
  };
  fit();

  let config: VideoDecoderConfig | null = null;
  let lamp = root.hasAttribute("data-lamp-on");
  let power = true;
  const nameOf = (stop: Stop): string => (stop.id === "street" && !lamp) || (stop.id === "fuse" && !power) ? `${stop.id}-off` : stop.id;

  // Files: the one on the screen at once, the others two at a time, the nearest first. They stay: all of them together are smaller than
  // three decoded pictures. The stills are decoded, so the far ones are let go.
  const files = new Map<string, Reel | null>();
  const stills = new Map<string, ImageBitmap | null>();
  const good = (answer: Response): Response => {
    if (!answer.ok) throw new Error(String(answer.status));
    return answer;
  };
  let coming = 0;
  /** Sounds that go first. */
  let ahead = 0;
  /** What is still on its way, so that it can step aside for the scene somebody has jumped to. */
  const onTheWay = new Map<string, AbortController>();
  const makeRoom = (path: string): void => {
    if (files.get(path) !== undefined && files.get(path) !== null) return;
    for (const [other, stop] of onTheWay) if (other !== path) stop.abort();
  };
  const filmFile = (name: string, priority: RequestPriority = "high"): Reel | null => {
    if (config === null) return null;
    const path = `/film/${set}/${name}.film`;
    const held = files.get(path);
    if (held !== undefined) return held;
    files.set(path, null);
    coming += 1;
    const stop = new AbortController();
    onTheWay.set(path, stop);
    fetch(path, { priority, signal: stop.signal })
      .then((answer) => receive(good(answer), (reel) => files.set(path, reel), () => wake()))
      .catch(() => {
        if (stop.signal.aborted) files.delete(path);
        else setTimeout(() => files.delete(path), 4000);
      })
      .finally(() => {
        coming -= 1;
        onTheWay.delete(path);
        fetchNext();
      });
    return null;
  };
  const stillFile = (name: string): ImageBitmap | null => {
    const path = `/film/${set}/${name}.webp`;
    const held = stills.get(path);
    if (held !== undefined) return held;
    stills.set(path, null);
    fetch(path)
      .then((answer) => good(answer).blob())
      .then((file) => createImageBitmap(file))
      .then((picture) => {
        if (stills.has(path)) stills.set(path, picture);
        else picture.close();
        wake();
      })
      .catch(() => setTimeout(() => stills.delete(path), 4000));
    return null;
  };
  const namesOf = (stop: Stop): string[] => (stop.variants ?? [""]).map((variant) => (variant === "" ? stop.id : `${stop.id}-${variant}`));
  let middle = 0;
  const fetchNext = (): void => {
    if (ahead > 0 || config === null || calmly.matches || thrifty) return;
    const order = STOPS.flatMap((stop, n) => [
      ...namesOf(stop).map((name) => ({ name, far: Math.abs(n - middle) })),
      ...(n < STOPS.length - 1 ? [{ name: String(n), far: Math.abs(n + 0.4 - middle) }] : []),
    ]).sort((a, b) => a.far - b.far);
    for (const { name } of order) {
      if (coming >= 2) return;
      if (!files.has(`/film/${set}/${name}.film`)) filmFile(name, "low");
    }
  };
  addEventListener("noctule:first", (event) => {
    ahead += (event as CustomEvent<number>).detail;
    if (ahead === 0) fetchNext();
  });
  const tidy = (names: Set<string>): void => {
    for (const [path, picture] of stills) {
      if (names.has(path)) continue;
      picture?.close();
      stills.delete(path);
    }
  };

  // Two decoders at most: the loop on the screen, and the camera's way that is near.
  let loop: Film | null = null;
  let way: Film | null = null;
  const open = (old: Film | null, name: string, isLoop: boolean): Film | null => {
    const key = `${set}/${name}`;
    if (old?.key === key && !old.broken && !old.reel.failed) return old;
    const broke = old?.broken === true;
    old?.end();
    if (broke) config = config?.hardwareAcceleration === "prefer-software" ? { ...PLAIN, hardwareAcceleration: "no-preference" } : null;
    const reel = filmFile(name);
    return reel === null || reel.failed || config === null ? null : new Film(key, reel, isLoop, config, () => wake());
  };

  // One canvas. When the film changes, the last picture fades into the new one.
  let shown = "";
  let source = "";
  let fadeFrom = -1000;
  let latest: CanvasImageSource | null = null;
  const FADE = 260;
  const paint = (from: string, key: string, picture: CanvasImageSource, time: number): void => {
    if (from !== source) {
      if (source !== "" && !calmly.matches) {
        beforePen.drawImage(canvas, 0, 0);
        fadeFrom = time;
      }
      source = from;
    }
    const age = (time - fadeFrom) / FADE;
    if (key === shown && age > 1.2) return;
    shown = key;
    latest = picture;
    pen.globalAlpha = 1;
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    if (age < 1) {
      pen.globalAlpha = 1 - age;
      pen.drawImage(before, 0, 0);
    }
    if (box.dataset.film === undefined) box.dataset.film = "";
  };

  let now = nightTime();
  let speed = 0;
  let last = 0;
  let asleep = true;
  let here = "";
  let scrolled = 0;
  const step = (time: number): void => {
    let goal = nightTime();
    // Nobody stops between two rooms: when the scroll rests, the camera walks on to the nearer one.
    const target = whereAt(goal);
    const resting = time - scrolled > 110;
    if (target.share > 0 && (resting || calmly.matches)) goal = (target.share > 0.5 ? STOPS[target.n + 1]?.from : STOPS[target.n]?.to) ?? goal;
    const seconds = Math.min(0.05, (time - last) / 1000);
    last = time;
    // A jump is a cut. A scroll is followed like by a hand that holds the camera: it leaves softly and arrives softly.
    if (calmly.matches || Math.abs(goal - now) > 90) {
      now = goal;
      speed = 0;
    } else {
      for (let n = 0; n < 4; n += 1) {
        speed += ((goal - now) * 150 - speed * 24.5) * (seconds / 4);
        now += speed * (seconds / 4);
      }
      if (Math.abs(goal - now) < 0.004 && Math.abs(speed) < 0.05) {
        now = goal;
        speed = 0;
      }
    }
    const { n, share } = whereAt(now);
    const stop = STOPS[n];
    const next = STOPS[n + 1];
    if (stop === undefined) return;
    const name = nameOf(stop);
    const moves = !calmly.matches && !thrifty && config !== null;
    const nearer = share > 0.5 && next !== undefined ? next : stop;
    // The way that is near: the one we are on, or the one at the closer end of this stop.
    const early = now - stop.from < stop.to - now;
    const wayAt = share > 0 ? n : early ? n - 1 : n;
    if (`${set}${name}${wayAt}${config === null}` !== here) {
      here = `${set}${name}${wayAt}${config === null}`;
      middle = n;
      const near = STOPS.slice(Math.max(0, n - 1), n + 2).flatMap(namesOf);
      tidy(new Set(near.map((one) => `/film/${set}/${one}.webp`)));
      for (const one of near) stillFile(one);
      if (moves) {
        const first = share > 0 ? String(n) : name;
        makeRoom(`/film/${set}/${first}.film`);
        filmFile(first);
        fetchNext();
      }
    }
    const covered = box.hasAttribute("data-covered");
    if (moves && !covered && wayAt >= 0 && wayAt < STOPS.length - 1) way = open(way, String(wayAt), false);
    let playing = false;
    if (share === 0) {
      loop = moves && !covered ? open(loop, name, true) : loop;
      if (!covered) {
        playing = moves;
        const picture = loop?.key === `${set}/${name}` && moves ? loop.play(time) : null;
        const still = source === name && moves ? null : stillFile(name);
        if (picture !== null) paint(name, `${name}${time}`, picture, time);
        else if (still !== null) paint(name, name, still, time);
        else if (latest !== null && source === name && time - fadeFrom < FADE && loop?.key !== `${set}/${name}`) paint(name, "", latest, time);
      }
    } else {
      const picture = moves && way?.key === `${set}/${n}` ? way.pick(share) : null;
      const still = picture === null ? stillFile(nameOf(nearer)) : null;
      if (picture !== null) paint(`way${n}`, `way${n}/${picture[0]}`, picture[1], time);
      else if (still !== null && !source.startsWith("way")) paint(nameOf(nearer), nameOf(nearer), still, time);
    }
    box.toggleAttribute("data-walking", share > 0);
    tellHead(nearer);
    const busy = playing || now !== goal || (target.share > 0 && !resting) || time - fadeFrom < FADE * 1.3;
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
  let told = "";
  const tellHead = (stop: Stop): void => {
    const head = ((set === "wide" ? wideHeads : tallHeads) as Heads)[stop.id];
    const key = `${set}${stop.id}${innerWidth}x${innerHeight}`;
    if (head === undefined || key === told) return;
    told = key;
    const [w, h] = SIZE[set];
    const zoom = Math.max(box.clientWidth / w, box.clientHeight / h);
    box.style.setProperty("--head-x", `${(box.clientWidth / 2 + ((head[0] ?? 0.5) - 0.5) * w * zoom).toFixed(1)}px`);
    box.style.setProperty("--head-y", `${(box.clientHeight / 2 + ((head[1] ?? 0.3) - 0.5) * h * zoom).toFixed(1)}px`);
  };

  addEventListener(
    "scroll",
    () => {
      scrolled = performance.now();
      wake();
    },
    { passive: true },
  );
  addEventListener("resize", wake);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) wake();
  });
  narrow.addEventListener("change", () => {
    set = narrow.matches ? "tall" : "wide";
    files.clear();
    fit();
    source = "";
    shown = "";
    wake();
  });
  calmly.addEventListener("change", wake);
  addEventListener("noctule:lamp", (event) => {
    lamp = (event as CustomEvent<boolean>).detail;
    wake();
  });
  addEventListener("noctule:power", (event) => {
    power = (event as CustomEvent<boolean>).detail;
    wake();
  });
  // The first loop waits until the page itself is there.
  void findDecoder().then((found) => {
    config = found;
    wake();
  });
  wake();
}
