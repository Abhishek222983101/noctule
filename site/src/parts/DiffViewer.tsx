// @ts-nocheck
// DiffViewer, by aadixc0de: https://21st.dev/@aadixc0de/components/diff-viewer
// Borrowed from 21st.dev and fitted to this page. The credits are in docs/03-design/COMPONENTS.md.
"use client"

// From chatcn, chat, voice and agent UI for shadcn: https://chatcn.dev

import * as React from "react"
import { forwardRef, createElement, type SVGAttributes, type ForwardRefExoticComponent, type RefAttributes } from "react"
import { cn } from "@/lib/utils"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"

/** chatcn theme variables and utilities this file uses, light and dark. */
const CHATCN_CSS = ":root{--chatcn-accent:var(--chatcn-gray-1000);--chatcn-alpha-100:oklch(0 0 0 / 0.03);--chatcn-alpha-200:oklch(0 0 0 / 0.05);--chatcn-alpha-300:oklch(0 0 0 / 0.08);--chatcn-alpha-400:oklch(0 0 0 / 0.1);--chatcn-alpha-500:oklch(0 0 0 / 0.14);--chatcn-alpha-600:oklch(0 0 0 / 0.2);--chatcn-bg:oklch(1 0 0);--chatcn-bg-subtle:oklch(0.985 0 0);--chatcn-border:var(--chatcn-gray-400);--chatcn-border-strong:var(--chatcn-gray-600);--chatcn-card:oklch(1 0 0);--chatcn-diff-add-bg:oklch(0.720 0.170 150 / 0.13);--chatcn-diff-add-fg:oklch(0.500 0.130 150);--chatcn-diff-add-gutter:oklch(0.720 0.170 150 / 0.22);--chatcn-diff-add-word-bg:oklch(0.720 0.170 150 / 0.32);--chatcn-diff-del-bg:oklch(0.660 0.200 25 / 0.10);--chatcn-diff-del-fg:oklch(0.540 0.200 27);--chatcn-diff-del-gutter:oklch(0.660 0.200 25 / 0.18);--chatcn-diff-del-word-bg:oklch(0.660 0.200 25 / 0.26);--chatcn-ease-out:cubic-bezier(0.23, 1, 0.32, 1);--chatcn-ease-standard:ease;--chatcn-fg:var(--chatcn-gray-1000);--chatcn-fg-faint:var(--chatcn-gray-700);--chatcn-fg-muted:var(--chatcn-gray-900);--chatcn-fg-subtle:var(--chatcn-gray-800);--chatcn-fill:var(--chatcn-gray-100);--chatcn-fill-hover:var(--chatcn-gray-200);--chatcn-gray-100:oklch(0.970 0 0);--chatcn-gray-1000:oklch(0.145 0 0);--chatcn-gray-200:oklch(0.950 0 0);--chatcn-gray-400:oklch(0.910 0 0);--chatcn-gray-600:oklch(0.800 0 0);--chatcn-gray-700:oklch(0.700 0 0);--chatcn-gray-800:oklch(0.525 0 0);--chatcn-gray-900:oklch(0.440 0 0);--chatcn-inset:oklch(0.975 0 0);--chatcn-press-scale:0.97;--chatcn-press-scale-icon:0.94;--chatcn-primary:var(--chatcn-gray-1000);--chatcn-primary-fg:var(--chatcn-bg);--chatcn-primary-hover:var(--chatcn-gray-900);--chatcn-radius-lg:12px;--chatcn-radius-md:8px;--chatcn-radius-sm:6px;--chatcn-radius-xs:4px;--chatcn-scrollbar:var(--chatcn-alpha-500);--chatcn-scrollbar-hover:var(--chatcn-alpha-600);--chatcn-shadow-md:0 0 0 1px oklch(0 0 0 / 0.06), 0 2px 4px -1px oklch(0 0 0 / 0.06), 0 8px 16px -4px oklch(0 0 0 / 0.08);--chatcn-shadow-sm:0 0 0 1px oklch(0 0 0 / 0.06), 0 1px 2px -1px oklch(0 0 0 / 0.06), 0 2px 4px oklch(0 0 0 / 0.04);--chatcn-shadow-xs:0 0 0 1px oklch(0 0 0 / 0.08), 0 1px 2px oklch(0 0 0 / 0.04)}.dark{--chatcn-accent:var(--chatcn-gray-1000);--chatcn-alpha-100:oklch(1 0 0 / 0.04);--chatcn-alpha-200:oklch(1 0 0 / 0.06);--chatcn-alpha-300:oklch(1 0 0 / 0.09);--chatcn-alpha-400:oklch(1 0 0 / 0.11);--chatcn-alpha-500:oklch(1 0 0 / 0.16);--chatcn-alpha-600:oklch(1 0 0 / 0.24);--chatcn-bg:oklch(0.145 0 0);--chatcn-bg-subtle:oklch(0.178 0 0);--chatcn-border:var(--chatcn-gray-400);--chatcn-border-strong:var(--chatcn-gray-600);--chatcn-card:oklch(0.175 0 0);--chatcn-diff-add-bg:oklch(0.700 0.160 152 / 0.12);--chatcn-diff-add-fg:oklch(0.780 0.150 152);--chatcn-diff-add-gutter:oklch(0.700 0.160 152 / 0.20);--chatcn-diff-add-word-bg:oklch(0.700 0.160 152 / 0.30);--chatcn-diff-del-bg:oklch(0.640 0.190 22 / 0.13);--chatcn-diff-del-fg:oklch(0.740 0.160 22);--chatcn-diff-del-gutter:oklch(0.640 0.190 22 / 0.22);--chatcn-diff-del-word-bg:oklch(0.640 0.190 22 / 0.32);--chatcn-fg:var(--chatcn-gray-1000);--chatcn-fg-faint:var(--chatcn-gray-700);--chatcn-fg-muted:var(--chatcn-gray-900);--chatcn-fg-subtle:var(--chatcn-gray-800);--chatcn-fill:var(--chatcn-gray-100);--chatcn-fill-hover:var(--chatcn-gray-200);--chatcn-gray-100:oklch(0.195 0 0);--chatcn-gray-1000:oklch(0.970 0 0);--chatcn-gray-200:oklch(0.225 0 0);--chatcn-gray-400:oklch(0.285 0 0);--chatcn-gray-600:oklch(0.410 0 0);--chatcn-gray-700:oklch(0.500 0 0);--chatcn-gray-800:oklch(0.620 0 0);--chatcn-gray-900:oklch(0.720 0 0);--chatcn-inset:oklch(0.155 0 0);--chatcn-primary:var(--chatcn-gray-1000);--chatcn-primary-fg:var(--chatcn-bg);--chatcn-primary-hover:var(--chatcn-gray-900);--chatcn-scrollbar:var(--chatcn-alpha-500);--chatcn-scrollbar-hover:var(--chatcn-alpha-600);--chatcn-shadow-md:0 0 0 1px oklch(1 0 0 / 0.09), inset 0 1px 0 oklch(1 0 0 / 0.04), 0 8px 16px -4px oklch(0 0 0 / 0.5);--chatcn-shadow-sm:0 0 0 1px oklch(1 0 0 / 0.08), inset 0 1px 0 oklch(1 0 0 / 0.03), 0 2px 4px oklch(0 0 0 / 0.4);--chatcn-shadow-xs:0 0 0 1px oklch(1 0 0 / 0.08), 0 1px 2px oklch(0 0 0 / 0.4)}.chatcn-focus{}.chatcn-focus:focus-visible{outline: 2px solid var(--chatcn-accent); outline-offset: 2px;}.chatcn-shimmer{color: transparent; background-image: linear-gradient(90deg, var(--chatcn-fg-subtle) 0%, var(--chatcn-fg-subtle) 40%, var(--chatcn-fg) 50%, var(--chatcn-fg-subtle) 60%, var(--chatcn-fg-subtle) 100%); background-size: 250% 100%; background-clip: text; -webkit-background-clip: text; animation: chatcn-shimmer 1.6s linear infinite;}.chatcn-scroll{scrollbar-width: thin; scrollbar-color: var(--chatcn-scrollbar) transparent;}.chatcn-scroll:hover{scrollbar-color: var(--chatcn-scrollbar-hover) transparent;}.chatcn-scroll::-webkit-scrollbar{width: 10px; height: 10px;}.chatcn-scroll::-webkit-scrollbar-track, .chatcn-scroll::-webkit-scrollbar-corner{background: transparent;}.chatcn-scroll::-webkit-scrollbar-thumb{background-color: var(--chatcn-scrollbar); background-clip: content-box; border: 3px solid transparent; border-radius: 9999px;}.chatcn-scroll::-webkit-scrollbar-thumb:hover{background-color: var(--chatcn-scrollbar-hover);}@keyframes chatcn-shimmer { from { background-position: 100% 0; } to { background-position: 0% 0; } }@media (prefers-reduced-motion: reduce){.chatcn-shimmer{animation:none;color:var(--chatcn-fg-subtle);background-image:none}}@media (prefers-reduced-motion: reduce){:root{--chatcn-press-scale:1;--chatcn-press-scale-icon:1;--chatcn-enter-scale:1}}"
if (typeof document !== "undefined" && !document.getElementById("chatcn-diff-viewer")) {
  const style = document.createElement("style")
  style.id = "chatcn-diff-viewer"
  style.textContent = CHATCN_CSS
  document.head.appendChild(style)
}

type DiffFileStatus = "added" | "modified" | "deleted" | "renamed"

type DiffLineKind = "context" | "add" | "remove"

/** A piece of a changed line. `changed` pieces are the words that differ from the paired line. */
interface DiffSegment {
  text: string
  changed: boolean
}

interface DiffLine {
  kind: DiffLineKind
  text: string
  /** Line number in the old file. Set on context and removed lines. */
  oldNumber?: number
  /** Line number in the new file. Set on context and added lines. */
  newNumber?: number
  /** Word-level highlights, only on removed and added lines that pair up and look alike. */
  segments?: DiffSegment[]
}

interface DiffHunk {
  /** Stable id from the hunk position, for example `h-40-42`. */
  id: string
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  /** The text after the second `@@`, usually the enclosing function. */
  heading?: string
  lines: DiffLine[]
  additions: number
  deletions: number
  /** False while a streamed hunk is still arriving. */
  complete: boolean
}

interface DiffSource {
  old: string[]
  new: string[]
  /** Whether the old text ended with a newline, kept by `applyHunks`. */
  oldEol: boolean
  newEol: boolean
}

export interface DiffFile {
  path: string
  /** Previous path, set on renames. */
  oldPath?: string
  status: DiffFileStatus
  hunks: DiffHunk[]
  additions: number
  deletions: number
  binary?: boolean
  /** Both full versions, when known. Lets a viewer expand collapsed unchanged lines. */
  source?: DiffSource
  /** False while a streamed patch is still writing this file. */
  complete: boolean
}

/* -------------------------------------------------------------------------------------------------
 * Types
 * -----------------------------------------------------------------------------------------------*/

export type DiffView = "unified" | "split"

export type DiffTone = "mono" | "color"

/* -------------------------------------------------------------------------------------------------
 * Review helpers
 * -----------------------------------------------------------------------------------------------*/

export type HunkDecision = "accepted" | "rejected"

export interface DiffViewerProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** A parsed file from `diffText` or `parsePatch`. Wins over the other inputs. */
  file?: DiffFile
  /** Unified diff text, as git and most agents return it. The first file is shown. */
  patch?: string
  /** Two versions of the file. Diffed in the browser, so unchanged lines can expand. */
  oldText?: string
  newText?: string
  path?: string
  oldPath?: string
  view?: DiffView
  defaultView?: DiffView
  onViewChange?: (view: DiffView) => void
  /** Show the unified and split toggle in the header. Defaults to true. */
  viewToggle?: boolean
  /** `color` (default) is red and green on top of the glyphs. `mono` uses glyphs, weight and gray fills only. */
  tone?: DiffTone
  /** Unchanged lines around each change, for `oldText`/`newText`. Defaults to 3. */
  context?: number
  /** Word-level highlights on changed lines. Defaults to true. */
  words?: boolean
  /** The patch is still arriving. Hunks render as they land; earlier ones never move. */
  streaming?: boolean
  /** Per-hunk review. Shown when any of these are set, or with `review`. */
  review?: boolean
  decisions?: Record<string, HunkDecision>
  defaultDecisions?: Record<string, HunkDecision>
  onDecisionChange?: (hunkId: string, decision: HunkDecision | undefined) => void
  /** Header Accept all and Reject all. Defaults to calling `onDecisionChange` per hunk. */
  onDecideAll?: (decision: HunkDecision | undefined) => void
  /** Show Accept all and Reject all in the header when reviewing. Defaults to true. */
  bulkActions?: boolean
  /** Above this many lines the diff waits behind "Show anyway". Defaults to 1000. */
  maxLines?: number
  /** Wrap long lines in the unified view. The split view always wraps. */
  wrap?: boolean
  /** Show the file header. Turn off when the path is already shown elsewhere. */
  header?: boolean
  /** Extra controls at the end of the header. */
  actions?: React.ReactNode
  /** `card` draws its own surface. `plain` sits inside a surface you already have. */
  variant?: "card" | "plain"
}

interface ParsePatchOptions {
  /** Word-level highlights on finished hunks. Defaults to true. */
  words?: boolean
  /** The text may stop mid-hunk. The last hunk and file are marked incomplete. */
  streaming?: boolean
  /** Path for a patch with no file headers. */
  path?: string
}

interface Draft {
  path: string
  oldPath?: string
  status?: DiffFileStatus
  binary?: boolean
  hunks: DiffHunk[]
  /** The file came from bare `+`, `-` and space lines with no `@@` header. */
  headerless: boolean
  /** Lines still expected by the open hunk's header. */
  oldLeft: number
  newLeft: number
  oldNumber: number
  newNumber: number
}

function hunkId(oldStart: number, newStart: number) {
  return `h-${oldStart}-${newStart}`
}

const HEADERISH = /^(?:diff|---|\+\+\+|@@|index|new |deleted|rename|similarity|Binary)/

/* -------------------------------------------------------------------------------------------------
 * Unified diff parsing
 * -----------------------------------------------------------------------------------------------*/

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/

function stripPrefix(path: string) {
  const clean = path.replace(/\t.*$/, "").trim()
  if (clean === "/dev/null") return undefined
  return clean.replace(/^"(.*)"$/, "$1").replace(/^[ab]\//, "")
}

function countChanges(lines: DiffLine[]) {
  let additions = 0
  let deletions = 0
  for (const line of lines) {
    if (line.kind === "add") additions++
    else if (line.kind === "remove") deletions++
  }
  return { additions, deletions }
}

/**
 * Builds a hunk from its lines. `oldBefore` and `newBefore` count the lines that come before it,
 * so an empty side points at the line before the change, like `@@ -12,0 +13,4 @@`.
 */
function makeHunk(lines: DiffLine[], oldBefore: number, newBefore: number, heading?: string) {
  let oldLines = 0
  let newLines = 0
  for (const line of lines) {
    if (line.oldNumber !== undefined) oldLines++
    if (line.newNumber !== undefined) newLines++
  }
  const oldStart = oldLines ? oldBefore + 1 : oldBefore
  const newStart = newLines ? newBefore + 1 : newBefore
  const { additions, deletions } = countChanges(lines)
  const hunk: DiffHunk = {
    id: hunkId(oldStart, newStart),
    oldStart,
    oldLines,
    newStart,
    newLines,
    ...(heading ? { heading } : {}),
    lines,
    additions,
    deletions,
    complete: true,
  }
  return hunk
}

/* -------------------------------------------------------------------------------------------------
 * Words
 * -----------------------------------------------------------------------------------------------*/

const TOKEN = /\s+|[\p{L}\p{N}_$]+|[^\s\p{L}\p{N}_$]/gu

function tokenize(text: string): string[] {
  return text.match(TOKEN) ?? []
}

/**
 * chatcn-diff: dependency-free diffs for code review UIs.
 *
 * - `myersDiff` is Myers' O(ND) algorithm in linear space (the middle-snake bisection), with
 *   common prefix and suffix trimming and a work budget so huge inputs degrade instead of hang.
 * - `diffText` turns two versions of a file into hunks with context and word-level highlights.
 * - `parsePatch` reads unified diff text (git or plain), including a patch that is still streaming.
 * - `applyHunks` builds the resulting file from per-hunk accept and reject decisions.
 */

/* -------------------------------------------------------------------------------------------------
 * Types
 * -----------------------------------------------------------------------------------------------*/

type DiffOpType = "equal" | "insert" | "delete"

/** A run of equal, inserted or deleted items. Deletes always come before inserts in a change. */
interface DiffOp {
  type: DiffOpType
  count: number
}

/** Maps items to small integers so the inner loop compares numbers, never strings. */
function intern<T>(a: readonly T[], b: readonly T[]): [Int32Array, Int32Array] {
  const ids = new Map<T, number>()
  const map = (list: readonly T[]) => {
    const out = new Int32Array(list.length)
    for (let i = 0; i < list.length; i++) {
      const item = list[i] as T
      let id = ids.get(item)
      if (id === undefined) {
        id = ids.size
        ids.set(item, id)
      }
      out[i] = id
    }
    return out
  }
  return [map(a), map(b)]
}

class OpList {
  ops: DiffOp[] = []
  push(type: DiffOpType, count: number) {
    if (count <= 0) return
    const last = this.ops[this.ops.length - 1]
    if (last && last.type === type) last.count += count
    else this.ops.push({ type, count })
  }
}

/* -------------------------------------------------------------------------------------------------
 * Myers diff
 * -----------------------------------------------------------------------------------------------*/

const DEFAULT_BUDGET = 20_000_000

/**
 * Finds the middle snake by walking forward from the start and backward from the end at once,
 * then recurses on both halves. Memory stays linear in the input size.
 */
function bisect(
  a: Int32Array,
  aLo: number,
  aHi: number,
  b: Int32Array,
  bLo: number,
  bHi: number,
  out: OpList,
  state: { budget: number },
) {
  const n = aHi - aLo
  const m = bHi - bLo
  const maxD = Math.ceil((n + m) / 2)
  const offset = maxD
  const size = 2 * maxD + 2
  const v1 = new Int32Array(size).fill(-1)
  const v2 = new Int32Array(size).fill(-1)
  v1[offset + 1] = 0
  v2[offset + 1] = 0
  const delta = n - m
  // With an odd delta the paths meet on a forward step, otherwise on a backward step.
  const front = delta % 2 !== 0
  let k1start = 0
  let k1end = 0
  let k2start = 0
  let k2end = 0

  for (let d = 0; d < maxD; d++) {
    if (state.budget <= 0) break
    for (let k1 = -d + k1start; k1 <= d - k1end; k1 += 2) {
      const k1o = offset + k1
      let x1 =
        k1 === -d || (k1 !== d && (v1[k1o - 1] as number) < (v1[k1o + 1] as number))
          ? (v1[k1o + 1] as number)
          : (v1[k1o - 1] as number) + 1
      let y1 = x1 - k1
      const from1 = x1
      while (x1 < n && y1 < m && a[aLo + x1] === b[bLo + y1]) {
        x1++
        y1++
      }
      state.budget -= x1 - from1 + 1
      v1[k1o] = x1
      if (x1 > n) k1end += 2
      else if (y1 > m) k1start += 2
      else if (front) {
        const k2o = offset + delta - k1
        if (k2o >= 0 && k2o < size && v2[k2o] !== -1) {
          const x2 = n - (v2[k2o] as number)
          if (x1 >= x2) {
            diffRange(a, aLo, aLo + x1, b, bLo, bLo + y1, out, state)
            diffRange(a, aLo + x1, aHi, b, bLo + y1, bHi, out, state)
            return
          }
        }
      }
    }
    for (let k2 = -d + k2start; k2 <= d - k2end; k2 += 2) {
      const k2o = offset + k2
      let x2 =
        k2 === -d || (k2 !== d && (v2[k2o - 1] as number) < (v2[k2o + 1] as number))
          ? (v2[k2o + 1] as number)
          : (v2[k2o - 1] as number) + 1
      let y2 = x2 - k2
      const from2 = x2
      while (x2 < n && y2 < m && a[aHi - 1 - x2] === b[bHi - 1 - y2]) {
        x2++
        y2++
      }
      state.budget -= x2 - from2 + 1
      v2[k2o] = x2
      if (x2 > n) k2end += 2
      else if (y2 > m) k2start += 2
      else if (!front) {
        const k1o = offset + delta - k2
        if (k1o >= 0 && k1o < size && v1[k1o] !== -1) {
          const x1 = v1[k1o] as number
          const y1 = offset + x1 - k1o
          if (x1 >= n - x2) {
            diffRange(a, aLo, aLo + x1, b, bLo, bLo + y1, out, state)
            diffRange(a, aLo + x1, aHi, b, bLo + y1, bHi, out, state)
            return
          }
        }
      }
    }
  }
  // Over budget, or no overlap found: replace the whole range.
  out.push("delete", n)
  out.push("insert", m)
}

function diffRange(
  a: Int32Array,
  aLo: number,
  aHi: number,
  b: Int32Array,
  bLo: number,
  bHi: number,
  out: OpList,
  state: { budget: number },
) {
  let prefix = 0
  while (aLo + prefix < aHi && bLo + prefix < bHi && a[aLo + prefix] === b[bLo + prefix]) prefix++
  out.push("equal", prefix)
  aLo += prefix
  bLo += prefix

  let suffix = 0
  while (aHi - suffix > aLo && bHi - suffix > bLo && a[aHi - 1 - suffix] === b[bHi - 1 - suffix])
    suffix++
  aHi -= suffix
  bHi -= suffix

  if (aLo === aHi) out.push("insert", bHi - bLo)
  else if (bLo === bHi) out.push("delete", aHi - aLo)
  else bisect(a, aLo, aHi, b, bLo, bHi, out, state)

  out.push("equal", suffix)
}

/** Merges runs and puts every delete before the inserts of the same change. */
function normalize(ops: DiffOp[]): DiffOp[] {
  const out = new OpList()
  let del = 0
  let ins = 0
  const flush = () => {
    out.push("delete", del)
    out.push("insert", ins)
    del = 0
    ins = 0
  }
  for (const op of ops) {
    if (op.type === "equal") {
      flush()
      out.push("equal", op.count)
    } else if (op.type === "delete") del += op.count
    else ins += op.count
  }
  flush()
  return out.ops
}

/**
 * Shortest edit script from `a` to `b`. Items compare with `===`. Within each change, deletes
 * come before inserts, the order every diff tool shows.
 */
function myersDiff<T>(
  a: readonly T[],
  b: readonly T[],
  options: { budget?: number } = {},
): DiffOp[] {
  const [x, y] = intern(a, b)
  const out = new OpList()
  const state = { budget: options.budget ?? DEFAULT_BUDGET }
  diffRange(x, 0, x.length, y, 0, y.length, out, state)
  return normalize(out.ops)
}

/** Below this share of unchanged characters, a pair of lines is a rewrite, not an edit. */
const MIN_SIMILARITY = 0.4

/**
 * Word-level diff of two lines. Returns `null` when the lines have too little in common for word
 * highlights to help: then the whole line is the change.
 */
function diffWords(
  oldLine: string,
  newLine: string,
): { old: DiffSegment[]; new: DiffSegment[] } | null {
  if (oldLine === newLine) return null
  const a = tokenize(oldLine)
  const b = tokenize(newLine)
  const ops = myersDiff(a, b, { budget: 200_000 })

  type Piece = { type: DiffOpType; old: string; new: string }
  const pieces: Piece[] = []
  let i = 0
  let j = 0
  for (const op of ops) {
    const oldText = op.type === "insert" ? "" : a.slice(i, i + op.count).join("")
    const newText = op.type === "delete" ? "" : b.slice(j, j + op.count).join("")
    if (op.type !== "insert") i += op.count
    if (op.type !== "delete") j += op.count
    pieces.push({ type: op.type, old: oldText, new: newText })
  }

  let same = 0
  for (const piece of pieces) if (piece.type === "equal") same += piece.old.trim().length
  const longest = Math.max(oldLine.trim().length, newLine.trim().length, 1)
  if (same / longest < MIN_SIMILARITY) return null

  const toSegments = (side: "old" | "new") => {
    const segments: DiffSegment[] = []
    for (const piece of pieces) {
      const text = piece[side]
      if (!text) continue
      const changed = piece.type !== "equal"
      const last = segments[segments.length - 1]
      if (last && last.changed === changed) last.text += text
      else segments.push({ text, changed })
    }
    // On each side, a lone space or punctuation mark between two changes joins them, so
    // `a + b` to `x - y` reads as one change, not three.
    const merged: DiffSegment[] = []
    for (let k = 0; k < segments.length; k++) {
      const seg = segments[k] as DiffSegment
      const prev = merged[merged.length - 1]
      const next = segments[k + 1]
      const short = seg.text.trim() === "" || seg.text.length === 1
      if (!seg.changed && short && prev?.changed && next?.changed) {
        prev.text += seg.text + next.text
        k++
      } else if (prev && prev.changed === seg.changed) prev.text += seg.text
      else merged.push({ ...seg })
    }
    return merged
  }
  return { old: toSegments("old"), new: toSegments("new") }
}

/**
 * Pairs removed and added lines inside each change block (first with first) and attaches word
 * segments to pairs that look alike. Mutates and returns `lines`.
 */
function refineWords(lines: DiffLine[]): DiffLine[] {
  let i = 0
  while (i < lines.length) {
    if (lines[i]?.kind !== "remove") {
      i++
      continue
    }
    const removeStart = i
    while (lines[i]?.kind === "remove") i++
    const addStart = i
    while (lines[i]?.kind === "add") i++
    const pairs = Math.min(addStart - removeStart, i - addStart)
    for (let p = 0; p < pairs; p++) {
      const removed = lines[removeStart + p] as DiffLine
      const added = lines[addStart + p] as DiffLine
      const words = diffWords(removed.text, added.text)
      if (words) {
        removed.segments = words.old
        added.segments = words.new
      }
    }
  }
  return lines
}

/**
 * Parses unified diff text: one or more files with `diff --git`, `---`/`+++` headers, renames,
 * new and deleted files, binary markers and `@@` hunks. A bare list of `+`, `-` and space lines
 * also works. With `streaming`, an unfinished last hunk renders as far as it has arrived and is
 * marked incomplete.
 */
function parsePatch(text: string, options: ParsePatchOptions = {}): DiffFile[] {
  const { words = true, streaming = false } = options
  const rows = text.split("\n")
  // A finished patch ends with a newline. Without one, a streamed patch stopped mid-line.
  const partialTail = streaming && !text.endsWith("\n") && text !== ""
  if (rows[rows.length - 1] === "") rows.pop()

  const files: Draft[] = []
  let file: Draft | undefined
  let hunk: DiffHunk | undefined
  let tailHunk: DiffHunk | undefined

  const newFile = (path = options.path ?? ""): Draft => {
    const draft: Draft = {
      path,
      hunks: [],
      headerless: false,
      oldLeft: 0,
      newLeft: 0,
      oldNumber: 1,
      newNumber: 1,
    }
    files.push(draft)
    return draft
  }
  const openHunk = (
    draft: Draft,
    oldStart: number,
    oldLines: number,
    newStart: number,
    newLines: number,
    heading?: string,
  ) => {
    hunk = {
      id: hunkId(oldStart, newStart),
      oldStart,
      oldLines,
      newStart,
      newLines,
      ...(heading ? { heading } : {}),
      lines: [],
      additions: 0,
      deletions: 0,
      complete: false,
    }
    draft.hunks.push(hunk)
    draft.oldLeft = oldLines
    draft.newLeft = newLines
    draft.oldNumber = oldLines === 0 ? oldStart + 1 : oldStart
    draft.newNumber = newLines === 0 ? newStart + 1 : newStart
  }
  const pushLine = (draft: Draft, open: DiffHunk, sign: string, body: string) => {
    if (sign === "+") open.lines.push({ kind: "add", text: body, newNumber: draft.newNumber++ })
    else if (sign === "-")
      open.lines.push({ kind: "remove", text: body, oldNumber: draft.oldNumber++ })
    else
      open.lines.push({
        kind: "context",
        text: body,
        oldNumber: draft.oldNumber++,
        newNumber: draft.newNumber++,
      })
  }

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] as string
    const line = row.endsWith("\r") ? row.slice(0, -1) : row
    const lastRow = r === rows.length - 1
    const sign = line[0] ?? " "

    // Inside a hunk the header counts say what each line is, so `--- x` can be a removed line.
    if (file && hunk && !file.headerless && (file.oldLeft > 0 || file.newLeft > 0)) {
      const fits =
        (sign === "+" && file.newLeft > 0) ||
        (sign === "-" && file.oldLeft > 0) ||
        (sign === " " && file.oldLeft > 0 && file.newLeft > 0)
      if (fits) {
        pushLine(file, hunk, sign, line.slice(1))
        if (sign !== "+") file.oldLeft--
        if (sign !== "-") file.newLeft--
        if (lastRow && partialTail) tailHunk = hunk
        continue
      }
      if (sign === "\\") continue
      // The header undercounted: whatever this is, it is not part of the hunk.
      file.oldLeft = 0
      file.newLeft = 0
    }

    if (sign === "\\") continue
    // A header that is still arriving waits until it is whole, and `---` until its `+++`.
    if (lastRow && streaming && (partialTail ? HEADERISH.test(line) : line.startsWith("--- ")))
      continue

    if (line.startsWith("diff --git ")) {
      const m = /^diff --git "?a\/(.+?)"? "?b\/(.+?)"?$/.exec(line)
      file = newFile(m?.[2] ?? "")
      hunk = undefined
      if (m?.[1] && m[2] && m[1] !== m[2]) file.oldPath = m[1]
      continue
    }

    const header = HUNK_HEADER.exec(line)
    if (header) {
      if (!file || file.headerless) file = newFile()
      openHunk(
        file,
        Number(header[1]),
        header[2] === undefined ? 1 : Number(header[2]),
        Number(header[3]),
        header[4] === undefined ? 1 : Number(header[4]),
        header[5]?.trim(),
      )
      continue
    }

    if (line.startsWith("--- ") && rows[r + 1]?.startsWith("+++ ")) {
      // Without `diff --git`, a second `---` starts the next file of a plain patch.
      if (!file || file.hunks.length > 0) file = newFile()
      hunk = undefined
      const from = stripPrefix(line.slice(4))
      const to = stripPrefix((rows[r + 1] as string).slice(4))
      if (from === undefined) file.status = "added"
      if (to === undefined) file.status = "deleted"
      file.path = to ?? from ?? file.path
      if (from && to && from !== to) file.oldPath = from
      r++
      continue
    }

    // File metadata between `diff --git` and the first hunk.
    if (file && file.hunks.length === 0 && !file.headerless && !/^[-+ ]/.test(line)) {
      if (line.startsWith("new file mode")) file.status = "added"
      else if (line.startsWith("deleted file mode")) file.status = "deleted"
      else if (line.startsWith("rename from ")) file.oldPath = line.slice(12)
      else if (line.startsWith("rename to ")) file.path = line.slice(10)
      else if (line.startsWith("Binary files ") || line.startsWith("GIT binary patch"))
        file.binary = true
      continue
    }

    // A headerless patch: bare `+`, `-` and space lines. Numbering starts at 1.
    if (/^[-+ ]/.test(line) && (!file || file.hunks.length === 0 || file.headerless)) {
      if (!file) file = newFile()
      if (!file.headerless) {
        file.headerless = true
        openHunk(file, 1, 0, 1, 0)
        file.oldNumber = 1
        file.newNumber = 1
      }
      const open = file.hunks[file.hunks.length - 1] as DiffHunk
      pushLine(file, open, sign, line.slice(1))
      if (lastRow && partialTail) tailHunk = open
    }
  }

  return files.map((draft, index) => {
    const lastFile = index === files.length - 1
    const hunks = draft.hunks.map((h, hi) => {
      const lastHunk = lastFile && hi === draft.hunks.length - 1
      const stillStreaming = streaming && lastHunk
      let next: DiffHunk = h
      let complete: boolean
      if (draft.headerless) {
        next = makeHunk(h.lines, 0, 0)
        complete = !stillStreaming
      } else {
        Object.assign(next, countChanges(h.lines))
        const filled = !(lastHunk && (draft.oldLeft > 0 || draft.newLeft > 0))
        // Finished patches are complete even if a header overcounted.
        complete = stillStreaming ? filled : true
      }
      if (h === tailHunk) complete = false
      if (complete && words) refineWords(next.lines)
      return { ...next, complete }
    })
    const totals = hunks.reduce(
      (sum, h) => ({
        additions: sum.additions + h.additions,
        deletions: sum.deletions + h.deletions,
      }),
      { additions: 0, deletions: 0 },
    )
    const status =
      draft.status ?? (draft.oldPath && draft.oldPath !== draft.path ? "renamed" : "modified")
    const out: DiffFile = {
      path: draft.path,
      ...(draft.oldPath && draft.oldPath !== draft.path ? { oldPath: draft.oldPath } : {}),
      status,
      hunks,
      ...totals,
      ...(draft.binary ? { binary: true } : {}),
      complete: !(streaming && lastFile) && hunks.every((h) => h.complete),
    }
    return out
  })
}

interface DiffTextOptions {
  path?: string
  oldPath?: string
  status?: DiffFileStatus
  /** Unchanged lines kept around each change. Defaults to 3. */
  context?: number
  /** Word-level highlights on changed lines. Defaults to true. */
  words?: boolean
  /** Work budget for the line diff. Above it, the rest becomes one delete plus one insert. */
  budget?: number
}

/* -------------------------------------------------------------------------------------------------
 * Files and hunks
 * -----------------------------------------------------------------------------------------------*/

/** Splits text into lines. A trailing newline does not make an extra empty line. */
function splitLines(text: string): string[] {
  if (text === "") return []
  const lines = text.split("\n")
  if (lines[lines.length - 1] === "") lines.pop()
  return lines.map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line))
}

/**
 * Slides pure insert and pure delete blocks along runs of identical lines so they read the way a
 * person would write them. Myers may report `+ }` `+` `+ export interface X {` ... where the
 * natural block is `+ export interface X {` ... `+ }` `+`. Among the equivalent positions this
 * picks the lowest one whose last line is blank, else the lowest one, like git's slider.
 */
function slideBlocks(ops: DiffOp[], a: readonly string[], b: readonly string[]): DiffOp[] {
  type Entry = { k: DiffOpType; text: string }
  const entries: Entry[] = []
  let i = 0
  let j = 0
  for (const op of ops) {
    for (let c = 0; c < op.count; c++) {
      if (op.type === "delete") entries.push({ k: op.type, text: a[i++] as string })
      else {
        entries.push({ k: op.type, text: b[j] as string })
        j++
        if (op.type === "equal") i++
      }
    }
  }

  let s = 0
  while (s < entries.length) {
    const kind = (entries[s] as Entry).k
    if (kind === "equal") {
      s++
      continue
    }
    let e = s
    while (e < entries.length && (entries[e] as Entry).k === kind) e++
    const pure =
      (s === 0 || (entries[s - 1] as Entry).k === "equal") &&
      (e === entries.length || (entries[e] as Entry).k === "equal")
    if (!pure) {
      s = e
      continue
    }
    const at = (n: number) => entries[n] as Entry
    // Slide up as far as possible.
    while (s > 0 && at(s - 1).k === "equal" && at(s - 1).text === at(e - 1).text) {
      at(e - 1).k = "equal"
      at(s - 1).k = kind
      s--
      e--
    }
    // Walk down, remembering the best stop.
    let best = s
    let bestBlank = at(e - 1).text.trim() === ""
    while (e < entries.length && at(e).k === "equal" && at(s).text === at(e).text) {
      at(s).k = "equal"
      at(e).k = kind
      s++
      e++
      const blank = at(e - 1).text.trim() === ""
      if (blank || !bestBlank) {
        best = s
        bestBlank = blank
      }
    }
    // Slide back up to the best stop.
    while (s > best) {
      at(e - 1).k = "equal"
      at(s - 1).k = kind
      s--
      e--
    }
    s = e
  }

  const out = new OpList()
  for (const entry of entries) out.push(entry.k, 1)
  return out.ops
}

function statusFor(oldText: string, newText: string, path?: string, oldPath?: string) {
  if (oldPath && path && oldPath !== path) return "renamed" as const
  if (oldText === "" && newText !== "") return "added" as const
  if (newText === "" && oldText !== "") return "deleted" as const
  return "modified" as const
}

/** Diffs two versions of a file into hunks with `context` unchanged lines around each change. */
export function diffText(oldText: string, newText: string, options: DiffTextOptions = {}): DiffFile {
  const { context = 3, words = true } = options
  const a = splitLines(oldText)
  const b = splitLines(newText)
  const ops = slideBlocks(myersDiff(a, b, { budget: options.budget }), a, b)

  const all: DiffLine[] = []
  // Old and new lines consumed before each entry of `all`, for hunk starts.
  const cursors: Array<[number, number]> = []
  let i = 0
  let j = 0
  for (const op of ops) {
    for (let c = 0; c < op.count; c++) {
      cursors.push([i, j])
      if (op.type === "equal") {
        all.push({ kind: "context", text: b[j] as string, oldNumber: i + 1, newNumber: j + 1 })
        i++
        j++
      } else if (op.type === "delete") {
        all.push({ kind: "remove", text: a[i] as string, oldNumber: i + 1 })
        i++
      } else {
        all.push({ kind: "add", text: b[j] as string, newNumber: j + 1 })
        j++
      }
    }
  }

  // Group changes whose context windows touch into one hunk.
  const hunks: DiffHunk[] = []
  let k = 0
  while (k < all.length) {
    if (all[k]?.kind === "context") {
      k++
      continue
    }
    const start = Math.max(0, k - context)
    let end = k
    let lastChange = k
    while (end < all.length) {
      if (all[end]?.kind !== "context") lastChange = end
      else if (end - lastChange > context * 2) break
      end++
    }
    const stop = Math.min(all.length, lastChange + context + 1)
    const lines = all.slice(start, stop)
    const [oldBefore, newBefore] = cursors[start] as [number, number]
    hunks.push(makeHunk(words ? refineWords(lines) : lines, oldBefore, newBefore))
    k = stop
  }

  const totals = countChanges(all)
  return {
    path: options.path ?? "",
    ...(options.oldPath && options.oldPath !== options.path ? { oldPath: options.oldPath } : {}),
    status: options.status ?? statusFor(oldText, newText, options.path, options.oldPath),
    hunks,
    additions: totals.additions,
    deletions: totals.deletions,
    source: { old: a, new: b, oldEol: oldText.endsWith("\n"), newEol: newText.endsWith("\n") },
    complete: true,
  }
}

/* -------------------------------------------------------------------------------------------------
 * DiffViewer
 * -----------------------------------------------------------------------------------------------*/

const EMPTY: Record<string, HunkDecision> = {}

interface DiffGap {
  /** Index of the hunk after the gap, or `hunks.length` for the lines after the last hunk. */
  index: number
  count: number
  oldFrom: number
  newFrom: number
}

/** First old and new line a hunk covers, and where it ends (exclusive). */
function hunkRange(hunk: DiffHunk) {
  const oldFrom = hunk.oldLines === 0 ? hunk.oldStart + 1 : hunk.oldStart
  const newFrom = hunk.newLines === 0 ? hunk.newStart + 1 : hunk.newStart
  return { oldFrom, oldTo: oldFrom + hunk.oldLines, newFrom, newTo: newFrom + hunk.newLines }
}

/**
 * Unchanged regions between hunks. The trailing region is only known when the file has a
 * `source`. Counts come from line numbers, so they work for parsed patches too.
 */
function diffGaps(file: DiffFile): DiffGap[] {
  const gaps: DiffGap[] = []
  let oldNext = 1
  let newNext = 1
  file.hunks.forEach((hunk, index) => {
    const r = hunkRange(hunk)
    const count = r.oldFrom - oldNext
    if (count > 0) gaps.push({ index, count, oldFrom: oldNext, newFrom: newNext })
    oldNext = r.oldTo
    newNext = r.newTo
  })
  if (file.source && file.hunks.length > 0) {
    const count = file.source.old.length - oldNext + 1
    if (count > 0)
      gaps.push({ index: file.hunks.length, count, oldFrom: oldNext, newFrom: newNext })
  }
  return gaps
}

/** Which line number columns a unified row shows. A new or deleted file only has one side. */
type NumberColumns = "both" | "old" | "new"

const STATUS_LABEL: Partial<Record<DiffFile["status"], string>> = {
  added: "New file",
  deleted: "Deleted",
}

/* -------------------------------------------------------------------------------------------------
 * Small parts
 * -----------------------------------------------------------------------------------------------*/

const fmt = (n: number) => n.toLocaleString("en-US")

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

/**
 * The only shimmer in chatcn: a status label such as "Thinking". Static under reduced motion.
 * Pass `active={false}` to settle it into plain subtle text.
 */
function ShimmerText({
  active = true,
  className,
  ...props
}: React.ComponentProps<"span"> & { active?: boolean }) {
  return (
    <span
      data-slot="shimmer-text"
      className={cn("font-medium", active ? "chatcn-shimmer" : "text-(color:--chatcn-fg-subtle)", className)}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Hunk
 * -----------------------------------------------------------------------------------------------*/

interface HunkProps {
  hunk: DiffHunk
  index: number
  count: number
  view: DiffView
  tone: DiffTone
  wrap: boolean
  review: boolean
  streaming: boolean
  decision?: HunkDecision
  gap?: DiffGap
  gapExpandable: boolean
  gapOpen: boolean
  extra: DiffLine[]
  peek: boolean
  active: boolean
  numbers: NumberColumns
  onDecide: (decision: HunkDecision | undefined) => void
  onExpandGap: () => void
  onPeek: () => void
  onFocusHunk: () => void
  hunkRef: (el: HTMLDivElement | null) => void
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
  ["path", {"d":"m7.5 9 3.09-3.09a2 2 0 0 1 2.82 0L16.5 9"}],
  ["path", {"d":"m7.5 15 3.09 3.09a2 2 0 0 0 2.82 0L16.5 15"}],
]

const ChevronsUpDownIcon: Icon = /* @__PURE__ */ createIcon("chevrons-up-down", iconNode)

/** Collapsed unchanged lines between hunks. The chevrons sit in the gutter, over the line numbers. */
function GapRow({
  count,
  expandable,
  onExpand,
  heading,
  writing,
  className,
}: {
  count: number
  expandable: boolean
  onExpand: () => void
  heading?: string
  writing?: boolean
  className?: string
}) {
  const text = `${fmt(count)} unchanged ${count === 1 ? "line" : "lines"}`
  return (
    <div
      data-slot="diff-gap"
      className={cn(
        "bg-(color:--chatcn-bg-subtle) text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) flex min-h-8 items-center gap-2 ps-1.5 pe-3.5",
        className,
      )}
    >
      {expandable ? (
        <Button
          size="xs"
          className="text-(color:--chatcn-fg-subtle) shrink-0 tabular-nums"
          onClick={onExpand}
        >
          <ChevronsUpDownIcon />
          Show {text}
        </Button>
      ) : (
        <span className="shrink-0 ps-2 tabular-nums">{text}</span>
      )}
      {heading ? (
        <span dir="ltr" className="min-w-0 truncate font-mono" title={heading}>
          {heading}
        </span>
      ) : null}
      {writing ? <ShimmerText className="text-[0.75rem]/[1rem] ms-auto">Writing</ShimmerText> : null}
    </div>
  )
}

/** True while the element scrolls sideways, so it only joins the tab order when it has to. */
function useScrollsX<T extends HTMLElement>(enabled: boolean) {
  const ref = React.useRef<T>(null)
  const [scrolls, setScrolls] = React.useState(false)
  React.useEffect(() => {
    const el = ref.current
    if (!enabled || !el || typeof ResizeObserver === "undefined") {
      setScrolls(false)
      return
    }
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 1)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => ro.disconnect()
  }, [enabled])
  return [ref, scrolls] as const
}

/** Side by side rows: context on both sides, removed lines left, added lines right. */
function splitRows(lines: DiffLine[]): Array<{ left?: DiffLine; right?: DiffLine }> {
  const rows: Array<{ left?: DiffLine; right?: DiffLine }> = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i] as DiffLine
    if (line.kind === "context") {
      rows.push({ left: line, right: line })
      i++
      continue
    }
    const removed: DiffLine[] = []
    const added: DiffLine[] = []
    while (lines[i]?.kind === "remove") removed.push(lines[i++] as DiffLine)
    while (lines[i]?.kind === "add") added.push(lines[i++] as DiffLine)
    for (let r = 0; r < Math.max(removed.length, added.length); r++) {
      rows.push({ left: removed[r], right: added[r] })
    }
  }
  return rows
}

/* -------------------------------------------------------------------------------------------------
 * Tone
 * Red and green by default, from the `--chatcn-diff-*` tokens: a tinted row, a 1 px rule and a
 * stronger word highlight. The +/- glyphs and the screen reader labels carry the meaning on their
 * own, so `mono` (grays and weight only) reads the same for people who cannot tell the hues apart.
 * -----------------------------------------------------------------------------------------------*/

const TONES = {
  mono: {
    add: "bg-(color:--chatcn-alpha-200) text-(color:--chatcn-fg) before:bg-(color:--chatcn-fg)",
    remove: "bg-(color:--chatcn-alpha-100) text-(color:--chatcn-fg-subtle) before:bg-(color:--chatcn-border-strong)",
    addWord: "bg-(color:--chatcn-alpha-500) text-(color:--chatcn-fg)",
    removeWord: "bg-(color:--chatcn-alpha-400) text-(color:--chatcn-fg-muted)",
    addGlyph: "text-(color:--chatcn-fg)",
    removeGlyph: "text-(color:--chatcn-fg-subtle)",
    plus: "text-(color:--chatcn-fg)",
    minus: "text-(color:--chatcn-fg-subtle)",
    addGutter: "bg-(color:--chatcn-alpha-200)",
    removeGutter: "bg-(color:--chatcn-alpha-100)",
  },
  color: {
    add: "bg-(color:--chatcn-diff-add-bg) text-(color:--chatcn-fg) before:bg-(color:--chatcn-diff-add-fg)",
    remove: "bg-(color:--chatcn-diff-del-bg) text-(color:--chatcn-fg) before:bg-(color:--chatcn-diff-del-fg)",
    addWord: "bg-(color:--chatcn-diff-add-word-bg) text-(color:--chatcn-fg)",
    removeWord: "bg-(color:--chatcn-diff-del-word-bg) text-(color:--chatcn-fg)",
    addGlyph: "text-(color:--chatcn-diff-add-fg)",
    removeGlyph: "text-(color:--chatcn-diff-del-fg)",
    plus: "text-(color:--chatcn-diff-add-fg)",
    minus: "text-(color:--chatcn-diff-del-fg)",
    addGutter: "bg-(color:--chatcn-diff-add-gutter)",
    removeGutter: "bg-(color:--chatcn-diff-del-gutter)",
  },
} as const

function rowTone(kind: DiffLine["kind"], tone: DiffTone) {
  if (kind === "context") return "text-(color:--chatcn-fg-muted)"
  return cn(
    "before:absolute before:inset-y-0 before:start-0 before:w-px",
    kind === "add" ? TONES[tone].add : TONES[tone].remove,
  )
}

function Num({
  value,
  strong,
  gutter,
}: {
  value?: number
  strong?: boolean
  /** A changed row's number cell takes a deeper step of the row tint, so changes scan down the edge. */
  gutter?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "text-[0.75rem]/[1rem] w-(--diff-num) shrink-0 pe-2 text-end leading-5 tabular-nums select-none",
        strong ? "text-(color:--chatcn-fg-muted)" : "text-(color:--chatcn-fg-subtle)",
        gutter,
      )}
    >
      {value ?? ""}
    </span>
  )
}

function gutterTone(kind: DiffLine["kind"], tone: DiffTone) {
  if (kind === "context") return undefined
  return kind === "add" ? TONES[tone].addGutter : TONES[tone].removeGutter
}

function Glyph({ kind, tone }: { kind: DiffLine["kind"]; tone: DiffTone }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "w-5 shrink-0 text-center select-none",
        kind === "add" && cn("font-medium", TONES[tone].addGlyph),
        kind === "remove" && TONES[tone].removeGlyph,
      )}
    >
      {kind === "add" ? "+" : kind === "remove" ? "-" : ""}
    </span>
  )
}

function srLabel(line: DiffLine) {
  if (line.kind === "add") return `Added line ${line.newNumber}: `
  if (line.kind === "remove") return `Removed line ${line.oldNumber}: `
  return ""
}

function Segments({ segments, word }: { segments: DiffSegment[]; word: string }) {
  return (
    <>
      {segments.map((segment, i) =>
        segment.changed ? (
          <span key={i} className={cn("rounded-[2px] [box-decoration-break:clone]", word)}>
            {segment.text}
          </span>
        ) : (
          <React.Fragment key={i}>{segment.text}</React.Fragment>
        ),
      )}
    </>
  )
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

function LineText({ line, tone, caret }: { line: DiffLine; tone: DiffTone; caret?: boolean }) {
  const t = TONES[tone]
  const word = line.kind === "add" ? t.addWord : t.removeWord
  return (
    <>
      {line.kind !== "context" ? <span className="sr-only">{srLabel(line)}</span> : null}
      {line.segments ? <Segments segments={line.segments} word={word} /> : line.text}
      {caret ? <StreamingCaret /> : null}
    </>
  )
}

function SplitCell({
  line,
  side,
  tone,
  caret,
}: {
  line?: DiffLine
  side: "old" | "new"
  tone: DiffTone
  caret?: boolean
}) {
  if (!line) {
    return <div aria-hidden="true" className="bg-(color:--chatcn-alpha-100) min-h-5" />
  }
  const changed = line.kind !== "context"
  return (
    <div
      data-slot="diff-line"
      data-diff-line={line.kind}
      className={cn("relative flex min-h-5 min-w-0", rowTone(line.kind, tone))}
    >
      <Num
        value={side === "old" ? line.oldNumber : line.newNumber}
        strong={changed}
        gutter={gutterTone(line.kind, tone)}
      />
      <Glyph kind={line.kind} tone={tone} />
      <code className="min-w-0 flex-1 pe-3 font-[inherit] [overflow-wrap:anywhere] whitespace-pre-wrap">
        <LineText line={line} tone={tone} caret={caret} />
      </code>
    </div>
  )
}

const UnifiedRow = React.memo(function UnifiedRow({
  line,
  tone,
  wrap,
  caret,
  numbers = "both",
}: {
  line: DiffLine
  tone: DiffTone
  wrap: boolean
  caret?: boolean
  numbers?: NumberColumns
}) {
  const changed = line.kind !== "context"
  const gutter = gutterTone(line.kind, tone)
  return (
    <div
      data-slot="diff-line"
      data-diff-line={line.kind}
      className={cn("relative flex min-h-5", rowTone(line.kind, tone))}
    >
      {numbers !== "new" ? <Num value={line.oldNumber} strong={changed} gutter={gutter} /> : null}
      {numbers !== "old" ? <Num value={line.newNumber} strong={changed} gutter={gutter} /> : null}
      <Glyph kind={line.kind} tone={tone} />
      <code
        className={cn(
          "min-w-0 flex-1 pe-4 font-[inherit]",
          wrap ? "[overflow-wrap:anywhere] whitespace-pre-wrap" : "whitespace-pre",
        )}
      >
        <LineText line={line} tone={tone} caret={caret} />
      </code>
    </div>
  )
})

function Lines({
  lines,
  view,
  tone,
  wrap,
  caret,
  numbers,
}: {
  lines: DiffLine[]
  view: DiffView
  tone: DiffTone
  wrap: boolean
  caret?: boolean
  numbers?: NumberColumns
}) {
  const last = lines[lines.length - 1]
  const [scrollRef, scrolls] = useScrollsX<HTMLDivElement>(view !== "split" && !wrap)
  if (view === "split") {
    const rows = splitRows(lines)
    return (
      // One divider for the whole hunk, so it runs through the top and bottom padding too.
      <div className="before:bg-(color:--chatcn-border) relative py-1 before:absolute before:inset-y-0 before:start-1/2 before:w-px">
        {rows.map((row, i) => {
          const tail = caret && (row.left === last || row.right === last)
          return (
            <div
              key={`${row.left?.oldNumber ?? ""}-${row.right?.newNumber ?? ""}-${i}`}
              className="grid grid-cols-2"
            >
              <SplitCell
                line={row.left}
                side="old"
                tone={tone}
                caret={tail && row.left === last && !row.right}
              />
              <SplitCell
                line={row.right}
                side="new"
                tone={tone}
                caret={tail && row.right === last}
              />
            </div>
          )
        })}
      </div>
    )
  }
  return (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label only applies while role="group" is set
    <div
      ref={scrollRef}
      // A hunk wider than the viewer scrolls sideways, so the keyboard has to be able to reach it.
      tabIndex={scrolls ? 0 : undefined}
      role={scrolls ? "group" : undefined}
      aria-label={scrolls ? "Changed lines, scrolls sideways" : undefined}
      className={cn(
        "py-1",
        !wrap && "chatcn-scroll overflow-x-auto",
        "focus-visible:outline-(color:--chatcn-accent) outline-none focus-visible:outline-2 focus-visible:-outline-offset-2",
      )}
    >
      <div className={cn(!wrap && "w-max min-w-full")}>
        {lines.map((line) => (
          <UnifiedRow
            key={`${line.kind}-${line.oldNumber ?? ""}-${line.newNumber ?? ""}`}
            line={line}
            tone={tone}
            wrap={wrap}
            caret={caret && line === last}
            numbers={numbers}
          />
        ))}
      </div>
    </div>
  )
}

function rangeLabel(hunk: DiffHunk) {
  const from = hunk.newLines === 0 ? hunk.oldStart : hunk.newStart
  const count = hunk.newLines === 0 ? hunk.oldLines : hunk.newLines
  return count <= 1 ? `Line ${from}` : `Lines ${fmt(from)} to ${fmt(from + count - 1)}`
}

const iconNode2: IconNode = [
  ["path", {"d":"m4.5 12.75 3.23 3.23a2.5 2.5 0 0 0 3.54 0l8.48-8.48"}],
]

const CheckIcon: Icon = /* @__PURE__ */ createIcon("check", iconNode2)

const iconNode3: IconNode = [
  ["path", {"d":"m6 6 12 12"}],
  ["path", {"d":"m18 6-3.88 3.88"}],
  ["path", {"d":"M9.88 14.12 6 18"}],
]

const XIcon: Icon = /* @__PURE__ */ createIcon("x", iconNode3)

/** "+12 -3" in tabular figures. Additions in green, deletions in red (grays under `mono`). */
export function DiffStat({
  additions,
  deletions,
  tone = "color",
  className,
}: {
  additions: number
  deletions: number
  tone?: DiffTone
  className?: string
}) {
  return (
    <span
      data-slot="diff-stat"
      className={cn(
        "text-[0.75rem]/[1rem] inline-flex shrink-0 gap-1.5 font-mono tabular-nums",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={additions > 0 ? cn("font-medium", TONES[tone].plus) : "text-(color:--chatcn-fg-subtle)"}
      >
        +{fmt(additions)}
      </span>
      <span
        aria-hidden="true"
        className={deletions > 0 ? TONES[tone].minus : "text-(color:--chatcn-fg-subtle)"}
      >
        -{fmt(deletions)}
      </span>
      <span className="sr-only">
        {fmt(additions)} added, {fmt(deletions)} removed
      </span>
    </span>
  )
}

const iconNode4: IconNode = [
  ["path", {"d":"M8.25 9h6.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11"}],
  ["path", {"d":"M8.25 4.5 5.16 7.59a2 2 0 0 0 0 2.82l3.09 3.09"}],
]

const Undo2Icon: Icon = /* @__PURE__ */ createIcon("undo-2", iconNode4)

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "rounded-(--chatcn-radius-xs) bg-(color:--chatcn-fill) text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) inline-flex h-5 min-w-5 items-center justify-center px-1 font-sans tabular-nums shadow-[inset_0_-1px_0_var(--chatcn-alpha-300)]",
        className,
      )}
      {...props}
    />
  )
}

function HunkActions({
  decision,
  peek,
  additions,
  deletions,
  tone,
  onDecide,
  onPeek,
}: {
  decision?: HunkDecision
  peek: boolean
  additions: number
  deletions: number
  tone: DiffTone
  onDecide: (decision: HunkDecision | undefined) => void
  onPeek: () => void
}) {
  const hint = "hidden h-4 min-w-4 px-1 group-focus-within/hunk:inline-flex"
  const touch = "pointer-coarse:h-9 pointer-coarse:px-3"
  if (decision) {
    return (
      <span className="ms-auto flex items-center gap-1">
        <span className="text-(color:--chatcn-fg-muted) flex items-center gap-1.5 pe-1.5 font-medium [&_svg]:size-3.5">
          <span
            key={decision}
            className="grid place-items-center motion-safe:animate-[chatcn-swap_150ms_var(--chatcn-ease-out)]"
          >
            {decision === "accepted" ? <CheckIcon /> : <XIcon />}
          </span>
          {decision === "accepted" ? "Accepted" : "Rejected"}
        </span>
        <DiffStat additions={additions} deletions={deletions} tone={tone} className="pe-1" />
        <Button size="xs" className={touch} onClick={onPeek} aria-expanded={peek}>
          {peek ? "Hide" : "Show"}
        </Button>
        <Button size="xs" className={touch} onClick={() => onDecide(undefined)}>
          <Undo2Icon />
          Undo
        </Button>
      </span>
    )
  }
  return (
    <span className="ms-auto flex items-center gap-1">
      <Button size="xs" className={touch} onClick={() => onDecide("rejected")}>
        <XIcon />
        Reject
        <Kbd className={hint}>R</Kbd>
      </Button>
      <Button size="xs" className={touch} variant="outline" onClick={() => onDecide("accepted")}>
        <CheckIcon />
        Accept
        <Kbd className={hint}>A</Kbd>
      </Button>
    </span>
  )
}

function Hunk({
  hunk,
  index,
  count,
  view,
  tone,
  wrap,
  review,
  streaming,
  decision,
  gap,
  gapExpandable,
  gapOpen,
  extra,
  peek,
  active,
  numbers,
  onDecide,
  onExpandGap,
  onPeek,
  onFocusHunk,
  hunkRef,
}: HunkProps) {
  const writing = streaming && !hunk.complete
  const collapsed = decision !== undefined && !peek
  const showGap = Boolean(gap && !gapOpen)
  // Read-only, the expander row also carries the hunk heading, the way GitHub does. While reviewing
  // it stands alone: Accept and Reject sit on the hunk's own row, so they never read as acting on
  // the hidden lines.
  const merged = showGap && !review
  const band = !merged && Boolean(hunk.heading || review || writing)
  const above = index > 0 || showGap || extra.length > 0
  const label = [
    `Change ${index + 1} of ${count}`,
    `${hunk.additions} added, ${hunk.deletions} removed`,
    decision,
  ]
    .filter(Boolean)
    .join(", ")

  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable review unit, not a form fieldset
    <div
      ref={hunkRef}
      role="group"
      aria-label={label}
      tabIndex={active ? 0 : -1}
      onFocus={(event) => {
        if (event.target === event.currentTarget) onFocusHunk()
      }}
      data-slot="diff-hunk"
      data-index={index}
      data-hunk-state={writing ? "streaming" : (decision ?? "pending")}
      className={cn(
        "group/hunk relative outline-none",
        "focus-visible:outline-(color:--chatcn-accent) focus-visible:outline-2 focus-visible:-outline-offset-2",
      )}
    >
      {showGap && gap ? (
        <GapRow
          count={gap.count}
          expandable={gapExpandable}
          onExpand={onExpandGap}
          heading={merged ? hunk.heading : undefined}
          writing={merged && writing}
          className={cn(index > 0 && "border-(color:--chatcn-border) border-t")}
        />
      ) : null}

      {extra.length > 0 ? (
        // Expanded context belongs above the hunk's header, and stays visible when the hunk collapses.
        <div dir="ltr" className="text-[0.8125rem]/[1.25rem] font-mono">
          <Lines lines={extra} view={view} tone={tone} wrap={wrap} numbers={numbers} />
        </div>
      ) : null}

      {band ? (
        <div
          data-slot="diff-hunk-header"
          className={cn(
            "bg-(color:--chatcn-inset) text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 py-1 ps-3.5 pe-3.5",
            above && "border-(color:--chatcn-border) border-t",
          )}
        >
          {hunk.heading ? (
            <span dir="ltr" className="min-w-0 truncate font-mono" title={hunk.heading}>
              {hunk.heading}
            </span>
          ) : (
            <span className="tabular-nums">{rangeLabel(hunk)}</span>
          )}
          {writing ? (
            <ShimmerText className="text-[0.75rem]/[1rem] ms-auto">Writing</ShimmerText>
          ) : review ? (
            <HunkActions
              decision={decision}
              peek={peek}
              additions={hunk.additions}
              deletions={hunk.deletions}
              tone={tone}
              onDecide={onDecide}
              onPeek={onPeek}
            />
          ) : null}
        </div>
      ) : null}

      {collapsed ? null : (
        <div dir="ltr" className="text-[0.8125rem]/[1.25rem] font-mono">
          <Lines
            lines={hunk.lines}
            view={view}
            tone={tone}
            wrap={wrap}
            caret={writing}
            numbers={numbers}
          />
        </div>
      )}
    </div>
  )
}

/** The unchanged lines of a gap, when the file has a `source`. */
function gapLines(file: DiffFile, gap: DiffGap): DiffLine[] {
  if (!file.source) return []
  const out: DiffLine[] = []
  for (let c = 0; c < gap.count; c++) {
    const text = file.source.old[gap.oldFrom - 1 + c]
    if (text === undefined) break
    out.push({ kind: "context", text, oldNumber: gap.oldFrom + c, newNumber: gap.newFrom + c })
  }
  return out
}

/** `src/app/page.tsx` to `{ dir: "src/app/", name: "page.tsx" }`. */
function splitPath(path: string) {
  const slash = path.lastIndexOf("/")
  return slash === -1
    ? { dir: "", name: path }
    : { dir: path.slice(0, slash + 1), name: path.slice(slash + 1) }
}

/**
 * Splits a file name for middle truncation: the head may shrink to an ellipsis, the tail (the end
 * of the stem plus the extension) always stays, so "navigation-provider.tsx" reads "navig…ider.tsx".
 */
function splitName(name: string, keep = 8) {
  if (name.length <= keep + 4) return { head: name, tail: "" }
  return { head: name.slice(0, -keep), tail: name.slice(-keep) }
}

/** A path with the directory dimmed, so the file name is what the eye lands on. */
export function DiffPath({ path, className }: { path: string; className?: string }) {
  const { dir, name } = splitPath(path)
  const { head, tail } = splitName(name)
  return (
    <span
      data-slot="diff-path"
      dir="ltr"
      className={cn("flex min-w-0 font-mono", className)}
      title={path}
    >
      {/* The folder gives way first; the name only truncates when it alone does not fit, in the
          middle so the extension stays, and always leaves 2ch for the folder's ellipsis. */}
      {dir ? (
        // Gives way from its start, so the nearest folder stays ("…/runs/page.tsx").
        <span className="text-(color:--chatcn-fg-subtle) min-w-0 truncate [direction:rtl]">
          <span className="[direction:ltr] [unicode-bidi:isolate]">{dir}</span>
        </span>
      ) : null}
      <span className="text-(color:--chatcn-fg) flex max-w-[calc(100%-2ch)] min-w-0 shrink-0 font-medium">
        <span className="min-w-0 truncate">{head}</span>
        {tail ? <span className="shrink-0">{tail}</span> : null}
      </span>
    </span>
  )
}

const iconNode5: IconNode = [
  ["path", {"d":"m12.5 18.5 4.73-4.73a2.5 2.5 0 0 0 0-3.54L12.5 5.5"}],
  ["path", {"d":"M5 12h9"}],
]

const ArrowRightIcon: Icon = /* @__PURE__ */ createIcon("arrow-right", iconNode5)

interface CopyButtonProps extends Omit<ButtonProps, "value" | "onCopy"> {
  value: string | (() => string)
  label?: string
  onCopy?: (value: string) => void
}

const iconNode6: IconNode = [
  ["path", {"d":"M11.5 9h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 9 18.5v-7A2.5 2.5 0 0 1 11.5 9"}],
  ["path", {"d":"M6 15h-.5A2.5 2.5 0 0 1 3 12.5v-7A2.5 2.5 0 0 1 5.5 3h7A2.5 2.5 0 0 1 15 5.5V6"}],
]

const CopyIcon: Icon = /* @__PURE__ */ createIcon("copy", iconNode6)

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

const iconNode7: IconNode = [
  ["path", {"d":"M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3"}],
  ["path", {"d":"M6.25 12h11.5"}],
]

const Rows2Icon: Icon = /* @__PURE__ */ createIcon("rows-2", iconNode7)

const iconNode8: IconNode = [
  ["path", {"d":"M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3"}],
  ["path", {"d":"M12 6.25v11.5"}],
]

const Columns2Icon: Icon = /* @__PURE__ */ createIcon("columns-2", iconNode8)

/* -------------------------------------------------------------------------------------------------
 * Header
 * -----------------------------------------------------------------------------------------------*/

function ViewToggle({ view, onChange }: { view: DiffView; onChange: (view: DiffView) => void }) {
  const item = (value: DiffView, label: string, icon: React.ReactNode) => (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={view === value}
        onClick={() => onChange(value)}
        className={cn(
          "chatcn-focus rounded-(--chatcn-radius-xs) grid size-6 place-items-center [&_svg]:size-3.5",
          "ease-(--chatcn-ease-standard) transition-[background-color,color,box-shadow] duration-150",
          view === value
            ? "bg-(color:--chatcn-card) text-(color:--chatcn-fg) shadow-(--chatcn-shadow-xs)"
            : "text-(color:--chatcn-fg-subtle) hover:text-(color:--chatcn-fg)",
        )}
      >
        {icon}
      </button>
    </Tooltip>
  )
  return (
    // biome-ignore lint/a11y/useSemanticElements: a toolbar-like pair of toggles, not a form fieldset
    <div
      role="group"
      aria-label="Diff layout"
      className="bg-(color:--chatcn-fill) rounded-(--chatcn-radius-sm) flex shrink-0 items-center p-0.5"
    >
      {item("unified", "Unified", <Rows2Icon />)}
      {item("split", "Split", <Columns2Icon />)}
    </div>
  )
}

/**
 * A file diff for reviewing agent changes: unified or split, word-level highlights, collapsed
 * unchanged regions, per-hunk Accept and Reject with j/k navigation, streaming patches and a guard
 * for very large files. Red and green by default; `tone="mono"` keeps it to grays and weight.
 */
export function DiffViewer({
  file: fileProp,
  patch,
  oldText,
  newText,
  path,
  oldPath,
  view: viewProp,
  defaultView = "unified",
  onViewChange,
  viewToggle = true,
  tone = "color",
  context = 3,
  words = true,
  streaming = false,
  review: reviewProp,
  decisions: decisionsProp,
  defaultDecisions,
  onDecisionChange,
  onDecideAll,
  bulkActions = true,
  maxLines = 1000,
  wrap = false,
  header = true,
  actions,
  variant = "card",
  className,
  ...props
}: DiffViewerProps) {
  const file = React.useMemo<DiffFile | undefined>(() => {
    if (fileProp) return fileProp
    if (patch !== undefined) return parsePatch(patch, { streaming, words, path })[0]
    if (oldText !== undefined || newText !== undefined)
      return diffText(oldText ?? "", newText ?? "", { path, oldPath, context, words })
    return undefined
  }, [fileProp, patch, streaming, words, path, oldText, newText, oldPath, context])

  const shownPath = file?.path || path || ""
  const hunks = file?.hunks ?? []

  const [viewState, setViewState] = React.useState(defaultView)
  const view = viewProp ?? viewState
  const setView = (next: DiffView) => {
    if (viewProp === undefined) setViewState(next)
    onViewChange?.(next)
  }

  const review =
    reviewProp ??
    (decisionsProp !== undefined ||
      defaultDecisions !== undefined ||
      onDecisionChange !== undefined)
  const [decisionState, setDecisionState] = React.useState(defaultDecisions ?? EMPTY)
  const decisions = decisionsProp ?? decisionState
  const [announcement, setAnnouncement] = React.useState("")

  const decide = (hunk: DiffHunk, index: number, decision: HunkDecision | undefined) => {
    if (decisionsProp === undefined) {
      setDecisionState((prev) => {
        const next = { ...prev }
        if (decision) next[hunk.id] = decision
        else delete next[hunk.id]
        return next
      })
    }
    onDecisionChange?.(hunk.id, decision)
    setAnnouncement(`Change ${index + 1} ${decision ?? "back to pending"}`)
  }

  const decideAll = (decision: HunkDecision | undefined) => {
    if (decisionsProp === undefined) {
      setDecisionState(decision ? Object.fromEntries(hunks.map((h) => [h.id, decision])) : EMPTY)
    }
    if (onDecideAll) onDecideAll(decision)
    else for (const hunk of hunks) onDecisionChange?.(hunk.id, decision)
    setAnnouncement(decision ? `All changes ${decision}` : "All changes back to pending")
  }

  // Collapsed regions and decided hunks the user chose to look at again.
  const [openGaps, setOpenGaps] = React.useState<ReadonlySet<number>>(() => new Set())
  const [peeks, setPeeks] = React.useState<ReadonlySet<string>>(() => new Set())
  const toggle = <T,>(set: ReadonlySet<T>, value: T) => {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    return next
  }

  const gaps = React.useMemo(() => (file ? diffGaps(file) : []), [file])
  const gapAt = (index: number) => gaps.find((g) => g.index === index)
  const expandable = Boolean(file?.source)

  // Large file guard. A diff that started streaming stays visible however large it grows.
  const totalLines = hunks.reduce((sum, h) => sum + h.lines.length, 0)
  const [revealed, setRevealed] = React.useState(false)
  React.useEffect(() => {
    if (streaming) setRevealed(true)
  }, [streaming])
  const guarded = !revealed && !streaming && totalLines > maxLines

  // Gutter width follows the largest line number, so short files get a narrow gutter.
  const maxNumber = hunks.reduce(
    (max, h) => {
      return Math.max(max, h.oldStart + h.oldLines, h.newStart + h.newLines)
    },
    file?.source ? Math.max(file.source.old.length, file.source.new.length) : 0,
  )
  const digits = Math.max(2, String(maxNumber).length)
  // A new file has no old numbers and a deleted file no new ones, so the empty column goes.
  const numbers: NumberColumns =
    file?.status === "added" ? "new" : file?.status === "deleted" ? "old" : "both"

  // Announce once when a stream finishes, never per hunk.
  const wasStreaming = React.useRef(streaming)
  React.useEffect(() => {
    if (wasStreaming.current && !streaming && file) {
      setAnnouncement(
        `Diff ready: ${file.hunks.length} ${file.hunks.length === 1 ? "change" : "changes"}, ${file.additions} added, ${file.deletions} removed`,
      )
    }
    wasStreaming.current = streaming
  }, [streaming, file])

  /* Keyboard: j/k or arrows move between hunks, a accepts, r rejects, u clears. */
  const [active, setActive] = React.useState(0)
  const hunkEls = React.useRef<Array<HTMLDivElement | null>>([])
  const focusHunk = (index: number) => {
    const clamped = Math.min(Math.max(index, 0), hunks.length - 1)
    const el = hunkEls.current[clamped]
    if (!el) return
    setActive(clamped)
    // Keyboard-driven, so nothing animates: focus and scroll land instantly.
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: "nearest" })
  }
  const nextPending = (from: number, decided: string) => {
    for (let i = from + 1; i < hunks.length; i++) {
      const h = hunks[i] as DiffHunk
      if (h.id !== decided && !decisions[h.id] && h.complete) return i
    }
    return -1
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.nativeEvent.isComposing) return
    const target = event.target as HTMLElement
    if (target.closest("input, textarea, select, [contenteditable='true']")) return
    const el = target.closest<HTMLElement>("[data-slot='diff-hunk']")
    if (!el) return
    const index = Number(el.dataset.index)
    const hunk = hunks[index]
    if (!hunk) return
    const key = event.key
    const onHunk = target === el
    if (key === "j" || key === "ArrowDown") focusHunk(index + 1)
    else if (key === "k" || key === "ArrowUp") focusHunk(index - 1)
    else if (key === "Home" && onHunk) focusHunk(0)
    else if (key === "End" && onHunk) focusHunk(hunks.length - 1)
    else if (review && hunk.complete && (key === "a" || key === "r")) {
      decide(hunk, index, key === "a" ? "accepted" : "rejected")
      const next = nextPending(index, hunk.id)
      focusHunk(next === -1 ? index : next)
    } else if (review && key === "u" && decisions[hunk.id]) decide(hunk, index, undefined)
    else return
    event.preventDefault()
  }

  const pending = hunks.filter((h) => !decisions[h.id]).length
  const statusLabel = file ? STATUS_LABEL[file.status] : undefined
  const trailing = gapAt(hunks.length)
  const streamingEmpty = streaming && hunks.length === 0

  let body: React.ReactNode
  if (guarded) {
    body = (
      <div className="flex flex-col items-start gap-3 px-4 py-5">
        <div className="flex flex-col gap-1">
          <p className="text-[0.875rem]/[1.25rem] tracking-[-0.003em] text-(color:--chatcn-fg) font-medium">This diff is large</p>
          <p className="text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg-muted) text-pretty tabular-nums">
            {fmt(totalLines)} lines in {fmt(hunks.length)} {hunks.length === 1 ? "hunk" : "hunks"}.
            Rendering it all at once can slow the page down.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setRevealed(true)}>
          Show anyway
        </Button>
      </div>
    )
  } else if (file?.binary) {
    body = <p className="text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg-subtle) px-4 py-5">Binary file not shown.</p>
  } else if (streamingEmpty) {
    body = (
      <p className="text-[0.8125rem]/[1.25rem] px-4 py-5">
        <ShimmerText>Writing changes</ShimmerText>
      </p>
    )
  } else if (hunks.length === 0) {
    body = (
      <p className="text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg-subtle) px-4 py-5">
        {file?.status === "renamed" ? "Renamed without changes." : "No changes."}
      </p>
    )
  } else {
    body = (
      <>
        {hunks.map((hunk, index) => {
          const gap = gapAt(index)
          const gapOpen = gap ? openGaps.has(index) : false
          return (
            <Hunk
              key={hunk.id}
              hunk={hunk}
              index={index}
              count={hunks.length}
              view={view}
              tone={tone}
              wrap={wrap}
              review={review}
              streaming={streaming}
              decision={decisions[hunk.id]}
              gap={gap}
              gapExpandable={expandable}
              gapOpen={gapOpen}
              extra={gap && gapOpen && file ? gapLines(file, gap) : []}
              peek={peeks.has(hunk.id)}
              active={index === Math.min(active, hunks.length - 1)}
              numbers={numbers}
              onDecide={(d) => decide(hunk, index, d)}
              onExpandGap={() => setOpenGaps((s) => toggle(s, index))}
              onPeek={() => setPeeks((s) => toggle(s, hunk.id))}
              onFocusHunk={() => setActive(index)}
              hunkRef={(el) => {
                hunkEls.current[index] = el
              }}
            />
          )
        })}
        {trailing && file && !streaming ? (
          openGaps.has(hunks.length) ? (
            <div dir="ltr" className="text-[0.8125rem]/[1.25rem] font-mono">
              <Lines
                lines={gapLines(file, trailing)}
                view={view}
                tone={tone}
                wrap={wrap}
                numbers={numbers}
              />
            </div>
          ) : (
            <GapRow
              count={trailing.count}
              expandable
              onExpand={() => setOpenGaps((s) => toggle(s, hunks.length))}
              className="border-(color:--chatcn-border) border-t"
            />
          )
        ) : null}
      </>
    )
  }

  return (
    <div
      data-slot="diff-viewer"
      data-view={view}
      data-tone={tone}
      data-variant={variant}
      data-diff-state={streaming ? "streaming" : guarded ? "guarded" : "ready"}
      className={cn(
        "text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg) min-w-0",
        variant === "card" && "rounded-(--chatcn-radius-lg) bg-(color:--chatcn-card) shadow-(--chatcn-shadow-sm) overflow-hidden",
        className,
      )}
      style={{ "--diff-num": `calc(${digits}ch + 1rem)` } as React.CSSProperties}
      {...props}
    >
      {header ? (
        <div
          data-slot="diff-viewer-header"
          className="border-(color:--chatcn-border) flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 border-b px-3.5 py-1.5"
        >
          {/* The path never sets the viewer's minimum width (inline-size containment); below
              about 12 rem the stats and controls wrap to their own line instead of squeezing it. */}
          <div className="text-[0.8125rem]/[1.25rem] flex min-w-0 flex-1 basis-48 items-center gap-1.5 [contain:inline-size]">
            {file?.oldPath ? (
              <>
                <DiffPath path={file.oldPath} className="max-w-[40%] opacity-70" />
                <ArrowRightIcon
                  aria-label="renamed to"
                  className="text-(color:--chatcn-fg-subtle) size-3.5 shrink-0 rtl:rotate-180"
                />
              </>
            ) : null}
            <DiffPath path={shownPath || "Untitled"} />
            {statusLabel ? (
              <span className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) shrink-0 ps-1">
                {statusLabel}
              </span>
            ) : null}
            {shownPath ? (
              <CopyButton
                size="icon-xs"
                value={shownPath}
                label="Copy path"
                className="text-(color:--chatcn-fg-subtle) shrink-0"
              />
            ) : null}
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-2">
            {file && !file.binary ? (
              <DiffStat additions={file.additions} deletions={file.deletions} tone={tone} />
            ) : null}
            {review && bulkActions && hunks.length > 0 && !streaming && !guarded ? (
              pending > 0 ? (
                <span className="flex shrink-0 items-center gap-1 ps-1">
                  <Button size="xs" onClick={() => decideAll("rejected")}>
                    Reject all
                  </Button>
                  <Button size="xs" variant="solid" onClick={() => decideAll("accepted")}>
                    Accept all
                  </Button>
                </span>
              ) : (
                <span className="flex shrink-0 items-center gap-1 ps-1">
                  <span className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-muted) flex items-center gap-1 pe-1 font-medium [&_svg]:size-3.5">
                    <CheckIcon />
                    Reviewed
                  </span>
                  <Button size="xs" onClick={() => decideAll(undefined)}>
                    <Undo2Icon />
                    Reset
                  </Button>
                </span>
              )
            ) : null}
            {viewToggle ? <ViewToggle view={view} onChange={setView} /> : null}
            {actions}
          </div>
        </div>
      ) : null}

      {/* biome-ignore lint/a11y/noStaticElementInteractions: delegates j/k from the hunks inside */}
      <div
        data-slot="diff-viewer-body"
        onKeyDown={onKeyDown}
        // Long lines scroll inside the viewer; they never widen a flex or grid parent that sizes
        // to its content, like a chat message column.
        className="[contain:inline-size]"
      >
        {body}
      </div>
      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  )
}

export default DiffViewer

