// The way to the voice, right beside the words it says. A browser lets a page speak only after a click.
import { useEffect, useRef, useState } from "react";
import { sound } from "../story/sound.ts";

export const askSound = (on: boolean): void => void dispatchEvent(new CustomEvent("noctule:ask-sound", { detail: on }));

export function useSound(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const hear = (event: Event): void => setOn((event as CustomEvent<boolean>).detail);
    addEventListener("noctule:sound", hear);
    return () => removeEventListener("noctule:sound", hear);
  }, []);
  return on;
}

export function HearIt({ label, onClick }: { label: string; onClick: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  // The voice is fetched when this comes near, so that a click is answered at once.
  useEffect(() => {
    if (button.current === null) return;
    const near = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting !== true) return;
      sound.soon();
      near.disconnect();
    }, { rootMargin: "100% 0px" });
    near.observe(button.current);
    return () => near.disconnect();
  }, []);
  return (
    <button ref={button} type="button" className="hear-it" onClick={onClick}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 7.5v5h3l4 3.5v-12l-4 3.5zM13 7a4 4 0 0 1 0 6M15.3 4.6a7.5 7.5 0 0 1 0 10.8" />
      </svg>
      {label}
    </button>
  );
}
