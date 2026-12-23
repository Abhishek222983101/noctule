// noctule doctor: run the checks, print each finding on a short line with a
// mark (✓ ready, ! warning, ✗ missing; plain words when the output is not a
// terminal), the fix indented below, and end with "ready" or "not ready: N
// things to fix" — counted from the true causes only. Exit 0 when ready, 1
// when something must be fixed. Nothing here prints on its own: the lines go
// through the out the command line hands over.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  type DoctorModel,
  type DoctorOptions,
  type DoctorSettings,
  doctor,
  type Finding,
} from "../doctor.ts";
import { REPO_ROOT, resolveApp } from "./apps.ts";
import { unknownOption } from "./args.ts";

export { REPO_ROOT, resolveApp } from "./apps.ts";

type Out = (line: string) => void;

export type DoctorDeps = {
  check?: (options: DoctorOptions) => Promise<Finding[]>;
  // Marks for a terminal; plain words otherwise. Set for the tests.
  marks?: boolean;
};

// The settings file at the root: the model keys and the models themselves,
// the SonarQube project and the base branch. Missing or broken is not a
// failure here; the doctor turns it into its own finding and the checks that
// hang on it say "not checked".
export function readSettings(root: string = REPO_ROOT): { settings: DoctorSettings } | { because: string } {
  let text: string;
  try {
    text = readFileSync(join(root, "noctule.config.json"), "utf8");
  } catch {
    return { because: "noctule.config.json is missing" };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { because: "noctule.config.json is not valid JSON" };
  }
  const problems: string[] = [];
  const config = value as {
    base?: unknown;
    sonar?: unknown;
    models?: unknown;
  };
  const keyEnvs: string[] = [];
  const combos: DoctorModel[] = [];
  if (typeof config.base !== "string" || config.base === "") problems.push("no base branch is named");
  if (typeof config.models !== "object" || config.models === null) {
    problems.push("no models are named");
  } else {
    const named = config.models as Record<string, unknown>;
    for (const who of ["hands", "handsStrong", "ear"]) {
      const model = named[who] as { model?: unknown; baseUrl?: unknown; keyEnv?: unknown } | undefined;
      let ok = true;
      for (const field of ["model", "baseUrl", "keyEnv"] as const) {
        if (typeof model?.[field] !== "string" || model[field] === "") {
          problems.push(`models.${who}.${field} is missing`);
          ok = false;
        }
      }
      const baseUrl = model?.baseUrl;
      if (typeof baseUrl === "string" && baseUrl !== "") {
        try {
          const scheme = new URL(baseUrl).protocol;
          if (scheme !== "http:" && scheme !== "https:") problems.push(`models.${who}.baseUrl is not a URL`);
        } catch {
          problems.push(`models.${who}.baseUrl is not a URL`);
        }
      }
      if (
        ok &&
        typeof model?.model === "string" &&
        typeof baseUrl === "string" &&
        typeof model.keyEnv === "string"
      ) {
        combos.push({ name: who, model: model.model, baseUrl, keyEnv: model.keyEnv });
      }
      if (typeof model?.keyEnv === "string" && model.keyEnv !== "") keyEnvs.push(model.keyEnv);
    }
  }
  // The doctor asks one request per distinct model, address and key.
  const seen = new Set<string>();
  const models = combos.filter((combo) => {
    const key = [combo.model, combo.baseUrl, combo.keyEnv].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  let sonar: DoctorSettings["sonar"];
  if (typeof config.sonar !== "object" || config.sonar === null) {
    problems.push("no sonar project is named");
  } else {
    const named = config.sonar as { project?: unknown; organization?: unknown };
    if (typeof named.project !== "string" || named.project === "") {
      problems.push("sonar.project is missing");
    } else if (typeof named.organization !== "string" || named.organization === "") {
      problems.push("sonar.organization is missing");
    } else {
      sonar = { project: named.project, organization: named.organization };
    }
  }
  if (problems.length > 0) {
    return { because: `noctule.config.json is not usable: ${problems.join("; ")}` };
  }
  return {
    settings: {
      keyEnvs: [...new Set(keyEnvs)],
      models,
      ...(sonar === undefined ? {} : { sonar }),
      ...(typeof config.base === "string" ? { base: config.base } : {}),
    },
  };
}

const MARKS: Record<Finding["state"], string> = { ready: "✓", warning: "!", missing: "✗" };
const WORDS: Record<Finding["state"], string> = { ready: "ok", warning: "note", missing: "missing" };

export function findingLines(findings: Finding[], marks: boolean): string[] {
  const width = Math.max(...findings.map((finding) => finding.what.length), 1);
  const lines: string[] = [];
  for (const finding of findings) {
    const mark = marks ? MARKS[finding.state] : WORDS[finding.state];
    lines.push(`${mark} ${finding.what.padEnd(width)}  ${finding.found}`);
    if (finding.fix !== "") lines.push(`    ${finding.fix}`);
  }
  return lines;
}

export async function run(argv: string[], out: Out, deps: DoctorDeps = {}): Promise<number> {
  const known = ["--app"];
  let given: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] as string;
    if (argument === "--app") {
      const value = argv[index + 1];
      if (value === undefined) {
        out("noctule doctor: --app needs a name or a folder: noctule doctor --app <app>.");
        return 2;
      }
      given = value;
      index += 1;
      continue;
    }
    if (argument.startsWith("--")) {
      out(unknownOption(argument, known, "doctor"));
      return 2;
    }
    out(`noctule doctor: unexpected argument "${argument}"; use --app <app>.`);
    return 2;
  }
  const options: DoctorOptions = {};
  const settings = readSettings();
  if ("because" in settings) options.settingsBecause = settings.because;
  else options.settings = settings.settings;
  if (given !== undefined) {
    const found = resolveApp(given);
    if ("folder" in found) options.app = found.folder;
    else options.appProblem = found.problem;
  }
  const findings = await (deps.check ?? doctor)(options);
  const marks = deps.marks ?? process.stdout.isTTY === true;
  for (const line of findingLines(findings, marks)) out(line);
  const toFix = findings.filter((finding) => finding.state === "missing");
  if (toFix.length === 0) {
    out("ready");
    return 0;
  }
  out(`not ready: ${toFix.length} ${toFix.length === 1 ? "thing" : "things"} to fix`);
  return 1;
}
