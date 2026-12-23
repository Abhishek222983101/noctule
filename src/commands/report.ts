// noctule report <night folder>: builds the morning report from the folder and
// nothing else, and says where each file is.
// Exit 0 built, 1 the folder does not make a report, 2 asked wrongly.
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { OUTCOMES } from "../canon.ts";
import { buildReport, REPORT_FILES } from "../report/build.ts";
import { deadEndsForSonar } from "../report/sonar.ts";
import type { Report } from "../report/types.ts";
import { readOptions } from "./options.ts";

type Out = (line: string) => void;

function outcomesOf(report: Report): string {
  const said = OUTCOMES.map((row) => ({
    name: row.name.toLowerCase(),
    n: report.jobs.filter((job) => job.outcome.value === row.id).length,
  })).filter((one) => one.n > 0);
  return said.length === 0 ? "no jobs" : said.map((one) => `${one.n} ${one.name}`).join(", ");
}

export async function run(argv: string[], out: Out): Promise<number> {
  const asked = readOptions(argv, {
    command: "report",
    switches: ["--sonar"],
    words: { max: 1, name: "night folder" },
  });
  if ("problem" in asked) {
    out(asked.problem);
    return 2;
  }
  const night = asked.words[0];
  if (night === undefined) {
    out("noctule report needs a night folder: noctule report runs/2026-12-23-actual.");
    return 2;
  }
  if (!existsSync(night) || !statSync(night).isDirectory()) {
    out(`noctule report: no folder "${night}".`);
    return 2;
  }
  try {
    const report = buildReport({ night });
    if (asked.switches.has("--sonar")) {
      const { document, leftOut } = deadEndsForSonar({ night, report });
      out(join(night, REPORT_FILES.sonar));
      out(
        `${document.issues.length} open dead ends. Scan with -Dsonar.externalIssuesReportPaths=<that file>.`,
      );
      for (const one of leftOut) out(`left out: ${one}`);
      return 0;
    }
    for (const name of Object.values(REPORT_FILES)) out(join(night, name));
    out(`${report.night}: ${outcomesOf(report)}.`);
    return 0;
  } catch (error) {
    out(`noctule report: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
