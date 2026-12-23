// The clock of the night, on a board of small lamps. The dot font is from "Dot Matrix Clock" (21st.dev 54228).
import { useEffect, useState } from "react";

const GLYPHS: Record<string, string[]> = {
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
};
const TALL = 7;

export function DotTime() {
  const [time, setTime] = useState("23:00");
  useEffect(() => {
    const hear = (event: Event): void => setTime((event as CustomEvent<string>).detail);
    addEventListener("noctule:clock", hear);
    return () => removeEventListener("noctule:clock", hear);
  }, []);
  let x = 0;
  const dots = [...time].flatMap((sign, place) => {
    const glyph = GLYPHS[sign] ?? [];
    const from = x;
    const wide = glyph[0]?.length ?? 0;
    x += wide + 1;
    return Array.from({ length: wide * TALL }, (_, n) => {
      const column = n % wide;
      const row = Math.floor(n / wide);
      return <circle key={`${place}-${n}`} cx={(from + column) * 3 + 1.5} cy={row * 3 + 1.5} r={1.15} data-lit={glyph[row]?.[column] === "#"} />;
    });
  });
  return (
    <p className="dot-time">
      <span className="unseen">The night so far: </span>
      <time className="unseen">{time}</time>
      <svg viewBox="0 0 75 21" aria-hidden="true">
        {dots}
      </svg>
    </p>
  );
}
