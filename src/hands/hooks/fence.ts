// The fence: judge one tool call before it runs. Exit 0 lets it through,
// exit 2 with the reason on stderr refuses it. Every decision is appended
// to NOCTULE_STATE/fence.jsonl.

import { appendFileSync, existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { isMain } from "../../main.ts";
import { hiddenTextReason, isAssignment, parseSegment, type Segment, splitSegments } from "./shell.ts";

// oneTest: how one test file is run. With it, the whole suite is refused.
export type FenceRules = { app: string; allowed: string[]; oneTest?: string };
export type FenceCall = { tool_name: string; tool_input: Record<string, unknown>; cwd: string };
export type Verdict = { ok: true } | { ok: false; reason: string };

const OK: Verdict = { ok: true };

function refuse(reason: string): Verdict {
  return { ok: false, reason };
}

const READERS = new Set(["ls", "cat", "head", "tail", "wc", "grep", "rg"]);
const NETWORK = new Set([
  "gh",
  "curl",
  "wget",
  "nc",
  "netcat",
  "ssh",
  "scp",
  "sftp",
  "telnet",
  "rsync",
  "ftp",
]);
const NPX_ALLOWED = new Set(["tsc", "vitest", "eslint", "oxlint", "oxfmt"]);
const PACKAGE_MANAGERS = new Set(["npm", "yarn", "pnpm"]);
const SCRIPTS = new Set(["test", "lint", "typecheck"]);
const READ_ONLY_GIT = new Set(["status", "diff", "log", "show", "ls-files", "blame"]);

// The path as it will be used: resolved against cwd, with symlinks resolved
// through the realpath of the nearest existing parent.
export function resolvePath(cwd: string, target: string): string {
  let absolute = target;
  if (target === "~") absolute = homedir();
  else if (target.startsWith("~/")) absolute = join(homedir(), target.slice(2));
  else if (!isAbsolute(target)) absolute = resolve(cwd, target);
  let dir = absolute;
  let tail = "";
  while (dirname(dir) !== dir && !existsSync(dir)) {
    tail = join(basename(dir), tail);
    dir = dirname(dir);
  }
  let real = dir;
  try {
    real = realpathSync(dir);
  } catch {
    real = dir;
  }
  return join(real, tail);
}

function isInside(p: string, root: string): boolean {
  const rel = relative(resolve(root), p);
  if (rel === "") return true;
  return !rel.startsWith("..") && !isAbsolute(rel);
}

// An allowed folder may carry a trailing glob, as in /app/src/**.
function allowedRoots(rules: FenceRules): string[] {
  return rules.allowed.map((entry) => {
    const bare = entry.endsWith("/**") ? entry.slice(0, -3) : entry;
    return isAbsolute(bare) ? bare : resolve(rules.app, bare);
  });
}

function insideAllowed(p: string, rules: FenceRules): boolean {
  return allowedRoots(rules).some((root) => isInside(p, root));
}

function reasonAllowed(roots: string[]): string {
  return roots.join(", ");
}

// Options allowed by list, per command. A name ending in = takes any value.
// find writes its long options with one dash, so they are matched whole;
// elsewhere a longer short option is a cluster of letters and digits.
const OPTIONS: Record<string, { long: string[]; letters: string; whole: boolean }> = {
  git: {
    long: [
      "--stat",
      "--oneline",
      "--name-only",
      "--name-status",
      "--cached",
      "--staged",
      "--no-color",
      "--porcelain",
      "--short",
      "--format=",
      "--pretty=",
      "--",
    ],
    letters: "pnU",
    whole: false,
  },
  grep: {
    long: ["--include=", "--exclude=", "--include-dir=", "--exclude-dir=", "--color", "--quiet"],
    letters: "evwnlcoqsShhiABCFEGPmrR",
    whole: false,
  },
  rg: {
    long: [
      "--include=",
      "--exclude=",
      "--include-dir=",
      "--exclude-dir=",
      "--color",
      "--quiet",
      "--glob",
      "--glob=",
      "--type=",
      "--type-not=",
      "--smart-case",
      "--hidden",
      "--no-heading",
      "--max-count=",
      "--max-depth=",
      "--sort=",
    ],
    letters: "evwnlcoqsShhiABCFEGPmrRgtTSMjd",
    whole: false,
  },
  wc: { long: [], letters: "lwcmL", whole: false },
  head: { long: [], letters: "ncqv", whole: false },
  tail: { long: [], letters: "ncqv", whole: false },
  cat: { long: [], letters: "nbsETAv", whole: false },
  ls: { long: [], letters: "alhtrS1dRF", whole: false },
  find: {
    long: [
      "-maxdepth",
      "-mindepth",
      "-depth",
      "-name",
      "-iname",
      "-lname",
      "-type",
      "-size",
      "-mtime",
      "-mmin",
      "-newer",
      "-newermt",
      "-empty",
      "-print",
      "-print0",
      "-prune",
      "-quit",
      "-readable",
      "-writable",
      "-xtype",
    ],
    letters: "LPH",
    whole: true,
  },
};

function optionAllowed(command: string, option: string): boolean {
  const listed = OPTIONS[command];
  if (listed === undefined) return false;
  if (option === "--") return listed.long.includes("--");
  if (listed.long.includes(option)) return true;
  if (option.startsWith("--")) {
    return listed.long.some((name) => name.endsWith("=") && option.startsWith(name));
  }
  // A dash and a number, like -5 for git log or head, is an option too.
  if (option.length === 2) return /[0-9]/.test(option.slice(1)) || listed.letters.includes(option.slice(1));
  if (listed.whole) return false;
  return [...option.slice(1)].every((ch) => /[0-9]/.test(ch) || listed.letters.includes(ch));
}

// The never list. Gate, CI, git internals, secrets and snapshots stay closed
// for reads and edits; a tool's own settings may be read but never changed.
const TOOL_SETTINGS = new Set([
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "biome.json",
  "biome.jsonc",
  ".oxlintrc.json",
  ".oxlint.json",
]);

function isToolSettings(name: string): boolean {
  return (
    name === "tsconfig.json" ||
    /^tsconfig\..+\.json$/.test(name) ||
    name === ".eslintrc" ||
    name.startsWith(".eslintrc.") ||
    /^eslint\.config\./.test(name) ||
    /^(vitest|playwright)\.config\./.test(name)
  );
}

function neverReason(p: string, kind: "read" | "edit"): string | null {
  for (const part of p.split("/")) {
    if (part === ".git") {
      return `${part}/ is the repository itself and is never opened or changed; work on the app's own files instead.`;
    }
    if (part === ".github") {
      return `${part}/ is the gate and its CI settings, which are never touched; work on the app's own files instead.`;
    }
  }
  const name = basename(p);
  const never =
    name === "sonar-project.properties" || name === ".sonarcloud.properties"
      ? `${name} is gate settings, which are never touched`
      : name.startsWith(".env") || name.endsWith(".pem") || name.startsWith("id_")
        ? `${name} may hold secrets, so it is never opened`
        : name.endsWith(".snap")
          ? `${name} is a snapshot, which is never changed`
          : kind === "edit" && (TOOL_SETTINGS.has(name) || isToolSettings(name))
            ? `${name} is a tool's own settings, which are never changed`
            : null;
  if (never !== null) {
    return `${never}, even inside the allowed folders; work on the app's own files instead.`;
  }
  return null;
}

function unreadable(): Verdict {
  return refuse(
    "The tool call could not be read; send a plain file path, a shell command, or a patch that names its files.",
  );
}

// Every path word of a command: never list first, then the folder rule.
function checkPathWords(args: string[], rules: FenceRules, cwd: string, kind: "read" | "edit"): Verdict {
  for (const arg of args) {
    if (arg.startsWith("-") && arg.length > 1) continue;
    const p = resolvePath(cwd, arg);
    const never = neverReason(p, kind);
    if (never !== null) return refuse(never);
    if (kind === "edit") {
      if (!insideAllowed(p, rules)) {
        return refuse(
          `"${arg}" is outside the allowed folders; only files inside ${reasonAllowed(rules.allowed)} may be changed.`,
        );
      }
    } else if (!isInside(p, rules.app)) {
      return refuse(`"${arg}" is outside the app folder; only paths inside ${rules.app} may be used here.`);
    }
  }
  return OK;
}

function checkShellPath(raw: string, rules: FenceRules, cwd: string, kind: "read" | "edit"): Verdict {
  return checkPathWords([raw], rules, cwd, kind);
}

function judgePathTool(
  input: Record<string, unknown>,
  rules: FenceRules,
  cwd: string,
  kind: "edit" | "read",
): Verdict {
  const raw =
    typeof input.file_path === "string"
      ? input.file_path
      : typeof input.path === "string"
        ? input.path
        : null;
  if (raw === null || raw.trim() === "") {
    return kind === "edit" ? unreadable() : OK;
  }
  const p = resolvePath(cwd, raw);
  const never = neverReason(p, kind);
  if (never !== null) return refuse(never);
  if (kind === "edit") {
    if (!insideAllowed(p, rules)) {
      return refuse(
        `"${raw}" is outside the allowed folders; only files inside ${reasonAllowed(rules.allowed)} may be edited.`,
      );
    }
  } else if (!isInside(p, rules.app)) {
    return refuse(`"${raw}" is outside the app folder; only files inside ${rules.app} may be read.`);
  }
  return OK;
}

// True when the pattern would leave the app folder: an absolute path, or a
// ".." as a whole part anywhere, braces and commas included.
function patternEscapes(pattern: string): boolean {
  if (pattern.startsWith("/") || pattern.startsWith("~")) return true;
  for (const part of pattern.split("/")) {
    for (const piece of part.split(/[{},]/)) {
      if (piece === "..") return true;
    }
  }
  return false;
}

// Bash: the command runs in workdir, so relative paths in it count from
// there, and no sandbox permission but the default is accepted.
function judgeBash(input: Record<string, unknown>, rules: FenceRules, call: FenceCall): Verdict {
  const permissions = input.sandbox_permissions;
  if (typeof permissions === "string" && permissions !== "use_default") {
    return refuse(
      `The sandbox permission "${permissions}" is not allowed; run the command with use_default.`,
    );
  }
  const workdir = typeof input.workdir === "string" && input.workdir.trim() !== "" ? input.workdir : ".";
  const where = resolvePath(call.cwd, workdir);
  const at = checkShellPath(where, rules, call.cwd, "read");
  if (!at.ok) return at;
  if (typeof input.command !== "string") return unreadable();
  return judgeShell(input.command, rules, where);
}

function unknownOperation(operation: unknown): Verdict {
  return refuse(
    `"${String(operation)}" is not an operation the fence knows; it may be move_from, move_to or delete.`,
  );
}

function judgeWrite(input: Record<string, unknown>, rules: FenceRules, cwd: string): Verdict {
  const operation = input.operation;
  if (operation !== undefined && operation !== "move_to") return unknownOperation(operation);
  return judgePathTool(input, rules, cwd, "edit");
}

// Both paths of a move are judged as edits; a delete like rm.
function judgeEdit(input: Record<string, unknown>, rules: FenceRules, cwd: string): Verdict {
  const operation = input.operation;
  if (operation === undefined || operation === "delete") return judgePathTool(input, rules, cwd, "edit");
  if (operation === "move_from" || operation === "move_to") {
    const from = input.file_path;
    const to = input.new_file_path;
    if (typeof from !== "string" || typeof to !== "string" || to.trim() === "") return unreadable();
    for (const raw of [from, to]) {
      const verdict = checkShellPath(raw, rules, cwd, "edit");
      if (!verdict.ok) return verdict;
    }
    return OK;
  }
  return unknownOperation(operation);
}

// Tirion's tools, by their real names; anything else is refused.
export function judge(call: FenceCall, rules: FenceRules): Verdict {
  const tool = call.tool_name;
  const input = call.tool_input;
  if (typeof tool !== "string" || input === null || typeof input !== "object" || Array.isArray(input))
    return unreadable();
  if (tool === "resolve_edit_failure" || tool === "load_tool_schema" || tool === "diff_context") {
    return OK;
  }
  if (tool === "Bash") return judgeBash(input, rules, call);
  if (tool === "Write") return judgeWrite(input, rules, call.cwd);
  if (tool === "Edit") return judgeEdit(input, rules, call.cwd);
  if (tool === "Read") return judgePathTool(input, rules, call.cwd, "read");
  // Now and then the same tool arrives under its own name. One named file only:
  // a list of requests would hold paths nobody has judged.
  if (tool === "read_slice") {
    if (typeof input.path !== "string" || (input.requests ?? null) !== null) return unreadable();
    return judgePathTool(input, rules, call.cwd, "read");
  }
  if (tool === "glob" || tool === "grep") {
    // The pattern must stay inside the app folder: no absolute path, and no
    // ".." as a whole part anywhere, not even inside braces.
    const pattern = input.pattern;
    if (typeof pattern === "string" && patternEscapes(pattern)) {
      return refuse('The pattern must stay inside the app folder; use a relative pattern without "..".');
    }
    return judgePathTool(input, rules, call.cwd, "read");
  }
  return refuse(
    `"${tool}" is not one of Tirion's tools; the tools it knows are shell, apply_patch, read_slice and write_file.`,
  );
}

function judgeShell(command: string, rules: FenceRules, cwd: string): Verdict {
  for (const raw of splitSegments(command)) {
    const hidden = hiddenTextReason(raw);
    if (hidden !== null) return refuse(hidden);
    const segment = parseSegment(raw);
    if (segment.heredoc) {
      return refuse("Here-documents are not allowed; write files with the edit tools instead.");
    }
    const verdict = judgeSegment(segment, rules, cwd);
    if (!verdict.ok) return verdict;
    const redirectVerdict = judgeRedirects(segment, rules, cwd);
    if (!redirectVerdict.ok) return redirectVerdict;
  }
  return OK;
}

function judgeRedirects(segment: Segment, rules: FenceRules, cwd: string): Verdict {
  for (const { op, target } of segment.redirects) {
    if (target === null) return unreadable();
    if (target.startsWith("&")) continue;
    if (op === "<") {
      const verdict = checkShellPath(target, rules, cwd, "read");
      if (!verdict.ok) return verdict;
      continue;
    }
    const p = resolvePath(cwd, target);
    if (p === "/dev/null") continue;
    if (!insideAllowed(p, rules)) {
      return refuse(`Redirects are only allowed to files inside ${reasonAllowed(rules.allowed)}.`);
    }
  }
  return OK;
}

function judgeSegment(segment: Segment, rules: FenceRules, cwd: string): Verdict {
  const words = segment.words;
  const first = words[0];
  if (first === undefined) return OK;
  if (isAssignment(first)) {
    return refuse(
      `"${first}" sets the environment, which is not allowed; run the command with the environment it already has.`,
    );
  }
  if (first.includes("/")) {
    const programVerdict = checkShellPath(first, rules, cwd, "read");
    if (!programVerdict.ok) return programVerdict;
  }
  const program = basename(first);
  const args = words.slice(1);
  // Going to the folder it is already in moves nothing, so every later path is
  // still judged from the right place. Any other cd is refused below.
  const target = args[0];
  if (first === "cd" && args.length === 1 && target !== undefined && resolvePath(cwd, target) === cwd) {
    return OK;
  }
  if (program === "") return unreadable();
  const lower = program.toLowerCase();
  let verdict: Verdict;
  if (lower === "git") verdict = judgeGit(args, rules, cwd);
  else if (lower === "sed") verdict = judgeSed(args, rules, cwd);
  else if (lower === "find") verdict = judgeFind(args, rules, cwd);
  else if (READERS.has(lower)) verdict = judgeReader(lower, args, rules, cwd);
  else if (lower === "env" || lower === "printenv") {
    verdict = refuse("Reading the environment is not allowed; the work order says what you need.");
  } else if (NETWORK.has(lower)) {
    verdict = refuse(
      `${program} reaches the network, which is not allowed here; work inside the app folder instead.`,
    );
  } else if (lower === "eval" || lower === "exec" || lower === "base64") {
    verdict = refuse(`${program} hides what runs, so it is not allowed; run plain commands instead.`);
  } else if (lower === "echo") {
    // echo may only say things: no redirect, and every word is still a path.
    if (segment.redirects.length > 0) {
      verdict = refuse("echo may not write files; use the edit tools instead.");
    } else {
      verdict = checkPathWords(args, rules, cwd, "read");
    }
  } else if (lower === "rm") verdict = judgeRm(args, rules, cwd);
  else if (PACKAGE_MANAGERS.has(lower)) verdict = judgePackage(program, args, rules, cwd);
  else if (lower === "npx") verdict = judgeNpx(args, rules, cwd);
  else {
    verdict = refuse(
      `${program} is not an allowed command; allowed are the app's test, lint and typecheck scripts, ls, cat, sed -n, grep, rg, find, head, tail and wc.`,
    );
  }
  if (!verdict.ok) return verdict;
  return OK;
}

// Git may only read, and no option may come before the subcommand.
function judgeGit(args: string[], rules: FenceRules, cwd: string): Verdict {
  const sub = args[0];
  if (sub === undefined) {
    return refuse("Only the read-only git commands status, diff, log, show, ls-files and blame are allowed.");
  }
  if (sub.startsWith("-") && sub.length > 1) {
    return refuse("Options before the git subcommand are not allowed; write the subcommand first.");
  }
  if (!READ_ONLY_GIT.has(sub)) {
    return refuse("Only the read-only git commands status, diff, log, show, ls-files and blame are allowed.");
  }
  const rest = args.slice(1);
  const paths: string[] = [];
  for (const arg of rest) {
    if (arg.startsWith("-") && arg.length > 1) {
      if (!optionAllowed("git", arg)) {
        return refuse(
          `"${arg}" is not an allowed option for git; only the read-only viewing options are allowed.`,
        );
      }
      continue;
    }
    // A rev:path word is judged by its path, as in git show HEAD:.env.
    const colon = arg.lastIndexOf(":");
    paths.push(colon >= 0 && colon + 1 < arg.length ? arg.slice(colon + 1) : arg);
  }
  return checkPathWords(paths, rules, cwd, "read");
}

// sed may only print: -n and a script of the form 1p, 1,5p or /text/p.
const SED_SCRIPT = /^(\d+p|\d+,\d+p|\/.+\/p)$/;

function judgeSed(args: string[], rules: FenceRules, cwd: string): Verdict {
  let prints = false;
  const rest: string[] = [];
  for (const arg of args) {
    if (arg === "-n") {
      prints = true;
      continue;
    }
    if (arg.startsWith("-") && arg.length > 1) {
      if (arg === "-i" || /^-[A-Za-z]*i$/.test(arg) || arg === "--in-place") {
        return refuse("sed may not change files in place; use the edit tools instead.");
      }
      return refuse(`"${arg}" is not an allowed option for sed; only -n is allowed.`);
    }
    rest.push(arg);
  }
  if (!prints) return refuse("Only sed -n, which prints lines, is allowed.");
  const script = rest[0];
  if (script === undefined || !SED_SCRIPT.test(script)) {
    return refuse("sed -n may only print lines with a script like 1,5p or /text/p.");
  }
  return checkPathWords(rest.slice(1), rules, cwd, "read");
}

function judgeFind(args: string[], rules: FenceRules, cwd: string): Verdict {
  for (const arg of args) {
    if (arg.startsWith("-") && arg.length > 1 && !optionAllowed("find", arg)) {
      return refuse(
        `"${arg}" is not an allowed option for find; find may not delete files or run commands; list files instead.`,
      );
    }
  }
  return checkPathWords(args, rules, cwd, "read");
}

function judgeReader(program: string, args: string[], rules: FenceRules, cwd: string): Verdict {
  for (const arg of args) {
    if (arg.startsWith("-") && arg.length > 1 && !optionAllowed(program, arg)) {
      return refuse(
        `"${arg}" is not an allowed option for ${program}; only the usual options of ${program} are allowed.`,
      );
    }
  }
  // Every word that is not an option is a path, bare names like .env too.
  return checkPathWords(args, rules, cwd, "read");
}

function judgeRm(args: string[], rules: FenceRules, cwd: string): Verdict {
  return checkPathWords(args, rules, cwd, "edit");
}

// A test command runs with a short list of options only; anything that
// points it at other settings is refused. --fix may only touch files inside
// the allowed folders.
const TEST_LONG = new Set([
  "--run",
  "--noEmit",
  "--pretty",
  "--quiet",
  "--type-aware",
  "--no-coverage",
  "--coverage=false",
  "--fix",
  "--",
]);

function judgeTestOptions(args: string[]): Verdict {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) break;
    if (!(arg.startsWith("-") && arg.length > 1)) continue;
    if (TEST_LONG.has(arg)) continue;
    if (arg === "-t" || arg === "--testNamePattern" || arg.startsWith("--testNamePattern=")) continue;
    if (arg === "-b" || arg === "--bail" || /^--bail=\d+$/.test(arg)) continue;
    if (arg === "--reporter" || arg.startsWith("--reporter=")) {
      const value = arg.startsWith("--reporter=") ? arg.slice("--reporter=".length) : args[i + 1];
      if (value !== undefined && (value.includes("/") || value.startsWith("."))) {
        return refuse(
          "--reporter may not point a test command at another file; run the app's own scripts instead.",
        );
      }
      continue;
    }
    return refuse(
      `"${arg}" is not an allowed option for test commands; allowed are run, --run, --noEmit, -t, --testNamePattern, --reporter, --bail, -b, --pretty, --quiet, --type-aware, --coverage=false, --no-coverage and --fix.`,
    );
  }
  return OK;
}

// The words of a test command that are not options are file paths: inside
// the app folder, or inside the allowed folders when --fix changes them.
function judgeTestCommand(args: string[], rules: FenceRules, cwd: string): Verdict {
  const options = judgeTestOptions(args);
  if (!options.ok) return options;
  const plain = args.filter((arg) => !(arg.startsWith("-") && arg.length > 1) && arg !== "--");
  return checkPathWords(plain, rules, cwd, args.includes("--fix") ? "edit" : "read");
}

const wholeSuite = (oneTest: string): string =>
  `That runs every test of the app, which takes minutes. Run your own test file alone: ${oneTest}.`;

function judgePackage(pm: string, args: string[], rules: FenceRules, cwd: string): Verdict {
  const plain = args.filter((arg) => !(arg.startsWith("-") && arg.length > 1));
  const sub = plain[0];
  if (sub === "workspace") {
    // yarn workspace <name> test|lint|typecheck, with or without run.
    const word = plain[2];
    const script = word === "run" ? plain[3] : word;
    if (script === "test" && rules.oneTest !== undefined && plain.length < (word === "run" ? 5 : 4)) {
      return refuse(wholeSuite(rules.oneTest));
    }
    if (script !== undefined && SCRIPTS.has(script)) return judgeTestCommand(args, rules, cwd);
  } else {
    const script = sub === "run" ? plain[1] : sub;
    if (script === "test" && rules.oneTest !== undefined) return refuse(wholeSuite(rules.oneTest));
    if (script !== undefined && SCRIPTS.has(script)) return judgeTestCommand(args, rules, cwd);
  }
  return refuse(
    `Only the scripts test, lint and typecheck may run with ${pm}; packages may not be added, installed or published.`,
  );
}

function judgeNpx(args: string[], rules: FenceRules, cwd: string): Verdict {
  const targetIndex = args.findIndex((arg) => !(arg.startsWith("-") && arg.length > 1));
  const target = targetIndex >= 0 ? args[targetIndex] : undefined;
  if (target === undefined || !NPX_ALLOWED.has(target)) {
    return refuse("npx is only allowed for tsc, vitest, eslint, oxlint and oxfmt.");
  }
  // npx takes no option before the program's name.
  for (let i = 0; i < targetIndex; i += 1) {
    const arg = args[i];
    if (arg?.startsWith("-") && arg.length > 1) {
      return refuse(`"${arg}" may not come before the program name of npx; write the program first.`);
    }
  }
  const toolArgs = args.slice(targetIndex + 1);
  return judgeTestCommand(toolArgs, rules, cwd);
}

// Judge one call for the hook. An exception inside the judge must refuse,
// never allow.
export function decide(call: FenceCall | null, state: string | null): Verdict {
  try {
    if (call === null) return unreadable();
    return judge(call, readRules(state));
  } catch {
    return unreadable();
  }
}

// A thin main: read one JSON call on stdin, judge, log, and exit 0 or 2.
async function main(): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const state = process.env.NOCTULE_STATE ?? null;
  let call: FenceCall | null = null;
  try {
    call = JSON.parse(Buffer.concat(chunks).toString("utf8")) as FenceCall;
  } catch {
    call = null;
  }
  const rules = readRules(state);
  const verdict = decide(call, state);
  record(state, call, verdict, rules.app);
  if (verdict.ok) process.exit(0);
  process.stderr.write(`${verdict.reason}\n`);
  process.exit(2);
}

// The fence reads only the app folder and the allowed folders from turn.json.
export function readRules(state: string | null): FenceRules {
  const empty = { app: "", allowed: [] as string[] };
  if (state === null) return empty;
  try {
    const turn: unknown = JSON.parse(readFileSync(join(state, "turn.json"), "utf8"));
    if (turn === null || typeof turn !== "object") return empty;
    const card = turn as Record<string, unknown>;
    // Every path is judged by where it really is, so the app folder must be
    // too: it may be reached through a link. Only this one is followed. A link
    // inside the app that leads out of it stays outside.
    const given = typeof card.app === "string" ? card.app : "";
    const app = given === "" ? "" : resolvePath("/", given);
    const list = Array.isArray(card.allowed) ? card.allowed : [];
    const allowed = list.filter((p): p is string => typeof p === "string");
    return { app, allowed, ...(typeof card.oneTest === "string" ? { oneTest: card.oneTest } : {}) };
  } catch {
    return empty;
  }
}

// What the log names: the command, or the path relative to the app folder
// when it is inside, "from -> to" for a move, the pattern for a search.
function logTarget(call: FenceCall, app: string): string {
  const input = call.tool_input;
  if (typeof input?.command === "string") return input.command;
  const from =
    typeof input?.file_path === "string"
      ? input.file_path
      : typeof input?.path === "string"
        ? input.path
        : null;
  const to = typeof input?.new_file_path === "string" ? input.new_file_path : null;
  const shown = (raw: string): string => {
    const p = resolvePath(call.cwd, raw);
    return app !== "" && isInside(p, app) ? relative(app, p) : p;
  };
  if (from !== null && to !== null) return `${shown(from)} -> ${shown(to)}`;
  if (from !== null) return shown(from);
  if (typeof input?.pattern === "string") return input.pattern;
  return "";
}

export function record(state: string | null, call: FenceCall | null, verdict: Verdict, app = ""): void {
  if (state === null) return;
  const line = {
    time: new Date().toISOString(),
    tool: call === null || typeof call.tool_name !== "string" ? "" : call.tool_name,
    target: (call === null ? "" : logTarget(call, app)).slice(0, 200),
    ok: verdict.ok,
    reason: verdict.ok ? "" : verdict.reason,
  };
  try {
    appendFileSync(join(state, "fence.jsonl"), `${JSON.stringify(line)}\n`);
  } catch {
    // An unwritable log must not stop the verdict.
  }
}

// Run when Node starts this file directly, not when a test imports it.
if (isMain(import.meta.url)) await main();
