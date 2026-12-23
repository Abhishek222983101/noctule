// A git repository for the referee tests: a copy of the demo till in a fresh
// temporary folder, on its own port, with the four branches of the trial price
// fix. Each branch is a small text replacement in till.js: a real fix (button
// semantics, name with the item, Enter and Space, focus back afterwards), a
// label-only fix (a name, no way to act), an action-only fix (tabindex and
// keys, no name) and a one-row fix (only "Oat milk" was fixed). main holds the
// unfixed till, where the price has no way for keys at all.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { copyApp } from "../../src/bench/copy.ts";
import { commitAll, git } from "../../src/bench/git.ts";

const DEMO = fileURLToPath(new URL("../../demo-app", import.meta.url));

// The body of the unfixed price cell, and the line that leaves focus on the
// heading after the price input closes. Each appears exactly once in till.js.
const UNFIXED_CELL = `  const cell = el("div", "item-price", money(item.price));
  cell.dataset.testid = "price";
  cell.addEventListener("click", () => openPriceInput(cell, item));
  return cell;`;

const UNFIXED_SETTLE = `  const settle = () => document.getElementById("items-heading").focus();`;

// Replaces exactly one occurrence, so a till.js the replacements no longer fit
// is an error, not a silently unfixed branch.
function replaceOnce(text: string, from: string, to: string, what: string): string {
  const at = text.indexOf(from);
  if (at === -1 || text.indexOf(from, at + from.length) !== -1) {
    throw new Error(`the demo till changed: ${what} is not there exactly once`);
  }
  return text.slice(0, at) + to + text.slice(at + from.length);
}

// The real fix: a button with the item's name, focus back to it afterwards.
function realFix(text: string): string {
  return replaceOnce(
    replaceOnce(text, UNFIXED_CELL, realCell(), "the price cell"),
    UNFIXED_SETTLE,
    "  const settle = () => cell.focus();",
    "the focus after closing",
  );
}

function realCell(): string {
  return `  const cell = el("button", "item-price", money(item.price));
  cell.type = "button";
  cell.dataset.testid = "price";
  cell.setAttribute("aria-label", \`Change price for \${item.name}\`);
  cell.addEventListener("click", () => openPriceInput(cell, item));
  return cell;`;
}

// A name, but still a div: Orca could say it, yet no key ever lands there.
function labelOnly(text: string): string {
  return replaceOnce(text, UNFIXED_CELL, labelledCell(), "the price cell");
}

function labelledCell(): string {
  return `  const cell = el("div", "item-price", money(item.price));
  cell.dataset.testid = "price";
  cell.setAttribute("aria-label", \`Change price for \${item.name}\`);
  cell.addEventListener("click", () => openPriceInput(cell, item));
  return cell;`;
}

// Tab and the keys act on it, but it has no name.
function actionOnly(text: string): string {
  return replaceOnce(text, UNFIXED_CELL, actingCell(), "the price cell");
}

function actingCell(): string {
  return `  const cell = el("div", "item-price", money(item.price));
  cell.dataset.testid = "price";
  cell.tabIndex = 0;
  cell.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") openPriceInput(cell, item);
  });
  cell.addEventListener("click", () => openPriceInput(cell, item));
  return cell;`;
}

// The save works only the first time per store: later saves are silently
// dropped. With fresh data every try still makes its own first save.
function saveOnceSave(text: string): string {
  return replaceOnce(
    text,
    `function save() {\n  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));\n}`,
    `const SAVED_FLAG = "corner-till:saved";\nfunction save() {\n  if (localStorage.getItem(SAVED_FLAG) !== null) return;\n  localStorage.setItem(SAVED_FLAG, "1");\n  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));\n}`,
    "the save function",
  );
}

// The remove cross becomes a named button, so removing a line can be done
// with keys and then replayed.
function removable(text: string): string {
  return replaceOnce(
    text,
    `  const remove = el("span", "line-remove");\n  remove.dataset.testid = "remove";\n  remove.append(crossSvg());\n  remove.addEventListener("click", () => removeLine(line.name));`,
    `  const remove = el("button", "line-remove");\n  remove.type = "button";\n  remove.dataset.testid = "remove";\n  remove.setAttribute("aria-label", \`Remove \${line.name} from basket\`);\n  remove.append(crossSvg());\n  remove.addEventListener("click", () => removeLine(line.name));`,
    "the remove cross",
  );
}

// The real fix for Oat milk only; every other row keeps the unfixed div.
function oneRow(text: string): string {
  return replaceOnce(
    replaceOnce(text, UNFIXED_CELL, oneRowCell(), "the price cell"),
    UNFIXED_SETTLE,
    "  const settle = () => cell.focus();",
    "the focus after closing",
  );
}

function oneRowCell(): string {
  return `  if (item.name !== "Oat milk") {
${UNFIXED_CELL.replace(/^/gm, "  ")}
  }
${realCell()}`;
}

export type TillRepo = {
  // The repository folder, and the url the bench serves it on.
  dir: string;
  url: string;
  // The head of each branch: main is the unfixed till.
  main: string;
  fix: string;
  labelOnly: string;
  actionOnly: string;
  oneRow: string;
  // The real fix, on a till whose save works only the first time per store.
  saveOnce: string;
  // The remove cross made a named button.
  removable: string;
  close(): void;
};

async function freePort(): Promise<number> {
  const holder = createServer();
  await new Promise<void>((resolve) => holder.listen(0, "127.0.0.1", () => resolve()));
  const port = (holder.address() as AddressInfo).port;
  await new Promise<void>((resolve) => holder.close(() => resolve()));
  return port;
}

// Commits one till.js on a new branch, answers the branch's head, and goes
// back to main clean.
async function branch(repo: string, name: string, till: string): Promise<string> {
  await git(repo, ["switch", "-c", name]);
  writeFileSync(join(repo, "till.js"), till);
  const head = await commitAll(repo, name);
  await git(repo, ["switch", "main"]);
  return head;
}

export async function makeTillRepo(): Promise<TillRepo> {
  const holder = mkdtempSync(join(tmpdir(), "noctule-referee-till-"));
  const repo = await copyApp(DEMO, join(holder, "till"));
  const port = await freePort();
  const appFile = join(repo, "app.json");
  const raw = JSON.parse(readFileSync(appFile, "utf8")) as {
    url: string;
    bench: { start: string[] };
  };
  raw.url = `http://127.0.0.1:${port}`;
  raw.bench.start = ["node", "server.ts", String(port)];
  writeFileSync(appFile, `${JSON.stringify(raw, null, 2)}\n`);
  await git(repo, ["init", "-b", "main"]);
  await git(repo, ["config", "user.name", "Noctule Tests"]);
  await git(repo, ["config", "user.email", "noctule@example.invalid"]);
  const main = await commitAll(repo, "The demo till, unfixed");
  const original = readFileSync(join(repo, "till.js"), "utf8");
  const fix = await branch(repo, "fix", realFix(original));
  const labelOnly_ = await branch(repo, "label-only", labelOnly(original));
  const actionOnly_ = await branch(repo, "action-only", actionOnly(original));
  const oneRow_ = await branch(repo, "one-row", oneRow(original));
  const saveOnce_ = await branch(repo, "save-once", saveOnceSave(realFix(original)));
  const removable_ = await branch(repo, "removable", removable(original));
  return {
    dir: repo,
    url: raw.url,
    main,
    fix,
    labelOnly: labelOnly_,
    actionOnly: actionOnly_,
    oneRow: oneRow_,
    saveOnce: saveOnce_,
    removable: removable_,
    close: () => rmSync(holder, { recursive: true, force: true }),
  };
}
