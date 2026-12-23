// Getting the focus back into the page after Firefox kept it on its own
// buttons: once the focus went out and came back in, Firefox (under
// Playwright) stops moving it, and every further Tab only echoes "tab".
// What works, proven with real Orca: one mouse click in the page, invisible
// to the app, then the element the page had the focus on gets it back.
// The click hides behind a shield, so the app never notices it and a link
// at the landing place never navigates. Any failure is an error: a press
// whose listener cannot hear is never trusted.

import type { ElementHandle, Page } from "playwright";

// The events the shield swallows on the window, capture phase. Click is also
// prevented, so a link under the mouse never opens, and mousedown too:
// preventing it is what keeps the browser from moving the focus at all, so
// the refocus afterwards is the only focus change the app can see.
const SHIELDED = [
  "pointerdown",
  "mousedown",
  "pointerup",
  "mouseup",
  "click",
  "auxclick",
  "focusin",
  "focusout",
  "focus",
  "blur",
];

const PREVENTED = ["click", "mousedown"];

const ADD_SHIELD = `(() => {
  const shield = (event) => {
    event.stopImmediatePropagation();
    if (${JSON.stringify(PREVENTED)}.includes(event.type)) event.preventDefault();
  };
  window.__noctuleShield = shield;
  for (const type of ${JSON.stringify(SHIELDED)}) {
    window.addEventListener(type, shield, { capture: true, passive: false });
  }
})()`;

const REMOVE_SHIELD = `(() => {
  const shield = window.__noctuleShield;
  if (shield === undefined) return;
  for (const type of ${JSON.stringify(SHIELDED)}) {
    window.removeEventListener(type, shield, { capture: true });
  }
  delete window.__noctuleShield;
})()`;

// The element the page has the focus on, or an error when it has none: the
// reentry has nothing to hand the focus back to.
async function focusedHandle(page: Page): Promise<ElementHandle<Element>> {
  const has =
    (await page.evaluate("document.activeElement !== document.body && document.activeElement !== null")) ===
    true;
  if (!has) throw new Error("the page has no focused element to bring back");
  const handle = await page.locator(":focus").elementHandle();
  if (handle === null) throw new Error("the page has no focused element to bring back");
  return handle;
}

// The order of steps: take the focused element as a handle, put the shield
// in, click the viewport's last corner, take the shield out (whatever the
// click did), and give the handle the focus again.
export async function reenter(page: Page): Promise<void> {
  const handle = await focusedHandle(page);
  await page.evaluate(ADD_SHIELD);
  try {
    const viewport = page.viewportSize();
    if (viewport === null) throw new Error("the page has no viewport to click in");
    await page.mouse.click(viewport.width - 2, viewport.height - 2);
  } finally {
    await page.evaluate(REMOVE_SHIELD);
  }
  await handle.focus();
}
