// @ts-nocheck
// TeamFan, by vovalopuh13: https://21st.dev/@vovalopuh13/components/cd-team-fan
// Borrowed from 21st.dev and fitted to this page. The credits are in docs/03-design/COMPONENTS.md.
"use client"
import * as React from "react"
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from "framer-motion"
import { Moon, Sun, X } from "lucide-react"
import { cn } from "@/lib/utils"

export interface TeamMember {
  id: string
  name: string
  role: string
  bio: string
  /** Up to three meters shown on the back of the card, value 0-100. */
  skills: { label: string; value: number }[]
  topics?: string[]
  avatarUrl?: string
  /** Index into the built-in artwork palettes (0-4). */
  art?: number
  /** Broader group used for the filter row, e.g. a department. Falls back to role when omitted. */
  team?: string
}
export interface TeamFanProps {
  members: TeamMember[]
  title?: string
  /** "system" follows prefers-color-scheme until the toggle is pressed. */
  theme?: "system" | "light" | "dark"
  /** Hex used for the background glow accent; exposed so it never has to be a raw literal in a consumer's override. */
  accentColor?: string
  onSelect?: (id: string | null) => void
  className?: string
}

const ART = [["#e2562a", "#ffb08a", "#1b3a6b"], ["#1d3f78", "#5a8fd6", "#f2a07f"], ["#c8431a", "#ff8f63", "#102a52"], ["#2c5aa0", "#9cc0f0", "#d9532a"], ["#f07a4d", "#ffd0b8", "#173867"]]
const CW = 210, CH = 280, FAN_SCALE = 0.68

function Portrait({ n, src }: { n: number; src?: string }) {
  const [a, b, c] = ART[n % ART.length]
  if (src) return <img src={src} alt="" className="size-full object-cover" />
  return (
    <svg viewBox="0 0 200 170" className="size-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs><linearGradient id={`pg${n}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs>
      <rect width="200" height="170" fill={`url(#pg${n})`} />
      <circle cx={n % 2 ? 40 : 160} cy="38" r="52" fill="#fff" opacity=".14" />
      <path d={`M${30 + n * 6} 170c4-44 34-58 70-58s66 14 70 58z`} fill={c} />
      <circle cx="100" cy="76" r="30" fill={c} />
      <path d="M70 70c2-26 18-34 34-32 16 2 28 14 26 32-12-14-30-18-60 0z" fill="#fff" opacity=".22" />
    </svg>
  )
}

function useDark(theme: "system" | "light" | "dark") {
  const [dark, setDark] = React.useState(theme === "dark")
  React.useEffect(() => {
    if (theme !== "system") { setDark(theme === "dark"); return }
    const m = window.matchMedia("(prefers-color-scheme: dark)"); setDark(m.matches)
    const f = (e: MediaQueryListEvent) => setDark(e.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f)
  }, [theme])
  return [dark, setDark] as const
}

interface CardProps { m: TeamMember; i: number; rank: number; count: number; selected: boolean; anySelected: boolean; hx: MotionValue<number>; amp: MotionValue<number>; reduce: boolean; z: number; onPick: () => void; onClose: () => void; onKey: (e: React.KeyboardEvent) => void }
function Card({ m, i, rank, count, selected, anySelected, hx, amp, reduce, z, onPick, onClose, onKey }: CardProps) {
  const step = anySelected ? 14 : 12.5
  const theta = (rank - (count - 1) / 2) * step
  const rad = (theta * Math.PI) / 180, R = 400
  const baseX = reduce ? (rank - (count - 1) / 2) * 120 : R * Math.sin(rad)
  const baseY = reduce ? 0 : R * (1 - Math.cos(rad))
  const bx = React.useRef(baseX); bx.current = baseX
  const off = React.useRef(selected || reduce); off.current = selected || reduce
  const lift = useTransform([hx, amp] as MotionValue<number>[], ([h, a]: number[]) => (off.current ? 0 : -a * 44 * Math.exp(-(((h - bx.current) / 80) ** 2))))
  const push = useTransform([hx, amp] as MotionValue<number>[], ([h, a]: number[]) => (off.current ? 0 : a * 34 * Math.sign(bx.current - h) * Math.exp(-(((h - bx.current) / 120) ** 2))))
  const [flipped, setFlipped] = React.useState(false)
  React.useEffect(() => { setFlipped(selected) }, [selected])
  const spring = reduce ? { duration: 0.2 } : { type: "spring" as const, stiffness: 170, damping: 20 }
  return (
    <motion.li className="absolute bottom-0 left-1/2 list-none" style={{ width: CW, height: CH, marginLeft: -CW / 2, zIndex: selected ? 200 : z }}
      animate={{ x: selected ? 0 : baseX, y: selected ? -188 : (anySelected ? 26 : -4) + baseY, scale: selected ? 1 : FAN_SCALE, rotate: selected || reduce ? 0 : theta }} transition={spring}>
      <motion.div className="relative size-full" style={{ transformStyle: "preserve-3d", perspective: 900, x: push, y: lift }} animate={{ rotateY: reduce ? 0 : flipped ? 180 : 0 }} transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 16 }}>
        {/* front */}
        <button type="button" data-fan={i} onClick={onPick} onKeyDown={onKey} aria-expanded={selected} aria-label={`${m.name}, ${m.role}. Open profile`} tabIndex={selected ? -1 : 0}
          className={cn("absolute inset-0 overflow-hidden rounded-3xl border border-border bg-card text-left shadow-[0_24px_40px_-22px_color-mix(in_oklab,var(--primary)_65%,transparent)] outline-none transition-[box-shadow] [backface-visibility:hidden] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring", reduce && selected && "invisible")}>
          <div className="h-[68%]"><Portrait n={m.art ?? i} src={m.avatarUrl} /></div>
          <div className="px-4 pt-3"><p className="text-[19px] font-semibold leading-tight tracking-tight">{m.name.split(" ")[0]}<br />{m.name.split(" ").slice(1).join(" ")}</p><p className="mt-0.5 text-sm text-muted-foreground">{m.role}</p></div>
        </button>
        {/* back */}
        <div aria-hidden={!selected} className="absolute inset-0 flex flex-col overflow-hidden rounded-3xl border border-primary/40 bg-card p-4 [backface-visibility:hidden] [transform:rotateY(180deg)]" style={reduce ? { transform: "none", opacity: selected ? 1 : 0, pointerEvents: selected ? "auto" : "none" } : undefined}>
          <div className="flex items-start justify-between gap-2">
            <div><p className="text-lg font-semibold leading-tight">{m.name}</p><p className="text-sm font-medium text-primary">{m.role}</p></div>
            <button type="button" tabIndex={selected ? 0 : -1} onClick={onClose} aria-label="Close profile" className="-mr-1 -mt-1 grid size-11 shrink-0 place-items-center rounded-full outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"><X className="size-4" aria-hidden /></button>
          </div>
          <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">{m.bio}</p>
          <ul className="mt-3 space-y-2">
            {m.skills.slice(0, 3).map((s, k) => (
              <li key={s.label}>
                <div className="flex justify-between text-xs font-medium"><span>{s.label}</span><span className="tabular-nums text-muted-foreground">{s.value}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" role="presentation"><motion.div className="h-full rounded-full bg-primary" initial={false} animate={{ width: selected ? `${s.value}%` : "0%" }} transition={{ delay: selected ? 0.35 + k * 0.1 : 0, type: "spring", stiffness: 90, damping: 16 }} /></div>
              </li>
            ))}
          </ul>
          {m.topics && <div className="mt-auto flex flex-wrap gap-1.5 pt-2">{m.topics.map((t) => <span key={t} className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t}</span>)}</div>}
        </div>
      </motion.div>
    </motion.li>
  )
}

export function TeamFan({ members, title = "Meet the team", theme = "system", accentColor = "#3a6fb0", onSelect, className }: TeamFanProps) {
  const reduce = !!useReducedMotion()
  const [dark, setDark] = useDark(theme)
  const [sel, setSel] = React.useState<string | null>(null)
  const [near, setNear] = React.useState(-1)
  const [group, setGroup] = React.useState<string | null>(null)
  const stage = React.useRef<HTMLUListElement>(null)
  const hx = useSpring(useMotionValue(0), { stiffness: 220, damping: 24 })
  const amp = useSpring(useMotionValue(0), { stiffness: 200, damping: 26 })
  const groupOf = (m: TeamMember) => m.team ?? m.role
  const groups = React.useMemo(() => Array.from(new Set(members.map(groupOf))), [members])
  const visible = React.useMemo(() => (group ? members.filter((m) => groupOf(m) === group) : members), [members, group])
  React.useEffect(() => { if (sel && !visible.some((m) => m.id === sel)) { setSel(null); onSelect?.(null) } }, [visible, sel, onSelect])
  const count = sel ? visible.length - 1 : visible.length
  const rankOf = (i: number) => (sel && visible.findIndex((m) => m.id === sel) < i ? i - 1 : i)
  const pick = (id: string | null) => { setSel(id); onSelect?.(id) }
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || reduce) return
    const b = e.currentTarget.getBoundingClientRect(); const px = e.clientX - (b.left + b.width / 2)
    hx.set(px); amp.set(1)
    let best = -1, bd = 1e9
    visible.forEach((m, i) => { if (m.id === sel) return; const th = ((rankOf(i) - (count - 1) / 2) * (sel ? 14 : 12.5) * Math.PI) / 180; const d = Math.abs(px - 400 * Math.sin(th)); if (d < bd) { bd = d; best = i } })
    setNear(best)
  }
  const leave = () => { amp.set(0); setNear(-1) }
  const key = (i: number) => (e: React.KeyboardEvent) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
    if (dir) { e.preventDefault(); let j = i + dir; if (visible[j]?.id === sel) j += dir; stage.current?.querySelector<HTMLElement>(`[data-fan="${j}"]`)?.focus() }
  }
  React.useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Escape" && sel) { const id = sel; pick(null); requestAnimationFrame(() => stage.current?.querySelector<HTMLElement>(`[data-fan="${visible.findIndex((m) => m.id === id)}"]`)?.focus()) } }
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f)
  })
  const btn = "grid size-11 place-items-center rounded-full border border-border bg-card outline-none transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
  const chip = (active: boolean) => cn("rounded-full border px-3 py-1 text-xs font-medium outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", active ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted")
  return (
    <div data-theme="terra" className={cn(dark && "dark", "w-full max-w-xl")} style={{ "--tf-accent": accentColor } as React.CSSProperties}>
      <section aria-label={title} className={cn("relative w-full overflow-hidden rounded-3xl border border-border bg-background p-5 text-foreground", className)}>
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(70% 55% at 50% 100%, color-mix(in oklab, var(--primary) 20%, transparent), transparent), radial-gradient(60% 40% at 50% 0%, color-mix(in oklab, var(--tf-accent) 16%, transparent), transparent)" }} />
        <div className="relative flex items-center justify-between">
          <div><h2 className="text-lg font-semibold tracking-tight">{title}</h2><p className="text-sm text-muted-foreground" aria-live="polite">{sel ? members.find((m) => m.id === sel)?.name : group ? `Showing ${visible.length} of ${members.length}` : "Pick a card to meet someone"}</p></div>
          <button type="button" aria-pressed={dark} aria-label="Dark theme" onClick={() => setDark((v) => !v)} className={btn}>{dark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}</button>
        </div>
        {groups.length > 1 && (
          <div role="group" aria-label="Filter by team" className="relative mt-3 flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={group === null} onClick={() => setGroup(null)} className={chip(group === null)}>
              All <span className="tabular-nums opacity-70">{members.length}</span>
            </button>
            {groups.map((g) => (
              <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup((cur) => (cur === g ? null : g))} className={chip(group === g)}>
                {g} <span className="tabular-nums opacity-70">{members.filter((m) => groupOf(m) === g).length}</span>
              </button>
            ))}
          </div>
        )}
        <ul ref={stage} onPointerMove={move} onPointerLeave={leave} className="relative mt-2 h-[30rem] select-none" style={{ perspective: 1200 }}>
          {visible.map((m, i) => (
            <Card key={m.id} m={m} i={i} rank={rankOf(i)} count={count} selected={sel === m.id} anySelected={!!sel} hx={hx} amp={amp} reduce={reduce} z={near === i ? 90 : rankOf(i)}
              onPick={() => pick(sel === m.id ? null : m.id)} onClose={() => pick(null)} onKey={key(i)} />
          ))}
        </ul>
      </section>
    </div>
  )
}

