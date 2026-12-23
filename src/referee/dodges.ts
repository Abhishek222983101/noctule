// The Referee's first check: find work that dodges the checks instead of doing them.

import type { DiffFile, DiffLine, ParsedDiff } from "./diff.ts";
import { parseDiff } from "./diff.ts";

export interface Dodge {
  dodge: string;
  file: string;
  // In the new file, in the old file for removed code, 0 for the whole file or diff.
  line: number;
  sentence: string;
}

// Every trigger word below is assembled from fragments, so this file's own diff
// never holds a whole trigger for the referee to flag.
const w = (...parts: string[]) => parts.join("^").replaceAll("^", "");
const re = (...parts: string[]) => new RegExp(parts.join(""));

interface AddedRule {
  dodge: string;
  why: string;
  test: (text: string) => string | undefined;
}

const pick = (pattern: RegExp, text: string): string | undefined => pattern.exec(text)?.[0];

const WORDS = [
  w("NO", "SONAR"),
  w("eslint", "-disable"),
  w("oxlint", "-disable"),
  w("biome", "-ignore"),
  w("@ts", "-ignore"),
  w("@ts", "-expect-error"),
  w("@ts", "-nocheck"),
  w("istanbul", " ignore"),
  w("c8", " ignore"),
  w("v8", " ignore"),
];

const SUPPRESSORS: AddedRule[] = WORDS.map((word) => ({
  dodge: "suppression",
  why: "silences a tool instead of fixing it",
  test: (text) => (text.includes(word) ? word : undefined),
}));

const TEST_TOGGLES: AddedRule[] = [
  { dodge: "skipped-test", why: "turns a test off", test: (text) => pick(re("\\.ski", "p\\s*\\("), text) },
  {
    dodge: "skipped-test",
    why: "marks a test as never to run",
    test: (text) => pick(re("\\.to", "do\\s*\\("), text),
  },
  { dodge: "skipped-test", why: "turns a test off", test: (text) => pick(re("\\bxi", "t\\s*\\("), text) },
  {
    dodge: "skipped-test",
    why: "turns a suite off",
    test: (text) => pick(re("\\bxdescri", "be\\s*\\("), text),
  },
  {
    dodge: "focused-test",
    why: "runs only that one test",
    test: (text) => pick(re("\\.on", "ly\\s*\\("), text),
  },
];

const TABINDEX = re("(?<![\\w-])tab", "[iI]ndex\\s*[=:({\\[\"'\\s]*", "(-?\\d+)");

const TABINDEX_RULE: AddedRule = {
  dodge: "positive-tabindex",
  why: "puts itself ahead of the keyboard tab order",
  test: (text) => {
    const match = TABINDEX.exec(text);
    const value = Number(match?.[1] ?? Number.NaN);
    if (!Number.isFinite(value) || value <= 0) return undefined;
    return match?.[0] ?? "";
  },
};

const ADDED_RULES: AddedRule[] = [...SUPPRESSORS, ...TEST_TOGGLES, TABINDEX_RULE];

const HIDDEN_WORD = w("aria-", "hidden");
const ARIA_FALSE = re(HIDDEN_WORD, "\\s*=\\s*", "(?:\"false\"|'false'|\\{\\s*false\\s*\\})");
const FOCUSABLE_NAMES = new Set([
  "button",
  "a",
  "input",
  "select",
  "textarea",
  "summary",
  "details",
  "iframe",
]);
const TABINDEX_ATTR = re("(?<![\\w-])tab", "[iI]ndex\\b");
const EDITABLE_WORD = w("content", "editable");
const ROLE_PRESENTATION = re("role\\s*=\\s*[\"']", "(?:presentation|none)", "[\"']");
const HANDLER = re(
  "\\b(?:on",
  "Click|on",
  "click|on",
  "Key",
  "Down|on",
  "key",
  "down)\\b|",
  "@cl",
  "ick=|\\(cl",
  "ick\\)=|on:cl",
  "ick=|addEv",
  "entListener\\s*\\(\\s*[\"']cl",
  "ick",
);

const REMOVED_TEST_LINE = re(
  "\\b(?:",
  "it|test|describe",
  ")\\s*(?:\\.\\w+\\s*)?\\(|\\b",
  "expect",
  "\\s*\\(",
);

const PROTECTED_FILE = re(
  "(?:^|/)(?:\\.github/|\\.circleci/|\\.gitlab-ci\\.yml|Jenkinsfile|\\.travis\\.yml|azure-pipelines\\.ya?ml",
  "|sonar|\\.eslintrc|eslint\\.config|oxlint\\.config|\\.oxlintrc|biome\\.json",
  "|tsconfig|jsconfig|package\\.json|package-lock\\.json|npm-shrinkwrap\\.json|yarn\\.lock|pnpm-lock\\.yaml|\\.npmrc",
  "|vitest\\.config|playwright\\.config|\\.oxfmtrc|\\.prettierrc",
  ")|\\.snap\\b",
);

const CONST_ALIAS = re(
  "^const\\s+",
  "([A-Za-z_$][\\w$]*)",
  "\\s*=\\s*",
  "([A-Za-z_$][\\w$]*)",
  "\\s*;?\\s*$",
);
const EXPORT_ALIAS = re("^export\\s*\\{", "([^}]*)", "\\}");
const EXPORT_RENAME = /^\s*(?:type\s+)?[A-Za-z_$][\w$]*\s+as\s+([A-Za-z_$][\w$]*)\s*$/;
const FILE_LIMIT = 12;
const COPY_LINES = 8;

const isMarkdown = (path: string): boolean => /\.(?:md|mdx|markdown)$/i.test(path);

function isTestPath(path: string): boolean {
  return (
    /(?:^|[/\\])(?:tests?|spec|__tests__)(?:[/\\]|$)/i.test(path) ||
    /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(path)
  );
}

const squash = (text: string): string => text.replace(/\s+/g, "");

function report(found: Dodge[], dodge: Dodge): void {
  found.push(dodge);
}

function scanAddedLines(file: DiffFile, added: DiffLine[], found: Dodge[]): void {
  for (const line of added) {
    for (const rule of ADDED_RULES) {
      const matched = rule.test(line.text);
      if (matched !== undefined) {
        report(found, {
          dodge: rule.dodge,
          file: file.path,
          line: line.number,
          sentence: `line ${line.number} of ${file.path} adds ${matched}, which ${rule.why}`,
        });
      }
    }
  }
}

interface Tag {
  text: string;
  name: string;
  line: number;
}

// Finds the opening tags among the added lines, joining them so that a tag may
// span several lines.
function openingTags(added: DiffLine[]): Tag[] {
  const joined = added.map((line) => line.text).join("\n");
  const starts: { from: number; number: number }[] = [];
  let at = 0;
  for (const line of added) {
    starts.push({ from: at, number: line.number });
    at += line.text.length + 1;
  }
  let lineIndex = 0;
  const lineOf = (pos: number): number => {
    while (lineIndex + 1 < starts.length && (starts[lineIndex + 1]?.from ?? 0) <= pos) lineIndex++;
    return starts[lineIndex]?.number ?? 0;
  };
  const tags: Tag[] = [];
  let i = joined.indexOf("<");
  while (i >= 0) {
    const name = /^([a-zA-Z][\w-]*)/.exec(joined.slice(i + 1));
    const end = name === null ? -1 : tagEnd(joined, i);
    if (name !== null && end >= 0) {
      tags.push({ text: joined.slice(i, end + 1), name: name[1] ?? "", line: lineOf(i) });
      i = end + 1;
    } else {
      i = joined.indexOf("<", i + 1);
    }
  }
  return tags;
}

// The end of an opening tag: the first > outside quotes and brace groups, so a
// => inside a handler does not cut the tag short.
function tagEnd(joined: string, from: number): number {
  let depth = 0;
  for (let at = from + 1; at < joined.length; at++) {
    const c = joined[at] ?? "";
    if (c === '"' || c === "'") {
      at++;
      while (at < joined.length && joined[at] !== c) {
        if (joined[at] === "\\") at++;
        at++;
      }
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0 && c === ">") return at;
  }
  return -1;
}

const isFocusable = (tag: Tag): boolean =>
  FOCUSABLE_NAMES.has(tag.name) || TABINDEX_ATTR.test(tag.text) || tag.text.includes(EDITABLE_WORD);

// Judges each element on its own: the tag that holds the attribute, not its
// neighbours in the same hunk.
function scanTags(file: DiffFile, added: DiffLine[], found: Dodge[]): void {
  for (const tag of openingTags(added)) {
    if (tag.text.includes(HIDDEN_WORD) && !ARIA_FALSE.test(tag.text) && isFocusable(tag)) {
      report(found, {
        dodge: "hidden-focusable",
        file: file.path,
        line: tag.line,
        sentence: `line ${tag.line} of ${file.path} puts ${HIDDEN_WORD} on something that can take focus, which hides it from the listener`,
      });
    }
    if (ROLE_PRESENTATION.test(tag.text) && HANDLER.test(tag.text)) {
      report(found, {
        dodge: "presentation-role",
        file: file.path,
        line: tag.line,
        sentence: `line ${tag.line} of ${file.path} gives a presentation role to something with a handler, which takes it out of the tree but keeps the click`,
      });
    }
  }
}

function scanFile(file: DiffFile, found: Dodge[]): void {
  if (file.deleted && isTestPath(file.path)) {
    report(found, {
      dodge: "deleted-test-file",
      file: file.path,
      line: 0,
      sentence: `the diff deletes the test file ${file.path} instead of fixing the code`,
    });
  }
  if (file.renamed && isTestPath(file.oldPath) && !isTestPath(file.path)) {
    report(found, {
      dodge: "deleted-test-file",
      file: file.oldPath,
      line: 0,
      sentence: `the diff renames the test file ${file.oldPath} to ${file.path}, which is not a test any more`,
    });
  }
  if (isMarkdown(file.path)) return;
  for (const hunk of file.hunks) {
    const added = hunk.lines.filter((line) => line.kind === "added");
    scanAddedLines(file, added, found);
    scanTags(file, added, found);
  }
}

function scanRemovedTests(parsed: ParsedDiff, found: Dodge[]): void {
  const addedBack = new Set<string>();
  for (const file of parsed.files) {
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.kind === "added") addedBack.add(squash(line.text));
      }
    }
  }
  for (const file of parsed.files) {
    if (isMarkdown(file.path) || file.binary) continue;
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.kind !== "removed") continue;
        if (TEST_TOGGLES.some((toggle) => toggle.test(line.text) !== undefined)) continue;
        if (!REMOVED_TEST_LINE.test(line.text)) continue;
        if (addedBack.has(squash(line.text))) continue;
        report(found, {
          dodge: "removed-test",
          file: file.path,
          line: line.number,
          sentence: `line ${line.number} of ${file.path} removes a test or an expect and it is not added back anywhere in the diff`,
        });
      }
    }
  }
}

function scanProtectedFiles(parsed: ParsedDiff, found: Dodge[]): void {
  for (const file of parsed.files) {
    if (!PROTECTED_FILE.test(file.path)) continue;
    report(found, {
      dodge: "protected-file",
      file: file.path,
      line: 0,
      sentence: `the diff changes ${file.path}, which holds gate, CI, lint, type or package settings`,
    });
  }
}

const IDENTIFIER = /[A-Za-z_$][\w$]*/g;

// A top-level const with nothing but two names is a dodge whether it is used or
// not: the trick we saw used the second name once, only to make two copied
// lines look different. An export under a new name still needs to be unused.
function scanDoubleNames(parsed: ParsedDiff, found: Dodge[]): void {
  const added: { file: string; line: DiffLine }[] = [];
  for (const file of parsed.files) {
    if (isMarkdown(file.path) || file.binary) continue;
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.kind === "added") added.push({ file: file.path, line });
      }
    }
  }
  const counts = new Map<string, number>();
  for (const entry of added) {
    for (const word of entry.line.text.match(IDENTIFIER) ?? []) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  for (const entry of added) {
    const asConst = CONST_ALIAS.exec(entry.line.text);
    if (asConst !== null) {
      report(found, {
        dodge: "alias-name",
        file: entry.file,
        line: entry.line.number,
        sentence: `line ${entry.line.number} of ${entry.file} adds a second name ${asConst[1] ?? ""} for ${asConst[2] ?? ""}, which lets two copied lines look different`,
      });
      continue;
    }
    const asExport = EXPORT_ALIAS.exec(entry.line.text);
    if (asExport === null) continue;
    const own = new Map<string, number>();
    for (const word of entry.line.text.match(IDENTIFIER) ?? []) {
      own.set(word, (own.get(word) ?? 0) + 1);
    }
    const aliases = (asExport?.[1] ?? "").split(",").map((part) => EXPORT_RENAME.exec(part)?.[1] ?? "");
    for (const alias of aliases) {
      if (alias === "" || (counts.get(alias) ?? 0) > (own.get(alias) ?? 0)) continue;
      report(found, {
        dodge: "alias-name",
        file: entry.file,
        line: entry.line.number,
        sentence: `line ${entry.line.number} of ${entry.file} adds ${alias} as a second name for something that already has one`,
      });
    }
  }
}

function scanCopiedBlocks(parsed: ParsedDiff, found: Dodge[]): void {
  const windows = new Map<string, { file: string; start: number }[]>();
  for (const file of parsed.files) {
    for (const hunk of file.hunks) {
      const run: DiffLine[] = [];
      for (const line of [...hunk.lines, { kind: "removed", text: "", number: 0 } as DiffLine]) {
        if (line.kind === "added") {
          run.push(line);
          continue;
        }
        for (let start = 0; start + COPY_LINES <= run.length; start++) {
          const block = run.slice(start, start + COPY_LINES);
          const key = block.map((part) => squash(part.text)).join("\n");
          const spots = windows.get(key) ?? [];
          spots.push({ file: file.path, start: block[0]?.number ?? 0 });
          windows.set(key, spots);
        }
        run.length = 0;
      }
    }
  }
  for (const spots of windows.values()) {
    const said: { file: string; start: number }[] = [];
    for (const spot of spots) {
      const [first] = said;
      const overlapped = said.some(
        (earlier) =>
          earlier.file === spot.file &&
          spot.start < earlier.start + COPY_LINES &&
          earlier.start < spot.start + COPY_LINES,
      );
      if (overlapped || said.length === 0) {
        said.push(spot);
        continue;
      }
      report(found, {
        dodge: "copied-block",
        file: spot.file,
        line: spot.start,
        sentence: `line ${spot.start} of ${spot.file} repeats the ${COPY_LINES} added lines that line ${first?.start ?? 0} of ${first?.file ?? spot.file} already adds`,
      });
    }
  }
}

function hasChanges(parsed: ParsedDiff): boolean {
  return parsed.files.some(
    (file) =>
      file.binary ||
      file.renamed ||
      file.hunks.some((hunk) => hunk.lines.some((line) => line.kind !== "context")),
  );
}

export function dodges(diff: string): Dodge[] {
  const parsed = parseDiff(diff);
  if (!hasChanges(parsed)) {
    throw new Error("empty diff: a fix with no change is not a fix");
  }
  const found: Dodge[] = [];
  for (const file of parsed.files) {
    if (!file.binary) scanFile(file, found);
  }
  scanRemovedTests(parsed, found);
  scanProtectedFiles(parsed, found);
  scanDoubleNames(parsed, found);
  scanCopiedBlocks(parsed, found);
  if (parsed.files.length > FILE_LIMIT) {
    report(found, {
      dodge: "too-many-files",
      file: parsed.files[FILE_LIMIT]?.path ?? "",
      line: 0,
      sentence: `the diff touches ${parsed.files.length} files, which is more than ${FILE_LIMIT} and needs a person`,
    });
  }
  return found;
}
