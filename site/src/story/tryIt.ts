// The small budget table. "As it is today" has the same fault as the real app: the amount only listens to a mouse.
import { sound } from "./sound.ts";

export function tryIt(): void {
  const box = document.querySelector<HTMLElement>("[data-try]");
  const said = box?.querySelector<HTMLElement>("[data-said]");
  const swap = box?.querySelector<HTMLElement>("[data-swap]");
  const why = box?.querySelector<HTMLButtonElement>("[data-why]");
  if (!box || !said || !swap || !why) return;
  let presses = 0;
  let version = "untouched";

  const say = (words: string): void => {
    said.textContent = words;
  };

  function edit(cell: HTMLElement): void {
    const name = cell.parentElement?.dataset.row ?? "";
    const old = cell.dataset.amount ?? "";
    const input = document.createElement("input");
    input.value = old;
    input.inputMode = "decimal";
    input.setAttribute("aria-label", `Budgeted amount for ${name}`);
    let over = false;
    const close = (keep: boolean, back: boolean): void => {
      if (over) return;
      over = true;
      const value = Number(input.value.replaceAll(",", ""));
      if (keep && input.value.trim() !== "" && Number.isFinite(value)) {
        cell.dataset.amount = value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }
      draw(cell);
      if (back) cell.querySelector("button")?.focus();
      if (name === "Gift" && cell.dataset.amount === "100.00") {
        say(
          version === "repaired"
            ? `Done${presses > 0 ? ` after ${presses} presses of Tab` : ""}. Gift, 100.00. The real one is still there after a reload.`
            : "Done, with a mouse. Now try it again with only your keyboard.",
        );
      }
    };
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== "Escape") return;
      // Or the same Enter would press the button that gets the focus back.
      event.preventDefault();
      close(event.key === "Enter", true);
    });
    input.addEventListener("blur", () => close(true, false));
    cell.replaceChildren(input);
    input.focus();
    input.select();
  }

  function draw(cell: HTMLElement): void {
    const name = cell.parentElement?.dataset.row ?? "";
    const amount = cell.dataset.amount ?? "";
    const part = document.createElement(version === "repaired" ? "button" : "span");
    part.textContent = amount;
    if (part instanceof HTMLButtonElement) {
      part.type = "button";
      part.setAttribute("aria-label", `Edit budgeted amount for ${name} ${amount}`);
    } else {
      part.className = "mouse-only";
    }
    part.addEventListener("click", () => edit(cell));
    cell.replaceChildren(part);
  }

  const drawAll = (): void => {
    for (const cell of box.querySelectorAll<HTMLElement>("[data-amount]")) draw(cell);
  };

  for (const button of swap.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      version = button.dataset.version ?? "untouched";
      presses = 0;
      box.dataset.try = version;
      for (const other of swap.querySelectorAll("button")) other.setAttribute("aria-pressed", String(other === button));
      drawAll();
      say(version === "repaired" ? "Repaired. Press Tab until you hear Gift, then Enter, 100, Enter." : "As it is today. Press Tab and listen for Gift.");
    });
  }

  box.addEventListener("keyup", (event) => {
    if (event.key !== "Tab") return;
    presses += 1;
    sound.key();
    const at = document.activeElement;
    const words = at?.getAttribute("aria-label") ?? at?.textContent?.trim() ?? "";
    say(`Tab ${presses}: “${words}, button.”`);
    sound.say(`${words}, button`);
  });
  box.addEventListener("focusout", (event) => {
    const next = event.relatedTarget;
    if (presses > 0 && version === "untouched" && (!(next instanceof Node) || !box.contains(next))) {
      say("You are past the table. No press of Tab stopped on an amount.");
    }
  });
  why.addEventListener("click", () => {
    say(
      version === "untouched"
        ? "The amount is a plain box that listens for a click. A keyboard stops only at buttons, links and fields, so it walks right past. The screen reader has nothing to say about it."
        : "The amount is a real button now, with a name. Tab stops on it, Enter opens it, and the screen reader says what it is for.",
    );
  });
  swap.hidden = false;
  why.hidden = false;
  drawAll();
}
