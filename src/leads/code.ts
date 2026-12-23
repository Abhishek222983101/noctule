// Part 5.7: leads from the code. A lead is an element or one of the app's own
// components that gets a click handler but that the keyboard can never reach:
// no role, no tabIndex and no key handler. Elements the keyboard reaches by
// themselves (button, a, input, select, textarea, label, summary) and
// components whose own source renders one of those are not leads. Read-only:
// the folder is only read, never changed. No type information is needed, so
// the files are parsed, not checked. MODULES.md section 9.13; CREW.md Scout.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { API } from "typescript/sync";

// Tags the keyboard reaches by themselves; a click on anything else needs a
// role, a tabIndex and a key handler.
const SAFE_TAGS = ["button", "a", "input", "select", "textarea", "label", "summary"] as const;

const CLICK_HANDLER = "onClick";
const KEY_HANDLERS = ["onKeyUp", "onKeyDown", "onKeyPress"] as const;
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "coverage", ".git"]);
const SAFE = new Set<string>(SAFE_TAGS);

// Order by code unit, the same order everywhere.
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export type Lead = {
  // The file, relative to the folder, with / separators.
  file: string;
  line: number;
  // The app's own component to fix: the tag of a component element, else the
  // function that renders the element.
  component: string;
  handler: string;
  why: string;
};

export type LeadGroup = {
  component: string;
  count: number;
  leads: Lead[];
};

export type CodeLeads = {
  leads: Lead[];
  groups: LeadGroup[];
};

export type CodeLeadsOptions = {
  // The app's folder; file paths in leads are relative to it.
  folder: string;
  // The source roots to scan, folder-relative ("src") or absolute.
  roots: string[];
  // The TypeScript compiler API is used when it can be imported; set "own"
  // to force the own scanner (no dependency, used by the tests).
  scan?: "typescript" | "own";
};

// One component's own source as a scanner saw it: whether its JSX renders a
// safe tag, and which of the app's own components it renders.
type Maker = { safe: boolean; renders: Set<string> };

// What one scanner says about one file. `spans` holds where each declared
// component starts; only the own scanner needs it.
type Facts = {
  // One element with a click handler: its line, where it starts, its tag,
  // and `maker`, the component whose function renders it ("" at a file's
  // top level).
  hits: {
    line: number;
    position: number;
    tag: string;
    handler: string;
    role: boolean;
    tabIndex: boolean;
    key: boolean;
    maker: string;
  }[];
  makers: Map<string, Maker>;
  spans: { position: number; name: string }[];
};

const emptyFacts = (): Facts => ({
  hits: [],
  makers: new Map(),
  spans: [],
});

// The maker's record, created when the first element of its source is read.
function makerOf(facts: Facts, name: string): Maker {
  let maker = facts.makers.get(name);
  if (maker === undefined) {
    maker = { safe: false, renders: new Set() };
    facts.makers.set(name, maker);
  }
  return maker;
}

// One JSX element's tag belongs to the component whose source holds it.
function readTag(facts: Facts, name: string, tag: string): void {
  const maker = makerOf(facts, name);
  maker.renders.add(tag);
  if (SAFE.has(tag)) maker.safe = true;
}

// Every source file under the roots that ends with one of the extensions,
// sorted, with directories that hold no app source left out. The Scout
// searches the app's code through it too.
export function sourceFiles(folder: string, roots: string[], extensions: readonly string[]): string[] {
  const files: string[] = [];
  for (const root of roots) {
    const base = root.startsWith("/") ? root : join(folder, root);
    walk(base, extensions, files);
  }
  return files.sort(byCode);
}

function walk(dir: string, extensions: readonly string[], files: string[]): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    throw new Error(`cannot read the source root "${dir}"`);
  }
  for (const name of names.sort(byCode)) {
    const path = join(dir, name);
    let stat: import("node:fs").Stats;
    try {
      stat = statSync(path);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      if (!SKIP_DIRS.has(name) && !name.startsWith(".")) walk(path, extensions, files);
      continue;
    }
    if (extensions.some((extension) => name.endsWith(extension))) files.push(path);
  }
}

// The compiler, when typescript is a dependency that can be imported: its
// parser runs through the sync API, its nodes and predicates through the ast
// module. The own scanner is used instead when typescript cannot be imported.
type Compiler = {
  api: API;
  ast: typeof import("typescript/ast");
};

async function loadCompiler(): Promise<Compiler | undefined> {
  try {
    const [sync, ast] = await Promise.all([import("typescript/sync"), import("typescript/ast")]);
    return { api: new sync.API(), ast };
  } catch {
    return undefined;
  }
}

function compilerScan(compiler: Compiler, path: string, text: string): Facts {
  const kind = path.endsWith(".jsx") ? compiler.ast.ScriptKind.JSX : compiler.ast.ScriptKind.TSX;
  const retained = compiler.api.createSourceFile(path, text, { scriptKind: kind });
  try {
    return readSource(compiler.ast, retained.sourceFile);
  } finally {
    retained.dispose();
  }
}

function readSource(
  ast: typeof import("typescript/ast"),
  source: import("typescript/ast").SourceFile,
): Facts {
  const facts = emptyFacts();
  const stack: import("typescript/ast").Node[] = [source];
  while (stack.length > 0) {
    const node = stack.pop() as import("typescript/ast").Node;
    if (ast.isJsxOpeningElement(node) || ast.isJsxSelfClosingElement(node)) {
      readElement(ast, source, node, facts);
    }
    stack.push(...node.getChildren());
  }
  return facts;
}

function readElement(
  ast: typeof import("typescript/ast"),
  source: import("typescript/ast").SourceFile,
  element: import("typescript/ast").JsxOpeningLikeElement,
  facts: Facts,
): void {
  const tag = tagName(ast, element.tagName);
  if (tag === undefined) return;
  readTag(facts, makerOfAst(ast, element), tag);
  let handler: string | undefined;
  let role = false;
  let tabIndex = false;
  let key = false;
  for (const property of element.attributes.properties) {
    if (!ast.isJsxAttribute(property) || !ast.isIdentifier(property.name)) continue;
    const name = property.name.text;
    if (name === CLICK_HANDLER) handler = CLICK_HANDLER;
    else if (name === "role") role = true;
    else if (name === "tabIndex" || name === "tabindex") tabIndex = true;
    else if ((KEY_HANDLERS as readonly string[]).includes(name)) key = true;
  }
  if (handler === undefined) return;
  const position = element.getStart(source);
  const { line } = source.getLineAndCharacterOfPosition(position);
  facts.hits.push({
    line: line + 1,
    position,
    tag,
    handler,
    role,
    tabIndex,
    key,
    maker: makerOfAst(ast, element),
  });
}

function tagName(
  ast: typeof import("typescript/ast"),
  node: import("typescript/ast").JsxTagNameExpression,
): string | undefined {
  if (ast.isIdentifier(node)) return node.text;
  if (ast.isPropertyAccessExpression(node)) return node.name.text;
  return undefined;
}

// The component whose function renders an element: the nearest enclosing
// function, method or class declaration, or a const arrow function, or ""
// at the file's top level. A const that is not a component (a row of elements
// built in a map, say) is not a maker: its name is not upper-case or its
// value is not a function.
function makerOfAst(ast: typeof import("typescript/ast"), element: import("typescript/ast").Node): string {
  const found = ast.findAncestor(
    element,
    (node): node is MakerNode =>
      ast.isFunctionDeclaration(node) ||
      ast.isMethodDeclaration(node) ||
      ast.isClassDeclaration(node) ||
      (ast.isVariableDeclaration(node) &&
        ast.isIdentifier(node.name) &&
        /^[A-Z]/.test(node.name.text) &&
        node.initializer !== undefined &&
        (ast.isArrowFunction(node.initializer) || ast.isFunctionExpression(node.initializer))),
  );
  if (found === undefined) return "";
  const name = found.name;
  if (name === undefined || !ast.isIdentifier(name)) return "";
  return name.text;
}

type MakerNode =
  | import("typescript/ast").FunctionDeclaration
  | import("typescript/ast").MethodDeclaration
  | import("typescript/ast").ClassDeclaration
  | import("typescript/ast").VariableDeclaration;

// The own scanner: a small JSX reader that walks each tag with strings,
// comments and nested braces in mind, and reads the attribute names it holds.
// It finds what the compiler finds for the shapes the apps and tests use.
function ownScan(text: string): Facts {
  const facts = emptyFacts();
  const spans = facts.spans;
  const rules = [
    /^[\t ]*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Z]\w*)/gm,
    /^[\t ]*(?:export\s+)?(?:default\s+)?class\s+([A-Z]\w*)/gm,
    /^[\t ]*(?:export\s+)?const\s+([A-Z]\w*)\s*(?::[^=\n]+)?=/gm,
  ];
  for (const rule of rules) {
    for (const found of text.matchAll(rule)) {
      const name = found[1];
      if (name === undefined) continue;
      spans.push({ position: found.index ?? 0, name });
    }
  }
  spans.sort((a, b) => a.position - b.position);
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf("<", at);
    if (open === -1) break;
    at = open + 1;
    const tag = match(/^([A-Za-z][\w.]*)/, text.slice(open + 1));
    if (tag === undefined) continue;
    const head = open + 1 + tag[0].length;
    const end = tagEnd(text, head);
    if (end === undefined) continue;
    at = end + 1;
    readOwnElement(text.slice(head, end), tag[0], open, 1 + lineOf(text, open), facts);
  }
  return facts;
}

function lineOf(text: string, position: number): number {
  let line = 0;
  for (const found of text.matchAll(/\n/g)) {
    if ((found.index ?? 0) >= position) break;
    line += 1;
  }
  return line;
}

function readOwnElement(attrs: string, tag: string, position: number, line: number, facts: Facts): void {
  readTag(facts, ownMaker(facts.spans, position), tag);
  let handler: string | undefined;
  let role = false;
  let tabIndex = false;
  let key = false;
  for (const name of attributeNames(attrs)) {
    if (name === CLICK_HANDLER) handler = CLICK_HANDLER;
    else if (name === "role") role = true;
    else if (name === "tabIndex" || name === "tabindex") tabIndex = true;
    else if ((KEY_HANDLERS as readonly string[]).includes(name)) key = true;
  }
  if (handler === undefined) return;
  facts.hits.push({
    line,
    position,
    tag,
    handler,
    role,
    tabIndex,
    key,
    maker: ownMaker(facts.spans, position),
  });
}

// The declaration that starts last before the element.
function ownMaker(spans: { position: number; name: string }[], position: number): string {
  let maker = "";
  for (const span of spans) {
    if (span.position >= position) break;
    maker = span.name;
  }
  return maker;
}

// The attribute names of one tag's text, at the top level only: names inside
// a value expression ({...}) or a string are not attributes. A name counts
// when it is followed by =, a value, or nothing (a bare attribute).
function attributeNames(attrs: string): string[] {
  const names: string[] = [];
  let depth = 0;
  let at = 0;
  while (at < attrs.length) {
    const ch = attrs[at] as string;
    if (ch === '"' || ch === "'" || ch === "`") {
      at = skipString(attrs, at);
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") {
      depth += 1;
      at += 1;
      continue;
    }
    if (ch === "}" || ch === ")" || ch === "]") {
      depth -= 1;
      at += 1;
      continue;
    }
    if (depth === 0 && /[A-Za-z_]/.test(ch)) {
      const name = match(/^[A-Za-z_]\w*/, attrs.slice(at));
      if (name === undefined) {
        at += 1;
        continue;
      }
      at += name[0].length;
      const rest = attrs.slice(at).replace(/^\s+/, "");
      if (rest.startsWith("=") || rest.startsWith("{") || rest.startsWith('"') || rest === "") {
        names.push(name[0]);
      }
      continue;
    }
    at += 1;
  }
  return names;
}

function skipString(text: string, quoteAt: number): number {
  const quote = text[quoteAt];
  let at = quoteAt + 1;
  while (at < text.length) {
    const ch = text[at];
    if (ch === "\\") {
      at += 2;
      continue;
    }
    if (ch === quote) return at + 1;
    at += 1;
  }
  return at;
}

// The position just past the `>` that closes a tag, with strings, comments
// and nested braces, brackets and parens skipped.
function tagEnd(text: string, head: number): number | undefined {
  let depth = 0;
  let at = head;
  while (at < text.length) {
    const ch = text[at];
    if (ch === '"' || ch === "'" || ch === "`") {
      at = skipString(text, at);
      continue;
    }
    if (text.startsWith("//", at)) {
      const stop = text.indexOf("\n", at);
      if (stop === -1) return undefined;
      at = stop + 1;
      continue;
    }
    if (text.startsWith("/*", at)) {
      const stop = text.indexOf("*/", at + 2);
      if (stop === -1) return undefined;
      at = stop + 2;
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") depth += 1;
    else if (ch === "}" || ch === ")" || ch === "]") depth -= 1;
    else if (depth === 0 && ch === ">") return at;
    at += 1;
  }
  return undefined;
}

function match(rule: RegExp, text: string): RegExpExecArray | undefined {
  const found = rule.exec(text);
  return found === null ? undefined : found;
}

// True when the component's source, and one level further the sources of the
// components it renders, leave the click on a safe tag. Memoized: every call
// looks at the same two levels.
function rendersSafe(
  byName: Map<string, Maker>,
  safeMemo: Map<string, boolean>,
  name: string,
  depth: number,
): boolean {
  if (SAFE.has(name)) return true;
  const cached = safeMemo.get(name);
  if (cached !== undefined) return cached;
  safeMemo.set(name, false);
  const maker = byName.get(name);
  if (maker === undefined) return false;
  let ok = maker.safe;
  if (!ok && depth > 0) {
    for (const rendered of maker.renders) {
      if (safeMemo.get(rendered) === true || rendersSafe(byName, safeMemo, rendered, depth - 1)) {
        ok = true;
        break;
      }
    }
  }
  safeMemo.set(name, ok);
  return ok;
}

const WHY_INTRINSIC = "a click handler with no role, no tabIndex and no key handler";
const WHY_COMPONENT =
  "a click handler, and its own source renders no button, a, input, select, textarea, label or summary";

export async function codeLeads(options: CodeLeadsOptions): Promise<CodeLeads> {
  const files = sourceFiles(options.folder, options.roots, [".tsx", ".jsx"]);
  const chosen = options.scan ?? "typescript";
  const compiler = chosen === "typescript" ? await loadCompiler() : undefined;
  if (chosen === "typescript" && compiler === undefined) {
    throw new Error("typescript is not a dependency that can be imported");
  }
  try {
    const facts = new Map<string, Facts>();
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      facts.set(file, compiler === undefined ? ownScan(text) : compilerScan(compiler, file, text));
    }
    // Every component is known by the name it is declared under; a file
    // named after a component also speaks for its default export, whose own
    // name may differ, so the file's components stand for the base name too.
    const byName = new Map<string, Maker>();
    for (const file of files) {
      const own = facts.get(file);
      if (own === undefined) continue;
      for (const [name, maker] of own.makers) {
        if (!byName.has(name)) byName.set(name, maker);
      }
      const base = file
        .split(sep)
        .at(-1)
        ?.replace(/\.(tsx|jsx)$/, "");
      if (base !== undefined && /^[A-Z]/.test(base) && !byName.has(base)) {
        const merged: Maker = { safe: false, renders: new Set() };
        for (const maker of own.makers.values()) {
          merged.safe = merged.safe || maker.safe;
          for (const rendered of maker.renders) merged.renders.add(rendered);
        }
        byName.set(base, merged);
      }
    }
    const safeMemo = new Map<string, boolean>();
    const leads: Lead[] = [];
    for (const file of files) {
      const own = facts.get(file);
      if (own === undefined) continue;
      for (const hit of own.hits) {
        const intrinsic = !/^[A-Z]/.test(hit.tag);
        if (
          SAFE.has(hit.tag) ||
          hit.role ||
          hit.tabIndex ||
          hit.key ||
          (!intrinsic && rendersSafe(byName, safeMemo, hit.tag, 1))
        ) {
          continue;
        }
        let component = hit.tag;
        if (intrinsic && hit.maker !== "") component = hit.maker;
        leads.push({
          file: toLeadFile(options.folder, file),
          line: hit.line,
          component,
          handler: hit.handler,
          why: intrinsic ? WHY_INTRINSIC : WHY_COMPONENT,
        });
      }
    }
    return group(leads);
  } finally {
    compiler?.api.close();
  }
}

// The path of a file inside a folder, with / separators.
export function toLeadFile(folder: string, file: string): string {
  const path = relative(folder, file);
  return sep === "/" ? path : path.split(sep).join("/");
}

function group(leads: Lead[]): CodeLeads {
  const sorted = [...leads].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  const byComponent = new Map<string, Lead[]>();
  for (const lead of sorted) {
    const held = byComponent.get(lead.component) ?? [];
    held.push(lead);
    byComponent.set(lead.component, held);
  }
  const groups: LeadGroup[] = [...byComponent.entries()]
    .map(([component, held]) => ({ component, count: held.length, leads: held }))
    .sort((a, b) => b.count - a.count || (a.component < b.component ? -1 : 1));
  return { leads: sorted, groups };
}
