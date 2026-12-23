// Every surface of the night is paper. The textures are drawn here, once, by code: no picture is loaded.
import { CanvasTexture, type Color, RepeatWrapping, SRGBColorSpace } from "three";

export type Draw = CanvasRenderingContext2D;

// The same numbers on every visit, so the street looks the same tonight and tomorrow.
export function dice(seed: number): () => number {
  let at = seed;
  return () => {
    at = (at * 16807) % 2147483647;
    return at / 2147483647;
  };
}

export function drawn(width: number, height: number, paint: (ink: Draw) => void): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ink = canvas.getContext("2d");
  if (ink !== null) paint(ink);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export const css = (color: Color, by = 1): string => `#${color.clone().multiplyScalar(by).getHexString()}`;

/** Fibres and specks over what is already there: the difference between a colour and a sheet. */
export function fibres(ink: Draw, width: number, height: number, seed = 7, strength = 1): void {
  const next = dice(seed);
  const amount = Math.round((width * height) / 190);
  for (let n = 0; n < amount; n += 1) {
    const x = next() * width;
    const y = next() * height;
    const long = 3 + next() * 13;
    const turn = next() * Math.PI;
    ink.strokeStyle = next() > 0.5 ? `rgb(255 255 255 / ${0.05 * strength})` : `rgb(4 6 22 / ${0.08 * strength})`;
    ink.lineWidth = 0.6 + next() * 0.9;
    ink.beginPath();
    ink.moveTo(x, y);
    ink.quadraticCurveTo(x + long * 0.5, y + (next() - 0.5) * 5, x + Math.cos(turn) * long, y + Math.sin(turn) * long * 0.5);
    ink.stroke();
  }
}

/** A white sheet with fibres and a few soft creases. Tinted by the material's own colour. */
export function sheet(seed: number): CanvasTexture {
  const size = 512;
  const texture = drawn(size, size, (ink) => {
    ink.fillStyle = "#f2f2f2";
    ink.fillRect(0, 0, size, size);
    const next = dice(seed);
    for (let n = 0; n < 5; n += 1) {
      const x = next() * size;
      const lean = (next() - 0.5) * 160;
      const fold = ink.createLinearGradient(x - 60, 0, x + 60, 0);
      fold.addColorStop(0, "rgb(0 0 0 / 0)");
      fold.addColorStop(0.49, "rgb(0 0 0 / 0.1)");
      fold.addColorStop(0.51, "rgb(255 255 255 / 0.35)");
      fold.addColorStop(1, "rgb(255 255 255 / 0)");
      ink.save();
      ink.transform(1, 0, lean / size, 1, 0, 0);
      ink.fillStyle = fold;
      ink.fillRect(-size, 0, size * 3, size);
      ink.restore();
    }
    fibres(ink, size, size, seed + 1, 1.5);
  });
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

/** A soft round light. White: the material gives it its colour. */
export function glow(): CanvasTexture {
  return drawn(128, 128, (ink) => {
    const round = ink.createRadialGradient(64, 64, 0, 64, 64, 64);
    round.addColorStop(0, "rgb(255 255 255 / 0.85)");
    round.addColorStop(0.25, "rgb(255 255 255 / 0.36)");
    round.addColorStop(0.6, "rgb(255 255 255 / 0.08)");
    round.addColorStop(1, "rgb(255 255 255 / 0)");
    ink.fillStyle = round;
    ink.fillRect(0, 0, 128, 128);
  });
}

/** A beam that is strong under the lamp and gone at the ground. */
export function beamFade(): CanvasTexture {
  return drawn(8, 256, (ink) => {
    const fall = ink.createLinearGradient(0, 0, 0, 256);
    fall.addColorStop(0, "#ffffff");
    fall.addColorStop(0.3, "#8d8d8d");
    fall.addColorStop(0.75, "#1d1d1d");
    fall.addColorStop(1, "#000000");
    ink.fillStyle = fall;
    ink.fillRect(0, 0, 8, 256);
  });
}

/** Four windows: bare glass, curtains, a blind, a plant on the sill. */
export function glass(kind: number): CanvasTexture {
  const w = 96;
  const h = 128;
  return drawn(w, h, (ink) => {
    const pane = ink.createLinearGradient(0, 0, 0, h);
    pane.addColorStop(0, "#ffffff");
    pane.addColorStop(0.55, "#f3ecdf");
    pane.addColorStop(1, "#d9c8ae");
    ink.fillStyle = pane;
    ink.fillRect(0, 0, w, h);
    if (kind === 1) {
      for (const [from, way] of [[0, 1], [w, -1]] as const) {
        for (let fold = 0; fold < 4; fold += 1) {
          ink.fillStyle = `rgb(120 66 40 / ${0.5 - fold * 0.09})`;
          ink.beginPath();
          ink.moveTo(from + way * fold * 7, 0);
          ink.lineTo(from + way * (fold * 7 + 9), 0);
          ink.quadraticCurveTo(from + way * (fold * 6 + 4), h * 0.6, from + way * (fold * 4 + 6), h);
          ink.lineTo(from + way * fold * 4, h);
          ink.fill();
        }
      }
    }
    if (kind === 2) {
      for (let y = 0; y < h * 0.46; y += 9) {
        ink.fillStyle = "rgb(120 78 44 / 0.42)";
        ink.fillRect(4, y, w - 8, 6);
      }
      ink.fillStyle = "rgb(60 34 20 / 0.7)";
      ink.fillRect(w * 0.7, h * 0.46, 2, 18);
    }
    if (kind === 3) {
      ink.fillStyle = "rgb(48 28 26 / 0.82)";
      ink.fillRect(w * 0.28, h - 30, 26, 24);
      for (let leaf = 0; leaf < 7; leaf += 1) {
        const lean = (leaf - 3) * 0.32;
        ink.save();
        ink.translate(w * 0.28 + 13, h - 30);
        ink.rotate(lean);
        ink.beginPath();
        ink.ellipse(0, -20, 5, 21, 0, 0, Math.PI * 2);
        ink.fill();
        ink.restore();
      }
    }
    // The wood between the panes, with its own small shadow.
    ink.fillStyle = "rgb(30 30 60 / 0.78)";
    ink.fillRect(w / 2 - 3, 0, 6, h);
    ink.fillRect(0, h * 0.4, w, 6);
    ink.strokeStyle = "rgb(30 30 60 / 0.86)";
    ink.lineWidth = 9;
    ink.strokeRect(0, 0, w, h);
  });
}

/** One row of far-away roofs, cut from one sheet. None of their windows is lit: nobody measured them. */
export function skyline(seed: number, color: Color, haze: Color): CanvasTexture {
  const w = 2048;
  const h = 512;
  return drawn(w, h, (ink) => {
    const next = dice(seed);
    const fill = ink.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, css(color, 1.15));
    fill.addColorStop(1, css(haze));
    ink.fillStyle = fill;
    let x = -20;
    while (x < w) {
      const wide = 50 + next() * 110;
      const top = h * (0.24 + next() * 0.45);
      ink.fillRect(x, top, wide, h - top);
      const roof = next();
      if (roof < 0.34) {
        ink.beginPath();
        ink.moveTo(x - 5, top + 1);
        ink.lineTo(x + wide / 2, top - 22 - next() * 26);
        ink.lineTo(x + wide + 5, top + 1);
        ink.fill();
      } else if (roof < 0.6) {
        ink.fillRect(x + wide * 0.2, top - 18, 12, 20);
        ink.fillRect(x + wide * 0.62, top - 26, 9, 28);
      } else if (roof < 0.74) {
        ink.fillRect(x + wide * 0.45, top - 52, 2.5, 54);
        ink.fillRect(x + wide * 0.45 - 9, top - 42, 20, 2);
      } else if (roof < 0.88) {
        ink.fillRect(x + wide * 0.3, top - 30, 34, 22);
        ink.fillRect(x + wide * 0.3 + 4, top - 10, 3, 12);
        ink.fillRect(x + wide * 0.3 + 27, top - 10, 3, 12);
      }
      x += wide + (next() < 0.3 ? next() * 24 : 0);
    }
    // Dark panes, and the light edge a cut sheet has.
    ink.globalCompositeOperation = "source-atop";
    ink.fillStyle = "rgb(8 11 32 / 0.2)";
    for (let n = 0; n < 900; n += 1) ink.fillRect(Math.floor((next() * w) / 13) * 13, h * 0.3 + Math.floor((next() * h * 0.7) / 17) * 17, 6, 9);
    fibres(ink, w, h, seed, 0.9);
    ink.globalCompositeOperation = "source-over";
  });
}

export function cloud(seed: number): CanvasTexture {
  const w = 1024;
  const h = 256;
  return drawn(w, h, (ink) => {
    const next = dice(seed);
    // Three sheets, one over the other, each with a shadow on the one behind.
    for (let layer = 0; layer < 3; layer += 1) {
      ink.shadowColor = "rgb(5 8 28 / 0.5)";
      ink.shadowBlur = 14;
      ink.shadowOffsetY = -3;
      ink.fillStyle = `rgb(255 255 255 / ${0.5 + layer * 0.22})`;
      const base = h * (0.62 + layer * 0.13);
      ink.beginPath();
      ink.moveTo(80 + layer * 60, base);
      let x = 80 + layer * 60;
      const end = w - 90 - layer * 70;
      while (x < end) {
        const r = 34 + next() * 46 * Math.sin(((x - 60) / (w - 120)) * Math.PI);
        ink.arc(x + r * 0.8, base - r * 0.22, r, Math.PI, 0);
        x += r * 1.5;
      }
      ink.lineTo(x, base + 8);
      ink.lineTo(80 + layer * 60, base + 8);
      ink.fill();
    }
    ink.shadowColor = "transparent";
    ink.globalCompositeOperation = "source-atop";
    fibres(ink, w, h, seed, 1.3);
    ink.globalCompositeOperation = "source-over";
  });
}

export function moonFace(): CanvasTexture {
  const size = 512;
  return drawn(size, size, (ink) => {
    ink.beginPath();
    ink.arc(256, 256, 250, 0, Math.PI * 2);
    ink.clip();
    const face = ink.createRadialGradient(190, 180, 20, 256, 256, 270);
    face.addColorStop(0, "#ffffff");
    face.addColorStop(0.7, "#d9ddf6");
    face.addColorStop(1, "#a9b1dd");
    ink.fillStyle = face;
    ink.fillRect(0, 0, size, size);
    const next = dice(41);
    for (let n = 0; n < 16; n += 1) {
      const r = 10 + next() * 38;
      const x = 60 + next() * 390;
      const y = 60 + next() * 390;
      ink.fillStyle = "rgb(120 130 185 / 0.32)";
      ink.beginPath();
      ink.arc(x, y, r, 0, Math.PI * 2);
      ink.fill();
      ink.strokeStyle = "rgb(255 255 255 / 0.55)";
      ink.lineWidth = 3;
      ink.beginPath();
      ink.arc(x + 1, y + 2, r, 0.2, Math.PI * 0.95);
      ink.stroke();
    }
    fibres(ink, size, size, 5, 1.7);
  });
}

/** Wet stones: dark, with long soft streaks towards the reader. Partly see-through, for the lights under it. */
export function wetStreet(color: Color): CanvasTexture {
  const w = 1024;
  const h = 512;
  const texture = drawn(w, h, (ink) => {
    ink.fillStyle = css(color);
    ink.globalAlpha = 0.8;
    ink.fillRect(0, 0, w, h);
    const next = dice(23);
    for (let row = 0; row < 32; row += 1) {
      for (let stone = -1; stone < 34; stone += 1) {
        const x = stone * 31 + (row % 2) * 15;
        ink.globalAlpha = 0.16 + next() * 0.3;
        ink.fillStyle = next() > 0.52 ? css(color, 1.5) : css(color, 0.55);
        ink.fillRect(x + 1, row * 16 + 1, 28, 13);
      }
    }
    ink.globalCompositeOperation = "destination-out";
    for (let puddle = 0; puddle < 15; puddle += 1) {
      const x = next() * w;
      const y = next() * h;
      const wide = 50 + next() * 130;
      const soft = ink.createRadialGradient(0, 0, 0, 0, 0, 1);
      soft.addColorStop(0, "rgb(0 0 0 / 0.75)");
      soft.addColorStop(0.7, "rgb(0 0 0 / 0.4)");
      soft.addColorStop(1, "rgb(0 0 0 / 0)");
      ink.save();
      ink.globalAlpha = 1;
      ink.translate(x, y);
      ink.scale(wide, 14 + next() * 22);
      ink.fillStyle = soft;
      ink.fillRect(-1, -1, 2, 2);
      ink.restore();
    }
    ink.globalAlpha = 1;
    ink.globalCompositeOperation = "source-over";
  });
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

/** A papered wall: a pattern of its own per room, darker in the corners and under the ceiling. */
export function wallpaper(kind: number): CanvasTexture {
  const w = 384;
  const h = 480;
  return drawn(w, h, (ink) => {
    ink.fillStyle = "#f4f4f4";
    ink.fillRect(0, 0, w, h);
    ink.fillStyle = "rgb(10 12 50 / 0.12)";
    ink.strokeStyle = "rgb(10 12 50 / 0.15)";
    ink.lineWidth = 2;
    for (let y = 0; y < 17; y += 1) {
      for (let x = 0; x < 13; x += 1) {
        const a = x * 32 + (y % 2) * 16;
        const b = y * 30;
        ink.beginPath();
        if (kind % 4 === 0) {
          if (y === 0) ink.fillRect(x * 32, 0, 13, h);
        } else if (kind % 4 === 1) ink.arc(a, b, 9, Math.PI, 0);
        else if (kind % 4 === 2) {
          ink.moveTo(a, b - 9);
          ink.lineTo(a + 7, b);
          ink.lineTo(a, b + 9);
          ink.lineTo(a - 7, b);
          ink.fill();
        } else {
          ink.moveTo(a - 8, b);
          ink.quadraticCurveTo(a - 4, b - 9, a, b);
          ink.quadraticCurveTo(a + 4, b - 9, a + 8, b);
        }
        ink.stroke();
      }
    }
    // Wood up to the hip, and a rail on top of it.
    ink.fillStyle = "rgb(8 10 40 / 0.26)";
    ink.fillRect(0, h * 0.7, w, h * 0.3);
    for (let x = 0; x < 8; x += 1) {
      ink.strokeStyle = "rgb(6 8 34 / 0.35)";
      ink.strokeRect(x * 48 + 7, h * 0.74, 34, h * 0.2);
    }
    ink.fillStyle = "rgb(255 255 255 / 0.4)";
    ink.fillRect(0, h * 0.695, w, 4);
    const shade = (x0: number, y0: number, x1: number, y1: number): void => {
      const corner = ink.createLinearGradient(x0, y0, x1, y1);
      corner.addColorStop(0, "rgb(4 6 24 / 0.62)");
      corner.addColorStop(1, "rgb(4 6 24 / 0)");
      ink.fillStyle = corner;
      ink.fillRect(0, 0, w, h);
    };
    shade(0, 0, 95, 0);
    shade(w, 0, w - 95, 0);
    shade(0, 0, 0, 150);
    shade(0, h, 0, h - 60);
    fibres(ink, w, h, 60 + kind, 1.2);
  });
}

export function boards(): CanvasTexture {
  const texture = drawn(512, 256, (ink) => {
    const next = dice(83);
    for (let x = 0; x < 16; x += 1) {
      const tone = 180 + Math.round(next() * 60);
      ink.fillStyle = `rgb(${tone} ${tone} ${tone})`;
      ink.fillRect(x * 32, 0, 32, 256);
      ink.fillStyle = "rgb(4 6 24 / 0.55)";
      ink.fillRect(x * 32, 0, 1.6, 256);
      ink.fillRect(x * 32, next() * 256, 32, 1.6);
    }
    const back = ink.createLinearGradient(0, 0, 0, 256);
    back.addColorStop(0, "rgb(4 6 24 / 0.6)");
    back.addColorStop(0.6, "rgb(4 6 24 / 0)");
    ink.fillStyle = back;
    ink.fillRect(0, 0, 512, 256);
    fibres(ink, 512, 256, 9, 1.2);
  });
  texture.wrapS = RepeatWrapping;
  texture.repeat.set(4, 1);
  return texture;
}
