// @ts-nocheck
// Lantern, by nikhiljainsam: https://21st.dev/@nikhiljainsam/components/lantern-hero
// Borrowed from 21st.dev and fitted to this page. The credits are in docs/03-design/COMPONENTS.md.
"use client";

import * as React from "react";
import { ArrowRight, Flame, Moon, Play } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FlashlightProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Controlled: true turns the lights out and hands you the torch. */
  active?: boolean;
  /** Uncontrolled starting state. */
  defaultActive?: boolean;
  /** Called when the state changes, including from the Escape key. */
  onActiveChange?: (active: boolean) => void;
  /** Darken the whole viewport (true) or only this wrapper (false). */
  fullscreen?: boolean;
  /** Radius of the glow, in px. The soft spill reaches about twice as far. */
  radius?: number;
  /** How dark the dark is, from 0 to 1. */
  darkness?: number;
  /** Colour of the flame. Tints the glow and the dust floating in it. */
  color?: string;
  /** Strength of the warm tint inside the beam, 0 to about 0.3. */
  warmth?: number;
  /** Seconds that swept areas keep a faint glow. 0 turns it off. */
  afterglow?: number;
  /** Number of dust motes drifting in the beam. 0 turns them off. */
  dust?: number;
  /** How far the beam trails the cursor, in seconds. 0 sticks to it. */
  lag?: number;
  /** Escape toggles the lights. Keeps the page usable for everyone. */
  escapeToggles?: boolean;
  /** Stacking order of the darkness layer. */
  zIndex?: number;
}

type Mote = { x: number; y: number; vx: number; vy: number; s: number; age: number; life: number };
type TrailPoint = { x: number; y: number; t: number };

// Power-on sputter: [seconds, brightness] steps, like a torch with a loose battery.
const SPUTTER: [number, number][] = [
  [0.05, 0.85], [0.05, 0.08], [0.07, 1], [0.04, 0.2], [0.1, 0.9], [0.05, 0.45], [0.08, 1], [0.04, 0.7],
];
const SPUTTER_LEN = SPUTTER.reduce((s, [d]) => s + d, 0);
const SPILL = 1.9; // beam sprite reaches SPILL * radius

function sputter(t: number) {
  let acc = 0;
  for (const [d, v] of SPUTTER) {
    acc += d;
    if (t < acc) return v;
  }
  return 1;
}

// Lantern falloff: a soft bright middle that melts into a long, warm spill. No hard edge.
function makeBeam(r: number) {
  const S = Math.ceil(r * SPILL);
  const c = document.createElement("canvas");
  c.width = c.height = S * 2;
  const g = c.getContext("2d")!;
  const k = r / S;
  const grad = g.createRadialGradient(S, S, 0, S, S, S);
  const stops: [number, number][] = [
    [0, 1], [0.4, 0.99], [0.65, 0.92], [0.85, 0.72], [1, 0.52], [1.25, 0.22], [1.55, 0.07], [1 / k, 0],
  ];
  for (const [t, a] of stops) grad.addColorStop(Math.min(1, t * k), `rgba(0,0,0,${a})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, S * 2, S * 2);
  // A little noise in the alpha hides gradient banding on dark pages.
  const img = g.getImageData(0, 0, S * 2, S * 2);
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] > 0 && d[i] < 255) d[i] = Math.max(0, Math.min(255, d[i] + Math.round((Math.random() - 0.5) * 3)));
  }
  g.putImageData(img, 0, 0);
  return c;
}

function makeGlow(r: number) {
  const c = document.createElement("canvas");
  c.width = c.height = Math.ceil(r * 2);
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.5, "rgba(0,0,0,0.6)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

// Solid colour cut by an alpha gradient, so the tint fades out without dark fringes.
function makeTint(r: number, color: string) {
  const c = document.createElement("canvas");
  const S = Math.ceil(r * 1.6);
  c.width = c.height = S * 2;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.fillRect(0, 0, S * 2, S * 2);
  g.globalCompositeOperation = "destination-in";
  const grad = g.createRadialGradient(S, S, 0, S, S, S);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.6)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, S * 2, S * 2);
  return c;
}

export function Flashlight({
  active: activeProp,
  defaultActive = true,
  onActiveChange,
  fullscreen = true,
  radius = 300,
  darkness = 1,
  color = "#ffb45c",
  warmth = 0.14,
  afterglow = 1.8,
  dust = 70,
  lag = 0.12,
  escapeToggles = true,
  zIndex = 50,
  className,
  style,
  children,
  ...rest
}: FlashlightProps) {
  const [inner, setInner] = React.useState(defaultActive);
  const active = activeProp ?? inner;
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const setActive = React.useCallback(
    (next: boolean) => {
      if (activeProp === undefined) setInner(next);
      onActiveChange?.(next);
    },
    [activeProp, onActiveChange],
  );

  // Latest settings for the animation loop, without restarting it.
  const cfg = React.useRef({ active, radius, darkness, color, warmth, afterglow, dust, lag, fullscreen });
  cfg.current = { active, radius, darkness, color, warmth, afterglow, dust, lag, fullscreen };
  const wake = React.useRef<() => void>(() => {});

  React.useEffect(() => {
    wake.current();
  }, [active, radius, darkness, color, warmth, afterglow, dust, lag]);

  React.useEffect(() => {
    if (!escapeToggles) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setActive(!cfg.current.active);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [escapeToggles, setActive]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = motionQuery.matches;
    const onMotion = () => (reduced = motionQuery.matches);
    motionQuery.addEventListener("change", onMotion);

    let w = 0;
    let h = 0;
    let scale = 1;
    const resize = () => {
      const fs = cfg.current.fullscreen;
      w = fs ? window.innerWidth : wrap.clientWidth;
      h = fs ? window.innerHeight : wrap.clientHeight;
      scale = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      wake.current();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    window.addEventListener("resize", resize);

    let sprites = { key: "", beam: makeBeam(1), glow: makeGlow(1), tint: makeTint(1, "#fff") };
    const getSprites = () => {
      const { radius: r, color: col } = cfg.current;
      const key = `${r}|${col}`;
      if (key !== sprites.key) sprites = { key, beam: makeBeam(r), glow: makeGlow(r), tint: makeTint(r, col) };
      return sprites;
    };

    const pos = { x: -1, y: -1 };
    const target = { x: -1, y: -1 };
    let hasPointer = false;
    let speed = 0;
    let angle = 0;
    let dim = 0;
    let power = 0;
    let wasActive = false;
    let onAt = 0;
    let trail: TrailPoint[] = [];
    let motes: Mote[] = [];
    let raf = 0;
    let last = 0;
    let clock = 0;

    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      // Outside the dark area the beam goes back to searching on its own.
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
        hasPointer = false;
        return;
      }
      target.x = x;
      target.y = y;
      if (!hasPointer && pos.x < 0) {
        pos.x = target.x;
        pos.y = target.y;
      }
      hasPointer = true;
      wake.current();
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });

    const spawnMote = (m: Partial<Mote> = {}, r: number): Mote => {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r * 1.2;
      return {
        x: pos.x + Math.cos(a) * d,
        y: pos.y + Math.sin(a) * d,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 14 - 4,
        s: 0.7 + Math.random() * 1.6,
        age: 0,
        life: 2.5 + Math.random() * 4,
        ...m,
      };
    };

    const frame = (now: number) => {
      const c = cfg.current;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      clock += dt;

      // Darkness falls and lifts; the bulb sputters on.
      if (c.active && !wasActive) onAt = clock;
      wasActive = c.active;
      const goal = c.active ? c.darkness : 0;
      const step = reduced ? 1 : dt / 0.45;
      dim = dim < goal ? Math.min(goal, dim + step) : Math.max(goal, dim - step);
      if (c.active) power = reduced ? 1 : sputter(clock - onAt);
      else power = Math.max(0, power - dt / 0.2);

      if (!c.active && dim === 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        trail = [];
        raf = 0;
        last = 0;
        return;
      }

      // Before the cursor shows up, the beam searches the room on its own.
      if (!hasPointer) {
        const t = reduced ? 0 : clock;
        target.x = w / 2 + Math.sin(t * 0.55) * w * 0.3;
        target.y = h / 2 + Math.sin(t * 0.9 + 1) * h * 0.22;
        if (pos.x < 0) {
          pos.x = target.x;
          pos.y = target.y;
        }
      }

      const px = pos.x;
      const py = pos.y;
      const follow = reduced || c.lag <= 0 ? 1 : 1 - Math.exp(-dt / c.lag);
      pos.x += (target.x - pos.x) * follow;
      pos.y += (target.y - pos.y) * follow;
      const vx = (pos.x - px) / dt;
      const vy = (pos.y - py) / dt;
      const v = Math.hypot(vx, vy);
      speed += (v - speed) * Math.min(1, dt * 12);
      if (v > 30) angle = Math.atan2(vy, vx);
      const stretch = reduced ? 1 : 1 + Math.min(0.3, speed / 4000);

      const { beam, glow, tint } = getSprites();
      const r = c.radius;
      const S = beam.width / 2;

      // Swept spots linger.
      if (c.afterglow > 0) {
        const lastPt = trail[trail.length - 1];
        if (!lastPt || Math.hypot(lastPt.x - pos.x, lastPt.y - pos.y) > r * 0.2) {
          trail.push({ x: pos.x, y: pos.y, t: clock });
        }
        trail = trail.filter((p) => clock - p.t < c.afterglow).slice(-160);
      } else trail = [];

      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = dim;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = "destination-out";
      for (const p of trail) {
        const life = 1 - (clock - p.t) / c.afterglow;
        ctx.globalAlpha = 0.35 * life * life * power;
        ctx.drawImage(glow, p.x - r, p.y - r);
      }

      const drawBeam = (img: HTMLCanvasElement, half: number) => {
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(angle);
        ctx.scale(stretch, 1 / Math.sqrt(stretch));
        ctx.drawImage(img, -half, -half);
        ctx.restore();
      };
      ctx.globalAlpha = power;
      drawBeam(beam, S);

      ctx.globalCompositeOperation = "source-over";
      const lit = c.darkness > 0 ? dim / c.darkness : 0;
      if (c.warmth > 0) {
        ctx.globalAlpha = Math.min(1, c.warmth * power * lit);
        drawBeam(tint, tint.width / 2);
      }

      // Dust only shows where the light is.
      const want = reduced ? 0 : Math.round(c.dust);
      while (motes.length < want) motes.push(spawnMote({ age: Math.random() * 3 }, r));
      if (motes.length > want) motes.length = want;
      ctx.fillStyle = c.color;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.age += dt;
        m.vx += (Math.random() - 0.5) * 30 * dt;
        m.vy += (Math.random() - 0.5) * 30 * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const d = Math.hypot(m.x - pos.x, m.y - pos.y);
        if (m.age > m.life || d > r * 1.4) {
          motes[i] = spawnMote({}, r);
          continue;
        }
        const fade = Math.min(1, m.age / 0.6, (m.life - m.age) / 0.8);
        const inBeam = Math.max(0, 1 - d / (r * 1.25));
        ctx.globalAlpha = 0.9 * fade * Math.sqrt(inBeam) * power * lit;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.s, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(frame);
    };

    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    resize();

    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
      wake.current = () => {};
      ro.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      motionQuery.removeEventListener("change", onMotion);
    };
  }, [fullscreen]);

  return (
    <div
      ref={wrapRef}
      data-flashlight={active ? "on" : "off"}
      className={cn(!fullscreen && "relative", className)}
      style={style}
      {...rest}
    >
      {children}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={cn("pointer-events-none inset-0 h-full w-full", fullscreen ? "fixed" : "absolute")}
        style={{ zIndex, width: fullscreen ? "100vw" : "100%", height: fullscreen ? "100vh" : "100%" }}
      />
    </div>
  );
}


/* ------------------------------------------------------------------ */
/* Lantern hero: a full hero section that sits in the dark.            */
/* ------------------------------------------------------------------ */

const FONTS =
  "@import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;1,9..144,500&family=DM+Sans:wght@400;500;600&display=swap');";
const SERIF = { fontFamily: "Fraunces, ui-serif, Georgia, serif" };

type HeroLink = { label: string; href?: string };

export interface FlashlightHeroProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  brand?: string;
  links?: HeroLink[];
  cta?: HeroLink;
  eyebrow?: string;
  title?: React.ReactNode;
  /** Second line of the headline, set in amber italics. */
  accent?: React.ReactNode;
  description?: React.ReactNode;
  primaryAction?: HeroLink;
  secondaryAction?: HeroLink;
  /** Artwork on the right. Defaults to an illustrated cabin with a lit window. */
  art?: React.ReactNode;
  /** Settings passed to the lantern, e.g. { radius: 340, dust: 90 }. */
  lantern?: Omit<FlashlightProps, "children" | "fullscreen">;
  /** Show the small glowing light switch in the corner. */
  showSwitch?: boolean;
}

export function CabinArt({ className }: { className?: string }) {
  return (
    <div className={cn("relative aspect-[15/16] w-full overflow-hidden rounded-3xl", className)}>
      <svg viewBox="0 0 600 640" className="h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="flh-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1b2a2c" />
            <stop offset="1" stopColor="#0d1412" />
          </linearGradient>
          <linearGradient id="flh-wall" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4a3b2e" />
            <stop offset="1" stopColor="#2c231b" />
          </linearGradient>
        </defs>
        <rect width="600" height="640" fill="url(#flh-sky)" />
        <circle cx="470" cy="90" r="26" fill="#e9e2cf" opacity="0.85" />
        {[40, 120, 520, 580, 200, 440].map((x, i) => (
          <polygon key={x} points={`${x},${70 + i * 18} ${x - 60},460 ${x + 60},460`} fill={i % 2 ? "#13201a" : "#18271f"} />
        ))}
        <rect x="0" y="455" width="600" height="185" fill="#141c15" />
        <polygon points="150,300 330,190 510,300" fill="#3a3a38" />
        <polygon points="150,300 330,190 330,200 168,300" fill="#55534e" />
        <rect x="175" y="298" width="310" height="190" fill="url(#flh-wall)" />
        {Array.from({ length: 9 }, (_, i) => (
          <line key={i} x1="175" x2="485" y1={318 + i * 20} y2={318 + i * 20} stroke="#1f1812" strokeWidth="2" />
        ))}
        <polygon points="235,298 330,232 425,298" fill="#3b2f24" />
        <rect x="306" y="246" width="48" height="44" fill="#1a130d" stroke="#5c4a37" strokeWidth="4" />
        <rect x="205" y="345" width="56" height="70" fill="#120d09" stroke="#5c4a37" strokeWidth="5" />
        <rect x="400" y="345" width="56" height="70" fill="#120d09" stroke="#5c4a37" strokeWidth="5" />
        <rect x="300" y="375" width="62" height="113" fill="#1a120c" stroke="#5c4a37" strokeWidth="5" />
        <ellipse cx="300" cy="560" rx="260" ry="40" fill="#0f1610" />
      </svg>
      {/* The upstairs window sits above the darkness, so someone is always home. */}
      <span
        className="absolute z-[60] bg-[#ffb45c]"
        style={{ left: "51%", top: "38.4%", width: "8%", height: "6.9%", boxShadow: "0 0 24px 6px rgba(255,170,80,0.45)" }}
      />
    </div>
  );
}

export function FlashlightHero({
  brand = "Emberwood",
  links = [{ label: "Tours" }, { label: "Stories" }, { label: "Gift a night" }],
  cta = { label: "Book" },
  eyebrow = "Lantern tours / since 2019",
  title = "The woods",
  accent = "wake at night.",
  description = "Guided walks through Emberwood forest by lantern light. Fridays and Saturdays, 9 pm till late.",
  primaryAction = { label: "Book a night walk" },
  secondaryAction = { label: "Watch the film" },
  art,
  lantern,
  showSwitch = true,
  className,
  ...rest
}: FlashlightHeroProps) {
  const [inner, setInner] = React.useState(lantern?.defaultActive ?? true);
  const on = lantern?.active ?? inner;
  const setOn = (next: boolean) => {
    setInner(next);
    lantern?.onActiveChange?.(next);
  };

  return (
    <section
      className={cn("relative isolate w-full overflow-hidden bg-[#0e0c0a] text-[#f3e7d3]", className)}
      style={{ fontFamily: "'DM Sans', ui-sans-serif, system-ui, sans-serif" }}
      {...rest}
    >
      <style>{FONTS}</style>
      <Flashlight {...lantern} active={on} onActiveChange={setOn} fullscreen={false} className="flex min-h-svh flex-col justify-center">
        <nav className="flex items-center justify-between px-6 py-6 md:px-12">
          <div className="flex items-center gap-3">
            <Moon className="size-6 fill-current" />
            <span className="text-xl font-medium uppercase tracking-[0.3em]" style={SERIF}>
              {brand}
            </span>
          </div>
          <div className="hidden gap-10 text-[15px] text-[#cbbca5] md:flex">
            {links.map((l) => (
              <a key={l.label} href={l.href ?? "#"} className="transition-colors hover:text-[#f3e7d3]">
                {l.label}
              </a>
            ))}
          </div>
          {cta && (
            <a
              href={cta.href ?? "#"}
              className="rounded-full border border-[#f3e7d3]/40 px-6 py-2 text-sm font-semibold transition-colors hover:bg-[#f3e7d3]/10"
            >
              {cta.label}
            </a>
          )}
        </nav>

        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 pb-20 pt-8 md:grid-cols-[1.1fr_1fr] md:px-12">
          <div>
            {eyebrow && (
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[#e0953f]">{eyebrow}</p>
            )}
            <h1 className="mt-6 text-5xl leading-[0.95] tracking-tight sm:text-6xl md:text-8xl" style={SERIF}>
              {title}
              {accent && (
                <>
                  <br />
                  <em className="text-[#e7a04e]">{accent}</em>
                </>
              )}
            </h1>
            {description && <p className="mt-8 max-w-md text-lg leading-relaxed text-[#cbbca5]">{description}</p>}
            <div className="mt-10 flex flex-wrap items-center gap-6">
              {primaryAction && (
                <a
                  href={primaryAction.href ?? "#"}
                  className="inline-flex items-center gap-2 rounded-full bg-[#d98a35] px-8 py-4 font-semibold text-[#1c130b] transition-colors hover:bg-[#e7a04e]"
                >
                  {primaryAction.label} <ArrowRight className="size-4" />
                </a>
              )}
              {secondaryAction && (
                <a href={secondaryAction.href ?? "#"} className="group inline-flex items-center gap-3 font-semibold">
                  <span className="flex size-11 items-center justify-center rounded-full border border-[#f3e7d3]/50 transition-colors group-hover:bg-[#f3e7d3]/10">
                    <Play className="size-4 fill-current" />
                  </span>
                  {secondaryAction.label}
                </a>
              )}
            </div>
          </div>
          <div className="mx-auto w-full max-w-[520px]">{art ?? <CabinArt />}</div>
        </div>

        {showSwitch && (
          <button
            type="button"
            onClick={() => setOn(!on)}
            aria-pressed={!on}
            className="absolute bottom-6 right-6 z-[60] flex items-center gap-2 rounded-full border border-[#ffb45c]/40 bg-[#1c150f] px-4 py-2 text-sm font-medium text-[#f3e7d3] shadow-[0_0_24px_rgba(255,170,80,0.35)] transition-colors hover:bg-[#2a1f15]"
          >
            <Flame className="size-4 text-[#ffb45c]" />
            {on ? "Lights on" : "Lights out"}
            <kbd className="rounded border border-[#f3e7d3]/20 px-1.5 font-mono text-[10px] text-[#a8987f]">Esc</kbd>
          </button>
        )}
      </Flashlight>
    </section>
  );
}

export default FlashlightHero;

