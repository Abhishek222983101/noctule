// The Ear's tree driver: the listener interface without Orca. After every key
// it reads the focused element's role, name, value and state from the
// browser's accessibility tree and says them the way Orca would. Fast, no
// container, and always "simulated": for the demo and for tests, never for
// the official night (docs/02-architecture/MODULES.md section 9.6).

import type { Page } from "playwright";
import type { BenchBrowser } from "../../bench/browser.ts";
import { openBrowser, openPage } from "../../bench/browser.ts";
import { alreadyDone, finished } from "../../jobs/finished.ts";
import { runMouse } from "../../jobs/steps.ts";
import type { Heard, Listener, OpenOptions } from "./listener.ts";
import { appendHeard, checkKey, focusIsOutside } from "./listener.ts";

// Only the fields of the CDP answers this module reads; everything else in
// them is ignored, so the shapes stay as small as the use.
type AxValue = { value?: string | number };
type AxProperty = { name?: string; value?: AxValue };
type AxNode = {
  backendDOMNodeId?: number;
  role?: AxValue;
  name?: AxValue;
  value?: AxValue;
  properties?: AxProperty[];
};
type PartialTree = { nodes: AxNode[] };
type DomNode = { backendNodeId?: number };
type RemoteAnswer = { result: { subtype?: string; objectId?: string } };
type RequestAnswer = { nodeId: number };
type DescribeAnswer = { node: DomNode };

type RawCdp = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

type Snapshot = { backendId: number; said: string };

// What Orca calls the roles; every other role is said as Chrome names it.
const ROLE_WORDS: Record<string, string> = {
  checkbox: "check box",
  combobox: "combo box",
  generic: "",
  listitem: "list item",
  none: "",
  radio: "radio button",
  searchbox: "entry",
  textbox: "entry",
};

// Words for the states a listener hears, and only when they are true: the
// table maps a state's name and value to the word Orca would say. States
// nobody hears, "invalid" false or "focused" and its like, are not here.
const STATE_WORDS: Record<string, Record<string, string>> = {
  checked: { true: "checked", mixed: "mixed" },
  disabled: { true: "disabled" },
  expanded: { true: "expanded" },
  pressed: { true: "pressed" },
  required: { true: "required" },
  selected: { true: "selected" },
};

function roleWord(role: string): string {
  const word = ROLE_WORDS[role];
  return word === undefined ? role : word;
}

function stateText(properties: AxProperty[] | undefined): string {
  const words: string[] = [];
  for (const property of properties ?? []) {
    const table = property.name === undefined ? undefined : STATE_WORDS[property.name];
    const value = property.value?.value;
    const word = table === undefined || value === undefined ? undefined : table[String(value)];
    if (word !== undefined) words.push(word);
  }
  return words.join(", ");
}

// What Orca would say for one accessibility node: the name, or the value
// when there is no name, then the role, then the value, then the states.
// "Rename budget. button", "75.00. button", "Gift. entry. 75.00", and an
// unnamed one with nothing to read is just "button".
function speech(node: AxNode): string {
  const role = roleWord(node.role?.value === undefined ? "" : String(node.role.value));
  const name = node.name?.value === undefined ? "" : String(node.name.value);
  const value = node.value?.value === undefined ? "" : String(node.value.value);
  const head = name !== "" ? name : value;
  const parts: string[] = [];
  if (head !== "") parts.push(head);
  if (role !== "") parts.push(role);
  if (name !== "" && value !== "") parts.push(value);
  const state = stateText(node.properties);
  if (state !== "") parts.push(state);
  return parts.join(". ");
}

// The node's own backend id, through the object the browser returned for
// document.activeElement.
async function activeBackendId(cdp: RawCdp): Promise<number | undefined> {
  const evaluated = (await cdp.send("Runtime.evaluate", {
    expression: "document.activeElement",
  })) as RemoteAnswer;
  const objectId = evaluated.result.objectId;
  if (objectId === undefined || evaluated.result.subtype === "null") return undefined;
  const requested = (await cdp.send("DOM.requestNode", { objectId })) as RequestAnswer;
  const described = (await cdp.send("DOM.describeNode", { nodeId: requested.nodeId })) as DescribeAnswer;
  return described.node.backendNodeId;
}

// True when something other than the page itself has focus. Focus on the
// body is focus on nothing.
const HAS_FOCUS = "document.activeElement !== document.body && document.activeElement !== null";

// What the focused element is right now, or undefined when nothing is
// focused or the tree says nothing about it.
async function snapshot(page: Page, cdp: RawCdp): Promise<Snapshot | undefined> {
  if ((await page.evaluate(HAS_FOCUS)) !== true) return undefined;
  const backendId = await activeBackendId(cdp);
  if (backendId === undefined) return undefined;
  const tree = (await cdp.send("Accessibility.getPartialAXTree", {
    backendNodeId: backendId,
    fetchRelatives: false,
  })) as PartialTree;
  const node = tree.nodes.find((candidate) => candidate.backendDOMNodeId === backendId);
  if (node === undefined) return undefined;
  return { backendId, said: speech(node) };
}

function sameSnapshot(one: Snapshot | undefined, other: Snapshot | undefined): boolean {
  if (one === undefined || other === undefined) return one === other;
  return one.backendId === other.backendId && one.said === other.said;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Apps often move focus a moment after a key, so the reading is repeated
// after 50 ms, up to five times, until two reads agree; the agreed reading,
// or the last one, is the answer.
async function settle(page: Page, cdp: RawCdp): Promise<Snapshot | undefined> {
  let previous = await snapshot(page, cdp);
  for (let reads = 0; reads < 5; reads += 1) {
    await sleep(50);
    const current = await snapshot(page, cdp);
    if (sameSnapshot(previous, current)) return current;
    previous = current;
  }
  return previous;
}

// Unchanged focus on an unchanged element is silence: a page may change all
// it likes elsewhere, a listener hears nothing until focus moves or what is
// focused changes.
function isSilence(before: Snapshot | undefined, after: Snapshot | undefined): boolean {
  if (before === undefined || after === undefined) return before === after;
  return before.backendId === after.backendId && before.said === after.said;
}

export async function openTree(options: OpenOptions): Promise<Listener> {
  const bench: BenchBrowser = await openBrowser(
    options.profile === undefined ? {} : { profile: options.profile },
  );
  try {
    await openPage(bench.page, options.url, { text: options.ready });
    // The prepare steps are done with the mouse before anyone listens.
    await runMouse(bench.page, options.prepare);
    // A card whose work is already done proves nothing.
    if (await alreadyDone(bench.page, options.card)) {
      throw new Error("already finished before anyone started");
    }
  } catch (error) {
    await bench.close();
    throw error;
  }
  const page = bench.page;
  const cdp = (await page.context().newCDPSession(page)) as unknown as RawCdp;
  // Enables the DOM domain, so nodes asked for by object id can be described.
  await cdp.send("DOM.getDocument", {});
  // The element the first Tab reached, kept as its backend id; the page is
  // never touched, and there is no answer before that first Tab.
  let firstStopId: number | undefined;
  // The finished check may reload the page, so it is the last thing a
  // listener does: no key may be pressed after it.
  let ended = false;
  function afterFinished(): void {
    if (ended) throw new Error("no key may be pressed after finished() ran");
  }
  return {
    driver: "tree",
    press: async (key: string): Promise<Heard> => {
      afterFinished();
      checkKey(key);
      const before = await snapshot(page, cdp);
      const started = Date.now();
      await page.keyboard.press(key);
      const after = await settle(page, cdp);
      // The focus may have left the page, past its last stop; the first stop
      // is only remembered inside the page.
      const outside = (key === "Tab" || key === "Shift+Tab") && (await focusIsOutside(page));
      if (key === "Tab" && firstStopId === undefined && !outside && after !== undefined) {
        firstStopId = after.backendId;
      }
      const said = isSilence(before, after) ? "" : (after?.said ?? "");
      return appendHeard(options.record, {
        key,
        said,
        ms: Date.now() - started,
        driver: "tree",
        ...(outside ? { outside: true } : {}),
      });
    },
    type: async (text: string): Promise<Heard> => {
      afterFinished();
      const before = await snapshot(page, cdp);
      const started = Date.now();
      await page.keyboard.type(text);
      const after = await settle(page, cdp);
      const said = isSilence(before, after) ? "" : (after?.said ?? "");
      return appendHeard(options.record, { key: text, said, ms: Date.now() - started, driver: "tree" });
    },
    atStart: async (): Promise<boolean> => {
      if (firstStopId === undefined) return false;
      const focused = await snapshot(page, cdp);
      return focused?.backendId === firstStopId;
    },
    finished: async (): Promise<{ ok: boolean; found: string }> => {
      ended = true;
      firstStopId = undefined; // backend ids do not survive the reload
      const answer = await finished(page, options.card, options.url);
      return { ok: answer.ok, found: answer.found };
    },
    close: () => bench.close(),
  };
}
