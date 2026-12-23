// A real rubber stamp comes down on the page when the reader gets there, and leaves uneven ink.
// "Rubber stamp" by xevrion, MIT, Copyright (c) 2026 Yash Bavadiya (21st.dev 52971). Changed: it stamps by scroll, once, with our two answers.
import { useEffect, useId, useRef, useState } from "react";
import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform } from "motion/react";

export type Verdict = "passed" | "refused";
type Impression = { id: number; verdict: Verdict; rotate: number; seed: number; x: number; y: number };

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const EASE_PRESS = [0.55, 0, 1, 0.45] as const;
const HOVER_Y = -36;
const LIFT_Y = -64;
const INK: Record<Verdict, string> = { passed: "var(--good)", refused: "var(--destructive)" };
const LABEL: Record<Verdict, string> = { passed: "Passed", refused: "Refused" };
// The stamp's wooden handle and mount, and the brass ring between them.
const WOOD_LIGHT = "oklch(0.74 0.085 68)";
const WOOD = "oklch(0.62 0.095 58)";
const WOOD_DARK = "oklch(0.5 0.09 50)";
const BRASS = "oklch(0.8 0.11 85)";

export function Stamp({ verdict, delay = 0 }: { verdict: Verdict; delay?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { once: true, amount: 0.9 });
  const still = useReducedMotion() ?? false;
  const [landed, setLanded] = useState(false);
  const mark: Impression = verdict === "refused" ? { id: 1, verdict, rotate: -5, seed: 41, x: 2, y: -1 } : { id: 2, verdict, rotate: 4, seed: 77, x: -2, y: 1 };
  const toolY = useMotionValue(LIFT_Y);
  const toolOpacity = useMotionValue(0);
  const squashX = useMotionValue(1);
  const squashY = useMotionValue(1);
  const near = useTransform(() => toolOpacity.get() * (1 - Math.min(1, -toolY.get() / -LIFT_Y)));
  const shadowOpacity = useTransform(near, (n) => n * 0.4);
  useEffect(() => {
    if (!seen) return;
    if (still) {
      setLanded(true);
      return;
    }
    let over = false;
    const press = async (): Promise<void> => {
      await new Promise((done) => setTimeout(done, delay));
      if (over) return;
      await Promise.all([animate(toolY, HOVER_Y, { duration: 0.22, ease: EASE_OUT }), animate(toolOpacity, 1, { duration: 0.14, ease: EASE_OUT })]);
      if (over) return;
      await animate(toolY, 0, { duration: 0.1, ease: EASE_PRESS });
      if (over) return;
      setLanded(true);
      dispatchEvent(new CustomEvent("noctule:stamp", { detail: verdict }));
      animate(squashY, [1, 0.95, 1], { duration: 0.16, ease: EASE_OUT });
      animate(squashX, [1, 1.03, 1], { duration: 0.16, ease: EASE_OUT });
      animate(toolY, LIFT_Y, { duration: 0.28, delay: 0.14, ease: EASE_OUT });
      animate(toolOpacity, 0, { duration: 0.2, delay: 0.22, ease: EASE_OUT });
    };
    void press();
    return () => {
      over = true;
    };
  }, [seen, still, delay, verdict, toolY, toolOpacity, squashX, squashY]);
  return (
    <div ref={box} className="stamp">
      <b className="unseen">{LABEL[verdict]}</b>
      <div aria-hidden="true" data-landed={landed}>
        <Ink mark={mark} />
      </div>
      <motion.span className="stamp-shadow" style={{ opacity: shadowOpacity }} />
      <motion.div aria-hidden="true" className="stamp-tool" style={{ y: toolY, opacity: toolOpacity, rotate: mark.rotate, scaleX: squashX, scaleY: squashY }}>
        <StampTool ink={verdict} />
      </motion.div>
    </div>
  );
}

function Ink({ mark }: { mark: Impression }) {
  const filter = `ink-${useId().replace(/[^a-zA-Z0-9-]/g, "")}`;
  return (
    <svg viewBox="0 0 168 56" className="stamp-ink" style={{ translate: `${mark.x}px ${mark.y}px`, rotate: `${mark.rotate}deg`, color: INK[mark.verdict] }}>
      <defs>
        <filter
          id={filter}
          x="-4%"
          y="-10%"
          width="108%"
          height="120%"
          colorInterpolationFilters="sRGB"
        >
          {/* Fine grain: speckled dropouts where the rubber missed. */}
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves={2}
            seed={mark.seed}
            result="grain"
          />
          <feColorMatrix
            in="grain"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -5 0 0 0 3.3"
            result="speckle"
          />
          {/* Broad pressure: one side of a hand stamp always inks heavier. */}
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.02"
            numOctaves={1}
            seed={mark.seed + 1}
            result="pressure"
          />
          <feColorMatrix
            in="pressure"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.4 0 0 0 0.25"
            result="density"
          />
          <feComposite in="SourceGraphic" in2="speckle" operator="in" result="grained" />
          <feComposite in="grained" in2="density" operator="in" result="inked" />
          {/* Rough edges: rubber and paper fibre wobble the outline. */}
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.05"
            numOctaves={2}
            seed={mark.seed + 2}
            result="wobble"
          />
          <feDisplacementMap
            in="inked"
            in2="wobble"
            scale={2.5}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
      <g filter={`url(#${filter})`} fill="none" stroke="currentColor">
        <rect x="2" y="2" width="164" height="52" rx="7" strokeWidth={3.5} />
        <rect
          x="7.5"
          y="7.5"
          width="153"
          height="41"
          rx="3.5"
          strokeWidth={1.25}
        />
        <text
          x="84"
          y="29"
          textAnchor="middle"
          dominantBaseline="central"
          fill="currentColor"
          stroke="none"
          fontSize="22"
          fontWeight={800}
          letterSpacing="1.5"
        >
          {LABEL[mark.verdict]}
        </text>
      </g>
    </svg>
  );
}

// A front view of a desk stamp: a turned wooden knob and neck, a brass
// ferrule, the wooden mount with its index label, the foam cushion and the
// inked rubber die.
function StampTool({ ink }: { ink: Verdict }) {
  const id = useId().replace(/[^a-zA-Z0-9-]/g, "");
  return (
    <svg viewBox="0 0 176 132" className="w-full overflow-visible" aria-hidden>
      <defs>
        {/* Light from the top left, as on the rest of the page. */}
        <radialGradient id={`${id}-knob`} cx="0.36" cy="0.3" r="0.75">
          <stop offset="0" stopColor={WOOD_LIGHT} />
          <stop offset="0.55" stopColor={WOOD} />
          <stop offset="1" stopColor={WOOD_DARK} />
        </radialGradient>
        <linearGradient id={`${id}-turned`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={WOOD_DARK} />
          <stop offset="0.35" stopColor={WOOD_LIGHT} />
          <stop offset="1" stopColor={WOOD_DARK} />
        </linearGradient>
        <linearGradient id={`${id}-block`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={WOOD_LIGHT} />
          <stop offset="1" stopColor={WOOD} />
        </linearGradient>
      </defs>
      {/* Knob and neck. */}
      <path d="M80 36C80 44 82 48 82 58H94C94 48 96 44 96 36Z" fill={`url(#${id}-turned)`} />
      <ellipse cx="88" cy="22" rx="23" ry="19" fill={`url(#${id}-knob)`} />
      <ellipse cx="80" cy="13" rx="8" ry="4" fill="oklch(1 0 0 / 0.35)" />
      {/* Brass ferrule. */}
      <rect x="76" y="56" width="24" height="10" rx="2.5" fill={BRASS} />
      <rect x="76" y="58" width="24" height="2" fill="oklch(1 0 0 / 0.4)" />
      {/* The mount, with a little end grain and a lighter top edge. */}
      <rect x="6" y="66" width="164" height="42" rx="6" fill={`url(#${id}-block)`} />
      <path
        d="M16 76C50 73 70 79 104 76S150 74 160 77M14 98C48 95 80 101 120 97S152 96 162 99"
        fill="none"
        stroke={WOOD_DARK}
        strokeOpacity={0.35}
        strokeWidth={1}
      />
      <rect x="6" y="66" width="164" height="2.5" rx="1.25" fill="oklch(1 0 0 / 0.35)" />
      {/* The index label, printed with what the die says. */}
      <rect x="52" y="78" width="72" height="18" rx="2" fill="oklch(0.97 0.01 90)" />
      <text
        x="88"
        y="87.5"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="9"
        fontWeight={800}
        letterSpacing="0.6"
        style={{ fill: INK[ink] }}
      >
        {LABEL[ink]}
      </text>
      {/* Foam cushion and the rubber die, wet with ink. */}
      <rect x="9" y="108" width="158" height="6" fill="oklch(0.3 0.01 60)" />
      <rect x="10" y="114" width="156" height="18" rx="2.5" style={{ fill: INK[ink] }} />
      <rect x="12" y="115" width="152" height="2" rx="1" fill="oklch(1 0 0 / 0.25)" />
    </svg>
  );
}
