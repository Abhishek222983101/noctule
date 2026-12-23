// The tiny address language of DATA-MODEL.md section 1: `row(Gift) > budget`.
// The page is never written to: named rows and lines are found by a custom
// selector engine that only reads the page.

import type { Locator, Page } from "playwright";
import { selectors } from "playwright";

export type AddressStep =
  { kind: "name"; role: "row" | "line" | "button" | "text"; name: string } | { kind: "part"; part: string };

export type Address = AddressStep[];

const KINDS = ["row", "line", "button", "text"] as const;
const PART_CHAR = /[a-z0-9-]/;

function fail(text: string, at: number, why: string): never {
  throw new Error(`address "${text}": ${why} (position ${at})`);
}

function isSpace(text: string, at: number): boolean {
  const char = text.charAt(at);
  return char === " " || char === "\t" || char === "\n";
}

function skipSpace(text: string, from: number): number {
  let at = from;
  while (isSpace(text, at)) at += 1;
  return at;
}

function wordEnd(text: string, from: number): number {
  let at = from;
  while (PART_CHAR.test(text.charAt(at))) at += 1;
  return at;
}

// Reads the name inside brackets. Any character but a line break is allowed;
// the brackets inside must be balanced.
function readName(text: string, from: number): { name: string; end: number } {
  let depth = 0;
  let name = "";
  for (let at = from; at < text.length; at += 1) {
    const char = text.charAt(at);
    if (char === ")" && depth === 0) {
      if (name.trim() === "") fail(text, from, "the name in brackets is empty");
      return { name: name.trim(), end: at };
    }
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "\n" || char === "\r") fail(text, at, "a line break is not allowed in a name");
    name += char;
  }
  fail(text, text.length, 'the name is not closed with ")"');
}

function readStep(text: string, from: number): { step: AddressStep; end: number } | undefined {
  const kind = KINDS.find((word) => text.startsWith(`${word}(`, from));
  if (kind === undefined && /^[a-z]+\(/.test(text.slice(from))) {
    const word = text.slice(from, wordEnd(text, from));
    fail(text, from, `"${word}" is not a kind of thing to name; use one of ${KINDS.join(", ")}`);
  }
  if (kind !== undefined) {
    const inner = readName(text, from + kind.length + 1);
    return { step: { kind: "name", role: kind, name: inner.name }, end: inner.end + 1 };
  }
  const end = wordEnd(text, from);
  if (end === from) return undefined;
  return { step: { kind: "part", part: text.slice(from, end) }, end };
}

export function parseAddress(text: string): Address {
  const steps: AddressStep[] = [];
  let at = skipSpace(text, 0);
  let expectStep = true;
  for (;;) {
    if (at >= text.length) {
      if (expectStep) fail(text, at, "the address is empty or ends with a part missing");
      break;
    }
    const read = readStep(text, at);
    if (read === undefined) {
      fail(text, at, `expected a part or one of ${KINDS.join(", ")}, found "${text.charAt(at)}"`);
    }
    steps.push(read.step);
    at = skipSpace(text, read.end);
    if (at >= text.length) break;
    if (text.charAt(at) !== ">") break;
    at = skipSpace(text, at + 1);
    expectStep = true;
  }
  if (at < text.length) fail(text, at, `expected ">" or the end, found "${text.charAt(at)}"`);
  return steps;
}

const ENGINE_NAME = "noctule-row";

// Registered once, at module load. A second registration in the same process
// must not throw, so an "already registered" answer is taken as done.
const registered = selectors
  .register(
    ENGINE_NAME,
    /* v8 ignore start -- the engine runs inside the browser, which Node's
       coverage cannot see; the browser tests exercise it for real. */
    () => {
      // A row or line is known by the text of the name span inside it, or,
      // when it has none, by its first text node with non-space text in
      // document order, trimmed. Text nodes, not lines of text: what a line is
      // depends on CSS, and the page's layout must not change the answer.
      function label(element: Element): string {
        const span = element.querySelector('[data-testid="category-name"], [data-testid="item-name"]');
        if (span !== null) return (span.textContent ?? "").trim();
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const text = node.nodeValue ?? "";
          if (text.trim() !== "") return text.trim();
        }
        return "";
      }
      function pick(root: ParentNode, target: string): Element[] {
        const [role, name] = JSON.parse(target) as [string, string];
        const elements = root.querySelectorAll(`[data-testid="${role}"]`);
        return Array.from(elements).filter((element) => label(element) === name);
      }
      return {
        query(root: ParentNode, target: string): Element | null {
          return pick(root, target)[0] ?? null;
        },
        queryAll(root: ParentNode, target: string): Element[] {
          return pick(root, target);
        },
      };
    },
    /* v8 ignore stop */
    { contentScript: true },
  )
  .catch((error: unknown) => {
    if (!String(error).includes("already registered")) throw error;
  });
await registered;

function named(page: Page, step: AddressStep & { kind: "name" }): Locator {
  if (step.role === "button") return page.getByRole("button", { name: step.name, exact: true });
  if (step.role === "text") return page.getByText(step.name, { exact: true });
  const target = JSON.stringify([step.role, step.name]);
  return page.locator(`${ENGINE_NAME}=${target}`);
}

export function resolve(page: Page, address: Address): Locator {
  const first = address[0];
  if (first === undefined) throw new Error("cannot resolve an empty address");
  let locator = first.kind === "name" ? named(page, first) : page.getByTestId(first.part);
  for (const step of address.slice(1)) {
    if (step.kind === "name") {
      throw new Error(`"${addressText([step])}" must come first in ${addressText(address)}`);
    }
    locator = locator.getByTestId(step.part);
  }
  return locator;
}

// Resolves the address and insists on exactly one visible match.
export async function find(page: Page, address: Address): Promise<Locator> {
  const locator = resolve(page, address).filter({ visible: true });
  const count = await locator.count();
  if (count !== 1) {
    const howMany = count === 0 ? "no" : String(count);
    throw new Error(`address "${addressText(address)}" has ${howMany} visible matches`);
  }
  return locator;
}

export function addressText(address: Address): string {
  return address.map((step) => (step.kind === "name" ? `${step.role}(${step.name})` : step.part)).join(" > ");
}
