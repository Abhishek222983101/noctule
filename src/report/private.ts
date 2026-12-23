// Part 8.1: nothing private in the report or the night folder (DATA-MODEL
// §9, last rule). findPrivate names what it found; an empty list is clean.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export interface PrivateFinding {
  kind: "home path" | "token" | "email address";
  sentence: string;
}

interface Rule {
  kind: PrivateFinding["kind"];
  pattern: RegExp;
}

// Only shapes, never a list of real secrets: the owner's name can't be
// matched without knowing it, so the report is built from a folder that was
// already scanned when the night ran.
const RULES: Rule[] = [
  {
    kind: "home path",
    // /home/<name>/... and /Users/<name>/...: the report carries relative
    // paths only.
    pattern: /(?:^|[\s("'])\/(?:home|Users)\/[A-Za-z0-9._-]+\/\S/,
  },
  {
    kind: "token",
    // GitHub, SonarQube and OpenAI-style tokens have fixed prefixes.
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/,
  },
  { kind: "token", pattern: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/ },
  { kind: "token", pattern: /\bsqu_[A-Za-z0-9]{30,}\b/ },
  { kind: "token", pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { kind: "token", pattern: /\bBearer [A-Za-z0-9._~+/=-]{20,}\b/ },
  {
    // Linear: one name class, one host, one dot, one rest. No nested
    // quantifiers, so it cannot backtrack (SonarQube S8786).
    kind: "email address",
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9-]+\b/,
  },
];

export function findPrivate(text: string): PrivateFinding[] {
  const found: PrivateFinding[] = [];
  for (const rule of RULES) {
    const match = rule.pattern.exec(text);
    if (match !== null) {
      found.push({
        kind: rule.kind,
        // The match itself is not echoed: it may be the secret.
        sentence: `a ${rule.kind} was found`,
      });
    }
  }
  return found;
}

// Text files only: pictures and sound recordings hold no sentences. Anything
// bigger than one megabyte is a recording, not a report.
const TEXT_SUFFIX = /\.(json|jsonl|md|txt|patch|ts|js)$/;
const MAX_SCAN_BYTES = 1_000_000;

// The night's own working memory: checkpoints, journals, Tirion's homes. It is
// never published (DATA-MODEL §2, .gitignore), so it may name local folders.
const NEVER_PUBLISHED = "state";

// What the owner let stand: a path of the computer in a file whose text may not
// change, because its lines are chained. Only a home path can be let through,
// never a token or an address, and the list names it by its fingerprint.
export const ALLOWED_FILE = "allowed-paths.json";
export interface AllowedPath {
  file: string;
  sha256: string;
  why: string;
}
const WHOLE_PATH = /\/(?:home|Users)\/[A-Za-z0-9._/-]+/g;

export function allowedPaths(folder: string): AllowedPath[] {
  const path = join(folder, ALLOWED_FILE);
  if (!existsSync(path)) return [];
  const rows: unknown = JSON.parse(readFileSync(path, "utf8"));
  const fits = (row: Partial<AllowedPath> | null): boolean =>
    typeof row?.file === "string" && /^[0-9a-f]{64}$/.test(row.sha256 ?? "") && (row.why ?? "") !== "";
  if (!Array.isArray(rows) || !rows.every(fits)) {
    throw new Error(`${ALLOWED_FILE}: each row needs a file, a sha256 and a why`);
  }
  return rows as AllowedPath[];
}

function withoutAllowed(text: string, file: string, allowed: AllowedPath[]): string {
  const own = new Set(allowed.filter((row) => row.file === file).map((row) => row.sha256));
  if (own.size === 0) return text;
  return text.replace(WHOLE_PATH, (path) =>
    own.has(createHash("sha256").update(path).digest("hex")) ? "" : path,
  );
}

// The whole night folder: every file buildReport or verifyNight answers for.
export function findPrivateInFolder(folder: string): string[] {
  const sentences: string[] = [];
  scan(folder, folder, sentences, allowedPaths(folder));
  return sentences;
}

function scan(root: string, dir: string, sentences: string[], allowed: AllowedPath[]): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (dir === root && name === NEVER_PUBLISHED) continue;
      scan(root, path, sentences, allowed);
      continue;
    }
    if (!TEXT_SUFFIX.test(name) || statSync(path).size > MAX_SCAN_BYTES) continue;
    const text = withoutAllowed(readFileSync(path, "utf8"), relative(root, path), allowed);
    for (const finding of findPrivate(text)) {
      sentences.push(`${relative(root, path)}: ${finding.sentence}`);
    }
  }
}
