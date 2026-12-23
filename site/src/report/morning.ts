// What the report needs from JavaScript: the parts a reader can work with wake up, each on its own. Without it every
// word is still there, the pictures stand side by side, and the map shows what a keyboard reaches.
import "../tokens.css";
import "./report.css";
import { wake } from "../lib/island.tsx";
import { AgentRoster } from "./parts/AgentRoster.tsx";
import { Handover } from "./parts/Handover.tsx";
import { DiffViewer } from "./parts/DiffViewer.tsx";
import { ImageCompare } from "./parts/ImageCompare.tsx";
import { JobsTable } from "./parts/JobsTable.tsx";
import { Skyline } from "./parts/Skyline.tsx";
import { TorchMap } from "./parts/TorchMap.tsx";

wake({ AgentRoster, DiffViewer, Handover, ImageCompare, JobsTable, Skyline, TorchMap });

// Named here too, so that the build puts the night's pictures next to the page.
export const pictures = import.meta.glob("../../../runs/*/jobs/*/{before,after}/eye.png", { query: "?url", import: "default" });

// A link to a job opens that job.
const openTarget = (): void => {
  const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!(target instanceof HTMLDetailsElement)) return;
  target.open = true;
  target.querySelector("summary")?.focus();
};
addEventListener("hashchange", openTarget);
openTarget();
// On paper everything is open, except the tests in a change: those are pages of code, and the pull request has them.
addEventListener("beforeprint", () => {
  for (const one of document.querySelectorAll<HTMLDetailsElement>("details:not(.diff-file)")) one.open = true;
});

const copy = document.querySelector<HTMLButtonElement>("[data-copy]");
if (copy !== null && navigator.clipboard !== undefined) {
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(document.querySelector("[data-copy-text]")?.textContent ?? "");
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Select the line instead";
    }
    setTimeout(() => {
      copy.textContent = "Copy";
    }, 2000);
  });
}
