// What has focus: who it is, what it is called, and whether it has arrived at
// the target. The name and the role always come from the browser's
// accessibility tree over CDP, never from a guess made in the page or here.
// Identity lives in one property this module keeps in the page while a walk
// runs — never an attribute, because the page itself must not change — so two
// stops that look alike can be told apart and a return to an earlier stop is
// seen.

import type { CDPSession, ElementHandle, Page } from "playwright";

// What a walk keeps in the page: one number per element already seen, the
// target the keys must reach, and the element the last stop landed on (the one
// the accessibility tree is asked about).
type FocusStore = {
  seen: WeakMap<Element, number>;
  next: number;
  target: Element | null;
  // Everything around the target, from the inside out: a table swaps the text
  // of a cell for a field when focus comes, and the target itself is gone then.
  around: Element[];
  last: Element | null;
};

type Held = { __noctuleFocus?: FocusStore };

// The identity of "nothing in the page has focus".
export const NOTHING = 0;

export type Focus = {
  id: number;
  arrived: boolean;
  // The widget the arrows would move inside, as an identity, or null.
  widget: number | null;
  // True on a plain container a person can only go into: it takes focus, holds
  // things that take focus, and Tab may pass over all of them until Enter.
  enter: boolean;
};

export type NameRole = { name: string; role: string; value?: string };

// Starts the identity store. Everything it adds is taken away again by
// uninstall, so the page is as it was before the walk.
export async function install(page: Page): Promise<void> {
  await page.evaluate(
    /* v8 ignore start -- the store is built inside the browser, which Node's
       coverage cannot see; the walk tests exercise it for real. */
    () => {
      (window as unknown as Held).__noctuleFocus = {
        seen: new WeakMap(),
        next: 1,
        target: null,
        around: [],
        last: null,
      };
    },
    /* v8 ignore stop */
  );
}

export async function uninstall(page: Page): Promise<void> {
  await page.evaluate(
    /* v8 ignore start -- see install. */
    () => {
      delete (window as unknown as Held).__noctuleFocus;
    },
    /* v8 ignore stop */
  );
}

export async function aim(page: Page, target: ElementHandle<Element>): Promise<void> {
  await page.evaluate(
    /* v8 ignore start -- see install. */
    (node) => {
      const store = (window as unknown as Held).__noctuleFocus;
      if (store === undefined) return;
      store.target = node as unknown as Element;
      store.around = [];
      for (let one = store.target.parentElement; one !== null; one = one.parentElement)
        store.around.push(one);
    },
    /* v8 ignore stop */
    target,
  );
}

export async function read(page: Page): Promise<Focus | null> {
  return page.evaluate(
    /* v8 ignore start -- the whole question is answered inside the browser,
       which Node's coverage cannot see; the walk tests exercise it for real. */
    () => {
      const NOTHING = 0;
      const WIDGET_ROLES = [
        "grid",
        "listbox",
        "menu",
        "menubar",
        "radiogroup",
        "tablist",
        "toolbar",
        "tree",
        "treegrid",
      ];
      const ROLES = new Set(WIDGET_ROLES);
      const held = (window as unknown as Held).__noctuleFocus;
      if (held === undefined) return null;
      const store: FocusStore = held;
      function idOf(el: Element): number {
        let id = store.seen.get(el);
        if (id === undefined) {
          id = store.next;
          store.next += 1;
          store.seen.set(el, id);
        }
        return id;
      }
      // Focus may be held by a container with aria-activedescendant; what a
      // person hears is the element the attribute names, so that one decides.
      function focusElement(): Element | null {
        const held = document.activeElement;
        if (!(held instanceof Element) || held === document.body || held === document.documentElement) {
          return null;
        }
        const named = held.getAttribute("aria-activedescendant");
        if (named === null) return held;
        const inside = document.getElementById(named);
        return inside ?? held;
      }
      // On the target, inside it, or on the smallest focusable thing around
      // it. A thing around the target counts only when it holds no other
      // focusable element, no second element like the target (same tag, role
      // and data-testid), and it does not scroll by itself. Chrome focuses
      // scrolling containers, so a list that scrolls must not be called there.
      // One item of a widget (a row, an option, a cell, a button, ...) is
      // different: what else is in it does not matter, as long as it holds no
      // second element of the same role — a row that also holds a drag button
      // is still the row the target sits in. Never decided by a name.
      const FOCUSABLE = "a[href], area[href], button, input, select, textarea, iframe, [tabindex]";
      const ITEM_ROLES = new Set([
        "row",
        "option",
        "treeitem",
        "gridcell",
        "cell",
        "tab",
        "menuitem",
        "menuitemradio",
        "menuitemcheckbox",
        "listitem",
        "link",
        "button",
        "checkbox",
        "radio",
      ]);
      function itemRole(el: Element): string | null {
        const named = el.getAttribute("role");
        if (named !== null && ITEM_ROLES.has(named)) return named;
        const tag = el.tagName;
        if (tag === "TR") return "row";
        if (tag === "OPTION") return "option";
        if (tag === "LI") return "listitem";
        if (tag === "A") return "link";
        if (tag === "BUTTON") return "button";
        if (tag === "TD" || tag === "TH") return "cell";
        if (tag === "MENUITEM") return "menuitem";
        if (el instanceof HTMLInputElement) {
          if (el.type === "checkbox") return "checkbox";
          if (el.type === "radio") return "radio";
        }
        return null;
      }
      function holdsSameRole(el: Element, role: string): boolean {
        for (const one of el.querySelectorAll("[role], tr, option, li, a, button, td, th, menuitem, input")) {
          if (one === el) continue;
          if (itemRole(one) === role) return true;
        }
        return false;
      }
      function arrivedAt(el: Element, target: Element): boolean {
        if (el === target || target.contains(el)) return true;
        if (!el.contains(target)) return false;
        const role = itemRole(el);
        if (role !== null) return !holdsSameRole(el, role);
        return !holdsAnother(el, target) && !holdsSecondLike(el, target) && !scrollsByItself(el);
      }
      // The target was swapped for a field: arrived when the field is alone in
      // the smallest thing that is still there around the target's old place.
      function inItsPlace(el: Element): boolean {
        if (store.target === null || store.target.isConnected) return false;
        // Only words turn into a field. A button that is gone was not reached.
        if (store.target.matches(FOCUSABLE) || itemRole(store.target) !== null) return false;
        const place = store.around.find((one) => one.isConnected);
        return place?.contains(el) === true && el !== place && !holdsAnother(place, el);
      }
      function holdsAnother(el: Element, target: Element): boolean {
        for (const one of el.querySelectorAll(FOCUSABLE)) {
          if (one !== target) return true;
        }
        return false;
      }
      function holdsSecondLike(el: Element, target: Element): boolean {
        const role = target.getAttribute("role");
        const test = target.getAttribute("data-testid");
        for (const one of el.getElementsByTagName(target.tagName)) {
          if (one === target) continue;
          if (one.getAttribute("role") !== role) continue;
          if (one.getAttribute("data-testid") !== test) continue;
          return true;
        }
        return false;
      }
      function scrollsByItself(el: Element): boolean {
        const style = window.getComputedStyle(el);
        const scrolls = (value: string) => value === "auto" || value === "scroll";
        return (
          (scrolls(style.overflowY) && el.scrollHeight > el.clientHeight) ||
          (scrolls(style.overflowX) && el.scrollWidth > el.clientWidth)
        );
      }
      function widgetOf(el: Element): Element | null {
        // A native radio button belongs to the widget made of its group: the
        // radios with the same name in the same form. The arrows reach the
        // other radios of the group even though Tab stops on only one of them.
        if (el instanceof HTMLInputElement && el.type === "radio" && el.name !== "") {
          return el.closest("form") ?? document.body;
        }
        for (let node: Element | null = el; node !== null; node = node.parentElement) {
          const role = node.getAttribute("role");
          if (role !== null && ROLES.has(role)) return node;
          if (node.hasAttribute("aria-activedescendant")) return node;
        }
        return null;
      }
      // A table that is one Tab stop: Enter goes in, and Tab then moves through
      // its cells. Decided by what it is made of, never by a name.
      function canBeEntered(el: Element): boolean {
        if (el.getAttribute("tabindex") === null || itemRole(el) !== null) return false;
        if (/^(INPUT|SELECT|TEXTAREA|IFRAME|SUMMARY)$/.test(el.tagName)) return false;
        const role = el.getAttribute("role");
        if (role !== null && !["grid", "table", "treegrid", "group", "region"].includes(role)) return false;
        return el.querySelectorAll(FOCUSABLE).length > 1;
      }
      const el = focusElement();
      store.last = el;
      if (el === null) return { id: NOTHING, arrived: false, widget: null, enter: false };
      const widget = widgetOf(el);
      return {
        id: idOf(el),
        arrived: store.target !== null && (arrivedAt(el, store.target) || inItsPlace(el)),
        widget: widget === null ? null : idOf(widget),
        enter: canBeEntered(el),
      };
    },
    /* v8 ignore stop */
  );
}

// What the browser's accessibility tree says about the element the last stop
// landed on. The tree is asked for that element only, so this stays cheap on a
// page with hundreds of stops.
export async function spoken(cdp: CDPSession): Promise<NameRole> {
  const held = await cdp.send("Runtime.evaluate", {
    expression: "window.__noctuleFocus && window.__noctuleFocus.last || document.activeElement",
    returnByValue: false,
  });
  const objectId = held.result.objectId;
  if (objectId === undefined) return { name: "", role: "" };
  const tree = await cdp.send("Accessibility.getPartialAXTree", { objectId, fetchRelatives: false });
  // The chain comes root first, so the element's own node is the last one; an
  // element the tree has no node for is spoken for by the nearest ancestor.
  const node = tree.nodes[tree.nodes.length - 1];
  if (node === undefined) return { name: "", role: "" };
  return {
    name: typeof node.name?.value === "string" ? node.name.value : "",
    role: typeof node.role?.value === "string" ? node.role.value : "",
    ...(typeof node.value?.value === "string" ? { value: node.value.value } : {}),
  };
}
