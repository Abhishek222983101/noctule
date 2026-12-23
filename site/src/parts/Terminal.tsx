// @ts-nocheck
// Terminal, by aadixc0de: https://21st.dev/@aadixc0de/components/terminal
// Borrowed from 21st.dev and fitted to this page. The credits are in docs/03-design/COMPONENTS.md.
"use client"

// From chatcn, chat, voice and agent UI for shadcn: https://chatcn.dev

import * as React from "react"
import { forwardRef, createElement, type SVGAttributes, type ForwardRefExoticComponent, type RefAttributes } from "react"
import { cn } from "@/lib/utils"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"

/** chatcn theme variables and utilities this file uses, light and dark. */
const CHATCN_CSS = ":root{--chatcn-accent:var(--chatcn-gray-1000);--chatcn-alpha-500:oklch(0 0 0 / 0.14);--chatcn-alpha-600:oklch(0 0 0 / 0.2);--chatcn-amber:oklch(0.555 0.125 60);--chatcn-amber-bg:oklch(0.975 0.028 85);--chatcn-bg:oklch(1 0 0);--chatcn-blue:oklch(0.550 0.180 258);--chatcn-blue-bg:oklch(0.970 0.016 250);--chatcn-border:var(--chatcn-gray-400);--chatcn-border-strong:var(--chatcn-gray-600);--chatcn-card:oklch(1 0 0);--chatcn-ease-out:cubic-bezier(0.23, 1, 0.32, 1);--chatcn-ease-standard:ease;--chatcn-fg:var(--chatcn-gray-1000);--chatcn-fg-faint:var(--chatcn-gray-700);--chatcn-fg-muted:var(--chatcn-gray-900);--chatcn-fg-subtle:var(--chatcn-gray-800);--chatcn-fill:var(--chatcn-gray-100);--chatcn-fill-active:var(--chatcn-gray-300);--chatcn-fill-hover:var(--chatcn-gray-200);--chatcn-gray-100:oklch(0.970 0 0);--chatcn-gray-1000:oklch(0.145 0 0);--chatcn-gray-200:oklch(0.950 0 0);--chatcn-gray-300:oklch(0.930 0 0);--chatcn-gray-400:oklch(0.910 0 0);--chatcn-gray-600:oklch(0.800 0 0);--chatcn-gray-700:oklch(0.700 0 0);--chatcn-gray-800:oklch(0.525 0 0);--chatcn-gray-900:oklch(0.440 0 0);--chatcn-green:oklch(0.530 0.130 150);--chatcn-green-bg:oklch(0.970 0.024 155);--chatcn-inset:oklch(0.975 0 0);--chatcn-press-scale:0.97;--chatcn-press-scale-icon:0.94;--chatcn-primary:var(--chatcn-gray-1000);--chatcn-primary-fg:var(--chatcn-bg);--chatcn-primary-hover:var(--chatcn-gray-900);--chatcn-purple:oklch(0.530 0.190 300);--chatcn-purple-bg:oklch(0.972 0.018 300);--chatcn-radius-lg:12px;--chatcn-radius-md:8px;--chatcn-radius-sm:6px;--chatcn-radius-xs:4px;--chatcn-red:oklch(0.560 0.200 27);--chatcn-red-bg:oklch(0.970 0.016 20);--chatcn-scrollbar:var(--chatcn-alpha-500);--chatcn-scrollbar-hover:var(--chatcn-alpha-600);--chatcn-shadow-border:0 0 0 1px oklch(0 0 0 / 0.08);--chatcn-shadow-md:0 0 0 1px oklch(0 0 0 / 0.06), 0 2px 4px -1px oklch(0 0 0 / 0.06), 0 8px 16px -4px oklch(0 0 0 / 0.08);--chatcn-shadow-xs:0 0 0 1px oklch(0 0 0 / 0.08), 0 1px 2px oklch(0 0 0 / 0.04);--chatcn-surface:oklch(1 0 0);--chatcn-teal:oklch(0.540 0.095 195);--chatcn-teal-bg:oklch(0.972 0.018 195)}.dark{--chatcn-accent:var(--chatcn-gray-1000);--chatcn-alpha-500:oklch(1 0 0 / 0.16);--chatcn-alpha-600:oklch(1 0 0 / 0.24);--chatcn-amber:oklch(0.800 0.140 74);--chatcn-amber-bg:oklch(0.780 0.150 74 / 0.12);--chatcn-bg:oklch(0.145 0 0);--chatcn-blue:oklch(0.710 0.140 252);--chatcn-blue-bg:oklch(0.690 0.150 252 / 0.14);--chatcn-border:var(--chatcn-gray-400);--chatcn-border-strong:var(--chatcn-gray-600);--chatcn-card:oklch(0.175 0 0);--chatcn-fg:var(--chatcn-gray-1000);--chatcn-fg-faint:var(--chatcn-gray-700);--chatcn-fg-muted:var(--chatcn-gray-900);--chatcn-fg-subtle:var(--chatcn-gray-800);--chatcn-fill:var(--chatcn-gray-100);--chatcn-fill-active:var(--chatcn-gray-300);--chatcn-fill-hover:var(--chatcn-gray-200);--chatcn-gray-100:oklch(0.195 0 0);--chatcn-gray-1000:oklch(0.970 0 0);--chatcn-gray-200:oklch(0.225 0 0);--chatcn-gray-300:oklch(0.255 0 0);--chatcn-gray-400:oklch(0.285 0 0);--chatcn-gray-600:oklch(0.410 0 0);--chatcn-gray-700:oklch(0.500 0 0);--chatcn-gray-800:oklch(0.620 0 0);--chatcn-gray-900:oklch(0.720 0 0);--chatcn-green:oklch(0.760 0.150 152);--chatcn-green-bg:oklch(0.740 0.160 152 / 0.12);--chatcn-inset:oklch(0.155 0 0);--chatcn-primary:var(--chatcn-gray-1000);--chatcn-primary-fg:var(--chatcn-bg);--chatcn-primary-hover:var(--chatcn-gray-900);--chatcn-purple:oklch(0.740 0.140 305);--chatcn-purple-bg:oklch(0.700 0.160 305 / 0.14);--chatcn-red:oklch(0.700 0.175 22);--chatcn-red-bg:oklch(0.660 0.190 22 / 0.13);--chatcn-scrollbar:var(--chatcn-alpha-500);--chatcn-scrollbar-hover:var(--chatcn-alpha-600);--chatcn-shadow-border:0 0 0 1px oklch(1 0 0 / 0.08);--chatcn-shadow-md:0 0 0 1px oklch(1 0 0 / 0.09), inset 0 1px 0 oklch(1 0 0 / 0.04), 0 8px 16px -4px oklch(0 0 0 / 0.5);--chatcn-shadow-xs:0 0 0 1px oklch(1 0 0 / 0.08), 0 1px 2px oklch(0 0 0 / 0.4);--chatcn-surface:oklch(0.205 0 0);--chatcn-teal:oklch(0.770 0.100 190);--chatcn-teal-bg:oklch(0.750 0.110 190 / 0.12)}.chatcn-focus{}.chatcn-focus:focus-visible{outline: 2px solid var(--chatcn-accent); outline-offset: 2px;}.chatcn-press{transition: transform 150ms var(--chatcn-ease-out);}.chatcn-press:active{transform: scale(var(--chatcn-press-scale)); transition-duration: 100ms;}.chatcn-spin{animation: chatcn-spin 0.8s linear infinite;}.chatcn-scroll{scrollbar-width: thin; scrollbar-color: var(--chatcn-scrollbar) transparent;}.chatcn-scroll:hover{scrollbar-color: var(--chatcn-scrollbar-hover) transparent;}.chatcn-scroll::-webkit-scrollbar{width: 10px; height: 10px;}.chatcn-scroll::-webkit-scrollbar-track, .chatcn-scroll::-webkit-scrollbar-corner{background: transparent;}.chatcn-scroll::-webkit-scrollbar-thumb{background-color: var(--chatcn-scrollbar); background-clip: content-box; border: 3px solid transparent; border-radius: 9999px;}.chatcn-scroll::-webkit-scrollbar-thumb:hover{background-color: var(--chatcn-scrollbar-hover);}@keyframes chatcn-spin { to { transform: rotate(360deg); } }@media (prefers-reduced-motion: reduce){:root{--chatcn-press-scale:1;--chatcn-press-scale-icon:1;--chatcn-enter-scale:1}}"
if (typeof document !== "undefined" && !document.getElementById("chatcn-terminal")) {
  const style = document.createElement("style")
  style.id = "chatcn-terminal"
  style.textContent = CHATCN_CSS
  document.head.appendChild(style)
}

/* -------------------------------------------------------------------------------------------------
 * Types
 * -----------------------------------------------------------------------------------------------*/

export interface TerminalProps extends Omit<React.ComponentProps<"div">, "children" | "title"> {
  /** Raw output, escape codes included. While streaming, pass the whole text so far. */
  text: string
  /** The command that produced the output, shown in the header after a `$`. */
  command?: string
  /** Header label when there is no single command, for example `zsh` or a task name. */
  title?: React.ReactNode
  /** Working directory, shown after the command in the header. */
  cwd?: string
  /** The process is running: spinner, live elapsed time, follow mode active. */
  running?: boolean
  /** Exit code once the process ends. Non-zero shows as a failure. */
  exitCode?: number | null
  /** Run time in ms, shown next to the exit code. Measured automatically when omitted. */
  durationMs?: number
  /** Epoch ms when the process started. Drives the live elapsed counter. */
  startedAt?: number
  /** Wrap long lines. Controlled. */
  wrap?: boolean
  /** Initial wrap state. Default false, like a terminal. */
  defaultWrap?: boolean
  onWrapChange?: (wrap: boolean) => void
  /** Pin to the newest line. Controlled. Any upward scroll turns it off. */
  follow?: boolean
  defaultFollow?: boolean
  onFollowChange?: (follow: boolean) => void
  /** Called by Clear and Ctrl L. Without it, Clear hides the current lines locally. */
  onClear?: () => void
  /** Adds an input line. Called with the command when the user presses Enter. */
  onCommand?: (command: string) => void
  /** Ctrl C while running. */
  onInterrupt?: () => void
  /** Prompt before the input line. Default `$`. */
  prompt?: React.ReactNode
  /** Placeholder for the input line. */
  placeholder?: string
  /** Fixed height of the output area. Number means px. */
  height?: number | string
  /** Maximum height when `height` is not set. Default 360. */
  maxHeight?: number | string
  /** Only the last `maxLines` render until the user asks for everything. Default 1000. */
  maxLines?: number
  /** Hide the header row (for a terminal inside another panel). */
  hideHeader?: boolean
  /** Extra header actions, placed before the built-in ones. */
  actions?: React.ReactNode
}

/**
 * ANSI terminal output to theme-aware styled spans.
 *
 * Parses SGR (bold, dim, italic, underline, inverse, reset, 8 and 16 colors, 256 colors and
 * truecolor) and maps every color onto the kit palette: six hues (red, green, amber, blue,
 * purple, teal) tuned for contrast in light and dark, plus four gray tones. Grays and low
 * saturation colors go by lightness, so a tool's own palette never fights the theme. Cursor movement and other control sequences are stripped. OSC 8
 * hyperlinks keep their text and become links. A carriage return rewinds the line, so progress
 * bars that redraw themselves collapse to their latest frame.
 *
 * The parser is incremental: `push(chunk)` only reads the new text, finished lines are frozen
 * objects that never change, and only the last line is rebuilt. Streaming output stays cheap.
 */

/** The kit hues ANSI colors map onto. */
type AnsiHue = "red" | "green" | "amber" | "blue" | "purple" | "teal"

/** Four gray tones plus the kit hues. */
type AnsiTone = "strong" | "default" | "muted" | "subtle" | AnsiHue

interface AnsiStyle {
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
  inverse?: boolean
  strike?: boolean
  /** Foreground tone. Undefined means the default text color. */
  tone?: AnsiTone
  /** A colored background becomes that hue's tint; a gray one becomes a subtle fill. */
  background?: "fill" | AnsiHue
  /** OSC 8 hyperlink target. */
  href?: string
}

interface AnsiSpan {
  text: string
  style: AnsiStyle
}

/** A line of output. Finished lines are frozen and keep their identity across pushes. */
type AnsiLine = readonly AnsiSpan[]

function sameStyle(a: AnsiStyle, b: AnsiStyle) {
  return (
    a.bold === b.bold &&
    a.dim === b.dim &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.inverse === b.inverse &&
    a.strike === b.strike &&
    a.tone === b.tone &&
    a.background === b.background &&
    a.href === b.href
  )
}

const ESC = "\u001b"

/** Tones for the 16 basic colors (0 to 7 normal, 8 to 15 bright). */
const BASIC: AnsiTone[] = [
  "subtle", // black: unreadable on dark canvases, so it reads as secondary text
  "red",
  "green",
  "amber", // yellow: pure yellow fails contrast on white, amber reads in both themes
  "blue",
  "purple", // magenta
  "teal", // cyan
  "default", // white
  "subtle", // bright black (gray): the usual "dim" color
  "red",
  "green",
  "amber",
  "blue",
  "purple",
  "teal",
  "strong",
]

const HUES = new Set<AnsiTone>(["red", "green", "amber", "blue", "purple", "teal"])

const asBackground = (tone: AnsiTone | undefined): AnsiStyle["background"] =>
  tone && HUES.has(tone) ? (tone as AnsiHue) : "fill"

function rgbFor256(n: number): [number, number, number] {
  if (n >= 232) {
    const v = 8 + (n - 232) * 10
    return [v, v, v]
  }
  const i = n - 16
  const steps = [0, 95, 135, 175, 215, 255]
  return [steps[Math.floor(i / 36)] ?? 0, steps[Math.floor(i / 6) % 6] ?? 0, steps[i % 6] ?? 0]
}

/** Hue angle (degrees) to the nearest kit hue. */
function hueFor(angle: number): AnsiHue {
  if (angle < 20 || angle >= 330) return "red"
  if (angle < 70) return "amber"
  if (angle < 160) return "green"
  if (angle < 200) return "teal"
  if (angle < 260) return "blue"
  return "purple"
}

/** Maps an RGB color to a tone: saturated colors take the nearest kit hue, grays go by lightness. */
function toneForRgb(r: number, g: number, b: number): AnsiTone {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const chroma = max - min
  if (chroma > 60 && max > 80) {
    let h: number
    if (max === r) h = ((g - b) / chroma) % 6
    else if (max === g) h = (b - r) / chroma + 2
    else h = (r - g) / chroma + 4
    return hueFor((h * 60 + 360) % 360)
  }
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
  if (l < 70) return "subtle"
  if (l < 150) return "muted"
  if (l < 225) return "default"
  return "strong"
}

function toneFor256(n: number): AnsiTone {
  if (n < 16) return BASIC[n] ?? "default"
  const [r, g, b] = rgbFor256(n)
  return toneForRgb(r, g, b)
}

/** Reads an extended color (38;5;n or 38;2;r;g;b) starting at `i`. Returns the tone and new index. */
function readExtended(codes: number[], i: number): [AnsiTone | undefined, number] {
  const mode = codes[i + 1]
  if (mode === 5) return [toneFor256(codes[i + 2] ?? 0), i + 2]
  if (mode === 2) {
    return [toneForRgb(codes[i + 2] ?? 0, codes[i + 3] ?? 0, codes[i + 4] ?? 0), i + 4]
  }
  return [undefined, i]
}

/** Applies one SGR parameter list to a style. Returns a new style object. */
function applySgr(style: AnsiStyle, params: string): AnsiStyle {
  const codes = params === "" ? [0] : params.split(/[;:]/).map((p) => (p === "" ? 0 : Number(p)))
  let next: AnsiStyle = { ...style }
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i] ?? 0
    if (c === 0) next = next.href ? { href: next.href } : {}
    else if (c === 1) next.bold = true
    else if (c === 2) next.dim = true
    else if (c === 3) next.italic = true
    else if (c === 4) next.underline = true
    else if (c === 7) next.inverse = true
    else if (c === 9) next.strike = true
    else if (c === 21 || c === 22) {
      next.bold = false
      next.dim = false
    } else if (c === 23) next.italic = false
    else if (c === 24) next.underline = false
    else if (c === 27) next.inverse = false
    else if (c === 29) next.strike = false
    else if (c >= 30 && c <= 37) next.tone = BASIC[c - 30]
    else if (c >= 90 && c <= 97) next.tone = BASIC[c - 90 + 8]
    else if (c === 39) next.tone = undefined
    else if (c >= 40 && c <= 47) next.background = asBackground(BASIC[c - 40])
    else if (c >= 100 && c <= 107) next.background = asBackground(BASIC[c - 100 + 8])
    else if (c === 49) next.background = undefined
    else if (c === 38) {
      const [tone, j] = readExtended(codes, i)
      next.tone = tone
      i = j
    } else if (c === 48) {
      const [tone, j] = readExtended(codes, i)
      next.background = asBackground(tone)
      i = j
    }
  }
  for (const key of Object.keys(next) as (keyof AnsiStyle)[]) {
    if (next[key] === undefined || next[key] === false) delete next[key]
  }
  return next
}

const BEL = "\u0007"

/** Incremental ANSI parser. Feed it chunks; read `lines`. */
class AnsiParser {
  /** Finished lines. Entries never change once pushed. */
  readonly done: AnsiLine[] = []
  private current: AnsiSpan[] = []
  private style: AnsiStyle = {}
  /** An escape sequence cut off at the end of the last chunk. */
  private pending = ""
  /** A carriage return was seen: the next printable character starts the line over. */
  private rewind = false

  /** Every line, the last one possibly unfinished. */
  get lines(): AnsiLine[] {
    return this.current.length > 0 ? [...this.done, this.current.slice()] : [...this.done]
  }

  /** Number of lines, counting an unfinished last line. */
  get lineCount() {
    return this.done.length + (this.current.length > 0 ? 1 : 0)
  }

  /** The last, unfinished line. Rebuilt on every push. */
  get tail(): AnsiLine {
    return this.current.slice()
  }

  reset() {
    this.done.length = 0
    this.current = []
    this.style = {}
    this.pending = ""
    this.rewind = false
  }

  private write(text: string) {
    if (!text) return
    if (this.rewind) {
      this.current = []
      this.rewind = false
    }
    const last = this.current.at(-1)
    if (last && sameStyle(last.style, this.style)) {
      this.current[this.current.length - 1] = { text: last.text + text, style: last.style }
    } else {
      this.current.push({ text, style: this.style })
    }
  }

  private newline() {
    this.done.push(Object.freeze(this.current))
    this.current = []
    this.rewind = false
  }

  private backspace() {
    const last = this.current.at(-1)
    if (!last) return
    const text = last.text.slice(0, -1)
    if (text) this.current[this.current.length - 1] = { text, style: last.style }
    else this.current.pop()
  }

  /** Feeds the next chunk of raw terminal output. */
  push(chunk: string) {
    const input = this.pending + chunk
    this.pending = ""
    let text = ""
    let i = 0
    const flush = () => {
      this.write(text)
      text = ""
    }
    while (i < input.length) {
      const ch = input[i] as string
      if (ch === ESC) {
        const next = input[i + 1]
        if (next === undefined) {
          flush()
          this.pending = input.slice(i)
          return
        }
        if (next === "[") {
          // CSI: parameters, then one final byte in @ to ~.
          let j = i + 2
          while (j < input.length && !/[@-~]/.test(input[j] as string)) j++
          if (j >= input.length) {
            flush()
            this.pending = input.slice(i)
            return
          }
          const final = input[j]
          const params = input.slice(i + 2, j)
          flush()
          if (final === "m") this.style = applySgr(this.style, params)
          else if (final === "K") {
            // Erase in line. Clearing the whole line or the rest of it both empty our model,
            // because the cursor is always at the end of `current`.
            if (params === "2" || params === "" || params === "0") this.current = []
          } else if (final === "G" && (params === "" || params === "1")) this.rewind = true
          // Everything else (cursor movement, scroll regions, modes) is dropped.
          i = j + 1
          continue
        }
        if (next === "]") {
          // OSC: ends with BEL or ESC \.
          let j = i + 2
          let end = -1
          let terminator = 0
          while (j < input.length) {
            if (input[j] === BEL) {
              end = j
              terminator = 1
              break
            }
            if (input[j] === ESC && input[j + 1] === "\\") {
              end = j
              terminator = 2
              break
            }
            j++
          }
          if (end < 0) {
            flush()
            this.pending = input.slice(i)
            return
          }
          flush()
          const body = input.slice(i + 2, end)
          if (body.startsWith("8;")) {
            const href = body.slice(body.indexOf(";", 2) + 1)
            const next = { ...this.style }
            if (href) next.href = href
            else delete next.href
            this.style = next
          }
          i = end + terminator
          continue
        }
        // Two-byte escapes (ESC 7, ESC c, ...): drop both bytes.
        i += 2
        continue
      }
      if (ch === "\n") {
        flush()
        this.newline()
      } else if (ch === "\r") {
        flush()
        if (input[i + 1] === "\n") {
          this.newline()
          i++
        } else if (i + 1 >= input.length) {
          // Could be the first half of CRLF split across chunks.
          this.pending = "\r"
        } else this.rewind = true
      } else if (ch === "\b") {
        flush()
        this.backspace()
      } else if (ch === "\t" || ch >= " ") {
        text += ch
      }
      i++
    }
    flush()
  }

  /** Plain text without escape codes, for copying. */
  toPlainText() {
    return this.lines.map((line) => line.map((s) => s.text).join("")).join("\n")
  }
}

/** Parses `text` incrementally: only the appended part is read; anything else starts over. */
function useAnsiLines(text: string) {
  const ref = React.useRef<{ parser: AnsiParser; text: string; generation: number } | null>(null)
  return React.useMemo(() => {
    let state = ref.current
    const extendsPrev =
      state !== null &&
      text.length >= state.text.length &&
      text.slice(Math.max(0, state.text.length - 64), state.text.length) === state.text.slice(-64)
    if (!state || !extendsPrev) {
      state = { parser: new AnsiParser(), text: "", generation: (state?.generation ?? 0) + 1 }
      ref.current = state
    }
    state.parser.push(text.slice(state.text.length))
    state.text = text
    return { lines: state.parser.lines, parser: state.parser, generation: state.generation }
  }, [text])
}

function useToggle(prop: boolean | undefined, initial: boolean, onChange?: (v: boolean) => void) {
  const [state, setState] = React.useState(initial)
  const value = prop ?? state
  const set = (next: boolean) => {
    if (prop === undefined) setState(next)
    onChange?.(next)
  }
  return [value, set] as const
}

/**
 * Follow mode for a terminal or log view: an explicit on/off toggle on top of stick-to-bottom.
 *
 * - While following, the view pins to the newest line. Pinning is instant, the way a real
 *   terminal scrolls: output that glides behind the reader is harder to read, not easier.
 * - Any upward wheel, touch, key or scrollbar drag turns following off in the same event.
 * - Scrolling back to the bottom turns it on again. So does the toggle.
 * - A ResizeObserver keeps the pin when lines rewrap (wrap toggle, panel resize).
 */

interface UseChatcnTerminalFollowOptions {
  /** Controlled follow state. */
  follow?: boolean
  /** Initial follow state when uncontrolled. Default true. */
  defaultFollow?: boolean
  onFollowChange?: (follow: boolean) => void
  /** Distance from the bottom, in px, that still counts as the bottom. Default 8. */
  threshold?: number
}

interface ChatcnTerminalFollow {
  /** Attach to the scrolling element. */
  scrollRef: (element: HTMLElement | null) => void
  /** Attach to the element that holds the lines (its size is observed). */
  contentRef: (element: HTMLElement | null) => void
  follow: boolean
  setFollow: (follow: boolean) => void
  /** Pin to the bottom now. Does not change the follow state. */
  pin: () => void
}

const UP_KEYS = new Set(["ArrowUp", "PageUp", "Home"])

function useChatcnTerminalFollow({
  follow: followProp,
  defaultFollow = true,
  onFollowChange,
  threshold = 8,
}: UseChatcnTerminalFollowOptions = {}): ChatcnTerminalFollow {
  const [followState, setFollowState] = React.useState(defaultFollow)
  const follow = followProp ?? followState
  const [scroller, setScroller] = React.useState<HTMLElement | null>(null)
  const [content, setContent] = React.useState<HTMLElement | null>(null)

  const live = React.useRef({ follow, written: -1, lastTop: 0, onFollowChange, threshold })
  live.current.follow = follow
  live.current.onFollowChange = onFollowChange
  live.current.threshold = threshold

  const setFollow = React.useCallback(
    (next: boolean) => {
      if (live.current.follow === next) return
      live.current.follow = next
      if (followProp === undefined) setFollowState(next)
      live.current.onFollowChange?.(next)
    },
    [followProp],
  )

  const pin = React.useCallback(() => {
    const el = scroller
    if (!el) return
    el.scrollTop = el.scrollHeight
    live.current.written = el.scrollTop
    live.current.lastTop = el.scrollTop
  }, [scroller])

  // Turning follow on jumps to the newest line.
  React.useLayoutEffect(() => {
    if (follow) pin()
  }, [follow, pin])

  React.useEffect(() => {
    const el = scroller
    if (!el) return
    const s = live.current

    const onScroll = () => {
      const top = el.scrollTop
      const ours = Math.abs(top - s.written) < 1.5
      const atBottom = el.scrollHeight - top - el.clientHeight <= s.threshold
      if (!ours) {
        if (top < s.lastTop - 0.5 && !atBottom) setFollow(false)
        else if (atBottom && top > s.lastTop) setFollow(true)
        s.written = -1
      }
      s.lastTop = top
    }
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0 && el.scrollTop > 0) setFollow(false)
    }
    let touchY = 0
    const onTouchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? 0
    }
    const onTouchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY ?? 0
      if (y - touchY > 4) setFollow(false)
      touchY = y
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target !== el) return
      if (UP_KEYS.has(event.key) || (event.key === " " && event.shiftKey)) setFollow(false)
    }
    const ro = new ResizeObserver(() => {
      if (s.follow) pin()
    })
    ro.observe(el)
    if (content) ro.observe(content)

    el.addEventListener("scroll", onScroll, { passive: true })
    el.addEventListener("wheel", onWheel, { passive: true })
    el.addEventListener("touchstart", onTouchStart, { passive: true })
    el.addEventListener("touchmove", onTouchMove, { passive: true })
    el.addEventListener("keydown", onKeyDown)
    return () => {
      ro.disconnect()
      el.removeEventListener("scroll", onScroll)
      el.removeEventListener("wheel", onWheel)
      el.removeEventListener("touchstart", onTouchStart)
      el.removeEventListener("touchmove", onTouchMove)
      el.removeEventListener("keydown", onKeyDown)
    }
  }, [scroller, content, pin, setFollow])

  return { scrollRef: setScroller, contentRef: setContent, follow, setFollow, pin }
}

/** Measures the run itself when the caller passes no timing. */
function useAutoTiming(running: boolean) {
  const [startedAt, setStartedAt] = React.useState<number>()
  const [durationMs, setDurationMs] = React.useState<number>()
  React.useEffect(() => {
    if (running) {
      setStartedAt(Date.now())
      setDurationMs(undefined)
    }
  }, [running])
  React.useEffect(() => {
    if (!running && startedAt !== undefined && durationMs === undefined) {
      setDurationMs(Date.now() - startedAt)
    }
  }, [running, startedAt, durationMs])
  return { startedAt, durationMs }
}

function useElapsed(startedAt: number | undefined, active: boolean) {
  // Starts empty and reads the clock after mount: a render must not read it (Next.js prerender).
  const [now, setNow] = React.useState<number | null>(null)
  React.useEffect(() => {
    if (!active || startedAt === undefined) return
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [active, startedAt])
  if (!active || startedAt === undefined) return undefined
  return Math.max(0, (now ?? startedAt) - startedAt)
}

/** The kit's one spinner. 0.8 s per turn, slowed to 1.2 s under reduced motion. */
function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-slot="spinner"
      className={cn("chatcn-spin size-3.5 shrink-0", className)}
    >
      <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.5" />
      <path
        d="M8 1.75A6.25 6.25 0 0 1 14.25 8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

interface IconProps extends SVGAttributes<SVGSVGElement> {
  /** Width and height. Number means px. Default 24. */
  size?: number | string
  /** Stroke width in viewBox units (24 grid). Default 1.5. */
  strokeWidth?: number | string
  /** Keep the rendered stroke at `strokeWidth` px at any size. */
  absoluteStrokeWidth?: boolean
  /** Stroke color. Default currentColor. */
  color?: string
  /** Accessible name. Renders <title> and sets role="img"; without it the icon is aria-hidden. */
  title?: string
}

type Icon = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>

/** Shape elements an icon may contain. */
type IconElement = "path" | "circle" | "rect" | "ellipse" | "line" | "polyline" | "polygon"

/** An icon's drawing: a flat list of [element, attributes] pairs, lucide compatible. */
type IconNode = ReadonlyArray<readonly [IconElement, Readonly<Record<string, string>>]>

const toPascal = (name: string): string =>
  name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("")

/**
 * Builds a React icon component from an icon node.
 * `name` is the kebab-case icon name, used for the class `chatcn-icon-<name>` and displayName.
 */
function createIcon(name: string, iconNode: IconNode): Icon {
  // biome-ignore lint/correctness/noComponentHookFactories: runs once per icon at module load
  const Component = forwardRef<SVGSVGElement, IconProps>(function ChatcnIcon(
    {
      size = 24,
      strokeWidth = 1.5,
      absoluteStrokeWidth = false,
      color = "currentColor",
      title,
      className,
      children,
      ...rest
    },
    ref,
  ) {
    const stroke = absoluteStrokeWidth
      ? (Number(strokeWidth) * 24) / Number.parseFloat(String(size))
      : strokeWidth
    const labelled = Boolean(title || rest["aria-label"] || rest["aria-labelledby"])
    return createElement(
      "svg",
      {
        ref,
        xmlns: "http://www.w3.org/2000/svg",
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color,
        strokeWidth: stroke,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "data-slot": "icon",
        className: className
          ? `chatcn-icon chatcn-icon-${name} ${className}`
          : `chatcn-icon chatcn-icon-${name}`,
        ...(labelled ? { role: "img" } : { "aria-hidden": true }),
        ...rest,
      },
      title ? createElement("title", null, title) : null,
      ...iconNode.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs })),
      children,
    )
  })
  Component.displayName = `${toPascal(name)}Icon`
  return Component
}

const iconNode: IconNode = [
  ["path", {"d":"M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0"}],
  ["path", {"d":"m9 9 6 6"}],
  ["path", {"d":"m15 9-6 6"}],
]

const CircleXIcon: Icon = /* @__PURE__ */ createIcon("circle-x", iconNode)

const iconNode2: IconNode = [
  ["path", {"d":"M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3"}],
  ["path", {"d":"m7.5 8.75 1.87 1.87a1.25 1.25 0 0 1 0 1.76L7.5 14.25"}],
  ["path", {"d":"M12.5 15.25h4"}],
]

const SquareTerminalIcon: Icon = /* @__PURE__ */ createIcon("square-terminal", iconNode2)

/* -------------------------------------------------------------------------------------------------
 * Helpers
 * -----------------------------------------------------------------------------------------------*/

const NBSP = "\u00a0"

/** A minute and up: "4 m 12 s", then "2 h 5 m", then "3 d 4 h", never "1 m 60 s". */
function formatLong(seconds: number) {
  const t = Math.round(seconds)
  if (t < 3600) return `${Math.floor(t / 60)}${NBSP}m ${t % 60}${NBSP}s`
  const h = Math.floor(t / 3600)
  if (h < 24) return `${h}${NBSP}h ${Math.floor((t % 3600) / 60)}${NBSP}m`
  return `${Math.floor(h / 24)}${NBSP}d ${h % 24}${NBSP}h`
}

function formatDuration(ms: number) {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))}${NBSP}ms`
  const s = ms / 1000
  if (s < 10) return `${s.toFixed(1)}${NBSP}s`
  if (s < 60) return `${Math.round(s)}${NBSP}s`
  return formatLong(s)
}

const iconNode3: IconNode = [
  ["path", {"d":"M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0"}],
  ["path", {"d":"m8 12.25 1.51 1.51a1.75 1.75 0 0 0 2.48 0l4.26-4.26"}],
]

const CircleCheckIcon: Icon = /* @__PURE__ */ createIcon("circle-check", iconNode3)

/* -------------------------------------------------------------------------------------------------
 * Header parts
 * -----------------------------------------------------------------------------------------------*/

function ExitBadge({ code }: { code: number }) {
  const failed = code !== 0
  return (
    <span
      data-slot="terminal-exit"
      className={cn(
        "rounded-(--chatcn-radius-xs) text-[0.75rem]/[1rem] inline-flex h-5 shrink-0 items-center gap-1 px-1.5 font-mono tabular-nums",
        // The label stays neutral for contrast; the icon and tint carry red or green.
        failed ? "bg-(color:--chatcn-red-bg) text-(color:--chatcn-fg)" : "bg-(color:--chatcn-green-bg) text-(color:--chatcn-fg-muted)",
      )}
    >
      {failed ? (
        <CircleXIcon aria-hidden="true" className="text-(color:--chatcn-red) size-3" />
      ) : (
        <CircleCheckIcon aria-hidden="true" className="text-(color:--chatcn-green) size-3" />
      )}
      {`exit ${code}`}
    </span>
  )
}

interface TooltipProps {
  content: React.ReactNode
  children: React.ReactElement
  side?: "top" | "bottom" | "left" | "right"
  align?: "start" | "center" | "end"
  /** A shortcut hint shown after the label, for example `⌘C`. */
  shortcut?: React.ReactNode
}

function Tooltip({ content, children, side = "top", align = "center", shortcut }: TooltipProps) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner side={side} align={align} sideOffset={6} className="z-50">
          <TooltipPrimitive.Popup
            data-slot="tooltip"
            className={cn(
              "rounded-(--chatcn-radius-sm) bg-(color:--chatcn-fg) text-[0.75rem]/[1rem] text-(color:--chatcn-bg) shadow-(--chatcn-shadow-md) flex max-w-xs origin-(--transform-origin) items-center gap-2 px-2 py-1 font-medium text-pretty",
              "ease-(--chatcn-ease-out) transition-[opacity,scale] duration-125",
              "data-[ending-style]:scale-97 data-[ending-style]:opacity-0 data-[ending-style]:duration-100 data-[starting-style]:scale-97 data-[starting-style]:opacity-0",
              // Once one tooltip is open, the next appears without animation. Reduced motion keeps
              // only the fade.
              "data-[instant]:transition-none motion-reduce:transition-opacity motion-reduce:data-[ending-style]:scale-100 motion-reduce:data-[starting-style]:scale-100",
            )}
          >
            {content}
            {shortcut ? <span className="font-normal opacity-60">{shortcut}</span> : null}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}

type ButtonVariant = "solid" | "outline" | "ghost" | "subtle"

type ButtonSize = "xs" | "sm" | "md" | "lg" | "icon-xs" | "icon-sm" | "icon-md" | "icon-lg"

interface ButtonProps extends React.ComponentProps<"button"> {
  variant?: ButtonVariant
  size?: ButtonSize
}

const base = cn(
  "chatcn-focus inline-flex shrink-0 items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none",
  "ease-(--chatcn-ease-standard) transition-[background-color,color,box-shadow,scale] duration-150",
  "active:scale-(--chatcn-press-scale) active:duration-100 disabled:pointer-events-none disabled:opacity-50",
  "[&_svg]:pointer-events-none [&_svg]:shrink-0",
)

const variants: Record<ButtonVariant, string> = {
  solid: "bg-(color:--chatcn-primary) text-(color:--chatcn-primary-fg) hover:bg-(color:--chatcn-primary-hover)",
  outline: "bg-(color:--chatcn-card) text-(color:--chatcn-fg) shadow-(--chatcn-shadow-xs) hover:bg-(color:--chatcn-fill-hover)",
  ghost: "text-(color:--chatcn-fg-muted) hover:bg-(color:--chatcn-fill-hover) hover:text-(color:--chatcn-fg)",
  subtle: "bg-(color:--chatcn-fill) text-(color:--chatcn-fg) hover:bg-(color:--chatcn-fill-hover)",
}

// Heights follow the control scale: 24, 28, 32, 36. Radii stay concentric inside 12 px surfaces.
const sizes: Record<ButtonSize, string> = {
  xs: "h-6 rounded-(--chatcn-radius-sm) px-2 text-[0.75rem]/[1rem] [&_svg]:size-3.5",
  sm: "h-7 rounded-(--chatcn-radius-sm) px-2.5 text-[0.8125rem]/[1.25rem] [&_svg]:size-3.5",
  md: "h-8 rounded-(--chatcn-radius-md) px-3 text-[0.875rem]/[1.25rem] tracking-[-0.003em] [&_svg]:size-4",
  lg: "h-9 rounded-(--chatcn-radius-md) px-3.5 text-[0.875rem]/[1.25rem] tracking-[-0.003em] [&_svg]:size-4",
  "icon-xs": "size-6 rounded-(--chatcn-radius-sm) active:scale-(--chatcn-press-scale-icon) [&_svg]:size-3.5",
  "icon-sm": "size-7 rounded-(--chatcn-radius-sm) active:scale-(--chatcn-press-scale-icon) [&_svg]:size-3.5",
  "icon-md": "size-8 rounded-(--chatcn-radius-md) active:scale-(--chatcn-press-scale-icon) [&_svg]:size-4",
  "icon-lg": "size-9 rounded-(--chatcn-radius-md) active:scale-(--chatcn-press-scale-icon) [&_svg]:size-4",
}

/** Class names for anything that should look like a button, such as a link. */
function buttonVariants({
  variant = "ghost",
  size = "md",
}: {
  variant?: ButtonVariant
  size?: ButtonSize
} = {}) {
  return cn(base, variants[variant], sizes[size])
}

function Button({
  variant = "ghost",
  size = "md",
  type = "button",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      data-variant={variant}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}

function HeaderToggle({
  label,
  hint,
  pressed,
  onPressedChange,
  disabled,
  children,
}: {
  label: string
  hint: string
  pressed: boolean
  onPressedChange: (pressed: boolean) => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Tooltip content={hint}>
      <Button
        size="icon-xs"
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={() => onPressedChange(!pressed)}
        className={cn(
          "pointer-coarse:size-11",
          pressed &&
            !disabled &&
            "bg-(color:--chatcn-fill-active) text-(color:--chatcn-fg) hover:bg-(color:--chatcn-fill-active)",
        )}
      >
        {children}
      </Button>
    </Tooltip>
  )
}

const iconNode4: IconNode = [
  ["path", {"d":"M3 6h18"}],
  ["path", {"d":"M3 12h15a3 3 0 0 1 0 6h-1.5"}],
  ["path", {"d":"m15 15.5-1.62 1.62a1.25 1.25 0 0 0 0 1.76L15 20.5"}],
  ["path", {"d":"M3 18h5.5"}],
]

const WrapTextIcon: Icon = /* @__PURE__ */ createIcon("wrap-text", iconNode4)

const iconNode5: IconNode = [
  ["path", {"d":"m5.5 12.5 4.73 4.73a2.5 2.5 0 0 0 3.54 0l4.73-4.73"}],
  ["path", {"d":"M12 5v9"}],
]

const ArrowDownIcon: Icon = /* @__PURE__ */ createIcon("arrow-down", iconNode5)

const iconNode6: IconNode = [
  ["path", {"d":"M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0"}],
  ["path", {"d":"m7.76 7.76 8.48 8.48"}],
]

const BanIcon: Icon = /* @__PURE__ */ createIcon("ban", iconNode6)

interface CopyButtonProps extends Omit<ButtonProps, "value" | "onCopy"> {
  value: string | (() => string)
  label?: string
  onCopy?: (value: string) => void
}

const iconNode7: IconNode = [
  ["path", {"d":"M11.5 9h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 9 18.5v-7A2.5 2.5 0 0 1 11.5 9"}],
  ["path", {"d":"M6 15h-.5A2.5 2.5 0 0 1 3 12.5v-7A2.5 2.5 0 0 1 5.5 3h7A2.5 2.5 0 0 1 15 5.5V6"}],
]

const CopyIcon: Icon = /* @__PURE__ */ createIcon("copy", iconNode7)

const iconNode8: IconNode = [
  ["path", {"d":"m4.5 12.75 3.23 3.23a2.5 2.5 0 0 0 3.54 0l8.48-8.48"}],
]

const CheckIcon: Icon = /* @__PURE__ */ createIcon("check", iconNode8)

/** Copy swaps to a check with a 150 ms blur crossfade, holds for 1.5 s and announces itself. */
function CopyButton({
  value,
  label = "Copy",
  onCopy,
  onClick,
  children,
  size = "icon-sm",
  className,
  ...props
}: CopyButtonProps) {
  // A counter, not a flag: copying again while the check shows restarts the 1.5 s hold.
  const [copies, setCopies] = React.useState(0)
  const [copied, setCopied] = React.useState(false)
  React.useEffect(() => {
    if (!copies) return
    setCopied(true)
    const id = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(id)
  }, [copies])

  // Reduced motion keeps the crossfade and drops the scale and blur.
  const layer = cn(
    "ease-(--chatcn-ease-out) absolute transition-[opacity,scale,filter] duration-150",
    "motion-reduce:scale-100 motion-reduce:blur-none motion-reduce:transition-opacity",
  )
  return (
    <Button
      {...props}
      size={size}
      aria-label={children ? undefined : copied ? "Copied" : label}
      onClick={(event) => {
        // Compose with handlers injected by wrappers such as Tooltip instead of replacing them.
        onClick?.(event)
        if (event.defaultPrevented) return
        const text = typeof value === "function" ? value() : value
        navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setCopies((n) => n + 1)
            onCopy?.(text)
          })
          // Clipboard access can be denied (insecure context, permissions). Stay quiet and unchanged.
          .catch(() => {})
      }}
      className={cn("relative", className)}
    >
      {children ? (
        <>
          <span className="relative grid size-3.5 place-items-center">
            <CopyIcon
              className={cn(
                layer,
                copied ? "scale-75 opacity-0 blur-[2px]" : "scale-100 opacity-100",
              )}
            />
            <CheckIcon
              className={cn(
                layer,
                copied ? "scale-100 opacity-100" : "scale-75 opacity-0 blur-[2px]",
              )}
            />
          </span>
          {children}
        </>
      ) : null}
      {children ? null : (
        <>
          <CopyIcon
            className={cn(
              layer,
              copied ? "scale-75 opacity-0 blur-[2px]" : "scale-100 opacity-100",
            )}
          />
          <CheckIcon
            className={cn(
              layer,
              copied ? "scale-100 opacity-100" : "scale-75 opacity-0 blur-[2px]",
            )}
          />
        </>
      )}
      <span aria-live="polite" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </Button>
  )
}

const TONE: Record<NonNullable<AnsiStyle["tone"]>, string> = {
  strong: "text-(color:--chatcn-fg) font-medium",
  default: "text-(color:--chatcn-fg)",
  muted: "text-(color:--chatcn-fg-muted)",
  subtle: "text-(color:--chatcn-fg-subtle)",
  red: "text-(color:--chatcn-red)",
  green: "text-(color:--chatcn-green)",
  amber: "text-(color:--chatcn-amber)",
  blue: "text-(color:--chatcn-blue)",
  purple: "text-(color:--chatcn-purple)",
  teal: "text-(color:--chatcn-teal)",
}

const BACKGROUND: Record<NonNullable<AnsiStyle["background"]>, string> = {
  fill: "bg-(color:--chatcn-fill-active)",
  red: "bg-(color:--chatcn-red-bg)",
  green: "bg-(color:--chatcn-green-bg)",
  amber: "bg-(color:--chatcn-amber-bg)",
  blue: "bg-(color:--chatcn-blue-bg)",
  purple: "bg-(color:--chatcn-purple-bg)",
  teal: "bg-(color:--chatcn-teal-bg)",
}

/** Classes for a span: the kit hues, tuned for both themes. Bold is weight, dim steps back. */
function spanClass(style: AnsiStyle) {
  if (style.inverse) return cn("bg-(color:--chatcn-fg) text-(color:--chatcn-bg)", style.bold && "font-semibold")
  return cn(
    style.tone ? TONE[style.tone] : undefined,
    style.dim && !style.tone && "text-(color:--chatcn-fg-subtle)",
    style.dim && style.tone && "opacity-75",
    style.bold && "font-semibold",
    style.italic && "italic",
    style.underline && "underline decoration-1 underline-offset-2",
    style.strike && "line-through",
    style.background ? BACKGROUND[style.background] : undefined,
  )
}

function Span({ span }: { span: AnsiSpan }) {
  const className = spanClass(span.style) || undefined
  if (span.style.href && /^https?:\/\//.test(span.style.href)) {
    return (
      <a
        href={span.style.href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "chatcn-focus decoration-(color:--chatcn-border-strong) hover:decoration-(color:--chatcn-fg) underline underline-offset-2",
          className,
        )}
      >
        {span.text}
      </a>
    )
  }
  return className ? <span className={className}>{span.text}</span> : span.text
}

type StreamingCaretStatus = "streaming" | "waiting" | "done"

interface StreamingCaretProps extends Omit<React.ComponentProps<"span">, "children"> {
  /**
   * `streaming` is solid, `waiting` blinks slowly, `done` removes the caret. Defaults to
   * `streaming`.
   */
  status?: StreamingCaretStatus
  /**
   * Pass the streamed text (or anything that changes with each token). While it keeps changing
   * the caret stays solid; once it holds still for `idleMs` the caret starts to blink.
   */
  activity?: unknown
  /** Quiet time before the caret switches to blinking. Defaults to 600 ms. */
  idleMs?: number
}

/**
 * The signature mark: a small rounded square that means "the model is writing here". It sits on
 * the text baseline at 0.55em, so it scales with whatever text it follows. Solid while tokens flow,
 * a slow 1.2 s blink only while waiting, gone when done. Static under reduced motion.
 */
function StreamingCaret({
  status = "streaming",
  activity,
  idleMs = 600,
  className,
  ...props
}: StreamingCaretProps) {
  const [idle, setIdle] = React.useState(false)
  const tracking = activity !== undefined && status === "streaming"

  React.useEffect(() => {
    if (!tracking) return
    setIdle(false)
    const id = window.setTimeout(() => setIdle(true), idleMs)
    return () => window.clearTimeout(id)
  }, [activity, tracking, idleMs])

  if (status === "done") return null
  const blinking = status === "waiting" || (tracking && idle)

  return (
    <span
      aria-hidden="true"
      data-slot="streaming-caret"
      data-caret-state={blinking ? "waiting" : "streaming"}
      className={cn(
        "bg-(color:--chatcn-accent) ms-0.5 inline-block size-[0.55em] translate-y-[0.04em] rounded-[0.12em] align-baseline forced-colors:bg-[CanvasText]",
        blinking &&
          "animate-[chatcn-caret-blink_1.2s_steps(1,end)_infinite] motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  )
}

/** Finished lines are frozen, so memo skips them while new output streams in. */
const Line = React.memo(function Line({
  line,
  caret,
  activity,
}: {
  line: AnsiLine
  /** The live end of a running process: the kit's caret, solid while output flows. */
  caret?: boolean
  activity?: unknown
}) {
  return (
    <div data-slot="terminal-line" className="min-h-5">
      {line.map((span, i) => (
        <Span key={i} span={span} />
      ))}
      {caret ? <StreamingCaret activity={activity} className="ms-px" /> : null}
    </div>
  )
})

/* -------------------------------------------------------------------------------------------------
 * Input line
 * -----------------------------------------------------------------------------------------------*/

function TerminalInput({
  prompt,
  placeholder,
  onCommand,
  onClear,
  inputRef,
}: {
  prompt: React.ReactNode
  placeholder?: string
  onCommand: (command: string) => void
  onClear: () => void
  inputRef: React.RefObject<HTMLInputElement | null>
}) {
  const [value, setValue] = React.useState("")
  const history = React.useRef<string[]>([])
  const cursor = React.useRef(-1)
  const draft = React.useRef("")

  const recall = (index: number) => {
    const list = history.current
    cursor.current = index
    const next = index < 0 ? draft.current : (list[list.length - 1 - index] ?? "")
    setValue(next)
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (el) el.setSelectionRange(next.length, next.length)
    })
  }

  return (
    <div data-slot="terminal-input" className="flex min-h-5 items-center gap-2">
      <span aria-hidden="true" className="text-(color:--chatcn-fg-subtle) shrink-0 select-none">
        {prompt}
      </span>
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          cursor.current = -1
        }}
        onKeyDown={(event) => {
          // Never act while an IME is composing: Enter confirms the composition.
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === "Enter") {
            event.preventDefault()
            const command = value.trim()
            if (command) {
              history.current = [...history.current.filter((c) => c !== command), command]
            }
            cursor.current = -1
            draft.current = ""
            setValue("")
            onCommand(command)
          } else if (event.key === "ArrowUp") {
            if (history.current.length === 0) return
            event.preventDefault()
            if (cursor.current === -1) draft.current = value
            recall(Math.min(history.current.length - 1, cursor.current + 1))
          } else if (event.key === "ArrowDown") {
            if (cursor.current === -1) return
            event.preventDefault()
            recall(cursor.current - 1)
          } else if (event.ctrlKey && event.key === "c" && !window.getSelection()?.toString()) {
            event.preventDefault()
            setValue("")
            cursor.current = -1
          } else if (event.ctrlKey && event.key === "l") {
            event.preventDefault()
            onClear()
          }
        }}
        placeholder={placeholder}
        aria-label="Command"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        className={cn(
          "text-(color:--chatcn-fg) caret-(color:--chatcn-fg) placeholder:text-(color:--chatcn-fg-faint) min-w-0 flex-1 bg-transparent p-0 font-mono outline-none",
          "text-[0.75rem]/[1rem] pointer-coarse:text-[1rem]/[1.5rem] pointer-coarse:tracking-[-0.01em] leading-5",
        )}
      />
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Terminal
 * -----------------------------------------------------------------------------------------------*/

export function Terminal({
  text,
  command,
  title,
  cwd,
  running = false,
  exitCode,
  durationMs,
  startedAt,
  wrap: wrapProp,
  defaultWrap = false,
  onWrapChange,
  follow: followProp,
  defaultFollow = true,
  onFollowChange,
  onClear,
  onCommand,
  onInterrupt,
  prompt = "$",
  placeholder,
  height,
  maxHeight = 360,
  maxLines = 1000,
  hideHeader = false,
  actions,
  className,
  ...props
}: TerminalProps) {
  const { lines, parser, generation } = useAnsiLines(text)
  const [wrap, setWrap] = useToggle(wrapProp, defaultWrap, onWrapChange)
  const { scrollRef, contentRef, follow, setFollow, pin } = useChatcnTerminalFollow({
    follow: followProp,
    defaultFollow,
    onFollowChange,
  })

  // Local clear hides the lines on screen now. A fresh output stream shows everything again.
  const [cleared, setCleared] = React.useState({ generation: 0, at: 0 })
  const clearedAt = cleared.generation === generation ? cleared.at : 0
  const clear = () => {
    if (onClear) onClear()
    else setCleared({ generation, at: lines.length })
  }

  const [showAll, setShowAll] = React.useState(false)
  const visible = clearedAt > 0 ? lines.slice(clearedAt) : lines
  const hidden = showAll ? 0 : Math.max(0, visible.length - maxLines)
  const shown = hidden > 0 ? visible.slice(hidden) : visible

  const auto = useAutoTiming(running)
  const elapsed = useElapsed(startedAt ?? auto.startedAt, running)
  const duration = durationMs ?? auto.durationMs
  const finished = !running && exitCode !== undefined && exitCode !== null
  const failed = finished && exitCode !== 0
  const empty = visible.length === 0
  const interactive = onCommand !== undefined
  const inputRef = React.useRef<HTMLInputElement>(null)

  // Lines that arrived since the user let go of the tail, counted on the way back pill.
  const releasedAt = React.useRef<number | null>(null)
  if (follow || !running) releasedAt.current = null
  else if (releasedAt.current === null) releasedAt.current = lines.length
  const unseen = releasedAt.current === null ? 0 : Math.max(0, lines.length - releasedAt.current)

  // A new output stream (a new command) follows again, even if the last one was scrolled up.
  const lastGeneration = React.useRef(generation)
  React.useEffect(() => {
    if (lastGeneration.current === generation) return
    lastGeneration.current = generation
    setFollow(true)
  }, [generation, setFollow])

  // Pin before paint so new lines never flash at the old scroll position.
  React.useLayoutEffect(() => {
    if (follow) pin()
  }, [follow, pin, lines.length, text, wrap])

  // The input line unmounts while a command runs. Give the caret back when it ends.
  const rootRef = React.useRef<HTMLDivElement>(null)
  const hadFocus = React.useRef(false)
  React.useLayoutEffect(() => {
    if (!running && hadFocus.current) {
      hadFocus.current = false
      const active = document.activeElement
      if (!active || active === document.body || rootRef.current?.contains(active)) {
        inputRef.current?.focus({ preventScroll: true })
      }
    }
  }, [running])

  const label = command ? `Output of ${command}` : typeof title === "string" ? title : "Terminal"

  return (
    <div
      ref={rootRef}
      data-slot="terminal"
      data-terminal-state={running ? "running" : failed ? "failed" : finished ? "done" : "idle"}
      className={cn(
        "rounded-(--chatcn-radius-lg) bg-(color:--chatcn-inset) shadow-(--chatcn-shadow-border) text-(color:--chatcn-fg) relative flex flex-col overflow-hidden",
        "forced-colors:outline-1 forced-colors:outline-solid",
        className,
      )}
      {...props}
    >
      {hideHeader ? null : (
        <div
          data-slot="terminal-header"
          className="border-(color:--chatcn-border)/70 flex h-10 shrink-0 items-center gap-2.5 border-b ps-3 pe-1.5"
        >
          <span
            className={cn(
              "grid size-4 shrink-0 place-items-center [&_svg]:size-4",
              running ? "text-(color:--chatcn-fg)" : failed ? "text-(color:--chatcn-red)" : "text-(color:--chatcn-fg-subtle)",
            )}
          >
            <span
              key={running ? "running" : failed ? "failed" : "idle"}
              className="grid place-items-center motion-safe:animate-[chatcn-swap_150ms_var(--chatcn-ease-out)]"
            >
              {running ? (
                <Spinner />
              ) : failed ? (
                <CircleXIcon aria-hidden="true" />
              ) : (
                <SquareTerminalIcon aria-hidden="true" />
              )}
            </span>
          </span>

          <span className="text-[0.8125rem]/[1.25rem] flex min-w-0 flex-1 items-baseline gap-2">
            {command ? (
              <span className="flex min-w-0 items-baseline gap-1.5 font-mono">
                <span aria-hidden="true" className="text-(color:--chatcn-fg-subtle) select-none">
                  $
                </span>
                <span className="text-(color:--chatcn-fg) truncate">{command}</span>
              </span>
            ) : (
              <span className="text-(color:--chatcn-fg) truncate font-medium">{title ?? "Terminal"}</span>
            )}
            {cwd ? (
              <span className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) hidden truncate font-mono sm:inline">
                {cwd}
              </span>
            ) : null}
          </span>

          <span className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) flex shrink-0 items-center gap-2 tabular-nums">
            {running ? (
              <span>
                {elapsed !== undefined && elapsed >= 1000 ? formatDuration(elapsed) : "Running"}
              </span>
            ) : finished ? (
              <>
                {duration !== undefined ? <span>{formatDuration(duration)}</span> : null}
                <ExitBadge code={exitCode as number} />
              </>
            ) : null}
          </span>

          <span className="flex shrink-0 items-center gap-0.5">
            {actions}
            <HeaderToggle
              label="Wrap lines"
              hint={wrap ? "Scroll long lines" : "Wrap long lines"}
              pressed={wrap}
              onPressedChange={setWrap}
            >
              <WrapTextIcon />
            </HeaderToggle>
            <HeaderToggle
              label="Follow output"
              hint={follow ? "Stop following output" : "Follow output"}
              pressed={follow}
              onPressedChange={setFollow}
              // Nothing streams once the process ends, so the toggle rests instead of shouting.
              disabled={!running}
            >
              <ArrowDownIcon />
            </HeaderToggle>
            <Tooltip content="Clear" shortcut={interactive ? "Ctrl L" : undefined}>
              <Button
                size="icon-xs"
                aria-label="Clear output"
                disabled={empty}
                onClick={clear}
                className="pointer-coarse:size-11"
              >
                <BanIcon />
              </Button>
            </Tooltip>
            <CopyButton
              size="icon-xs"
              label="Copy output"
              value={() =>
                clearedAt > 0
                  ? visible.map((line) => line.map((s) => s.text).join("")).join("\n")
                  : parser.toPlainText()
              }
              disabled={empty}
              className="pointer-coarse:size-11"
            />
          </span>
        </div>
      )}

      <section
        ref={scrollRef}
        aria-label={label}
        // Scrollable output must be reachable by keyboard.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.ctrlKey && event.key === "c" && running && onInterrupt) {
            if (window.getSelection()?.toString()) return
            event.preventDefault()
            onInterrupt()
          }
        }}
        onMouseUp={() => {
          // A click (not a text selection) on an interactive terminal puts the caret in the input.
          if (interactive && !running && !window.getSelection()?.toString()) {
            inputRef.current?.focus({ preventScroll: true })
          }
        }}
        style={{ height, maxHeight: height === undefined ? maxHeight : undefined }}
        className={cn(
          "text-[0.75rem]/[1rem] chatcn-scroll min-h-0 overflow-auto px-3 py-2.5 font-mono leading-5 [overflow-anchor:none]",
          "focus-visible:outline-(color:--chatcn-accent) focus-visible:outline-2 focus-visible:-outline-offset-2",
          wrap ? "[overflow-wrap:anywhere] whitespace-pre-wrap" : "whitespace-pre",
        )}
      >
        <div ref={contentRef} className={cn(!wrap && "w-max min-w-full")}>
          {hidden > 0 ? (
            <button
              type="button"
              onClick={() => {
                setFollow(false)
                setShowAll(true)
              }}
              className={cn(
                "chatcn-focus rounded-(--chatcn-radius-xs) text-[0.75rem]/[1rem] text-(color:--chatcn-fg-muted) mb-1 font-sans",
                "decoration-(color:--chatcn-border-strong) hover:text-(color:--chatcn-fg) underline underline-offset-2",
              )}
            >
              Show {hidden.toLocaleString()} earlier {hidden === 1 ? "line" : "lines"}
            </button>
          ) : null}
          {empty && !interactive ? (
            <div className="text-(color:--chatcn-fg-subtle) min-h-5 font-sans">
              {running ? "Waiting for output…" : clearedAt > 0 ? "Cleared" : "No output"}
            </div>
          ) : (
            shown.map((line, i) => (
              <Line
                key={clearedAt + hidden + i}
                line={line}
                caret={running && i === shown.length - 1}
                activity={running && i === shown.length - 1 ? text.length : undefined}
              />
            ))
          )}
          {interactive && !running ? (
            <TerminalInput
              prompt={prompt}
              placeholder={placeholder}
              onCommand={(value) => {
                hadFocus.current = true
                setFollow(true)
                onCommand?.(value)
              }}
              onClear={clear}
              inputRef={inputRef}
            />
          ) : null}
        </div>
      </section>

      <button
        type="button"
        tabIndex={!follow && running ? 0 : -1}
        aria-hidden={follow || !running}
        aria-label={
          unseen > 0
            ? `Latest output, ${unseen.toLocaleString()} new ${unseen === 1 ? "line" : "lines"}`
            : undefined
        }
        onClick={() => setFollow(true)}
        className={cn(
          "chatcn-focus chatcn-press bg-(color:--chatcn-surface) shadow-(--chatcn-shadow-md) text-[0.75rem]/[1rem] text-(color:--chatcn-fg) absolute end-3 bottom-3",
          "rounded-(--chatcn-radius-sm) inline-flex h-7 items-center gap-1.5 px-2.5 font-medium [&_svg]:size-3.5",
          "ease-(--chatcn-ease-out) transition-[opacity,translate] duration-150",
          !follow && running
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-1 opacity-0 duration-100",
          "motion-reduce:translate-y-0",
        )}
      >
        <ArrowDownIcon />
        {unseen > 0 ? (
          <span className="tabular-nums">
            {unseen.toLocaleString()} new {unseen === 1 ? "line" : "lines"}
          </span>
        ) : (
          "Latest output"
        )}
      </button>

      {/* Announce the end, not every line. */}
      <span aria-live="polite" className="sr-only">
        {finished
          ? failed
            ? `Command failed with exit code ${exitCode}`
            : "Command finished"
          : ""}
      </span>
    </div>
  )
}

export default Terminal

