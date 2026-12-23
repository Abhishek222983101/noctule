// Hold the switch and the power goes. Let go, and the crew carries on from the line where it was killed.
import { sound } from "./sound.ts";

const HOLD_MS = 900;

export function fuse(): void {
  const box = document.querySelector<HTMLElement>("[data-fuse]");
  const hold = box?.querySelector<HTMLButtonElement>("[data-hold]");
  const cut = box?.querySelector<HTMLButtonElement>("[data-cut]");
  const log = box?.querySelector<HTMLElement>("[data-log]");
  if (!box || !hold || !cut || !log) return;
  const root = document.documentElement;
  const word = hold.querySelector("span");
  const after = [...log.querySelectorAll<HTMLElement>(".after")];
  const cutLine = log.querySelector<HTMLElement>("[data-cutline]");
  const before = [...log.children].filter((line) => line !== cutLine && !line.classList.contains("after"));
  let held = 0;
  let frame = 0;
  let dark = false;
  let timer = 0;

  const show = (line: Element | null, on: boolean): void => {
    line?.toggleAttribute("data-shown", on);
  };
  const off = (): void => {
    dark = true;
    root.dataset.power = "off";
    sound.down();
    dispatchEvent(new CustomEvent("noctule:power", { detail: false }));
    clearTimeout(timer);
    log.dataset.at = "";
    for (const line of before) show(line, true);
    show(cutLine, true);
    for (const line of after) show(line, false);
    if (word !== null) word.textContent = "Let go to bring it back";
  };
  const back = (): void => {
    if (!dark) return;
    dark = false;
    delete root.dataset.power;
    sound.click();
    dispatchEvent(new CustomEvent("noctule:power", { detail: true }));
    if (word !== null) word.textContent = "Hold to cut the power";
    const next = (at: number): void => {
      const line = after[at];
      if (line === undefined) return;
      show(line, true);
      timer = window.setTimeout(() => next(at + 1), 380);
    };
    timer = window.setTimeout(() => next(0), 500);
  };

  const press = (): void => {
    if (held !== 0 || dark) return;
    held = performance.now();
    const grow = (now: number): void => {
      if (held === 0) return;
      const share = Math.min(1, (now - held) / HOLD_MS);
      hold.style.setProperty("--held", String(share));
      if (share === 1) off();
      else frame = requestAnimationFrame(grow);
    };
    frame = requestAnimationFrame(grow);
  };
  const release = (): void => {
    held = 0;
    cancelAnimationFrame(frame);
    hold.style.setProperty("--held", "0");
    back();
  };
  hold.addEventListener("pointerdown", press);
  for (const name of ["pointerup", "pointercancel", "pointerleave", "blur"]) hold.addEventListener(name, release);
  hold.addEventListener("contextmenu", (event) => event.preventDefault());
  hold.addEventListener("keydown", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) press();
  });
  hold.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") release();
  });
  // One press, nothing to hold: the power is gone for two seconds.
  cut.addEventListener("click", () => {
    if (dark) return;
    off();
    setTimeout(back, 2000);
  });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape") release();
  });
  hold.hidden = false;
  cut.hidden = false;
}
