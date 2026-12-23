// Point 6: the dark picture of a screen. The page picture is dimmed to about
// 18 % of its brightness; every lit part comes back to full brightness with a
// soft edge; every dark part is outlined with a thin line in the design
// system's dark colour, --copper-dark from docs/03-design/DESIGN-SYSTEM.md, at
// full strength, so the outline reads against the dimmed page. Plain pngjs, no
// canvas.

import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import type { Box } from "../senses/eye.ts";
import { darkOf, type ScreenMap } from "./map.ts";

const DARK = { r: 0xa3, g: 0x52, b: 0x1b };
const DIM = 0.18;
// The soft edge of a lit part and the thin line around a dark part, in px.
const EDGE = 8;
const LINE = 2;

// Lights one lit part on the dimmed picture: full brightness inside the box,
// falling back to the dimmed picture over the soft edge around it.
function litBox(out: Buffer, full: Buffer, width: number, height: number, box: Box): void {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(width, Math.ceil(box.x + box.width));
  const y1 = Math.min(height, Math.ceil(box.y + box.height));
  for (let y = y0 - EDGE; y < y1 + EDGE; y += 1) {
    for (let x = x0 - EDGE; x < x1 + EDGE; x += 1) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const dx = x < x0 ? x0 - x : x >= x1 ? x - x1 + 1 : 0;
      const dy = y < y0 ? y0 - y : y >= y1 ? y - y1 + 1 : 0;
      const cover = Math.max(dx, dy) >= EDGE ? 0 : 1 - Math.max(dx, dy) / EDGE;
      if (cover <= 0) continue;
      const at = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const bright = full[at + c] as number;
        const dim = out[at + c] as number;
        out[at + c] = Math.round(dim + (bright - dim) * cover);
      }
    }
  }
}

function outlinePixel(out: Buffer, x: number, y: number, width: number, height: number): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const at = (y * width + x) * 4;
  out[at] = DARK.r;
  out[at + 1] = DARK.g;
  out[at + 2] = DARK.b;
  out[at + 3] = 255;
}

// Draws the thin line around one dark part, inward so it stays on the page.
function outline(out: Buffer, width: number, height: number, box: Box): void {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(width - 1, Math.ceil(box.x + box.width) - 1);
  const y1 = Math.min(height - 1, Math.ceil(box.y + box.height) - 1);
  for (let n = 0; n < LINE; n += 1) {
    for (let x = x0 + n; x <= x1 - n; x += 1) {
      outlinePixel(out, x, y0 + n, width, height);
      outlinePixel(out, x, y1 - n, width, height);
    }
    for (let y = y0 + n; y <= y1 - n; y += 1) {
      outlinePixel(out, x0 + n, y, width, height);
      outlinePixel(out, x1 - n, y, width, height);
    }
  }
}

// drawMap(page picture, map, file): reads the picture of the page, writes the
// dark picture of the map to file.
export function drawMap(picture: string, map: ScreenMap, file: string): void {
  const png = PNG.sync.read(readFileSync(picture));
  const { width, height, data } = png;
  // The undimmed picture is kept for the lit parts; the png's own buffer is
  // dimmed in place and written back.
  const full = Buffer.from(data);
  const out = png.data;
  for (let i = 0; i < out.length; i += 4) {
    out[i] = Math.round((full[i] as number) * DIM);
    out[i + 1] = Math.round((full[i + 1] as number) * DIM);
    out[i + 2] = Math.round((full[i + 2] as number) * DIM);
  }
  for (const part of map.parts) {
    if (part.lit) litBox(out, full, width, height, part.box);
  }
  for (const part of map.parts) {
    if (darkOf(part) === 1) outline(out, width, height, part.box);
  }
  writeFileSync(file, PNG.sync.write(png));
}
