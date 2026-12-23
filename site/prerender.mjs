// Puts the finished HTML into the built pages. A missing report stops the build: no page with empty numbers.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { judges, morning, proof, story } from "./dist-server/server.js";

const report = JSON.parse(readFileSync(new URL("./data/report.json", import.meta.url), "utf8"));
// A picture that is not in the published night is left out, never shown as a hole.
for (const job of report.jobs) {
  for (const side of ["before", "after"]) {
    job.pictures[side] = job.pictures[side].filter((path) =>
      existsSync(new URL(`./public/nights/${report.night}/${path}`, import.meta.url)),
    );
  }
}
const voice = `/voice/${report.night}`;
const reading = new URL(`./public${voice}.json`, import.meta.url);
if (existsSync(reading)) report.voice = { src: `${voice}.mp3`, ...JSON.parse(readFileSync(reading, "utf8")) };
const facts = JSON.parse(readFileSync(new URL("./data/story.json", import.meta.url), "utf8"));
const put = (path, html) => {
  const file = new URL(`./dist/${path}`, import.meta.url);
  const page = readFileSync(file, "utf8");
  if (!page.includes("<!--page-->")) throw new Error(`${path} has no place for the page`);
  writeFileSync(file, page.replace("<!--page-->", () => html));
};
put("morning/index.html", morning(report));
put("index.html", story(facts, report));
put("judges/index.html", judges(facts, report));
put("proof/index.html", proof());
rmSync(new URL("./dist-server", import.meta.url), { recursive: true });
