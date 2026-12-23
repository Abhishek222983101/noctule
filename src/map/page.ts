// The map's inside-the-page half: which elements a mouse can press, and, on a
// React development build, which component made each one. The page is read,
// never changed: the only thing written is one store this module removes again
// by uninstall, so a map run leaves the page as it was. Each script below is
// passed to page.evaluate as it is, so it runs inside the browser, which
// Node's coverage cannot see; the map tests exercise it for real. A script
// carries everything it needs, because the page cannot reach for this file.

import type { Page } from "playwright";
import type { Box } from "../senses/eye.ts";

export type Pressable = {
  box: Box;
  tag: string;
  testid: string | null;
  // A native button, link with href, input, select or textarea.
  native: boolean;
  // Holds a mouse handler of its own in React's props.
  handled: boolean;
  // The element a real React build left its root container on. Its CDP mouse
  // listeners are React's delegation, not its own clicks.
  reactRoot: boolean;
  // From the fiber's _debugOwner, absent without React or without dev records.
  component: string | null;
  // The first path containing /src/ in the fiber's _debugStack.
  file: string | null;
  // A locator path that finds this element again on a fresh copy of the page.
  example: string;
};

type MapStore = { parts: Element[] };

type Held = { __noctuleMap?: MapStore };

// The keys whose property holds React's props, fiber and root container on an
// element. The key ends in a run-specific suffix, so it is found by prefix,
// never by name.
export const PROPS_PREFIX = "__reactProps$";
export const FIBER_PREFIX = "__reactFiber$";
export const CONTAINER_PREFIX = "__reactContainer$";

export async function install(page: Page): Promise<void> {
  await page.evaluate(
    /* v8 ignore start -- the store is built inside the browser, which Node's
       coverage cannot see; the map tests exercise it for real. */
    () => {
      (window as unknown as Held).__noctuleMap = { parts: [] };
    },
    /* v8 ignore stop */
  );
}

export async function uninstall(page: Page): Promise<void> {
  await page.evaluate(
    /* v8 ignore start -- see install. */
    () => {
      delete (window as unknown as Held).__noctuleMap;
    },
    /* v8 ignore stop */
  );
}

// Lists the pressable candidates and keeps the elements themselves in the
// store, so the caller can ask CDP about each one's listeners by objectId.
// The smallest thing that can be pressed is six px wide and tall: a smaller
// box is out, so is something not visible or with pointer-events none. Native
// buttons, links with href, inputs, selects and textareas count without any
// listener; everything else counts when React's props hold a mouse handler of
// its own. The component name and the source file come from the element's
// fiber: _debugOwner names the component that made the element, the first path
// containing /src/ in _debugStack is its source file.
export async function collect(page: Page): Promise<Pressable[]> {
  return page.evaluate(
    /* v8 ignore start -- everything below runs inside the browser, which
       Node's coverage cannot see; the map tests exercise it for real. */
    (): Pressable[] => {
      const MIN_PX = 6;
      const PROPS = "__reactProps$";
      const FIBER = "__reactFiber$";
      const CONTAINER = "__reactContainer$";
      const HANDLERS = ["onClick", "onMouseDown", "onPointerDown", "onMouseUp"];
      const NATIVE = new Set(["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA"]);
      function ownKey(el: Element, prefix: string): unknown {
        for (const key of Object.keys(el)) {
          if (key.startsWith(prefix)) return (el as unknown as Record<string, unknown>)[key];
        }
        return null;
      }
      function componentName(el: Element): string | null {
        const fiber = ownKey(el, FIBER);
        if (fiber === null || typeof fiber !== "object") return null;
        let owner = (fiber as Fiber)._debugOwner as Fiber | null | undefined;
        while (owner !== null && owner !== undefined) {
          const type = owner.type;
          let name: unknown = null;
          if (typeof type === "function") {
            const held = type as { displayName?: string; name?: string };
            name = held.displayName ?? held.name;
          } else if (type !== null && typeof type === "object") {
            name = (type as { displayName?: string }).displayName;
          }
          if (typeof name === "string" && name !== "") return name;
          owner = owner._debugOwner as Fiber | null | undefined;
        }
        return null;
      }
      function sourceFile(el: Element): string | null {
        const fiber = ownKey(el, FIBER);
        const stack = fiber === null || typeof fiber !== "object" ? null : (fiber as Fiber)._debugStack;
        if (typeof stack !== "string") return null;
        for (const line of stack.split("\n")) {
          const at = line.indexOf("/src/");
          if (at === -1) continue;
          const rest = line.slice(at);
          const end = rest.search(/[:)\s]/);
          const path = end === -1 ? rest : rest.slice(0, end);
          return path.startsWith("/") ? path.slice(1) : path;
        }
        return null;
      }
      function stepOf(node: Element): string {
        const tag = node.tagName.toLowerCase();
        const testid = node.getAttribute("data-testid");
        const parent = node.parentElement;
        const nth = parent === null ? 1 : Array.prototype.indexOf.call(parent.children, node) + 1;
        const name = testid === null ? tag : `${tag}[data-testid="${testid}"]`;
        return `${name}:nth-child(${nth})`;
      }
      function locatorPath(el: Element): string {
        const steps: string[] = [];
        let node: Element | null = el;
        while (node !== null) {
          const step = node.id !== "" ? `#${CSS.escape(node.id)}` : stepOf(node);
          steps.unshift(step);
          if (node.id !== "" || node === document.body) break;
          node = node.parentElement;
        }
        return steps.join(" > ");
      }
      function readOne(el: Element, box: DOMRect): Pressable {
        const tag = el.tagName.toLowerCase();
        const props = ownKey(el, PROPS);
        const handled =
          props !== null &&
          typeof props === "object" &&
          HANDLERS.some((name) => typeof (props as Record<string, unknown>)[name] === "function");
        return {
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
          tag,
          testid: el.getAttribute("data-testid"),
          native: NATIVE.has(el.tagName) && (tag !== "a" || el.hasAttribute("href")),
          handled,
          reactRoot: ownKey(el, CONTAINER) !== null,
          component: componentName(el),
          file: sourceFile(el),
          example: locatorPath(el),
        };
      }
      const store = (window as unknown as Held).__noctuleMap;
      if (store === undefined) throw new Error("the map store was not installed");
      const parts: Element[] = [];
      const infos: Pressable[] = [];
      for (const el of document.querySelectorAll("body, body *")) {
        const box = el.getBoundingClientRect();
        if (box.width < MIN_PX || box.height < MIN_PX) continue;
        if (!el.checkVisibility()) continue;
        if (getComputedStyle(el).pointerEvents === "none") continue;
        parts.push(el);
        infos.push(readOne(el, box));
      }
      store.parts = parts;
      return infos;
    },
    /* v8 ignore stop */
  );
}

// Of the pressable candidates, which are parts. A parent and child that do the
// same thing are one part: the innermost with a handler of its own wins, and
// when the innermost has none the outer one with a handler wins. A React root
// container's own listeners are delegation, so it never hides a native control
// inside it, and two candidates with no handler at all may not do the same
// thing, so both stay. Kept indices and their own-handler flags come from the
// caller, which is where the CDP listener reads happened.
export async function keepInnermost(page: Page, kept: number[], own: boolean[]): Promise<number[]> {
  return page.evaluate(
    /* v8 ignore start -- this runs inside the browser, which Node's coverage
       cannot see; the map tests exercise it for real. */
    ({ kept, own }: { kept: number[]; own: boolean[] }): number[] => {
      const store = (window as unknown as Held).__noctuleMap;
      if (store === undefined) throw new Error("the map store was not installed");
      const parts = store.parts;
      const at = new Map<Element, number>();
      for (let i = 0; i < kept.length; i += 1) {
        const el = parts[kept[i] as number];
        if (el !== undefined) at.set(el, i);
      }
      const alive = new Set<number>();
      for (let i = 0; i < kept.length; i += 1) alive.add(i);
      for (let i = 0; i < kept.length; i += 1) {
        if (!alive.has(i)) continue;
        let node: Element | null = (parts[kept[i] as number] as Element).parentElement;
        while (node !== null) {
          const over = at.get(node);
          if (over === undefined) {
            node = node.parentElement;
            continue;
          }
          if (own[i] === true) {
            alive.delete(over);
            node = node.parentElement;
            continue;
          }
          if (own[over] === true) alive.delete(i);
          break;
        }
      }
      return kept.filter((_, i) => alive.has(i));
    },
    /* v8 ignore stop */
    { kept, own },
  );
}

type Fiber = { _debugOwner?: unknown; _debugStack?: unknown; type?: unknown };
