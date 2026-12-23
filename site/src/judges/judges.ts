// The guide is finished HTML. This only adds the copy buttons, and marks the stop you are at.
import "../tokens.css";
import "./judges.css";

for (const box of document.querySelectorAll<HTMLElement>(".lines")) {
  const button = box.querySelector<HTMLButtonElement>("[data-copy-lines]");
  if (button === null || navigator.clipboard === undefined) continue;
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(box.querySelector("[data-lines]")?.textContent ?? "");
      button.textContent = "Copied";
    } catch {
      button.textContent = "Select the lines";
    }
    setTimeout(() => {
      button.textContent = "Copy";
    }, 2400);
  });
}
const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) entry.target.setAttribute("data-lit", "");
}, { rootMargin: "0px 0px -35% 0px" });
for (const stop of document.querySelectorAll("[data-tour]")) seen.observe(stop);
