// The bar: morphs into a small floating capsule while you read on, and opens again on the way back up.
// After "Morphing Scroll Navbar" (21st.dev 27428), with the dot clock of 54228 and the sound bars of Skiper 25.
import { useEffect, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import { DotTime } from "./DotTime.tsx";

export type BarProps = { repo: string; links: { label: string; href: string }[] };

function SoundBars() {
  const [on, setOn] = useState(false);
  const [heights, setHeights] = useState([0.1, 0.1, 0.1, 0.1, 0.1]);
  useEffect(() => {
    const hear = (event: Event): void => setOn((event as CustomEvent<boolean>).detail);
    addEventListener("noctule:sound", hear);
    return () => removeEventListener("noctule:sound", hear);
  }, []);
  useEffect(() => {
    if (!on) {
      setHeights([0.1, 0.1, 0.1, 0.1, 0.1]);
      return;
    }
    const timer = setInterval(() => setHeights(Array.from({ length: 5 }, () => Math.random() * 0.8 + 0.2)), 140);
    return () => clearInterval(timer);
  }, [on]);
  return (
    <button type="button" className="bar-sound" aria-pressed={on} onClick={() => dispatchEvent(new CustomEvent("noctule:ask-sound", { detail: !on }))}>
      <span className="bar-bars" aria-hidden="true">
        {heights.map((height, at) => (
          <motion.i key={at} initial={false} animate={{ height: Math.max(3, height * 16) }} transition={{ type: "spring", stiffness: 300, damping: 14 }} />
        ))}
      </span>
      <span>{on ? "Sound on" : "Turn on sound"}</span>
    </button>
  );
}

export function Bar({ repo, links }: BarProps) {
  const [atTop, setAtTop] = useState(true);
  const [down, setDown] = useState(false);
  const [here, setHere] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    let lastY = scrollY;
    let frame = 0;
    // Where the parts begin is measured when the page changes its size, not while you scroll.
    let tops: { href: string; top: number }[] = [];
    const measure = (): void => {
      tops = links.flatMap(({ href }) => {
        const part = href.startsWith("#") ? document.getElementById(href.slice(1)) : null;
        return part === null ? [] : [{ href, top: part.getBoundingClientRect().top + scrollY }];
      });
    };
    const update = (): void => {
      frame = 0;
      const y = scrollY;
      setAtTop(y < 8);
      if (y - lastY > 4) setDown(true);
      else if (y - lastY < -4) setDown(false);
      const marker = y + innerHeight * 0.4;
      let next = "";
      for (const part of tops) if (part.top <= marker) next = part.href;
      setHere(next);
      lastY = y;
    };
    const onScroll = (): void => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    const size = new ResizeObserver(() => {
      measure();
      onScroll();
    });
    size.observe(document.body);
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      size.disconnect();
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [links]);
  return (
    <MotionConfig reducedMotion="user">
      <header className="bar" data-floating={!atTop} data-compact={!atTop && down}>
        <div className="bar-shell">
          <a className="bar-brand" href="#top">
            Noctule
          </a>
          <DotTime />
          <nav aria-label="Page">
            {links.map((link) => (
              <a key={link.href} href={link.href} aria-current={here === link.href ? "location" : undefined}>
                {link.label}
              </a>
            ))}
          </nav>
          <div className="bar-acts">
            {ready && <SoundBars />}
            <a className="bar-code" href={repo}>
              Code
            </a>
          </div>
        </div>
      </header>
    </MotionConfig>
  );
}
