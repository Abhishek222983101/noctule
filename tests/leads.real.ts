// Part 5.6a: the clean-up lane's SonarQube lead against the real server, run
// by hand, not part of npm test:
//   node tests/leads.real.ts <organization> <project>
// Prints the first ten open issues, bugs and vulnerabilities first, the way
// openIssues reads them. No token is sent.
import { openIssues } from "../src/leads/sonar.ts";

const [organization, project] = process.argv.slice(2);
if (organization === undefined || project === undefined) {
  process.stdout.write("usage: node tests/leads.real.ts <organization> <project>\n");
  process.exit(2);
}

const issues = await openIssues({ project, organization, folders: [] });
const shown = issues.slice(0, 10);
const lines =
  shown.length === 0
    ? ["the project has no open issues"]
    : [
        `${issues.length} open issues, the first ten:`,
        ...shown.map(
          (issue) =>
            `${issue.key} ${issue.rule} ${issue.severity} ${issue.type} ${issue.file}:${issue.line ?? "-"}\n    ${issue.message}`,
        ),
      ];
process.stdout.write(`${lines.join("\n")}\n`);
