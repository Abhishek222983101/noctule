// Everything on this page can be read without JavaScript. This file adds what moves and what you can do.
import "../tokens.css";
import "./story.css";
import "./parts.css";
import "./morning.css";
import { wake } from "../lib/island.tsx";
import { Bar } from "../parts/Bar.tsx";
import { CrewFan } from "../parts/CrewFan.tsx";
import { Listen } from "../parts/Listen.tsx";
import { Loop } from "../parts/Loop.tsx";
import { Plug } from "../parts/Plug.tsx";
import { PullCord } from "../parts/PullCord.tsx";
import { Stamp } from "../parts/Stamp.tsx";
import { TabPath } from "../parts/TabPath.tsx";
import { TryIt } from "../parts/TryIt.tsx";
import { WordReveal } from "../parts/WordReveal.tsx";
import { Foot } from "./Foot.tsx";
import { startFilms } from "./films.ts";
import { sound } from "./sound.ts";

const root = document.documentElement;
const one = <T extends HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const still = matchMedia("(prefers-reduced-motion: reduce)");

const minutes = (hour: string): number => {
  const [h = 0, m = 0] = hour.split(":").map(Number);
  return (h < 12 ? h + 24 : h) * 60 + m;
};

// Where on the page which hour is. A pinned scene has two: when it stops, and when it lets go.
type Mark = { y: number; at: number };
let marks: Mark[] = [];
const opening = one("[data-opening]");
let openTop = 0;
let openHeight = 1;
/** All places are measured here, when the page changes its size. While you scroll nothing is measured. */
const measure = (): void => {
  if (opening !== null) {
    openTop = opening.getBoundingClientRect().top + scrollY;
    openHeight = opening.offsetHeight;
  }
  marks = [...document.querySelectorAll<HTMLElement>("[data-hour]")].flatMap((part) => {
    const box = part.getBoundingClientRect();
    const top = box.top + scrollY;
    const at = minutes(part.dataset.hour ?? "23:00");
    if (part.dataset.until === undefined) return [{ y: top - innerHeight * (at === minutes("23:00") ? 0 : 0.3), at }];
    return [
      { y: top, at },
      { y: top + box.height - innerHeight, at: minutes(part.dataset.until) },
    ];
  });
};
export function nightTime(): number {
  const y = scrollY;
  const next = marks.findIndex((mark) => mark.y > y);
  const b = marks[next];
  const a = marks[(next === -1 ? marks.length : next) - 1];
  if (a === undefined) return minutes("23:00");
  if (b === undefined) return a.at;
  return a.at + ((y - a.y) / Math.max(1, b.y - a.y)) * (b.at - a.at);
}

// The crew: one at a time. Who is in front says its line in the bubble over its head.
const strip = [...document.querySelectorAll<HTMLElement>("[data-member]")];
const bubble = one("[data-bubble]");
const words = bubble?.querySelector("span") ?? null;
const crewScene = one("#crew");
let front = -1;
const crew = (now: number): void => {
  const inside = now >= 25 * 60 && now < 26 * 60;
  const at = inside ? Math.min(6, Math.floor(((now - 25 * 60) / 60) * 7)) : -1;
  if (at === front) return;
  front = at;
  bubble?.toggleAttribute("data-on", inside);
  if (at === -1) return;
  strip.forEach((member, n) => {
    member.dataset.on = String(n === at);
  });
  const member = strip[at];
  if (words !== null && bubble !== null && member !== undefined) {
    words.textContent = member.dataset.says ?? "";
    bubble.dataset.who = member.dataset.member;
    if (!still.matches) bubble.animate([{ scale: 0.7, opacity: 0 }, { scale: 1.04, opacity: 1, offset: 0.7 }, { scale: 1, opacity: 1 }], { duration: 380, easing: "cubic-bezier(.22,1,.36,1)" });
    sound.crew(at);
    dispatchEvent(new CustomEvent("noctule:act", { detail: { who: member.dataset.member } }));
  }
};
// A member that gets the focus or a click comes to the front.
strip.forEach((member, n) => {
  const come = (): void => {
    if (crewScene === null) return;
    const top = crewScene.getBoundingClientRect().top + scrollY;
    scrollTo({ top: top + ((n + 0.5) / 7) * (crewScene.offsetHeight - innerHeight), behavior: still.matches ? "auto" : "smooth" });
  };
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = member.querySelector("h3")?.textContent ?? "";
  button.addEventListener("click", come);
  member.querySelector("h3")?.replaceChildren(button);
});

const seven = [...document.querySelectorAll<HTMLElement>("[data-seven] li")];
const checks = (now: number): void => {
  const share = (now - 26 * 60) / 30;
  seven.forEach((line, n) => {
    line.toggleAttribute("data-done", share > (n + 0.6) / 7.4);
  });
};

// Before the morning a small window stands between two words. It opens, and the desk behind it is the whole screen.
// After "Aperture scroll hero" by deliverwebsite (21st.dev/@deliverwebsite/components/aperture-scroll-hero).
const stage = one("[data-stage]");
const desk = one("[data-desk]");
const slot = one("[data-hole]");
const line = one(".opening-line");
const narrow = matchMedia("(max-width: 960px)");
let opened = -1;
const openUp = (): void => {
  if (opening === null || desk === null || slot === null || line === null) return;
  const top = openTop - scrollY;
  const plain = narrow.matches || still.matches;
  const way = openHeight - innerHeight;
  const share = plain ? 1 : Math.min(1, Math.max(0, (-top / Math.max(1, way) - 0.04) / 0.62));
  const ease = share < 0.5 ? 8 * share ** 4 : 1 - (-2 * share + 2) ** 4 / 2;
  if (narrow.matches || still.matches ? top < innerHeight / 2 : ease > 0.4) sound.hour("morning");
  else sound.hour("night");
  if (ease === opened) return;
  opened = ease;
  // Nothing has to play behind a closed picture.
  stage?.toggleAttribute("data-covered", ease === 1 && !plain);
  if (ease === 1) desk.style.clipPath = "none";
  else {
    const glass = desk.getBoundingClientRect();
    const hole = slot.getBoundingClientRect();
    const shut = 1 - ease;
    desk.style.clipPath = `inset(${((hole.top - glass.top) * shut).toFixed(1)}px ${((glass.right - hole.right) * shut).toFixed(1)}px ${((glass.bottom - hole.bottom) * shut).toFixed(1)}px ${((hole.left - glass.left) * shut).toFixed(1)}px round ${(4 * shut).toFixed(1)}px)`;
  }
  line.style.setProperty("--open", ease.toFixed(4));
};
// Whoever comes in by keyboard finds the window open: focus must never be out of sight.
desk?.addEventListener("focusin", () => {
  if (opening !== null && opened < 1) scrollTo({ top: opening.getBoundingClientRect().top + scrollY + opening.offsetHeight - innerHeight, behavior: "auto" });
});

const rail = [...document.querySelectorAll<HTMLElement>("[data-rail]")];
let railAt: HTMLElement | undefined;
let clock = "";
let asked = false;
const onScroll = (): void => {
  if (asked) return;
  asked = true;
  requestAnimationFrame(() => {
    asked = false;
    const now = nightTime();
    const five = Math.floor(now / 5) * 5;
    const text = `${String(Math.floor(five / 60) % 24).padStart(2, "0")}:${String(five % 60).padStart(2, "0")}`;
    if (text !== clock) {
      clock = text;
      dispatchEvent(new CustomEvent("noctule:clock", { detail: text }));
    }
    let here: HTMLElement | undefined;
    for (const place of rail) if (minutes(place.dataset.rail ?? "") <= now + 1) here = place;
    // Only what changes is written: a page that is not touched does not have to be worked out again.
    if (here !== railAt) {
      railAt?.removeAttribute("aria-current");
      here?.setAttribute("aria-current", "true");
      railAt = here;
    }
    root.toggleAttribute("data-morning", now >= minutes("06:55"));
    crew(now);
    checks(now);
    openUp();
  });
};
addEventListener("scroll", onScroll, { passive: true });
new ResizeObserver(() => {
  measure();
  onScroll();
}).observe(document.body);
measure();

wake({ fan: CrewFan, path: TabPath, bar: Bar, cord: PullCord, reveal: WordReveal, try: TryIt, listen: Listen, stamp: Stamp, plug: Plug, loop: Loop, foot: Foot } as unknown as Parameters<typeof wake>[0]);

// The lamp. On: what a mouse sees. Off: what is left. Scrolling away turns it off too.
const tally = one("[data-tally]");
let counting = 0;
const countTo = (goal: number, word: string): void => {
  const number = one("[data-tally-now]");
  const label = one("[data-tally-word]");
  if (number === null || label === null) return;
  cancelAnimationFrame(counting);
  label.textContent = word;
  const from = Number(number.textContent);
  const start = performance.now();
  const step = (now: number): void => {
    const share = still.matches ? 1 : Math.min(1, (now - start) / 900);
    number.textContent = String(Math.round(from + (goal - from) * (1 - (1 - share) ** 3)));
    if (share < 1) counting = requestAnimationFrame(step);
  };
  counting = requestAnimationFrame(step);
};
const setLamp = (on: boolean): void => {
  if (root.hasAttribute("data-lamp-on") === on) return;
  root.toggleAttribute("data-lamp-on", on);
  if (tally !== null) countTo(Number(on ? tally.dataset.all : tally.dataset.lit), on ? "controls answer a mouse" : "controls answer a keyboard");
  dispatchEvent(new CustomEvent("noctule:lamp", { detail: on }));
};
setLamp(scrollY < innerHeight * 0.35);
addEventListener("noctule:ask-lamp", (event) => {
  sound.click();
  setLamp((event as CustomEvent<boolean>).detail);
});
let left = false;
addEventListener(
  "scroll",
  () => {
    if (!left && scrollY > innerHeight * 0.35) {
      left = true;
      setLamp(false);
    }
  },
  { passive: true },
);

// A click on an hour glides there. The keyboard arrives at once: focus must never be out of sight.
document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  const goal = link === null ? null : document.querySelector(link.hash);
  if (goal === null || event.detail === 0 || still.matches) return;
  event.preventDefault();
  history.pushState(null, "", link?.hash);
  goal.scrollIntoView({ behavior: "smooth" });
});

// Behind the words runs a film of the street. With ?3d in the address the same street is drawn live: that needs a strong graphics card.
const wish = new URLSearchParams(location.search);
if (stage !== null && wish.has("3d")) {
  const start = async (): Promise<void> => {
    const { startStage } = await import("../night/stage.ts");
    startStage(stage, (stage.dataset.floors ?? "").split("|"), () => (window as { noctuleHour?: number }).noctuleHour ?? nightTime(), true);
  };
  if (document.readyState === "complete") void start();
  else addEventListener("load", () => void start());
} else if (stage !== null) startFilms(stage, nightTime);

sound.start();
onScroll();

// The small drawings of the mistakes stand still until somebody looks.
const wrong = one(".wrong");
if (wrong !== null) new IntersectionObserver(([entry]) => wrong.toggleAttribute("data-seen", entry?.isIntersecting === true)).observe(wrong);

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
