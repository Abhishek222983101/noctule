// The little the report needs from JavaScript. Without it, every word and picture is still there:
// the pictures then stand side by side.
import "../tokens.css";
import "./report.css";

for (const figure of document.querySelectorAll<HTMLElement>("[data-compare]")) {
  const frames = figure.querySelector(".frames");
  if (frames === null) continue;
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.value = "50";
  slider.setAttribute("aria-label", "How much of the old screen you see");
  const set = (): void => {
    figure.style.setProperty("--at", `${slider.value}%`);
    slider.setAttribute("aria-valuetext", `${slider.value} percent before, the rest after`);
  };
  slider.addEventListener("input", set);
  figure.dataset.on = "";
  frames.after(slider);
  set();
}

// A link to a job opens that job.
const openTarget = (): void => {
  const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target instanceof HTMLDetailsElement) {
    target.open = true;
    target.querySelector("summary")?.focus();
  }
};
addEventListener("hashchange", openTarget);
openTarget();
addEventListener("beforeprint", () => {
  for (const job of document.querySelectorAll("details")) job.open = true;
});
