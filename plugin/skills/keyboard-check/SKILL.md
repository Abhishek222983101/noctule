---
name: keyboard-check
description: Hear a page as a screen reader would and fix what was heard. Use when a change touches buttons, rows, dialogs, menus or tab order, or when asked whether a page works without a mouse.
---

# keyboard-check

## When to use it

Interface work: anything that adds, moves or restyles a button, a row, a
dialog, a menu, a form field or the tab order. Also whenever the person asks
"does this work without a mouse?" or "what does this page sound like?".

## How to hear a page

Call the `listen` tool with the address of the page. It walks the page with
Tab only and reports every stop with the name and role a screen reader would
get, marked **simulated** (the browser's accessibility tree, not a real
screen reader), and the things that take a click that no Tab stop ever
reached, each named and, when the thing has no name of its own, named by the
row a person would use. A control the app has disabled takes no click, so it
is never in that list. Read the answer's note: reached is not the same as
works. A walk can only say what Tab reaches; whether a reached control does
anything on Enter and Space only the sweep can tell, so use `check_job`
before calling a reached control fine. Then judge it in plain words:

- a stop with an empty name is heard as nothing: it needs a name;
- a click-only thing that was never reached is a wall for a keyboard person;
- a thing that is reached but does nothing on Enter or Space is a dead end
  the walk cannot see: ask `check_job`.

## How to fix what was heard

- Give every reached thing a name the tree can read: text content, an
  `aria-label`, or a labelled field.
- Make click-only things real controls: a `<button>` for actions, a link with
  `href` for navigation. If the element must stay what it is, give it
  `tabindex="0"`, a role and key handling.
- Anything that opens with a click must open with Enter and Space too, and a
  widget that takes arrow keys (list, grid, menu, tabs, tree) must move with
  them.

## What not to do

- No positive `tabindex`. Tab order belongs to the DOM order; `0` is the most
  a hand-written `tabindex` may be.
- No `aria-hidden` on anything that takes focus: the tree would hide a thing
  the person is standing on.
- No role without keys: `role="button"` promises Enter and Space, `role="tab"`
  promises arrows. Adding a role that the keys do not honour is a lie the
  tree tells.
