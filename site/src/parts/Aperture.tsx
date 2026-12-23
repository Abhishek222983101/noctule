// @ts-nocheck
// Aperture, by deliverwebsite: https://21st.dev/@deliverwebsite/components/aperture-scroll-hero
// Borrowed from 21st.dev and fitted to this page. The credits are in docs/03-design/COMPONENTS.md.
"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  cubicBezier,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";

const cn = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");
// Scroll progress (0 to 1 over the whole hero) at which the window is fully open, and when the pitch fades in.
const OPEN_BY = 0.6;
const REVEAL = [0, 0.5, 0.75, 1];
const OPEN_EASE = cubicBezier(0.76, 0, 0.24, 1);
const CLOSED_RADIUS_PX = 20;
// Rings around the centre, like the blades of a camera aperture: they fill the small window while it's shut.
const RING_SIZES = ["size-16", "size-32", "size-56", "size-96", "size-[40rem]"];

interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

// A clip-path that starts as the slot in the headline and opens to the whole stage as `openness` goes 0 → 1.
function useAperture(
  stageRef: RefObject<HTMLElement | null>,
  slotRef: RefObject<HTMLElement | null>,
  openness: MotionValue<number>,
): MotionValue<string> {
  const slot = useMotionValue<Inset | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const box = stage.getBoundingClientRect();
      const hole = slotRef.current?.getBoundingClientRect();
      if (!hole) return;
      slot.set({
        top: hole.top - box.top,
        right: box.right - hole.right,
        bottom: box.bottom - hole.bottom,
        left: hole.left - box.left,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stageRef, slotRef, slot]);

  return useTransform(() => {
    const inset = slot.get();
    // Until the slot is measured, keep the window shut rather than flashing it open.
    if (!inset) return "inset(50%)";
    const closed = 1 - openness.get();
    const radius = CLOSED_RADIUS_PX * closed;
    return `inset(${inset.top * closed}px ${inset.right * closed}px ${inset.bottom * closed}px ${inset.left * closed}px round ${radius}px)`;
  });
}

export interface ApertureCta {
  label: string;
  href: string;
}

export interface ApertureScrollProps {
  // The headline's two halves; the window opens between them.
  titleStart: string;
  titleEnd: string;
  description: string;
  primaryCta: ApertureCta;
  secondaryCta?: ApertureCta;
  // How many screens of scrolling the opening takes.
  scrollScreens?: number;
  className?: string;
}

// A scroll-driven hero: a small window sits between the two halves of the headline. As you scroll the halves
// part and the window opens to fill the screen, revealing the pitch. Reduced motion shows it open.
export function ApertureScroll({
  titleStart,
  titleEnd,
  description,
  primaryCta,
  secondaryCta,
  scrollScreens = 3,
  className,
}: ApertureScrollProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLSpanElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  const fullyOpen = useMotionValue(1);
  const progress = shouldReduceMotion ? fullyOpen : scrollYProgress;

  const openness = useTransform(progress, [0, OPEN_BY], [0, 1], { ease: OPEN_EASE });
  const clipPath = useAperture(stageRef, slotRef, openness);
  const startX = useTransform(openness, [0, 1], ["0vw", "-40vw"]);
  const endX = useTransform(openness, [0, 1], ["0vw", "40vw"]);
  const titleOpacity = useTransform(openness, [0, 0.7], [1, 0]);
  const contentOpacity = useTransform(progress, REVEAL, [0, 0, 1, 1]);
  const contentY = useTransform(progress, REVEAL, [24, 24, 0, 0]);
  const [isRevealed, setIsRevealed] = useState(false);
  useMotionValueEvent(contentOpacity, "change", (value) => setIsRevealed(value > 0.5));
  const isOpen = !!shouldReduceMotion || isRevealed;

  return (
    <section
      ref={sectionRef}
      style={{ height: `${shouldReduceMotion ? 100 : scrollScreens * 100}svh` }}
      className={cn("relative bg-stone-50", className)}
    >
      <div ref={stageRef} className="sticky top-0 flex h-svh items-center justify-center overflow-hidden px-5">
        <h1 className="relative z-10 flex flex-col items-center gap-4 text-center text-5xl font-semibold tracking-tighter text-neutral-950 sm:flex-row sm:gap-6 sm:text-7xl lg:text-8xl">
          <motion.span style={{ x: startX, opacity: titleOpacity }}>{titleStart}</motion.span>
          <span ref={slotRef} aria-hidden className="h-20 w-36 shrink-0 sm:h-24 sm:w-40 lg:h-28 lg:w-48" />
          <motion.span style={{ x: endX, opacity: titleOpacity }}>{titleEnd}</motion.span>
        </h1>
        <motion.div style={{ clipPath, WebkitClipPath: clipPath }} className="absolute inset-0">
          <div className="relative flex h-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-blue-700 via-blue-700 to-slate-950 px-5 text-center text-white">
            <div aria-hidden className="absolute inset-0 flex items-center justify-center">
              {RING_SIZES.map((size) => (
                <span key={size} className={cn("absolute rounded-full border border-white/15", size)} />
              ))}
              <span className="size-3 rounded-full bg-white shadow-lg" />
            </div>
            <motion.div
              inert={!isOpen}
              style={{ opacity: contentOpacity, y: contentY }}
              className="relative flex max-w-2xl flex-col items-center gap-6"
            >
              <p aria-hidden className="font-serif text-5xl tracking-tight italic sm:text-7xl">
                {titleStart} {titleEnd}
              </p>
              <p className="max-w-lg text-lg text-white/80">{description}</p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <a
                  href={primaryCta.href}
                  className="inline-flex h-11 items-center rounded-lg bg-white px-5 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-50"
                >
                  {primaryCta.label} <span aria-hidden className="ml-2">→</span>
                </a>
                {secondaryCta && (
                  <a
                    href={secondaryCta.href}
                    className="inline-flex h-11 items-center rounded-lg px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                  >
                    {secondaryCta.label}
                  </a>
                )}
              </div>
            </motion.div>
          </div>
        </motion.div>
        <motion.p
          style={{ opacity: titleOpacity }}
          className="absolute bottom-8 inline-flex items-center gap-2 text-xs text-neutral-500"
        >
          <span aria-hidden className="animate-bounce motion-reduce:animate-none">↓</span>
          Scroll to open
        </motion.p>
      </div>
    </section>
  );
}

export default ApertureScroll;

