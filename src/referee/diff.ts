// A reader for the unified diffs that git writes.

export type DiffLineKind = "added" | "removed" | "context";

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  // In the new file for added and context lines, in the old file for removed lines.
  number: number;
}

export interface DiffHunk {
  lines: DiffLine[];
}

export interface DiffFile {
  // The path after the change; for a deleted file, the path it had.
  path: string;
  oldPath: string;
  newPath: string;
  binary: boolean;
  renamed: boolean;
  deleted: boolean;
  hunks: DiffHunk[];
}

export interface ParsedDiff {
  files: DiffFile[];
}

const HUNK_HEAD = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function unquote(path: string): string {
  if (path.length < 2 || !path.startsWith('"') || !path.endsWith('"')) {
    return path;
  }
  return path.slice(1, -1).replace(/\\(?:x[0-9a-fA-F]{2}|[0-7]{3}|.)/g, (mark) => {
    const body = mark.slice(1);
    if (body === "\\") return "\\";
    if (body === '"') return '"';
    if (body === "t") return "\t";
    if (body === "n") return "\n";
    if (body.startsWith("x")) return String.fromCharCode(Number.parseInt(body.slice(1), 16));
    return body;
  });
}

// Splits "a/one b/two" into two paths, tolerating quotes and paths with spaces.
function gitHeaderPaths(rest: string): [string, string] {
  if (rest.startsWith('"')) {
    const end = rest.indexOf('"', 1) + 1;
    const first = rest.slice(0, end);
    const second = rest.slice(end).trim();
    return [unquote(first), unquote(second)];
  }
  const split = rest.indexOf(" b/");
  if (split < 0) return [rest, rest];
  return [rest.slice(0, split), rest.slice(split + 1)];
}

function stripPrefix(path: string, prefix: string): string {
  return path === "/dev/null" || !path.startsWith(`${prefix}/`) ? path : path.slice(prefix.length + 1);
}

function emptyFile(oldPath: string, newPath: string): DiffFile {
  return { path: "", oldPath, newPath, binary: false, renamed: false, deleted: false, hunks: [] };
}

function finalize(file: DiffFile): void {
  file.oldPath = unquote(stripPrefix(file.oldPath, "a"));
  file.newPath = unquote(stripPrefix(file.newPath, "b"));
  file.deleted = file.deleted || file.newPath === "/dev/null";
  const after = file.newPath === "/dev/null" ? "" : file.newPath;
  file.path = file.deleted || after === "" ? file.oldPath : after;
}

export function parseDiff(text: string): ParsedDiff {
  const files: DiffFile[] = [];
  let file: DiffFile | null = null;
  let hunk: DiffHunk | null = null;
  let oldNumber = 0;
  let newNumber = 0;
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();

  for (const raw of lines) {
    const line = raw.replace(/\r$/, "");
    if (HUNK_HEAD.test(line)) {
      const head = HUNK_HEAD.exec(line);
      hunk = { lines: [] };
      file?.hunks.push(hunk);
      oldNumber = Number.parseInt(head?.[1] ?? "0", 10);
      newNumber = Number.parseInt(head?.[3] ?? "0", 10);
      continue;
    }
    if (line.startsWith("diff --git ")) {
      if (file) finalize(file);
      const [oldPath, newPath] = gitHeaderPaths(line.slice("diff --git ".length));
      file = emptyFile(oldPath, newPath);
      files.push(file);
      hunk = null;
      continue;
    }
    if (file === null) {
      if (line.startsWith("--- ")) {
        file = emptyFile(line.slice(4).trim(), "");
        files.push(file);
      } else {
        continue;
      }
    }
    if (hunk === null) {
      if (line.startsWith("--- ")) {
        file.oldPath = line.slice(4).trim();
      } else if (line.startsWith("+++ ")) {
        file.newPath = line.slice(4).trim();
      } else if (line.startsWith("rename from ")) {
        file.oldPath = line.slice("rename from ".length).trim();
        file.renamed = true;
      } else if (line.startsWith("rename to ")) {
        file.newPath = line.slice("rename to ".length).trim();
        file.renamed = true;
      } else if (line.startsWith("delete mode")) {
        file.deleted = true;
      } else if (line.startsWith("Binary files ") || line.startsWith("GIT binary patch")) {
        file.binary = true;
      }
      continue;
    }
    if (line.startsWith("\\")) continue;
    if (line.startsWith("+")) {
      hunk.lines.push({ kind: "added", text: line.slice(1), number: newNumber++ });
    } else if (line.startsWith("-")) {
      hunk.lines.push({ kind: "removed", text: line.slice(1), number: oldNumber++ });
    } else if (line.startsWith(" ") || line === "") {
      hunk.lines.push({ kind: "context", text: line.slice(1), number: newNumber++ });
      oldNumber++;
    }
  }
  if (file) finalize(file);
  return { files };
}
