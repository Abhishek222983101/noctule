// Plays a recording at the speed it was made, line by line. With the sound on, the browser's voice reads it.
import { sound } from "./sound.ts";

export function player(): void {
  let stop: (() => void) | null = null;
  for (const box of document.querySelectorAll<HTMLElement>("[data-recording]")) {
    const lines = [...box.querySelectorAll<HTMLElement>("li")];
    const title = box.querySelector("h3")?.textContent ?? "";
    const button = document.createElement("button");
    button.type = "button";
    let timer = 0;
    let playing = false;
    const show = (): void => {
      button.textContent = playing ? "Stop" : "Play it at real speed";
      button.setAttribute("aria-label", `${button.textContent}: ${title}`);
    };
    const end = (): void => {
      clearTimeout(timer);
      playing = false;
      stop = null;
      for (const line of lines) delete line.dataset.now;
      show();
    };
    const step = (at: number): void => {
      for (const line of lines) delete line.dataset.now;
      const line = lines[at];
      if (line === undefined) return end();
      line.dataset.now = "";
      sound.key();
      sound.say(line.querySelector("span")?.textContent ?? "");
      timer = window.setTimeout(() => step(at + 1), Number(line.dataset.ms));
    };
    button.addEventListener("click", () => {
      if (playing) return end();
      stop?.();
      playing = true;
      stop = end;
      show();
      step(0);
    });
    show();
    box.querySelector("ol")?.after(button);
  }
}
