// The seven as a hand of cards. Turn one to read what it may do and what it can't.
// Fitted from "Team fan" by vovalopuh13 (21st.dev/@vovalopuh13/components/cd-team-fan).
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { type MotionValue, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";

type Member = { id: string; name: string; on: string; can: string; cannot: string };
// Word for word what docs/_shared/CANON.md allows each of them.
const CREW: Member[] = [
  { id: "eye", name: "Eye", on: "Plain code", can: "Use the mouse, read saved values, take pictures", cannot: "See the code or have an opinion" },
  { id: "ear", name: "Ear", on: "Omega agent, real Orca", can: "Press keys and hear speech", cannot: "See the screen, the code or the secret test" },
  { id: "scout", name: "Scout", on: "Omega agent", can: "Read code, hints and SonarQube issues", cannot: "Use the app or change code" },
  { id: "hands", name: "Hands", on: "Tirion", can: "Change the app’s code", cannot: "Touch git, tokens or the gate, or see the secret test" },
  { id: "referee", name: "Referee", on: "Plain code", can: "Replay keys, compare, decide", cannot: "Ask a model" },
  { id: "gate", name: "Gate", on: "SonarQube Cloud", can: "Pass or refuse a commit", cannot: "Be set up by the crew" },
  { id: "night-desk", name: "Night Desk", on: "Plain code", can: "Open pull requests and write the report", cannot: "Approve anything" },
];

const STEP = 8.6;
const RADIUS = 980;

type CardProps = { m: Member; i: number; open: boolean; hx: MotionValue<number>; amp: MotionValue<number>; still: boolean; near: boolean; onPick: () => void; onKey: (event: KeyboardEvent) => void };
function Card({ m, i, open, hx, amp, still, near, onPick, onKey }: CardProps) {
  const theta = (i - (CREW.length - 1) / 2) * STEP;
  const rad = (theta * Math.PI) / 180;
  const x = RADIUS * Math.sin(rad);
  const y = RADIUS * (1 - Math.cos(rad));
  const quiet = open || still;
  const lift = useTransform([hx, amp] as MotionValue<number>[], ([h = 0, a = 0]: number[]) => (quiet ? 0 : -a * 36 * Math.exp(-(((h - x) / 110) ** 2))));
  const push = useTransform([hx, amp] as MotionValue<number>[], ([h = 0, a = 0]: number[]) => (quiet ? 0 : a * 26 * Math.sign(x - h) * Math.exp(-(((h - x) / 170) ** 2))));
  return (
    <motion.li
      className="fan-card"
      style={{ zIndex: open ? 50 : near ? 40 : i }}
      initial={false}
      animate={{ x, y: open ? y - 48 : y, rotate: open ? 0 : theta, scale: open ? 1.12 : 1 }}
      transition={still ? { duration: 0 } : { type: "spring", stiffness: 170, damping: 20 }}
    >
      <motion.button
        type="button"
        data-fan={i}
        aria-expanded={open}
        onClick={onPick}
        onKeyDown={onKey}
        style={{ x: push, y: lift }}
        initial={false}
        animate={{ rotateY: open ? 180 : 0 }}
        transition={still ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 16 }}
      >
        <span className="fan-front" aria-hidden={open}>
          <img src={`/crew/${m.id}.webp`} alt="" loading="lazy" width="420" height="440" />
          <b>{m.name}</b>
          <small>{m.on}</small>
        </span>
        <span className="fan-back" aria-hidden={!open}>
          <b>{m.name}</b>
          <small>May</small>
          <span>{m.can}</span>
          <small>Never</small>
          <span>{m.cannot}</span>
        </span>
      </motion.button>
    </motion.li>
  );
}

export function CrewFan() {
  const still = useReducedMotion() ?? false;
  const [open, setOpen] = useState<number | null>(null);
  const [near, setNear] = useState(-1);
  const stage = useRef<HTMLUListElement>(null);
  const hx = useSpring(useMotionValue(0), { stiffness: 220, damping: 24 });
  const amp = useSpring(useMotionValue(0), { stiffness: 200, damping: 26 });
  const move = (event: PointerEvent): void => {
    if (event.pointerType !== "mouse" || still) return;
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - (box.left + box.width / 2);
    hx.set(px);
    amp.set(1);
    setNear(Math.max(0, Math.min(CREW.length - 1, Math.round((Math.asin(Math.max(-1, Math.min(1, px / RADIUS))) * 180) / Math.PI / STEP + (CREW.length - 1) / 2))));
  };
  const onKey = (i: number) => (event: KeyboardEvent): void => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step !== 0) {
      event.preventDefault();
      stage.current?.querySelector<HTMLElement>(`[data-fan="${i + step}"]`)?.focus();
    }
    if (event.key === "Escape") setOpen(null);
  };
  return (
    <ul
      ref={stage}
      className="fan"
      onPointerMove={move}
      onPointerLeave={() => {
        amp.set(0);
        setNear(-1);
      }}
    >
      {CREW.map((m, i) => (
        <Card key={m.id} m={m} i={i} open={open === i} hx={hx} amp={amp} still={still} near={near === i} onPick={() => setOpen(open === i ? null : i)} onKey={onKey(i)} />
      ))}
    </ul>
  );
}
