// Asks SonarQube Cloud what it says about main, and keeps the answer as evidence. No key: the project is public.
import { writeFileSync } from "node:fs";

const KEY = "Abhishek222983101_noctule";
const ask = async (path) => {
  const answer = await fetch(`https://sonarcloud.io/api/${path}`);
  if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
  return answer.json();
};
const [gate, numbers, open, closed] = await Promise.all([
  ask(`qualitygates/project_status?projectKey=${KEY}&branch=main`),
  ask(`measures/component?component=${KEY}&metricKeys=ncloc,coverage,duplicated_lines_density`),
  ask(`issues/search?componentKeys=${KEY}&resolved=false&ps=1`),
  ask(`issues/search?componentKeys=${KEY}&resolved=true&ps=1`),
]);
const number = (metric) => Number(numbers.component.measures.find((one) => one.metric === metric).value);
const said = {
  asked: new Date().toISOString(),
  branch: "main",
  gate: gate.projectStatus.status,
  lines: number("ncloc"),
  coverage: number("coverage"),
  copied: number("duplicated_lines_density"),
  open: open.total,
  closed: closed.total,
};
writeFileSync(
  new URL("../docs/05-judges/evidence/gate-main.json", import.meta.url),
  `${JSON.stringify(said, null, 2)}\n`,
);
process.stdout.write(`${JSON.stringify(said)}\n`);
