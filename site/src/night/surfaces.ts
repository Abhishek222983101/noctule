// Every surface of the set, drawn once by code: a height field gives the colour, the relief and the wet places.
import {
  CanvasTexture, type Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, RepeatWrapping, SRGBColorSpace, type Texture, UnsignedByteType,
} from "three";

// The same numbers on every visit, so the street looks the same tonight and tomorrow.
export function dice(seed: number): () => number {
  let at = seed;
  return () => {
    at = (at * 16807) % 2147483647;
    return at / 2147483647;
  };
}

export const css = (color: Color, by = 1): string => `#${color.clone().multiplyScalar(by).getHexString()}`;

export type Draw = CanvasRenderingContext2D;

export function drawn(width: number, height: number, paint: (ink: Draw) => void): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ink = canvas.getContext("2d", { willReadFrequently: true });
  if (ink !== null) paint(ink);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export const tiled = <T extends Texture>(texture: T): T => {
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
};

/** Soft noise that closes on itself at the edges, 0 to 1. */
export function noise(size: number, cells: number, seed: number, octaves = 4): Float32Array {
  const out = new Float32Array(size * size);
  let strong = 0.5;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    const n = cells * 2 ** octave;
    const next = dice(seed + octave * 101);
    const grid = Float32Array.from({ length: n * n }, () => next());
    for (let y = 0; y < size; y += 1) {
      const gy = (y / size) * n;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      const top = (y0 % n) * n;
      const low = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x += 1) {
        const gx = (x / size) * n;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const x1 = (x0 + 1) % n;
        const a = (grid[top + x0] ?? 0) * (1 - sx) + (grid[top + x1] ?? 0) * sx;
        const b = (grid[low + x0] ?? 0) * (1 - sx) + (grid[low + x1] ?? 0) * sx;
        const at = y * size + x;
        out[at] = (out[at] ?? 0) + (a * (1 - sy) + b * sy) * strong;
      }
    }
    total += strong;
    strong *= 0.5;
  }
  for (let at = 0; at < out.length; at += 1) out[at] = (out[at] ?? 0) / total;
  return out;
}

/** Relief from a height field. */
export function relief(height: Float32Array, size: number, strong: number): CanvasTexture {
  const texture = drawn(size, size, (ink) => {
    const image = ink.createImageData(size, size);
    const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)] ?? 0;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (at(x - 1, y) - at(x + 1, y)) * strong;
        const dy = (at(x, y + 1) - at(x, y - 1)) * strong;
        const long = Math.hypot(dx, dy, 1);
        const p = (y * size + x) * 4;
        image.data[p] = (dx / long) * 127 + 128;
        image.data[p + 1] = (dy / long) * 127 + 128;
        image.data[p + 2] = (1 / long) * 127 + 128;
        image.data[p + 3] = 255;
      }
    }
    ink.putImageData(image, 0, 0);
  });
  texture.colorSpace = NoColorSpace;
  return tiled(texture);
}

/** A grey picture of a field, for roughness and masks. */
export function field(values: Float32Array, size: number): DataTexture {
  const texture = new DataTexture(Uint8Array.from(values, (one) => Math.max(0, Math.min(255, one * 255))), size, size, RedFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return tiled(texture);
}

export type Surface = { map: Texture; normalMap: Texture };

function surface(size: number, height: Float32Array, strong: number, tone: (at: number, x: number, y: number) => number): Surface {
  const map = drawn(size, size, (ink) => {
    const image = ink.createImageData(size, size);
    for (let at = 0; at < size * size; at += 1) {
      const grey = Math.max(0, Math.min(1, tone(at, at % size, Math.floor(at / size)))) * 255;
      image.data.set([grey, grey, grey, 255], at * 4);
    }
    ink.putImageData(image, 0, 0);
  });
  return { map: tiled(map), normalMap: relief(height, size, strong) };
}

/** Hand-laid brick: every stone its own tone and its own tilt, the joints lie deeper. One tile is 16 courses. */
export function brick(): Surface {
  const size = 512;
  const height = new Float32Array(size * size);
  const tones = new Float32Array(size * size);
  const rough = noise(size, 16, 5, 4);
  const stain = noise(size, 3, 9, 3);
  const next = dice(17);
  const courses = 16;
  const across = 6;
  const tint = Array.from({ length: courses * across }, () => next());
  const h = size / courses;
  const w = size / across;
  for (let y = 0; y < size; y += 1) {
    const line = Math.floor(y / h);
    for (let x = 0; x < size; x += 1) {
      const slid = (x + (line % 2) * w * 0.5) % size;
      const n = Math.floor(slid / w);
      const at = y * size + x;
      const wobble = ((rough[at] ?? 0) - 0.5) * 3;
      const fromEdge = Math.min((slid % w) + wobble, w - (slid % w) + wobble, (y % h) + wobble, h - (y % h) + wobble);
      const face = Math.min(1, Math.max(0, (fromEdge - 1.4) / 2.6));
      const own = tint[line * across + n] ?? 0.5;
      height[at] = face * (0.75 + own * 0.25) + (rough[at] ?? 0) * 0.35;
      const burnt = own > 0.9 ? 0.5 : 1;
      tones[at] = (face * (0.56 + own * 0.3) * burnt + (1 - face) * 0.42) * (0.78 + (rough[at] ?? 0) * 0.42) * (0.8 + (stain[at] ?? 0) * 0.4);
    }
  }
  return surface(size, height, 2.4, (at) => tones[at] ?? 0);
}

export function plaster(seed = 3): Surface {
  const size = 256;
  const height = noise(size, 5, seed, 5);
  return surface(size, height, 5, (at) => 0.82 + ((height[at] ?? 0) - 0.5) * 0.35);
}

export function wood(seed = 21, planks = 4): Surface {
  const size = 512;
  const base = noise(size, 4, seed, 4);
  const next = dice(seed);
  const own = Array.from({ length: planks }, () => next());
  const height = new Float32Array(size * size);
  const tones = new Float32Array(size * size);
  const wide = size / planks;
  for (let y = 0; y < size; y += 1) {
    const plank = Math.floor(y / wide);
    const mine = own[plank] ?? 0;
    const gap = Math.min(y % wide, wide - (y % wide));
    for (let x = 0; x < size; x += 1) {
      const at = y * size + x;
      const wave = base[((plank * 71 + Math.floor(y * 0.5)) % size) * size + ((x + Math.floor(mine * 200)) % size)] ?? 0;
      const grain = 0.5 + 0.5 * Math.sin((y + wave * 90) * 0.55 + mine * 40);
      const fine = base[((y * 9) % size) * size + x] ?? 0;
      const seam = Math.min(1, gap / 2.4);
      height[at] = seam * (0.8 + grain * 0.1 + fine * 0.2);
      tones[at] = seam * (0.58 + mine * 0.18 + grain * 0.1 + (fine - 0.5) * 0.35) + 0.06;
    }
  }
  return surface(size, height, 1.6, (at) => tones[at] ?? 0);
}

/** Round stones in a street, and where the rain stands between them. */
export function cobbles(): Surface & { wet: Texture } {
  const size = 512;
  const cells = 12;
  const next = dice(41);
  const dots = Array.from({ length: cells * cells }, () => [next() * 0.5 + 0.25, next() * 0.4 + 0.3, next()] as const);
  const rough = noise(size, 12, 77, 4);
  const low = noise(size, 2, 13, 3);
  const height = new Float32Array(size * size);
  const tones = new Float32Array(size * size);
  const wet = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const gx = (x / size) * cells;
      const gy = (y / size) * cells;
      let near = 9;
      let second = 9;
      let own = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const cx = Math.floor(gx) + dx;
          const cy = Math.floor(gy) + dy;
          const dot = dots[((cy + cells) % cells) * cells + ((cx + cells) % cells)] ?? [0.5, 0.5, 0.5];
          const far = Math.hypot(cx + dot[0] + (cy % 2) * 0.0 - gx, (cy + dot[1] - gy) * 1.15);
          if (far < near) {
            second = near;
            near = far;
            own = dot[2];
          } else if (far < second) second = far;
        }
      }
      const at = y * size + x;
      const dome = Math.min(1, Math.max(0, (second - near) * 2.3));
      const round = Math.sqrt(dome) * 0.8 + (rough[at] ?? 0) * 0.16;
      height[at] = round;
      tones[at] = 0.2 + round * (0.42 + own * 0.3);
      wet[at] = Math.min(1, Math.max(0, ((low[at] ?? 0) - 0.42) * 5)) * 0.65 + (1 - round) * 0.5;
    }
  }
  return { ...surface(size, height, 2.6, (at) => tones[at] ?? 0), wet: field(wet, size) };
}

/** Knitted or woven cloth. */
export function cloth(kind: "knit" | "tweed" | "plain" | "stripes"): Surface {
  const size = 256;
  const soft = noise(size, 24, 8, 3);
  const height = new Float32Array(size * size);
  const tones = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const at = y * size + x;
      const own = soft[at] ?? 0;
      if (kind === "knit") {
        const u = ((x / size) * 16) % 1;
        const v = ((y / size) * 20 + Math.abs(u - 0.5) * 1.3) % 1;
        const loop = Math.sin(v * Math.PI) * Math.sqrt(Math.max(0, Math.sin((u * 2 % 1) * Math.PI)));
        height[at] = loop + own * 0.2;
        tones[at] = 0.45 + loop * 0.45 + (own - 0.5) * 0.2;
      } else {
        const weave = 0.5 + 0.25 * Math.sin(((x + y) / size) * Math.PI * 64) + 0.25 * Math.sin(((x - y) / size) * Math.PI * 64);
        height[at] = weave * 0.5 + own * 0.5;
        const line = kind === "stripes" ? (Math.floor((x / size) * 14) % 2 === 0 ? 1 : 0.1) : 1;
        tones[at] = (0.72 + (weave - 0.5) * 0.2 + (own - 0.5) * (kind === "tweed" ? 0.8 : 0.25)) * line;
      }
    }
  }
  return surface(size, height, kind === "knit" ? 2.2 : 1.2, (at) => tones[at] ?? 0);
}

export type Pattern = "diamond" | "waves" | "stripe" | "tile" | "plain" | "stone" | "damask";

/** The wall of a room, with the light its own lamp throws on it already in the picture. */
export function roomWall(kind: Pattern, base: Color, print: Color, warm: Color, lampAt: { x: number; y: number }, wide: number, high: number): Texture {
  const w = 768;
  const h = Math.round((w * high) / wide);
  const texture = drawn(w, h, (ink) => {
    ink.fillStyle = css(base);
    ink.fillRect(0, 0, w, h);
    ink.strokeStyle = css(print);
    ink.fillStyle = css(print);
    const next = dice(kind.length * 31 + 7);
    if (kind === "diamond") {
      for (let y = 0; y < h; y += 44) for (let x = (Math.floor(y / 44) % 2) * 24; x < w; x += 48) {
        ink.beginPath();
        ink.moveTo(x, y - 15); ink.lineTo(x + 10, y); ink.lineTo(x, y + 15); ink.lineTo(x - 10, y);
        ink.fill();
        ink.fillRect(x + 22, y + 20, 4, 4);
      }
    } else if (kind === "waves") {
      ink.lineWidth = 3;
      for (let y = 10; y < h; y += 26) for (let x = (Math.floor(y / 26) % 2) * 26 - 26; x < w; x += 52) for (const r of [24, 16, 8]) {
        ink.beginPath();
        ink.arc(x + 26, y + 26, r, Math.PI, 0);
        ink.stroke();
      }
    } else if (kind === "stripe") {
      for (let x = 0; x < w; x += 56) { ink.fillRect(x, 0, 22, h); ink.fillRect(x + 36, 0, 3, h); }
    } else if (kind === "tile") {
      for (let y = 0; y < h; y += 34) for (let x = 0; x < w; x += 68) {
        const tone = 0.9 + next() * 0.25;
        ink.fillStyle = css(base, tone * 1.15);
        ink.fillRect(x + (Math.floor(y / 34) % 2) * 34 - 34 + 2, y + 2, 64, 30);
        ink.fillStyle = "rgb(255 255 255 / 0.10)";
        ink.fillRect(x + (Math.floor(y / 34) % 2) * 34 - 32, y + 4, 60, 3);
      }
    } else if (kind === "stone") {
      for (let y = 0; y < h; y += 74) for (let x = -80; x < w; x += 130) {
        ink.fillStyle = css(base, 0.8 + next() * 0.5);
        ink.fillRect(x + (Math.floor(y / 74) % 2) * 62 + 3, y + 3, 124, 68);
      }
    } else if (kind === "damask") {
      for (let y = 0; y < h; y += 88) for (let x = (Math.floor(y / 88) % 2) * 40; x < w; x += 80) {
        for (let leaf = 0; leaf < 6; leaf += 1) {
          ink.save();
          ink.translate(x, y + 40);
          ink.rotate((leaf / 6) * Math.PI * 2);
          ink.beginPath();
          ink.ellipse(0, -17, 5.5, 15, 0, 0, Math.PI * 2);
          ink.fill();
          ink.restore();
        }
        ink.fillRect(x - 1, y + 60, 2, 34);
      }
    }
    // Wainscot: boards on the lower third, with a rail.
    if (kind !== "stone" && kind !== "tile") {
      const rail = h * 0.66;
      ink.fillStyle = css(base, 0.62);
      ink.fillRect(0, rail, w, h - rail);
      for (let x = 0; x < w; x += 64) {
        ink.fillStyle = "rgb(0 0 0 / 0.35)";
        ink.fillRect(x, rail, 3, h);
        ink.fillStyle = "rgb(255 255 255 / 0.05)";
        ink.fillRect(x + 3, rail, 2, h);
      }
      ink.fillStyle = css(base, 1.2);
      ink.fillRect(0, rail - 8, w, 12);
      ink.fillStyle = "rgb(0 0 0 / 0.45)";
      ink.fillRect(0, rail + 4, w, 6);
    }
    // Age.
    const image = ink.getImageData(0, 0, w, h);
    const old = noise(256, 4, 60 + kind.length, 5);
    for (let at = 0; at < w * h; at += 1) {
      const by = 0.74 + (old[(Math.floor(at / w) % 256) * 256 + (at % w) % 256] ?? 0) * 0.5;
      for (let c = 0; c < 3; c += 1) image.data[at * 4 + c] = (image.data[at * 4 + c] ?? 0) * by;
    }
    ink.putImageData(image, 0, 0);
    // The corners are dark; around the lamp it is warm.
    ink.globalCompositeOperation = "multiply";
    const cx = lampAt.x * w;
    const cy = (1 - lampAt.y) * h;
    const dark = ink.createRadialGradient(cx, cy, h * 0.1, cx, cy, h * 1.15);
    dark.addColorStop(0, "rgb(255 250 240)");
    dark.addColorStop(0.5, "rgb(170 158 146)");
    dark.addColorStop(1, "rgb(52 52 56)");
    ink.fillStyle = dark;
    ink.fillRect(0, 0, w, h);
    ink.globalCompositeOperation = "soft-light";
    const light = ink.createRadialGradient(cx, cy, 0, cx, cy, h * 0.75);
    light.addColorStop(0, css(warm));
    light.addColorStop(1, "rgb(0 0 0 / 0)");
    ink.fillStyle = light;
    ink.fillRect(0, 0, w, h);
    ink.globalCompositeOperation = "source-over";
  });
  return texture;
}

/** Light that is gone at the rim. */
export function glow(hard = 0.35): CanvasTexture {
  return drawn(128, 128, (ink) => {
    const soft = ink.createRadialGradient(64, 64, 0, 64, 64, 64);
    soft.addColorStop(0, "rgb(255 255 255)");
    soft.addColorStop(0.25, `rgb(255 255 255 / ${hard})`);
    soft.addColorStop(0.6, "rgb(255 255 255 / 0.07)");
    soft.addColorStop(1, "rgb(255 255 255 / 0)");
    ink.fillStyle = soft;
    ink.fillRect(0, 0, 128, 128);
  });
}

/** The light under a lamp, seen from the side: strong at the top, gone at the floor, and no edge anywhere. */
export function softBeam(top = 0.1, foot = 0.46): CanvasTexture {
  const w = 128;
  const h = 160;
  return drawn(w, h, (ink) => {
    const image = ink.createImageData(w, h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const v = y / h;
      const half = top + (foot - top) * v;
      const far = Math.abs(x / w - 0.5) / half;
      const side = Math.max(0, 1 - far) ** 1.35;
      const light = side * (1 - v) ** 1.5 * Math.min(1, v * 14) * (1 / (1 + v * 2.2));
      image.data.set([light * 255, light * 255, light * 255, 255], (y * w + x) * 4);
    }
    ink.putImageData(image, 0, 0);
  });
}

/** What is behind a window. Grey: the lamp of the moment gives the colour. */
export function glass(kind: number): CanvasTexture {
  return drawn(96, 136, (ink) => {
    const back = ink.createLinearGradient(0, 0, 0, 136);
    back.addColorStop(0, "#fff");
    back.addColorStop(0.55, "#ececec");
    back.addColorStop(1, "#b4b4b4");
    ink.fillStyle = back;
    ink.fillRect(0, 0, 96, 136);
    if (kind === 1) {
      // A blind, half down.
      ink.fillStyle = "rgb(90 70 50 / 0.42)";
      ink.fillRect(0, 0, 96, 54);
      ink.fillStyle = "rgb(0 0 0 / 0.16)";
      for (let y = 5; y < 54; y += 8) ink.fillRect(0, y, 96, 2);
      ink.fillRect(46, 54, 2, 12);
    } else if (kind === 2) {
      // Curtains.
      ink.fillStyle = "rgb(80 40 24 / 0.5)";
      for (const way of [0, 1]) {
        ink.beginPath();
        ink.moveTo(way * 96, 0);
        ink.quadraticCurveTo(way === 0 ? 40 : 56, 60, way === 0 ? 16 : 80, 136);
        ink.lineTo(way * 96, 136);
        ink.fill();
      }
    } else if (kind === 3) {
      // A plant on the sill.
      ink.fillStyle = "rgb(20 26 20 / 0.72)";
      ink.fillRect(38, 112, 20, 24);
      for (let n = 0; n < 7; n += 1) {
        ink.beginPath();
        ink.ellipse(48 + (n - 3) * 7, 98 - Math.abs(3 - n) * -4 - 8, 4, 18, (n - 3) * 0.32, 0, Math.PI * 2);
        ink.fill();
      }
    }
    // The bars of the frame and its shadow.
    ink.fillStyle = "rgb(16 14 12 / 0.92)";
    ink.fillRect(45, 0, 6, 136);
    ink.fillRect(0, 60, 96, 6);
    ink.lineWidth = 9;
    ink.strokeStyle = "rgb(16 14 12 / 0.92)";
    ink.strokeRect(0, 0, 96, 136);
  });
}

/** Roofs a long way off, in the haze. */
export function skyline(seed: number): CanvasTexture {
  return drawn(2048, 420, (ink) => {
    const next = dice(seed);
    ink.fillStyle = "#fff";
    let x = -20;
    while (x < 2060) {
      const w = 60 + next() * 130;
      const top = 420 - (120 + next() * 230);
      ink.fillRect(x, top, w, 430);
      const kind = next();
      if (kind < 0.25) {
        ink.beginPath();
        ink.moveTo(x - 4, top + 1); ink.lineTo(x + w / 2, top - w * 0.3); ink.lineTo(x + w + 4, top + 1);
        ink.fill();
      } else if (kind < 0.5) {
        ink.fillRect(x + w * 0.2, top - 26, 26, 30);
        ink.beginPath();
        ink.moveTo(x + w * 0.2 - 3, top - 26); ink.lineTo(x + w * 0.2 + 13, top - 40); ink.lineTo(x + w * 0.2 + 29, top - 26);
        ink.fill();
      } else if (kind < 0.8) {
        ink.fillRect(x + w * 0.65, top - 34, 12, 40);
        ink.fillRect(x + w * 0.3, top - 14, 22, 20);
      } else ink.fillRect(x + w * 0.5, top - 60, 2, 62);
      // Dark windows, just readable.
      ink.globalCompositeOperation = "destination-out";
      for (let wy = top + 22; wy < 410; wy += 24) for (let wx = x + 10; wx < x + w - 14; wx += 19) {
        ink.fillStyle = `rgb(0 0 0 / ${0.1 + next() * 0.16})`;
        ink.fillRect(wx, wy, 9, 13);
      }
      ink.globalCompositeOperation = "source-over";
      ink.fillStyle = "#fff";
      x += w + (next() > 0.7 ? next() * 18 : 0);
    }
  });
}

/** A bank of cloud: noise, thin at the rim. */
export function cloudBank(seed: number): CanvasTexture {
  const size = 256;
  const puff = noise(size, 3, seed, 6);
  return drawn(size, size, (ink) => {
    const image = ink.createImageData(size, size);
    for (let at = 0; at < size * size; at += 1) {
      const x = (at % size) / size - 0.5;
      const y = Math.floor(at / size) / size - 0.5;
      const rim = Math.max(0, 1 - Math.hypot(x * 2, y * 2.4));
      const thick = Math.max(0, (puff[at] ?? 0) - 0.4) * 2.6 * rim * 1.6;
      image.data.set([255, 255, 255, Math.min(1, thick) * 255], at * 4);
    }
    ink.putImageData(image, 0, 0);
  });
}

export function moonFace(): CanvasTexture {
  const size = 256;
  const seas = noise(size, 3, 71, 5);
  return drawn(size, size, (ink) => {
    const image = ink.createImageData(size, size);
    for (let at = 0; at < size * size; at += 1) {
      const x = ((at % size) / size - 0.5) * 2;
      const y = (Math.floor(at / size) / size - 0.5) * 2;
      const far = Math.hypot(x, y);
      const sea = Math.max(0, (seas[at] ?? 0) - 0.5) * 2.2;
      const light = Math.max(0, 1 - far ** 6 * 0.3) * (0.96 - sea * 0.42);
      image.data.set([light * 255, light * 252, light * 240, 255], at * 4);
    }
    ink.putImageData(image, 0, 0);
  });
}
