// Part 5.6a: the clean-up lane's coverage lead. Chromium's precise coverage,
// read through a CDP session, tells which source files a route really runs:
// a snapshot taken before the route holds what the load already ran, so only
// functions whose count grew belong to the route. See SYSTEM-ARCHITECTURE.md
// §16: "the routes become a safety net for clean-up work".

import { SourceMap, type SourceMapPayload } from "node:module";
import type { Page } from "playwright";

export type RouteFile = {
  // The path inside the app's bench root, as a SonarQube issue names it.
  file: string;
  // The source lines that ran, 1-based and sorted. Null without a source map:
  // the served text's lines are not the source's lines.
  lines: number[] | null;
};

export type Run = (page: Page) => Promise<void> | void;

type CoverageRange = { startOffset: number; endOffset: number; count: number };

type CoverageFunction = { functionName: string; ranges: CoverageRange[] };

type CoverageScript = { url: string; scriptId: string; functions: CoverageFunction[] };

type PreciseCoverage = { result: CoverageScript[] };

function functionKey(script: CoverageScript, fn: CoverageFunction): string {
  const first = fn.ranges[0];
  return `${script.url}|${fn.functionName}|${first?.startOffset ?? -1}|${first?.endOffset ?? -1}`;
}

// Functions that ran at least once more than the snapshot holds: their work
// happened during the route, not at load.
function functionsOfRoute(
  final: PreciseCoverage,
  before: Map<string, number>,
): { url: string; ranges: CoverageRange[] }[] {
  const out: { url: string; ranges: CoverageRange[] }[] = [];
  for (const script of final.result) {
    const ranges: CoverageRange[] = [];
    for (const fn of script.functions) {
      const was = before.get(functionKey(script, fn)) ?? 0;
      const now = fn.ranges.reduce((sum, range) => sum + range.count, 0);
      if (now <= was) continue;
      for (const range of fn.ranges) {
        if (range.count > 0) ranges.push(range);
      }
    }
    if (ranges.length > 0) out.push({ url: script.url, ranges });
  }
  return out;
}

function lineOfOffset(text: string, offset: number): number {
  // The first newline before the offset; coverage offsets are character
  // offsets into the served text.
  return text.slice(0, Math.max(0, Math.min(offset, text.length))).split("\n").length;
}

type InlineMap = { sourceRoot?: string; sources: string[]; mappings?: string };

// An inline source map, read through node:module's SourceMap. A map that is
// not inline is not read here.
function inlineMapOf(text: string): InlineMap | null {
  const match = /\/\/[#@]\s*sourceMappingURL=data:application\/json[^,]*;base64,([A-Za-z0-9+/=]+)/.exec(text);
  if (match === null) return null;
  try {
    const map: unknown = JSON.parse(Buffer.from(match[1] ?? "", "base64").toString("utf8"));
    if (typeof map !== "object" || map === null || !Array.isArray((map as InlineMap).sources)) {
      return null;
    }
    return map as InlineMap;
  } catch {
    return null;
  }
}

// A served path joined with a relative one, and made normal: no empty or
// single-dot parts, ".." moves up.
function joinedPath(servedFile: string, name: string): string {
  const cut = servedFile.lastIndexOf("/");
  const dir = cut === -1 ? "" : servedFile.slice(0, cut + 1);
  const out: string[] = [];
  for (const part of `${dir}${name}`.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

// The original source of a mapping, as a path inside the bench root. Sources
// are relative to the map (the served file), moved by sourceRoot when given.
function sourcePath(map: InlineMap, source: string, servedFile: string): string | null {
  let name = source.replace(/^file:\/\//, "");
  if (name.startsWith("webpack:") || name.startsWith("vite:")) return null;
  if (map.sourceRoot !== undefined && map.sourceRoot !== "") name = `${map.sourceRoot}/${name}`;
  return joinedPath(servedFile, name);
}

// Served path of a URL: the part after the root URL's own path, or null when
// the script is not served from there.
function relativeTo(rootUrl: string, path: string): string | null {
  const root = new URL(rootUrl);
  const target = new URL(path, root);
  if (target.origin !== root.origin) return null;
  const base = root.pathname.replace(/\/$/, "");
  const name = decodeURIComponent(target.pathname).slice(base.length);
  return name.startsWith("/") ? name.slice(1) : name;
}

// Original 1-based lines for the ranges that ran. Without a map, null.
function originalLines(
  map: InlineMap,
  servedText: string,
  servedPath: string,
  ranges: CoverageRange[],
): { file: string; lines: number[] } | null {
  const sourceMap = new SourceMap(map as unknown as SourceMapPayload);
  const files = new Map<string, number[]>();
  for (const range of ranges) {
    const first = lineOfOffset(servedText, range.startOffset);
    const last = lineOfOffset(servedText, range.endOffset);
    for (let line = first; line < last; line++) {
      const entry = sourceMap.findEntry(line - 1, 0);
      const source =
        entry === undefined ? undefined : "originalSource" in entry ? entry.originalSource : undefined;
      const originalLine =
        entry === undefined ? undefined : "originalLine" in entry ? entry.originalLine : undefined;
      // A position past the last mapping comes back with a negative line:
      // it has no original line and is left out.
      if (source === undefined || originalLine === undefined || originalLine < 0) continue;
      const file = sourcePath(map, source, servedPath);
      if (file === null) continue;
      const known = files.get(file) ?? [];
      known.push(originalLine + 1);
      files.set(file, known);
    }
  }
  const firstFile = files.keys().next().value;
  if (firstFile === undefined) return null;
  return { file: firstFile, lines: [...files.values()].flat().sort((a, b) => a - b) };
}

// A file the route ran through, with the source lines that ran when the
// served text carries an inline source map, and lines null without one.
async function routeFile(
  page: Page,
  rootUrl: string,
  hit: { url: string; ranges: CoverageRange[] },
): Promise<RouteFile | null> {
  const servedPath = relativeTo(rootUrl, hit.url);
  if (servedPath === null || servedPath === "") return null;
  let servedText: string;
  try {
    const answer = await page.request.get(hit.url);
    if (!answer.ok()) return null;
    servedText = await answer.text();
  } catch {
    return null;
  }
  const map = inlineMapOf(servedText);
  if (map === null) return { file: servedPath, lines: null };
  const mapped = originalLines(map, servedText, servedPath, hit.ranges);
  if (mapped === null) return { file: servedPath, lines: null };
  return { file: mapped.file, lines: mapped.lines };
}

function compareFiles(a: RouteFile, b: RouteFile): number {
  return a.file < b.file ? -1 : 1;
}

// The source files whose functions ran during the route, not only at load.
// Anything the browser does not tell us cleanly is left out, never guessed.
export async function filesOfRoute(page: Page, run: Run, rootUrl: string): Promise<RouteFile[]> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Profiler.enable");
    await session.send("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
    const snapshot = (await session.send("Profiler.takePreciseCoverage")) as PreciseCoverage;
    const before = new Map<string, number>();
    for (const script of snapshot.result) {
      for (const fn of script.functions) {
        before.set(
          functionKey(script, fn),
          fn.ranges.reduce((sum, range) => sum + range.count, 0),
        );
      }
    }
    await run(page);
    const final = (await session.send("Profiler.takePreciseCoverage")) as PreciseCoverage;
    const files: RouteFile[] = [];
    for (const hit of functionsOfRoute(final, before)) {
      const file = await routeFile(page, rootUrl, hit);
      if (file !== null) files.push(file);
    }
    return files.sort(compareFiles);
  } finally {
    await session.send("Profiler.stopPreciseCoverage").catch(() => undefined);
    await session.detach().catch(() => undefined);
  }
}
