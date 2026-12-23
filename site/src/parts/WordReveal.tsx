// Words that light up as you read on. After "Scroll word reveal" by Motion (21st.dev 24525).
import { Fragment, useRef } from "react";
import { motion, type MotionValue, useReducedMotion, useScroll, useTransform } from "motion/react";

const SPAN = 0.8;
const WINDOW = 0.12;

function Word({ children, progress, index, count, still }: { children: string; progress: MotionValue<number>; index: number; count: number; still: boolean }) {
  const start = count <= 1 ? 0 : (index / (count - 1)) * SPAN;
  const opacity = useTransform(progress, (value) => 0.14 + 0.86 * Math.min(1, Math.max(0, (value - start) / WINDOW)));
  return <motion.span style={still ? undefined : { opacity }}>{children}</motion.span>;
}

export function WordReveal({ text }: { text: string }) {
  const target = useRef<HTMLDivElement>(null);
  const still = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target, offset: ["start 0.75", "end 0.62"] });
  const words = text.split(" ");
  return (
    <div ref={target} className="reveal">
      <p className="unseen">{text}</p>
      <p aria-hidden="true">
        {words.map((word, index) => (
          <Fragment key={`${word}-${index}`}>
            <Word progress={scrollYProgress} index={index} count={words.length} still={still}>
              {word}
            </Word>{" "}
          </Fragment>
        ))}
      </p>
    </div>
  );
}
