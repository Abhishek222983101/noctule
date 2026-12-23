// Everything on this page can be read without JavaScript. This file adds what you can do.
import "../tokens.css";
import "./story.css";
import { fuse } from "./fuse.ts";
import { player } from "./player.ts";
import { sound } from "./sound.ts";
import { tryIt } from "./tryIt.ts";

const root = document.documentElement;
const one = <T extends HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);

// The clock in the bar shows the hour of the part you are reading.
const clock = one<HTMLTimeElement>("[data-clock]");
const hours = [...document.querySelectorAll<HTMLElement>("[data-hour]")];
const rail = [...document.querySelectorAll<HTMLElement>("[data-rail]")];
const minutes = (hour: string): number => {
  const [h = 0, m = 0] = hour.split(":").map(Number);
  return (h < 12 ? h + 24 : h) * 60 + m;
};
export function nightTime(): number {
  const middle = innerHeight * 0.55;
  let before = hours[0];
  let after: HTMLElement | undefined;
  for (const part of hours) {
    if (part.getBoundingClientRect().top <= middle) before = part;
    else {
      after = part;
      break;
    }
  }
  const from = minutes(before?.dataset.hour ?? "23:00");
  if (before === undefined || after === undefined) return from;
  const top = before.getBoundingClientRect().top;
  const share = Math.min(1, Math.max(0, (middle - top) / (after.getBoundingClientRect().top - top)));
  return from + share * (minutes(after.dataset.hour ?? "07:00") - from);
}
let asked = false;
const onScroll = (): void => {
  if (asked) return;
  asked = true;
  requestAnimationFrame(() => {
    asked = false;
    const now = Math.floor(nightTime() / 5) * 5;
    const text = `${String(Math.floor(now / 60) % 24).padStart(2, "0")}:${String(now % 60).padStart(2, "0")}`;
    root.style.setProperty("--night-share", String(Math.min(1, (nightTime() - minutes("23:00")) / 480)));
    let here: HTMLElement | undefined;
    for (const place of rail) if (minutes(place.dataset.rail ?? "") <= now) here = place;
    for (const place of rail) {
      if (place === here) place.setAttribute("aria-current", "true");
      else place.removeAttribute("aria-current");
    }
    root.toggleAttribute("data-morning", now >= minutes("07:00"));
    if (clock !== null && clock.textContent !== text) clock.textContent = text;
  });
};
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// The lamp. On: what a mouse sees. Off: what is left. Scrolling away turns it off too.
const lamp = one<HTMLButtonElement>("[data-lamp]");
export function setLamp(on: boolean): void {
  root.toggleAttribute("data-lamp-on", on);
  if (lamp !== null) {
    lamp.setAttribute("aria-pressed", String(on));
    lamp.textContent = on ? "Turn the lamp off" : "Turn the lamp on";
  }
  dispatchEvent(new CustomEvent("noctule:lamp", { detail: on }));
}
if (lamp !== null) {
  lamp.hidden = false;
  setLamp(scrollY < innerHeight * 0.4);
  lamp.addEventListener("click", () => {
    sound.click();
    setLamp(!root.hasAttribute("data-lamp-on"));
  });
  let left = false;
  addEventListener(
    "scroll",
    () => {
      if (!left && scrollY > innerHeight * 0.4) {
        left = true;
        setLamp(false);
      }
    },
    { passive: true },
  );
}

// The 3D picture comes after the words, and only where it can run. Without it the flat building stays.
const stage = one("[data-stage]");
const wish = new URLSearchParams(location.search);
if (stage !== null && !wish.has("still")) {
  const start = async (): Promise<void> => {
    const { startStage } = await import("../night/stage.ts");
    startStage(stage, (stage.dataset.floors ?? "").split("|"), nightTime, wish.has("3d"));
  };
  if (document.readyState === "complete") void start();
  else addEventListener("load", () => void start());
}

sound.start();
tryIt();
player();
fuse();

const copy = one<HTMLButtonElement>("[data-copy]");
if (copy !== null && navigator.clipboard !== undefined) {
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(one("[data-copy-text]")?.textContent ?? "");
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Couldn’t copy. Select the lines instead.";
    }
    setTimeout(() => {
      copy.textContent = "Copy the commands";
    }, 2500);
  });
}
