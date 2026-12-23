// noctule demo: one whole night on the small till, with no key, no model and
// no network. --kill cuts it twice on the way and shows that it goes on.
// Exit 0 only for the one good end: three jobs opened up, one fine already,
// nothing done twice, and a log whose chain is whole.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { cutNight, type DemoResult, demoNight, demoResult, duringAct, wentWell } from "../night/demoNight.ts";
import { buildReport, REPORT_FILES } from "../report/build.ts";
import { REPO_ROOT } from "./doctor.ts";
import { readOptions } from "./options.ts";

type Out = (line: string) => void;

const SLOW_MAX = 60_000;

const START = [
  "The demo night: four jobs on a small till, three of them impossible without a mouse.",
  "Real here: the browser, the keyboard walks, the checks, the verdicts, git, the log.",
];
const standIns = (orca: boolean): string =>
  orca
    ? "The fixed pages are heard with Orca, the real screen reader. Stand-ins: the fixes were recorded from an earlier run, SonarQube is not asked."
    : "Stand-ins: the fixes were recorded from an earlier run, the listener is simulated, SonarQube is not asked.";

function ending(result: DemoResult, folder: string): string[] {
  const { openedUp, fineAlready, other, twice } = result;
  return [
    "",
    ...result.jobs,
    "",
    `${openedUp} opened up, ${fineAlready} fine already, ${other} left for a person.`,
    `${twice.length} things happened twice.`,
    ...twice.map((one) => `  twice: ${one}`),
    result.chain === "whole" ? "The log is whole." : "The log's chain is broken.",
    ...(result.ended ? [] : ["The night did not reach its end."]),
    `Everything it did: ${folder}`,
  ];
}

export async function run(argv: string[], out: Out): Promise<number> {
  const asked = readOptions(argv, {
    command: "demo",
    values: ["--slow", "--folder"],
    switches: ["--kill", "--orca"],
  });
  if ("problem" in asked) {
    out(asked.problem);
    return 2;
  }
  const slowText = asked.values.get("--slow");
  const slow = slowText === undefined ? undefined : Number(slowText);
  if (slow !== undefined && !(Number.isInteger(slow) && slow >= 0 && slow <= SLOW_MAX)) {
    out(`noctule demo: --slow needs milliseconds from 0 to ${SLOW_MAX}, like --slow 500.`);
    return 2;
  }
  const folder = resolve(asked.values.get("--folder") ?? mkdtempSync(join(tmpdir(), "noctule-demo-")));
  const orca = asked.switches.has("--orca");
  const night = { folder, orca, ...(slow === undefined ? {} : { slow }) };
  try {
    if (asked.switches.has("--kill")) {
      for (const line of [...START, standIns(orca)]) out(line);
      out("It will be killed twice: once inside a fix, once inside a merge.");
      const cuts = [
        { name: "inside a fix", when: duringAct("patch applied") },
        { name: "inside a merge", when: duringAct("merge") },
      ];
      const runs = await cutNight({ ...night, cli: join(REPO_ROOT, "src", "cli.ts"), cuts }, out);
      const killed = runs.filter((one) => one.cut).length;
      out(`Killed ${killed} times.`);
      if (killed !== cuts.length) return 1;
    } else {
      for (const line of [...START, standIns(orca)]) out(line);
      await demoNight(night, out);
      buildReport({ night: folder });
      for (const line of ending(demoResult(folder), folder)) out(line);
      out(`The morning report: ${join(folder, REPORT_FILES.markdown)}`);
    }
    return wentWell(demoResult(folder)) ? 0 : 1;
  } catch (error) {
    out(`noctule demo: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
