// @ts-nocheck
// Bubble, by keyframery: https://21st.dev/@keyframery/components/keyframery-bubble
// Borrowed from 21st.dev and fitted to this page. The credits are in docs/03-design/COMPONENTS.md.
"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { animateIn, type ChangeDetails, createChange, css, definePrimitive, elements } from "@ui-sdk/core"
import { createParts } from "@ui-sdk/react/primitive"

// ---- inlined from registry/components/keyframery/core/agent-content-core.ts ----
/* Read-only content for the agent bridge. Field values belong to their own SDK components;
   decorative, hidden and secret descendants must not leak through a parent's readable content. */
const omitted = 'script, style, template, input, textarea, select, [aria-hidden="true"], [hidden], [inert], [data-agent-hidden]'

function readAgentContent(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ""
  if (!(node instanceof Element) || node.matches(omitted)) return ""
  const style = node.ownerDocument.defaultView?.getComputedStyle(node)
  if (style?.display === "none" || style?.visibility === "hidden" || style?.visibility === "collapse") return ""
  if (node.hasAttribute("data-agent-secret")) return "[redacted]"
  /* Inline pieces join as written ("€1,284, so"), block-level ones on their own, so a sentence with a
     <strong> or a link inside reads as one sentence and separate blocks don't run together. */
  let text = ""
  let previousBlock = false
  for (const child of Array.from(node.childNodes)) {
    const part = readAgentContent(child)
    if (!part) continue
    const block = child instanceof Element && !(child.ownerDocument.defaultView?.getComputedStyle(child).display ?? "inline").startsWith("inline")
    text += text && (block || previousBlock) ? ` ${part}` : part
    previousBlock = block
  }
  return text
}

/** Keep rendered content in primitive state without adding a writable agent action. */
function bindAgentContent(el: HTMLElement, write: (content: string) => void) {
  let previous: string | undefined
  const update = () => {
    const content = readAgentContent(el).replace(/\s+/g, " ").trim()
    if (content === previous) return
    previous = content
    write(content)
  }
  update()
  const observer = new MutationObserver(update)
  observer.observe(el, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["aria-hidden", "hidden", "inert", "data-agent-hidden", "data-agent-secret", "class", "style"],
  })
  return () => observer.disconnect()
}

export { bindAgentContent }
// ---- inlined from registry/components/keyframery/core/message-scroller-core.ts ----
/** What the scroller reads from the scroll area it follows: UI SDK's scroll-area controller. */
type MessageScrollerScroller = {
  scrollToEnd(options?: { behavior?: "instant" | "smooth" }): void
  isAtEnd(): boolean
  isSticking(): boolean
}

/* None of these is in the shared vocabulary: a message arrived while the reader was away, the
   reader asked for the end, the reader scrolled back down by themselves. */
type MessageScrollerUnreadReason = "item-arrived" | "scroll-to-end" | "scroll"

type MessageScrollerOptions = {
  /** The scroll area's controller, from `createScrollAreaController()`. */
  scroller?: MessageScrollerScroller
  /** How many messages arrived while the reader was away from the end. */
  unread?: number
  defaultUnread?: number
  onUnreadChange?: (unread: number, details: ChangeDetails<MessageScrollerUnreadReason>) => void
}

type MessageScrollerState = {
  unread: number
  /** False until the first frame after the scroller binds: what is there by then is history. */
  ready: boolean
  /** The items that were there when the scroller first showed. */
  history: string[]
}

/* Elements that have played their entrance. A binding can run again for the same element (React's
   strict mode, a re-render with new part props), and the entrance must not replay. */
const entered = new WeakSet<HTMLElement>()

/** Plays a part's entrance (`data-starting-style` for its first frame) once per element, unless it
    sits in a message that was already there when its message scroller first showed. */
function enter(el: HTMLElement) {
  if (entered.has(el)) return
  entered.add(el)
  if (el.closest("[data-history]")) return
  animateIn(el)
}

const messageScroller = definePrimitive({
  name: "message-scroller",
  options: { scroller: "value", unread: "number", defaultUnread: "number", onUnreadChange: "callback" },
  controlled: ["unread"],
  state: (options: MessageScrollerOptions): MessageScrollerState => ({
    unread: options.unread ?? options.defaultUnread ?? 0,
    ready: false,
    history: [],
  }),
  sync: (options) => (options.unread === undefined ? {} : { unread: options.unread }),
  api: (context) => {
    const change = createChange(context)
    /* Items already counted or followed, so a binding that runs twice (React's strict mode, a
       remount) never counts a message twice. */
    const arrived = new Set<string>()
    const scroller = () => context.options().scroller
    /* With `stickToEnd` the view follows growth after it happens, so "at the end" right after a
       message is added reads as sticking, not as the scroll position. */
    const following = () => {
      const s = scroller()
      return s ? s.isSticking() || s.isAtEnd() : true
    }

    return {
      /** Brings the view down to the newest message and clears the unread count. */
      scrollToEnd(event?: Event) {
        scroller()?.scrollToEnd({ behavior: "smooth" })
        if (context.store.get().unread) change("unread", 0, { reason: "scroll-to-end", event })
      },
      /** The root's binding: marks the history once the first frame is out, and clears the count
          when the reader scrolls back to the end. Scroll events do not bubble, so it listens in
          the capture phase. */
      watch(el: HTMLElement) {
        const frame = requestAnimationFrame(() => {
          context.store.set({ ready: true, history: elements(context, "item").map((item) => item.key) })
        })
        const onScroll = (event: Event) => {
          if (context.store.get().unread && scroller()?.isAtEnd()) change("unread", 0, { reason: "scroll", event })
        }
        el.addEventListener("scroll", onScroll, { capture: true, passive: true })
        return () => {
          cancelAnimationFrame(frame)
          el.removeEventListener("scroll", onScroll, { capture: true })
        }
      },
      /** An item's binding: a message that arrives after the first frame plays its entrance, counts
          as unread while the reader is away, or brings the view down when it is the person's own. */
      arrive(el: HTMLElement, key: string, follow: boolean | undefined) {
        if (!context.store.get().ready) {
          /* History: remembered, so a later binding of the same item never counts it. */
          arrived.add(key)
          entered.add(el)
        } else if (!arrived.has(key)) {
          arrived.add(key)
          if (follow) scroller()?.scrollToEnd({ behavior: "smooth" })
          else if (!following()) change("unread", context.store.get().unread + 1, { reason: "item-arrived" })
        }
        enter(el)
        return () => {
          /* Forget it once it has really left, so the same message can arrive again later. */
          requestAnimationFrame(() => {
            if (!el.isConnected) arrived.delete(key)
          })
        }
      },
    }
  },
  slots: (slot) => ({
    root: slot<{}, { unread: number }>({
      state: (state) => ({ unread: state.unread }),
      attrs: (state) => ({
        "data-unread": state.unread ? String(state.unread) : undefined,
        style: css({ "--message-scroller-unread": String(state.unread) }),
      }),
      bind: (el, part) => part.api.watch(el),
    }),
    item: slot<{ value: string; follow?: boolean }, { history: boolean }>({
      props: { value: "string", follow: "boolean" },
      state: (state, part) => ({ history: !state.ready || state.history.includes(part.key) }),
      attrs: (state, part) => ({
        "data-history": !state.ready || state.history.includes(part.key) ? "" : undefined,
      }),
      bind: (el, part) => part.api.arrive(el, part.key, part.props.follow),
    }),
    /* The words on the jump-to-latest button. */
    label: slot<{}, { unread: number }>({
      state: (state) => ({ unread: state.unread }),
      attrs: (state) => ({ "data-unread": state.unread ? String(state.unread) : undefined }),
    }),
  }),
  /* Keep the unread count readable even at zero; an agent can bring the view to the end. */
  agent: { actions: ["scrollToEnd"] },
})

export { enter, messageScroller, MessageScrollerOptions, MessageScrollerScroller, MessageScrollerUnreadReason }
// ---- inlined from registry/components/keyframery/core/bubble-core.ts ----
type BubbleVariant = "default" | "secondary" | "muted" | "tinted" | "outline" | "ghost" | "destructive"

type BubbleOptions = {
  /** How the bubble is filled. */
  variant?: BubbleVariant
  /** Which side it hangs from: `"start"` for the other person, `"end"` for your own. */
  align?: "start" | "end"
}

type BubbleState = { variant: BubbleVariant; align: "start" | "end"; content: string }

const bubble = definePrimitive({
  name: "bubble",
  options: { variant: "string", align: "string" },
  state: (options: BubbleOptions): BubbleState => ({
    variant: options.variant ?? "default",
    align: options.align ?? "start",
    content: "",
  }),
  sync: (options) => ({ variant: options.variant ?? "default", align: options.align ?? "start" }),
  controlled: ["align", "content"],
  api: () => ({}),
  slots: (slot) => ({
    root: slot<{}, Pick<BubbleState, "variant" | "align">>({
      state: (state) => ({ variant: state.variant, align: state.align }),
      attrs: (state) => ({ "data-variant": state.variant, "data-align": state.align }),
      bind: (el, part) => {
        enter(el)
        return bindAgentContent(el, (content) => part.store.set({ content }))
      },
    }),
    content: slot<{}, Pick<BubbleState, "variant" | "align">>({
      state: (state) => ({ variant: state.variant, align: state.align }),
    }),
    reactions: slot<{ side?: "top" | "bottom"; align?: "start" | "end" }, { side: "top" | "bottom"; align: "start" | "end" }>({
      props: { side: "string", align: "string" },
      state: (_state, part) => ({ side: part.props.side ?? "bottom", align: part.props.align ?? "end" }),
      attrs: (_state, part) => ({ "data-side": part.props.side ?? "bottom", "data-align": part.props.align ?? "end" }),
      bind: (el) => {
        enter(el)
      },
    }),
  }),
  /* Bubble content is readable; reactions and other controls expose their own actions. */
  agent: { actions: [] },
})

const bubbleGroup = definePrimitive({
  name: "bubble-group",
  state: () => ({}),
  controlled: [],
  api: () => ({}),
  slots: (slot) => ({
    root: slot({}),
  }),
  agent: { actions: [] },
})

export { bubble, bubbleGroup, BubbleOptions, BubbleVariant }
// ---- inlined from registry/components/keyframery/primitives/bubble.tsx ----
/* UI SDK accepts a class name or a function of state; keep both working. */
function withClassPrimitivesBubble<S>(base: string, className: string | ((state: S) => string | undefined) | undefined) {
  return typeof className === "function" ? (state: S) => cn(base, className(state)) : cn(base, className)
}

const { Root: BubbleRoot, Content: BubbleContentPart, Reactions: BubbleReactionsPart } = createParts(bubble, {
  root: "div",
  content: "div",
  reactions: "div",
})
const { Root: BubbleGroupRoot } = createParts(bubbleGroup, { root: "div" })

function BubbleGroupPrimitivesBubble({ className, ...props }: React.ComponentProps<typeof BubbleGroupRoot>) {
  return (
    <BubbleGroupRoot
      className={withClassPrimitivesBubble(/* In a group, each bubble arrives a beat after the one above it. */
        "*:data-[slot=bubble]:[transition-delay:calc((min(sibling-index(),6)-1)*90ms*var(--kf-speed,1)*var(--kf-flourish,1))]", className)}
      {...props}
    />
  )
}

/* Pop. Only scale, translate, opacity and filter transition, so the delay never slows anything else. */
function BubblePrimitivesBubble({ className, ...props }: React.ComponentProps<typeof BubbleRoot>) {
  return (
    <BubbleRoot
      className={withClassPrimitivesBubble(
        cn(
          "group/bubble origin-bottom-left rtl:origin-bottom-right data-[align=end]:origin-bottom-right rtl:data-[align=end]:origin-bottom-left",
          "transition-[scale,translate,opacity,filter] duration-[calc(560ms*var(--kf-speed,1))] ease-pop",
          "data-starting-style:scale-[calc(0.95-0.35*var(--kf-flourish,1))] data-starting-style:translate-y-2 data-starting-style:opacity-0 data-starting-style:blur-[calc(6px*var(--kf-flourish,1))] data-starting-style:transition-none",
          "motion-reduce:transition-none!",
        ),
        className,
      )}
      {...props}
    />
  )
}

/* Press, for a bubble that is a button or a link (`render={<button />}`). */
function BubbleContentPrimitivesBubble({ className, ...props }: React.ComponentProps<typeof BubbleContentPart>) {
  return (
    <BubbleContentPart
      className={withClassPrimitivesBubble(
        cn(
          "[button&,a&]:transition-[scale] [button&,a&]:duration-[calc(200ms*var(--kf-speed,1))] [button&,a&]:ease-pop [button&,a&]:active:scale-[calc(1-0.03*var(--kf-flourish,1))]",
          "motion-reduce:transition-none!",
        ),
        className,
      )}
      {...props}
    />
  )
}

/* Pops in a beat after its bubble, from the edge it hangs on. */
function BubbleReactionsPrimitivesBubble({ className, ...props }: React.ComponentProps<typeof BubbleReactionsPart>) {
  return (
    <BubbleReactionsPart
      className={withClassPrimitivesBubble(
        cn(
          "data-[side=bottom]:origin-top data-[side=top]:origin-bottom",
          "transition-[scale,opacity,filter] duration-[calc(480ms*var(--kf-speed,1))] ease-pop delay-[calc(260ms*var(--kf-speed,1)*var(--kf-flourish,1))]",
          "data-starting-style:scale-[calc(0.95-0.55*var(--kf-flourish,1))] data-starting-style:opacity-0 data-starting-style:blur-[calc(3px*var(--kf-flourish,1))] data-starting-style:transition-none",
          "motion-reduce:transition-none!",
        ),
        className,
      )}
      {...props}
    />
  )
}

export { BubblePrimitivesBubble, BubbleContentPrimitivesBubble, BubbleGroupPrimitivesBubble, BubbleReactionsPrimitivesBubble }
// ---- inlined from registry/lib/keyframery.tsx ----
/** `"fast"` (0.6×), `"normal"` (1×), `"slow"` (1.4×), or any multiplier: `0.8` is 20% quicker. */
export type Speed = "fast" | "normal" | "slow" | number

export type SpeedProps = {
  /** How fast the component moves. `"fast"` (0.6×), `"normal"` (1×), `"slow"` (1.4×), or a multiplier like `0.8`. Popups follow it too. */
  speed?: Speed
}

export type MotionStyleName = "subtle" | "springy" | "calm" | "snappy" | "playful"

const presets = { fast: 0.6, normal: 1, slow: 1.4 } as const

export function speedValue(speed: Speed | undefined): number | undefined {
  if (speed === undefined) return undefined
  return typeof speed === "number" ? speed : presets[speed]
}

const SpeedContext = React.createContext<number | undefined>(undefined)

type SpeedStyle = React.CSSProperties & { "--kf-speed"?: number }

/* Wraps a component's parts. Without `speed` it adds nothing to the page. With it, a
   `display: contents` element carries the variable to the parts in place, and context carries it
   to the parts in a portal. */
export function Speed({ speed, children }: SpeedProps & { children?: React.ReactNode }) {
  const value = speedValue(speed)
  if (value === undefined) return children
  const style: SpeedStyle = { display: "contents", "--kf-speed": value }
  return (
    <SpeedContext value={value}>
      <span data-slot="speed" style={style}>
        {children}
      </span>
    </SpeedContext>
  )
}

/* For parts that render in a portal: adds the speed of the component they belong to. `style` can
   be an object or UI SDK's function of the part's state. */
export function useSpeedStyle<S>(style: S): S {
  return withSpeed(style, React.useContext(SpeedContext))
}

/* Adds a speed to a part's own `style`, for a part that takes `speed` and renders in a portal. */
export function withSpeed<S>(style: S, speed: Speed | undefined): S {
  const value = speedValue(speed)
  if (value === undefined) return style
  if (typeof style === "function")
    return ((state: unknown) => ({ "--kf-speed": value, ...(style as (s: unknown) => React.CSSProperties)(state) })) as S
  return { "--kf-speed": value, ...(style as React.CSSProperties | undefined) } as S
}

/* UI SDK parts take `children` as content or as a function of the part's state. A styled part
   that adds elements of its own (a chevron, a moving key) wraps either form with this, so the
   function form keeps working. */
export function mapChildren<State>(
  children: React.ReactNode | ((state: State) => React.ReactNode),
  wrap: (content: React.ReactNode) => React.ReactNode,
): React.ReactNode | ((state: State) => React.ReactNode) {
  return typeof children === "function" ? (state: State) => wrap(children(state)) : wrap(children)
}

/* Sets speed and motion style for the whole app, popups included. A component's own `speed` prop
   still wins inside that component. Server-rendered pages can put `data-motion` on <html> directly
   to avoid a change after hydration. */
export function KeyframeryProvider({
  speed,
  motion,
  children,
}: SpeedProps & {
  /** The motion style for the whole app: `"subtle"` (the default), `"calm"`, `"springy"`, `"snappy"` or `"playful"`. */
  motion?: MotionStyleName
  children?: React.ReactNode
}) {
  const value = speedValue(speed)
  React.useLayoutEffect(() => {
    const html = document.documentElement
    if (motion) html.setAttribute("data-motion", motion)
    if (value !== undefined) html.style.setProperty("--kf-speed", String(value))
    return () => {
      if (motion) html.removeAttribute("data-motion")
      if (value !== undefined) html.style.removeProperty("--kf-speed")
    }
  }, [motion, value])
  return children
}

/* UI SDK accepts a class name or a function of state; keep both working. */
function withClass<S>(base: string, className: string | ((state: S) => string | undefined) | undefined) {
  return typeof className === "function" ? (state: S) => cn(base, className(state)) : cn(base, className)
}

/* Each variant fills the content part; a bubble that is a button or a link darkens a touch on hover. */
const variants = [
  "data-[variant=default]:*:data-[slot=bubble-content]:bg-primary data-[variant=default]:*:data-[slot=bubble-content]:text-primary-foreground",
  "data-[variant=default]:*:data-[slot=bubble-content]:shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(0_0_0/0.12)]",
  "data-[variant=default]:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-[color-mix(in_oklab,var(--primary),var(--background)_10%)]",
  "data-[variant=secondary]:*:data-[slot=bubble-content]:bg-[var(--bubble-face,var(--message-face,var(--secondary)))] data-[variant=secondary]:*:data-[slot=bubble-content]:text-secondary-foreground",
  "data-[variant=secondary]:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-[color-mix(in_oklab,var(--secondary),var(--foreground)_5%)]",
  "data-[variant=muted]:*:data-[slot=bubble-content]:bg-[var(--bubble-face,var(--message-face,var(--muted)))] data-[variant=muted]:*:data-[slot=bubble-content]:text-[color:var(--bubble-ink,var(--foreground))]",
  "data-[variant=muted]:*:data-[slot=bubble-content]:shadow-[inset_0_0_0_1px_rgb(0_0_0/0.03)] dark:data-[variant=muted]:*:data-[slot=bubble-content]:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.04)]",
  "data-[variant=muted]:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-[color-mix(in_oklab,var(--muted),var(--foreground)_5%)]",
  "data-[variant=tinted]:*:data-[slot=bubble-content]:bg-[var(--bubble-face,var(--message-face,color-mix(in_oklab,var(--primary)_9%,var(--background))))] data-[variant=tinted]:*:data-[slot=bubble-content]:text-[color:var(--bubble-ink,var(--foreground))]",
  "dark:data-[variant=tinted]:*:data-[slot=bubble-content]:bg-[var(--bubble-face,var(--message-face,color-mix(in_oklab,var(--primary)_16%,var(--background))))]",
  "data-[variant=tinted]:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-[color-mix(in_oklab,var(--primary)_14%,var(--background))]",
  "data-[variant=outline]:*:data-[slot=bubble-content]:bg-[var(--bubble-face,var(--message-face,var(--background)))] data-[variant=outline]:*:data-[slot=bubble-content]:text-[color:var(--bubble-ink,var(--foreground))]",
  "data-[variant=outline]:*:data-[slot=bubble-content]:shadow-[0_0_0_1px_rgb(0_0_0/0.09),0_1px_2px_rgb(0_0_0/0.05)] dark:data-[variant=outline]:*:data-[slot=bubble-content]:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]",
  "data-[variant=outline]:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-[var(--bubble-face,var(--message-face,var(--muted)))]",
  "data-[variant=ghost]:max-w-full data-[variant=ghost]:*:data-[slot=bubble-content]:rounded-none data-[variant=ghost]:*:data-[slot=bubble-content]:bg-transparent data-[variant=ghost]:*:data-[slot=bubble-content]:p-0",
  "data-[variant=destructive]:*:data-[slot=bubble-content]:bg-destructive/10 data-[variant=destructive]:*:data-[slot=bubble-content]:text-destructive dark:data-[variant=destructive]:*:data-[slot=bubble-content]:bg-destructive/20",
  "data-[variant=destructive]:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-destructive/15",
]

function BubbleGroup({ speed, className, ...props }: React.ComponentProps<typeof BubbleGroupPrimitivesBubble> & SpeedProps) {
  return (
    <Speed speed={speed}>
      <BubbleGroupPrimitivesBubble
        className={withClass(
          cn(
            "flex min-w-0 flex-col gap-1",
            /* Bubbles from one sender share a run: the corners between them tuck in too. */
            "*:data-[align=start]:not-first:*:data-[slot=bubble-content]:rounded-ss-[4px] *:data-[align=start]:not-last:*:data-[slot=bubble-content]:rounded-es-[4px]",
            "*:data-[align=end]:not-first:*:data-[slot=bubble-content]:rounded-se-[4px] *:data-[align=end]:not-last:*:data-[slot=bubble-content]:rounded-ee-[4px]",
          ),
          className,
        )}
        {...props}
      />
    </Speed>
  )
}

function Bubble({ speed, className, ...props }: React.ComponentProps<typeof BubblePrimitivesBubble> & SpeedProps) {
  return (
    <Speed speed={speed}>
      <BubblePrimitivesBubble
        className={withClass(
          cn(
            "relative flex w-fit max-w-[var(--bubble-max-width,80%)] min-w-0 flex-col gap-1",
            "data-[align=end]:self-end group-data-[align=end]/message:self-end",
            variants,
          ),
          className,
        )}
        {...props}
      />
    </Speed>
  )
}

function BubbleContent({ className, ...props }: React.ComponentProps<typeof BubbleContentPrimitivesBubble>) {
  return (
    <BubbleContentPrimitivesBubble
      className={withClass(
        cn(
          "w-fit max-w-full min-w-0 overflow-hidden rounded-[var(--bubble-radius,18px)] px-[var(--bubble-inset-x,0.875rem)] py-[var(--bubble-inset-y,0.5rem)] text-[length:var(--bubble-font,14px)] leading-[1.45] wrap-break-word",
          "group-data-[align=start]/bubble:rounded-es-[4px] group-data-[align=end]/bubble:self-end group-data-[align=end]/bubble:rounded-ee-[4px]",
          "[button&]:cursor-pointer [button&]:text-left [button&,a&]:outline-none",
          "[button&,a&]:focus-visible:ring-2 [button&,a&]:focus-visible:ring-ring [button&,a&]:focus-visible:ring-offset-2 [button&,a&]:focus-visible:ring-offset-background",
          "[button&,a&]:transition-[scale,background-color] [button&,a&]:duration-[calc(150ms*var(--kf-speed,1))]",
        ),
        className,
      )}
      {...props}
    />
  )
}

/* A small key on the bubble's edge, ringed in the page colour so it cuts out of the bubble. On a
   surface that is not `background`, set `--bubble-cutout` to its colour. */
function BubbleReactions({ className, ...props }: React.ComponentProps<typeof BubbleReactionsPrimitivesBubble>) {
  return (
    <BubbleReactionsPrimitivesBubble
      className={withClass(
        cn(
          "absolute z-10 flex h-6 w-fit shrink-0 items-center justify-center gap-1 rounded-full bg-background px-1.5 text-[12px] leading-none tabular-nums",
          "shadow-[0_0_0_2px_var(--bubble-cutout,var(--background)),0_0_0_3px_rgb(0_0_0/0.06),0_2px_5px_-1px_rgb(0_0_0/0.12)]",
          "dark:bg-accent dark:shadow-[0_0_0_2px_var(--bubble-cutout,var(--background)),0_0_0_3px_rgb(255_255_255/0.07),0_2px_6px_-1px_rgb(0_0_0/0.6)]",
          "data-[side=bottom]:bottom-0 data-[side=bottom]:translate-y-2/3 data-[side=top]:top-0 data-[side=top]:-translate-y-2/3",
          "data-[align=end]:end-2 data-[align=start]:start-2",
          "has-[button]:p-0",
        ),
        className,
      )}
      {...props}
    />
  )
}

export { Bubble, BubbleContent, BubbleGroup, BubbleReactions }

export default Bubble

