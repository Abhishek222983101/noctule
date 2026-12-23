// @ts-nocheck
// DotClock, by dharunkumar290: https://21st.dev/@dharunkumar290/components/dot-clock
// Borrowed from 21st.dev and fitted to this page. The credits are in docs/03-design/COMPONENTS.md.
"use client";

// Dot Matrix Clock by Dot: https://bydot.co/component/dot-clock

import { useEffect, useRef, type CSSProperties } from "react";

export interface DotClockProps {
  /** Shown above the time; empty uses the city from the time zone (e.g. "Asia/Tokyo" → TOKYO) */
  place?: string;
  /** IANA time zone, e.g. "Europe/London"; empty uses the visitor's own. Default Tokyo */
  timeZone?: string;
  /** 12-hour time with AM/PM instead of 24-hour */
  hour12?: boolean;
  /** Seconds after the minutes */
  showSeconds?: boolean;
  /** The colon blinks every second */
  blink?: boolean;
  /** Lit dots */
  dotColor?: string;
  /** A panel of dim, unlit dots behind the text, like an LED board */
  showUnlit?: boolean;
  /** Unlit dots; empty mixes the dot colour softly into the background */
  unlitColor?: string;
  background?: string;
  borderColor?: string;
  /** Corner radius of the widget, in px */
  radius?: number;
  dotShape?: "round" | "square";
  /** A soft glow around lit dots */
  glow?: boolean;
  className?: string;
  style?: CSSProperties;
}

// ─── A 5×7 dot font ───────────────────────────────────────────────────────────

const GLYPHS: Record<string, string[]> = {
  A: [" ### ", "#   #", "#   #", "#####", "#   #", "#   #", "#   #"],
  B: ["#### ", "#   #", "#   #", "#### ", "#   #", "#   #", "#### "],
  C: [" ### ", "#   #", "#    ", "#    ", "#    ", "#   #", " ### "],
  D: ["#### ", "#   #", "#   #", "#   #", "#   #", "#   #", "#### "],
  E: ["#####", "#    ", "#    ", "#### ", "#    ", "#    ", "#####"],
  F: ["#####", "#    ", "#    ", "#### ", "#    ", "#    ", "#    "],
  G: [" ### ", "#   #", "#    ", "# ###", "#   #", "#   #", " ####"],
  H: ["#   #", "#   #", "#   #", "#####", "#   #", "#   #", "#   #"],
  I: [" ### ", "  #  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  J: ["  ###", "   # ", "   # ", "   # ", "   # ", "#  # ", " ##  "],
  K: ["#   #", "#  # ", "# #  ", "##   ", "# #  ", "#  # ", "#   #"],
  L: ["#    ", "#    ", "#    ", "#    ", "#    ", "#    ", "#####"],
  M: ["#   #", "## ##", "# # #", "# # #", "#   #", "#   #", "#   #"],
  N: ["#   #", "#   #", "##  #", "# # #", "#  ##", "#   #", "#   #"],
  O: [" ### ", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  P: ["#### ", "#   #", "#   #", "#### ", "#    ", "#    ", "#    "],
  Q: [" ### ", "#   #", "#   #", "#   #", "# # #", "#  # ", " ## #"],
  R: ["#### ", "#   #", "#   #", "#### ", "# #  ", "#  # ", "#   #"],
  S: [" ####", "#    ", "#    ", " ### ", "    #", "    #", "#### "],
  T: ["#####", "  #  ", "  #  ", "  #  ", "  #  ", "  #  ", "  #  "],
  U: ["#   #", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  V: ["#   #", "#   #", "#   #", "#   #", "#   #", " # # ", "  #  "],
  W: ["#   #", "#   #", "#   #", "# # #", "# # #", "# # #", " # # "],
  X: ["#   #", "#   #", " # # ", "  #  ", " # # ", "#   #", "#   #"],
  Y: ["#   #", "#   #", " # # ", "  #  ", "  #  ", "  #  ", "  #  "],
  Z: ["#####", "    #", "   # ", "  #  ", " #   ", "#    ", "#####"],
  "0": [" ### ", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  "1": ["  #  ", " ##  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  "2": [" ### ", "#   #", "    #", "   # ", "  #  ", " #   ", "#####"],
  "3": ["#####", "   # ", "  #  ", "   # ", "    #", "#   #", " ### "],
  "4": ["   # ", "  ## ", " # # ", "#  # ", "#####", "   # ", "   # "],
  "5": ["#####", "#    ", "#### ", "    #", "    #", "#   #", " ### "],
  "6": ["  ## ", " #   ", "#    ", "#### ", "#   #", "#   #", " ### "],
  "7": ["#####", "    #", "   # ", "  #  ", " #   ", " #   ", " #   "],
  "8": [" ### ", "#   #", "#   #", " ### ", "#   #", "#   #", " ### "],
  "9": [" ### ", "#   #", "#   #", " ####", "    #", "   # ", " ##  "],
  ":": [" ", " ", "#", " ", "#", " ", " "],
  "-": ["   ", "   ", "   ", "###", "   ", "   ", "   "],
  "+": ["   ", "   ", " # ", "###", " # ", "   ", "   "],
  ".": [" ", " ", " ", " ", " ", " ", "#"],
  ",": [" ", " ", " ", " ", " ", "#", "#"],
  "'": ["#", "#", " ", " ", " ", " ", " "],
  "/": ["    #", "   # ", "   # ", "  #  ", " #   ", " #   ", "#    "],
  " ": ["   ", "   ", "   ", "   ", "   ", "   ", "   "],
};
const GLYPH_H = 7;

/** Uppercase, accents dropped (SÃO PAULO → SAO PAULO), anything the font lacks becomes a space */
const clean = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .split("")
    .map((ch) => (GLYPHS[ch] ? ch : " "))
    .join("");

const textWidth = (s: string, scale: number) =>
  s.split("").reduce((w, ch, i) => w + (GLYPHS[ch][0].length + (i ? 1 : 0)) * scale, 0);

/** Lights the dots of `text` into `grid` (cols wide), top-left at (x, y), each font pixel scale×scale dots */
function stamp(grid: Uint8Array, cols: number, text: string, x: number, y: number, scale: number, line: number, lines: Uint8Array) {
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch];
    const w = g[0].length;
    for (let r = 0; r < GLYPH_H; r++) {
      for (let c = 0; c < w; c++) {
        if (g[r][c] !== "#") continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const i = (y + r * scale + sy) * cols + cx + c * scale + sx;
            grid[i] = 1;
            lines[i] = line;
          }
        }
      }
    }
    cx += (w + 1) * scale;
  }
}

// ─── Colour ───────────────────────────────────────────────────────────────────

type RGB = [number, number, number];
let probe: CanvasRenderingContext2D | null = null;
function toRgb(color: string | undefined, fallback: RGB): RGB {
  const c = (color ?? "").trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(c);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((x) => x + x).join("");
    const n = parseInt(h.slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  if (!c || typeof document === "undefined") return fallback;
  const cssVar = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/i.exec(c);
  if (cssVar) {
    const value = getComputedStyle(document.documentElement).getPropertyValue(cssVar[1]).trim();
    return toRgb(value || cssVar[2], fallback);
  }
  probe ??= document.createElement("canvas").getContext("2d");
  if (!probe) return fallback;
  probe.fillStyle = "#010203";
  probe.fillStyle = c;
  const v = String(probe.fillStyle);
  if (v === "#010203") return fallback;
  if (v.startsWith("#")) return toRgb(v, fallback);
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(v);
  return m ? [+m[1], +m[2], +m[3]] : fallback;
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (c: RGB, a = 1) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;

// ─── Time ─────────────────────────────────────────────────────────────────────

/** Browsers still report some zones by old city names */
const CITY_NAMES: Record<string, string> = {
  Calcutta: "Kolkata",
  Saigon: "Ho Chi Minh",
  Kiev: "Kyiv",
  Rangoon: "Yangon",
  Katmandu: "Kathmandu",
  "Buenos Aires": "Buenos Aires",
};

interface Reading {
  place: string;
  corner: string;
  time: string;
  date: string;
  /** Changes once a second; the colon blinks on the half second */
  second: number;
}

function makeReader(timeZone: string, hour12: boolean, showSeconds: boolean, place: string) {
  let zone: string | undefined = timeZone.trim() || undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    zone = undefined;
  }
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: hour12 ? "h12" : "h23",
  });
  let offset: Intl.DateTimeFormat | null = null;
  try {
    offset = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" });
  } catch {
    offset = null;
  }
  const resolved = fmt.resolvedOptions().timeZone;
  const raw = (resolved.split("/").pop() ?? "").replace(/_/g, " ");
  const city = CITY_NAMES[raw] ?? raw;
  const name = clean(place.trim() || city || "LOCAL");
  return (now: Date): Reading => {
    const p: Record<string, string> = {};
    for (const part of fmt.formatToParts(now)) p[part.type] = part.value;
    const hh = (p.hour ?? "00").padStart(2, "0");
    const time = showSeconds ? `${hh}:${p.minute}:${p.second}` : `${hh}:${p.minute}`;
    let corner = "";
    if (hour12) corner = (p.dayPeriod ?? "").toUpperCase();
    else if (offset) {
      const z = offset.formatToParts(now).find((x) => x.type === "timeZoneName")?.value ?? "";
      corner = z.replace("GMT", "UTC");
      if (corner === "UTC") corner = "UTC+0";
    }
    return {
      place: name,
      corner: clean(corner),
      time,
      date: clean(`${p.weekday} ${p.day} ${p.month} ${p.year}`),
      second: Math.floor(now.getTime() / 1000),
    };
  };
}

/**
 * A dot-matrix clock widget: the place, the time with seconds and the date, drawn on a panel of LED
 * dots. Digits that change light up in a quick top-to-bottom sweep with a soft glow, the colon blinks,
 * and the panel lights up in a diagonal wave when it appears. Any time zone; the place name comes from
 * it unless you set your own. Drawn on a high-DPI canvas; pauses offscreen; with reduced motion the
 * digits change without the sweep.
 */
export function DotClock({
  place = "",
  timeZone = "Asia/Tokyo",
  hour12 = false,
  showSeconds = true,
  blink = true,
  dotColor = "#FF7A1A",
  showUnlit = true,
  unlitColor = "",
  background = "#0E0E10",
  borderColor = "#1E1E22",
  radius = 0,
  dotShape = "round",
  glow = true,
  className,
  style,
}: DotClockProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const settings = useRef({ place, timeZone, hour12, showSeconds, blink, dotColor, showUnlit, unlitColor, background, dotShape, glow, radius });
  useEffect(() => {
    settings.current = { place, timeZone, hour12, showSeconds, blink, dotColor, showUnlit, unlitColor, background, dotShape, glow, radius };
  });

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Panel layout, in dots
    // Breathing room between the place, the time and the date
    const PAD = 1;
    const GAP = 6;
    let cols = 0;
    let rows = 0;
    let target = new Uint8Array(0);
    let shown = new Uint8Array(0);
    let level = new Float32Array(0);
    let startAt = new Float64Array(0);
    let lineOf = new Uint8Array(0);
    let jitter = new Float32Array(0);
    let layoutKey = "";
    let readKey = "";
    let read = makeReader("", false, true, "");
    let lastSecond = -1;
    let lastColon = true;
    let born = performance.now();

    // Drawing
    let W = 0;
    let H = 0;
    let dpr = 1;
    let pitch = 8;
    let ox = 0;
    let oy = 0;
    let bg: HTMLCanvasElement | null = null;
    let sprite: HTMLCanvasElement | null = null;
    let colorKey = "";
    let on: RGB = [255, 122, 26];

    const relayout = (r: Reading) => {
      const s = settings.current;
      const timeW = textWidth(s.showSeconds ? "00:00:00" : "00:00", 2);
      const dateW = textWidth(r.date, 1);
      const topW = textWidth(r.place, 1) + (r.corner ? 4 + textWidth(r.corner, 1) : 0);
      cols = PAD * 2 + Math.max(timeW, dateW, topW);
      rows = PAD * 2 + GLYPH_H + GAP + GLYPH_H * 2 + GAP + GLYPH_H;
      const n = cols * rows;
      target = new Uint8Array(n);
      shown = new Uint8Array(n);
      level = new Float32Array(n);
      startAt = new Float64Array(n);
      lineOf = new Uint8Array(n);
      jitter = Float32Array.from({ length: n }, () => Math.random());
      born = performance.now();
      lastSecond = -1;
      sizeCanvas();
    };

    const compose = (r: Reading, colon: boolean) => {
      target.fill(0);
      const top = PAD;
      stamp(target, cols, r.place, PAD, top, 1, 1, lineOf);
      if (r.corner) stamp(target, cols, r.corner, cols - PAD - textWidth(r.corner, 1), top, 1, 1, lineOf);
      const time = colon ? r.time : r.time.replace(/:/g, " ");
      // Keep the digits in place when the colon is off: a blank colon is as wide as a lit one
      const timeY = top + GLYPH_H + GAP;
      let x = PAD;
      for (const ch of time) {
        const glyph = ch === " " ? ":" : ch;
        if (ch !== " ") stamp(target, cols, ch, x, timeY, 2, 2, lineOf);
        x += (GLYPHS[glyph][0].length + 1) * 2;
      }
      stamp(target, cols, r.date, PAD, timeY + GLYPH_H * 2 + GAP, 1, 3, lineOf);
    };

    const sizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4 || !cols) return;
      dpr = window.devicePixelRatio || 1;
      W = Math.round(rect.width * dpr);
      H = Math.round(rect.height * dpr);
      canvas.width = W;
      canvas.height = H;
      // The canvas covers the whole widget; the text sits inside this padding, on the same dot grid
      const pad = Math.min(56, Math.max(22, rect.width * 0.09)) * dpr;
      pitch = Math.min((W - pad * 2) / cols, (H - pad * 2) / rows);
      ox = (W - pitch * cols) / 2;
      oy = (H - pitch * rows) / 2;
      colorKey = "";
    };

    const dot = (g: CanvasRenderingContext2D, x: number, y: number, size: number, square: boolean) => {
      if (square) g.rect(x - size, y - size, size * 2, size * 2);
      else {
        g.moveTo(x + size, y);
        g.arc(x, y, size, 0, Math.PI * 2);
      }
    };

    // The unlit panel and the glow sprite are drawn once, then reused every frame
    const paintStatic = () => {
      const s = settings.current;
      const back = toRgb(s.background, [14, 14, 16]);
      on = toRgb(s.dotColor, [255, 122, 26]);
      const off = s.unlitColor ? toRgb(s.unlitColor, mix(back, on, 0.1)) : mix(back, on, 0.1);
      bg = document.createElement("canvas");
      bg.width = W;
      bg.height = H;
      const g = bg.getContext("2d");
      if (!g) return;
      if (s.showUnlit) {
        g.fillStyle = rgb(off);
        g.beginPath();
        const size = pitch * 0.34;
        // The grid fills the whole background, but only with whole dots: none are cut by the edges
        // or the rounded corners
        const m = pitch * 0.5 + dpr * 2;
        const cr = Math.max(0, s.radius * dpr);
        const inside = (px: number, py: number) => {
          if (px < m || py < m || px > W - m || py > H - m) return false;
          const cx = px < cr ? cr : px > W - cr ? W - cr : px;
          const cy = py < cr ? cr : py > H - cr ? H - cr : py;
          return Math.hypot(px - cx, py - cy) <= cr - m || (cx === px || cy === py);
        };
        const x0 = -Math.ceil(ox / pitch);
        const y0 = -Math.ceil(oy / pitch);
        const x1 = Math.ceil((W - ox) / pitch);
        const y1 = Math.ceil((H - oy) / pitch);
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const px = ox + (x + 0.5) * pitch;
            const py = oy + (y + 0.5) * pitch;
            if (inside(px, py)) dot(g, px, py, size, s.dotShape === "square");
          }
        }
        g.fill();
      }
      const sp = Math.max(8, Math.ceil(pitch * 3));
      sprite = document.createElement("canvas");
      sprite.width = sp;
      sprite.height = sp;
      const sg = sprite.getContext("2d");
      if (sg) {
        const grad = sg.createRadialGradient(sp / 2, sp / 2, 0, sp / 2, sp / 2, sp / 2);
        grad.addColorStop(0, rgb(on, 0.55));
        grad.addColorStop(0.35, rgb(on, 0.18));
        grad.addColorStop(1, rgb(on, 0));
        sg.fillStyle = grad;
        sg.fillRect(0, 0, sp, sp);
      }
    };

    const frame = (nowMs: number, dt: number) => {
      const s = settings.current;
      const key = `${s.timeZone}|${s.hour12}|${s.showSeconds}|${s.place}`;
      if (key !== readKey) {
        readKey = key;
        read = makeReader(s.timeZone, s.hour12, s.showSeconds, s.place);
      }
      const now = new Date();
      const r = read(now);
      const lk = `${key}|${r.date.length}|${r.place}|${r.corner}`;
      if (lk !== layoutKey) {
        layoutKey = lk;
        relayout(r);
      }
      if (!W || !cols) return;
      const ck = `${s.dotColor}|${s.showUnlit}|${s.unlitColor}|${s.background}|${s.dotShape}|${s.radius}|${W}x${H}`;
      if (ck !== colorKey) {
        colorKey = ck;
        paintStatic();
      }

      // New dots to light (or put out) when the second or the colon changes
      const colon = !s.blink || reduce || now.getMilliseconds() < 500;
      if (r.second !== lastSecond || colon !== lastColon) {
        const first = lastSecond === -1;
        lastSecond = r.second;
        lastColon = colon;
        compose(r, colon);
        for (let i = 0; i < target.length; i++) {
          if (target[i] === shown[i]) continue;
          shown[i] = target[i];
          const y = Math.floor(i / cols);
          const x = i % cols;
          // The intro sweeps in diagonally; afterwards a changed digit fills from the top down
          startAt[i] = first ? born + (x * 0.6 + y) * 11 + jitter[i] * 60 : nowMs + (y % 14) * 12 + jitter[i] * 25;
        }
      }

      ctx.clearRect(0, 0, W, H);
      if (bg) ctx.drawImage(bg, 0, 0);
      const square = s.dotShape === "square";
      const size = pitch * 0.36;
      const k = reduce ? 1 : 1 - Math.exp(-dt * 22);
      const sp = sprite;
      const spSize = sp ? sp.width : 0;
      ctx.fillStyle = rgb(on);
      // Move every dot towards its target, then draw: glow under, then fully lit dots in one batch,
      // then the ones still fading in or out, each at its own brightness
      const partial: number[] = [];
      for (let i = 0; i < level.length; i++) {
        const goal = nowMs >= startAt[i] ? shown[i] : level[i] > 0.5 ? 1 : 0;
        level[i] += (goal - level[i]) * k;
      }
      if (s.glow && sp) {
        for (let i = 0; i < level.length; i++) {
          const l = level[i];
          if (l < 0.04) continue;
          ctx.globalAlpha = l;
          ctx.drawImage(sp, ox + ((i % cols) + 0.5) * pitch - spSize / 2, oy + (Math.floor(i / cols) + 0.5) * pitch - spSize / 2);
        }
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      for (let i = 0; i < level.length; i++) {
        const l = level[i];
        if (l < 0.04) continue;
        if (l < 0.96) {
          partial.push(i);
          continue;
        }
        dot(ctx, ox + ((i % cols) + 0.5) * pitch, oy + (Math.floor(i / cols) + 0.5) * pitch, size, square);
      }
      ctx.fill();
      for (const i of partial) {
        ctx.globalAlpha = level[i];
        ctx.beginPath();
        dot(ctx, ox + ((i % cols) + 0.5) * pitch, oy + (Math.floor(i / cols) + 0.5) * pitch, size, square);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    let raf = 0;
    let prev = 0;
    let visible = true;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = prev ? Math.min(0.05, (t - prev) / 1000) : 0;
      prev = t;
      if (visible) frame(t, dt);
    };
    const ro = new ResizeObserver(() => {
      sizeCanvas();
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(wrap);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className={className}
      role="timer"
      aria-label={`Clock${place ? ` for ${place}` : ""}`}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        borderRadius: radius,
        background,
        border: `1px solid ${borderColor}`,
        overflow: "hidden",
        ...style,
      }}
    >
      <canvas ref={canvasRef} aria-hidden style={{ display: "block", width: "100%", height: "100%" }} />
    </div>
  );
}

export default DotClock;

