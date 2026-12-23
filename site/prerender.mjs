// Puts the finished HTML into the built pages. A missing report stops the build: no page with empty numbers.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { morning } from "./dist-server/server.js";

const report = JSON.parse(readFileSync(new URL("./data/report.json", import.meta.url), "utf8"));
// A picture that is not in the published night is left out, never shown as a hole.
for (const job of report.jobs) {
  for (const side of ["before", "after"]) {
    job.pictures[side] = job.pictures[side].filter((path) =>
      existsSync(new URL(`./public/nights/${report.night}/${path}`, import.meta.url)),
    );
  }
}
const file = new URL("./dist/morning/index.html", import.meta.url);
const page = readFileSync(file, "utf8");
if (!page.includes("<!--page-->")) throw new Error("morning/index.html has no place for the report");
writeFileSync(file, page.replace("<!--page-->", () => morning(report)));
rmSync(new URL("./dist-server", import.meta.url), { recursive: true });
