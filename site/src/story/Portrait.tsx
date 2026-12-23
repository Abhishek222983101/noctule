import type { ReactNode } from "react";

// Seven small cut-paper pictures. Each shows the sense that is missing. The words next to them say the same.
const DRAWN: Record<string, ReactNode> = {
  Eye: (
    <>
      <path className="b" d="M10 40 Q50 8 90 40 Q50 72 10 40Z" />
      <circle className="c" cx="50" cy="40" r="15" />
      <circle className="d" cx="50" cy="40" r="7" />
      <path className="a" d="M66 46 l0 24 6-6 5 11 5-2-5-11 9-1z" />
    </>
  ),
  Ear: (
    <>
      <path className="c" d="M34 62 Q24 50 26 34 Q30 12 52 12 Q74 14 73 34 Q72 46 62 52 Q56 58 56 66 Q50 76 40 70z" />
      <path className="d" d="M38 36 Q40 22 52 22 Q63 24 62 34 Q58 40 52 42 Q46 46 50 54 Q42 52 38 36z" />
      <path className="s" d="M80 24 q8 16 0 32 M88 16 q13 24 0 48" />
      <path className="r" d="M8 14 L30 8 M8 22 L26 18" />
    </>
  ),
  Scout: (
    <>
      <path className="b" d="M12 18 l30-6 3 20-30 6z M56 10 l30 5-4 20-29-5z M34 48 l32-3 2 21-32 3z" />
      <path className="r" d="M28 26 L70 24 L52 58 Z" />
      <circle className="c" cx="28" cy="26" r="4" />
      <circle className="c" cx="70" cy="24" r="4" />
      <circle className="c" cx="52" cy="58" r="4" />
    </>
  ),
  Hands: (
    <>
      <path className="b" d="M10 50 h80 l6 20 H4z" />
      <path className="a" d="M18 54h9v5h-9z M31 54h9v5h-9z M44 54h9v5h-9z M57 54h9v5h-9z M70 54h9v5h-9z M28 62h42v5H28z" />
      <path className="c" d="M22 48 Q18 22 30 24 L34 42 L36 16 Q42 12 43 18 L44 44z M78 48 Q82 22 70 24 L66 42 L64 16 Q58 12 57 18 L56 44z" />
    </>
  ),
  Referee: (
    <>
      <path className="b" d="M22 8 h46 l12 12 v52 H22z" />
      <path className="d" d="M68 8 l12 12 H68z" />
      <path className="s" d="M32 24h24 M32 34h36 M32 44h36 M32 54h20" />
      <path className="c" d="M62 46 h14 v10 h6 v8 H56 v-8 h6z" />
      <path className="r" d="M54 70 h30" />
    </>
  ),
  Gate: (
    <>
      <path className="b" d="M8 74 V26 Q50 -8 92 26 V74 H82 V32 Q50 8 18 32 V74z" />
      <path className="s" d="M28 28 V74 M39 22 V74 M50 20 V74 M61 22 V74 M72 28 V74 M20 46 H80 M20 62 H80" />
      <circle className="c" cx="50" cy="52" r="8" />
    </>
  ),
  "Night Desk": (
    <>
      <path className="c" d="M6 56 h88 v7 H6z M14 63 h7 v14 h-7z M79 63 h7 v14 h-7z" />
      <path className="b" d="M30 50 l34-5 2 6-34 5z M28 42 l36-2 1 6-36 2z M31 33 l34 1 0 6-34-1z" />
      <path className="d" d="M74 56 V34 l-8-9 4-4 10 12 v23z" />
      <path className="a" d="M60 24 l12-10 8 9z" />
    </>
  ),
};

export function Portrait({ of }: { of: string }) {
  return (
    <svg className="portrait" viewBox="0 0 100 80" aria-hidden="true">
      {DRAWN[of]}
    </svg>
  );
}
