// @ts-nocheck
// The reading half of DiffViewer, by aadixc0de: https://21st.dev/@aadixc0de/components/diff-viewer
// Borrowed from 21st.dev. It runs while the page is built; the browser gets the finished lines.

import type { DiffFile, DiffHunk, DiffLine, DiffSegment } from "./DiffViewer.tsx"

type DiffFileStatus = "added" | "modified" | "deleted" | "renamed"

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
export function readPatch(text: string, options: ParsePatchOptions = {}): DiffFile[] {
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
