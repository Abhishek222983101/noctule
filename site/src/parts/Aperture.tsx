// A window between two halves of a sentence that opens to fill the screen.
// Fitted from "Aperture scroll hero" by deliverwebsite (21st.dev/@deliverwebsite/components/aperture-scroll-hero).
import { type RefObject, useEffect, useRef } from "react";
import { cubicBezier, type MotionValue, motion, useMotionValue, useReducedMotion, useScroll, useTransform } from "motion/react";

const OPEN_BY = 0.82;
const OPEN_EASE = cubicBezier(0.76, 0, 0.24, 1);

type Inset = { top: number; right: number; bottom: number; left: number };

// The clip starts as the hole in the headline and ends as the whole stage.
function useAperture(stageRef: RefObject<HTMLElement | null>, slotRef: RefObject<HTMLElement | null>, openness: MotionValue<number>): MotionValue<string> {
  const slot = useMotionValue<Inset | null>(null);
  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null) return;
    const measure = () => {
      const box = stage.getBoundingClientRect();
      const hole = slotRef.current?.getBoundingClientRect();
      if (hole === undefined) return;
      slot.set({ top: hole.top - box.top, right: box.right - hole.right, bottom: box.bottom - hole.bottom, left: hole.left - box.left });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [stageRef, slotRef, slot]);
  return useTransform(() => {
    // Both are read every time: Motion only follows the values it saw on the first run.
    const inset = slot.get();
    const closed = 1 - openness.get();
    if (inset === null) return "inset(50%)";
    return `inset(${inset.top * closed}px ${inset.right * closed}px ${inset.bottom * closed}px ${inset.left * closed}px round ${4 * closed}px)`;
  });
}

export function Aperture({ start, end }: { start: string; end: string }) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLSpanElement>(null);
  const still = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  const shut = useMotionValue(0);
  const openness = useTransform(still ? shut : scrollYProgress, [0.08, OPEN_BY], [0, 1], { ease: OPEN_EASE });
  const clipPath = useAperture(stageRef, slotRef, openness);
  const left = useTransform(openness, [0, 1], ["0vw", "-40vw"]);
  const right = useTransform(openness, [0, 1], ["0vw", "40vw"]);
  const fade = useTransform(openness, [0, 0.7], [1, 0]);
  const bars = useTransform(openness, [0, 0.25], [1, 0]);
  return (
    <div ref={sectionRef} className="aperture" data-still={still}>
      <div ref={stageRef} className="aperture-stage">
        <h2>
          <motion.span style={{ x: left, opacity: fade }}>{start}</motion.span>{" "}
          <span ref={slotRef} className="aperture-slot" aria-hidden="true">
            <motion.i style={{ opacity: bars }} />
          </span>{" "}
          <motion.span style={{ x: right, opacity: fade }}>{end}</motion.span>
        </h2>
        <motion.div className="aperture-day" style={{ clipPath }} aria-hidden="true" />
      </div>
    </div>
  );
}
