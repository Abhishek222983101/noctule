// Part 4.4: our proof with the real server, run by hand, not part of npm test:
//   node tests/gate.real.ts <organization> <project> <pull request> <full commit>
// The token comes from the environment (SONAR_TOKEN), if there is one. It
// prints state, status, conditions, and whether the gate is the built-in one.
import { createSonar, sameAsBuiltIn } from "../src/gate/sonar.ts";

const [organization, project, pullRequest, commit] = process.argv.slice(2);
if (
  organization === undefined ||
  project === undefined ||
  pullRequest === undefined ||
  commit === undefined
) {
  process.stdout.write(
    "usage: node tests/gate.real.ts <organization> <project> <pull request> <full commit>\n",
  );
  process.exit(2);
}

const token = process.env.SONAR_TOKEN;
const sonar = createSonar({ project, organization, ...(token === undefined ? {} : { token }) });

const gate = await sonar.gateFor({ pullRequest, commit });
const lines = [
  `state: ${gate.state}`,
  `status: ${gate.status ?? "-"}`,
  `reason: ${gate.reason ?? "-"}`,
  "conditions:",
  ...gate.conditions.map(
    (condition) =>
      `  ${condition.metric}: ${condition.status}, actual ${condition.actual ?? "-"}, limit ${condition.limit ?? "-"}`,
  ),
];
const conditions = await sonar.conditions().catch(() => null);
lines.push(
  `gate is the built-in Sonar way: ${conditions === null ? "unknown" : sameAsBuiltIn(conditions) ? "yes" : "no"}`,
);
process.stdout.write(`${lines.join("\n")}\n`);
