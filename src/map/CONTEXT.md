# src/map/

The lights-off map (§9.14 of MODULES.md): for one screen, everything a mouse can press, which component made it, and which of it the keyboard can ever reach. Output is a `ScreenMap` in JSON plus a dark picture the site's building is lit from.

- `map.ts`: `mapScreen(app, screen, options)` opens the screen the way the bench opens everything (fresh browser, ready text, prepare steps), then
  1. finds the pressable parts: CDP `DOMDebugger.getEventListeners` for click/mousedown/pointerdown/mouseup, plus native buttons, links with href, inputs and selects, plus React's `__reactProps$` handlers (React listens at the root, so CDP alone doesn't show them); invisible, under 6×6 px or `pointer-events: none` is out; a parent and child that do the same thing are one part;
  2. names each part's component and source file from React's development records (`__reactFiber$` `_debugOwner` and `_debugStack`), absent without React;
  3. really clicks one example of each group, each on a fresh copy of the page: it does something when the DOM changes, focus moves into something, the address changes or a dialog opens within 700 ms; a click that leads off our origin is blocked and reads `not_tried`, and so does a failed try; `does: "no"` is never dark;
  4. tours the page with Tab and the arrows inside widgets, by the same rules the sweep walks by (`../senses/focus.ts` holds the identity); a part is lit when focus was on it, inside it, or on the smallest focusable thing around it that holds no other part;
  5. sorts the groups by dark count, biggest first: that is the order the night works in.
- A group is component + file + role + data-testid. Dark means not lit and the click does something: a dead end. `not_tried` is counted separately and never dark.
- `page.ts`: the functions that run inside the page — the candidate scan, the parent/child collapse, the press watcher and the lighting question. Each script is passed to `page.evaluate` as it is, so the page is read, never changed, and Node's coverage cannot see their bodies; the tests exercise them for real.
- `draw.ts`: `drawMap(picture, map, file)` dims the page picture to about 18 %, lights the lit parts at full brightness with a soft edge, and outlines the dark parts with a thin 2 px line in the design system's dark colour (`--copper-dark`), at full strength. Plain pngjs, no canvas.

Tests: `tests/map.test.ts` (vitest, on the demo till and small pages) and `tests/map.real.ts` (run by hand against a running app; prints the groups table and writes the dark picture).
