// Freshness: does the running server really serve the files on disk?
// vite: the inline source map's sourcesContent[0] is the file as Vite read it.
// plain: the body is the file. A file the server cannot show (deleted, outside
// the root, refused) is left out as unchecked and never counts either way.
// See docs/02-architecture/SYSTEM-ARCHITECTURE.md §8.

import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { BenchFault } from "./browser.ts";

export type Serves = "vite" | "plain";

export type Freshness = {
  fresh: boolean;
  stale: string[];
  unchecked: string[];
};

// One attempt, one time limit: a server that answers late is not fresh yet.
const FETCH_TIMEOUT_MS = 5_000;

const SOURCE_MAP_MARK = "//# sourceMappingURL=data:application/json;base64,";

type Served = { status: number; body: string | null };

// True when anything at all answers the url, however it answers.
export async function answers(url: string): Promise<boolean> {
  try {
    await fetchOnce(url);
    return true;
  } catch {
    return false;
  }
}

// The page text, or null while the server is not up yet.
export async function pageText(url: string): Promise<string | null> {
  try {
    return (await fetchOnce(url)).body;
  } catch {
    return null;
  }
}

async function fetchOnce(url: string): Promise<Served> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return { status: response.status, body: await response.text() };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new BenchFault(`the server did not answer ${url}: ${reason}`, { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

// The urlPath of a file inside the root, one encoded part per folder.
export function urlPathOf(root: string, file: string): string {
  const rel = relative(root, file).split(sep).map(encodeURIComponent).join("/");
  return rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || rel.startsWith("../") ? "" : rel;
}

// sourcesContent[0] of the last inline source map, or null when the served
// module carries none or its first source is not readable text.
export function viteSource(served: string): string | null {
  const index = served.lastIndexOf(SOURCE_MAP_MARK);
  if (index === -1) return null;
  const firstLine = served.slice(index).split("\n")[0] ?? "";
  const line = (firstLine.split("\r")[0] ?? "").trim();
  const encoded = line.slice(SOURCE_MAP_MARK.length);
  try {
    const map: unknown = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
    if (typeof map !== "object" || map === null) return null;
    const sources = (map as { sourcesContent?: unknown }).sourcesContent;
    if (!Array.isArray(sources)) return null;
    const first = sources[0];
    return typeof first === "string" ? first : null;
  } catch {
    return null; // a source map we cannot read proves nothing either way
  }
}

// One file: fresh, stale, or unchecked when the server cannot show it.
export async function fileIsFresh(
  root: string,
  serves: Serves,
  urlBase: string,
  file: string,
): Promise<"fresh" | "stale" | "unchecked"> {
  const rel = urlPathOf(root, file);
  if (rel === "") return "unchecked"; // outside the root: never served
  let disk: string;
  try {
    disk = readFileSync(file, "utf8");
  } catch {
    return "unchecked"; // deleted or unreadable: nothing to compare with
  }
  const base = urlBase.endsWith("/") ? urlBase : `${urlBase}/`;
  const served = await fetchOnce(new URL(rel, base).toString());
  if (served.status !== 200) return "unchecked"; // the server cannot show it
  if (serves === "vite") {
    const source = viteSource(served.body ?? "");
    return source === null ? "unchecked" : source === disk ? "fresh" : "stale";
  }
  return served.body === disk ? "fresh" : "stale";
}

export async function servesFiles(
  root: string,
  serves: Serves,
  urlBase: string,
  files: string[],
): Promise<Freshness> {
  const stale: string[] = [];
  const unchecked: string[] = [];
  for (const file of files) {
    const verdict = await fileIsFresh(root, serves, urlBase, file);
    if (verdict === "stale") stale.push(file);
    if (verdict === "unchecked") unchecked.push(file);
  }
  return { fresh: stale.length === 0, stale, unchecked };
}
