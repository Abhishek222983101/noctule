// noctule verify <night folder or log>: is what we say still what the files
// say? A log gets its chain checked. A night folder also gets its verdicts and
// every number of its report recounted, and its merged pull requests looked up
// on GitHub and SonarQube, which need no key for a public repository.
// Exit 0 all good, 1 something is not, 2 asked wrongly. "Not checked" is a no.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { requestJson } from "../gate/http.ts";
import { createSonar } from "../gate/sonar.ts";
import { verifyChain } from "../log/verify.ts";
import { loadConfig } from "../night/config.ts";
import { type PullRequestReader, type VerifyInput, verifyNight } from "../report/verify.ts";
import { REPO_ROOT } from "./doctor.ts";

type Out = (line: string) => void;
export type VerifyDeps = { outside?: () => Pick<VerifyInput, "github" | "sonar"> };

function readPulls(repo: string): PullRequestReader {
  const token = process.env.GITHUB_TOKEN;
  return {
    state: async (number) => {
      const answer = await requestJson(`https://api.github.com/repos/${repo}/pulls/${number}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (answer.status === 404) return null;
      const pull = answer.body as { merged?: unknown; head?: { sha?: unknown } };
      if (answer.status !== 200 || typeof pull.head?.sha !== "string") {
        throw new Error(`GitHub answered ${answer.status}`);
      }
      return { merged: pull.merged === true, head: pull.head.sha };
    },
  };
}

// Where the night's pull requests live, from the settings of the repository.
function outsideOf(): Pick<VerifyInput, "github" | "sonar"> {
  const { repo, sonar } = loadConfig(join(REPO_ROOT, "noctule.config.json"));
  const token = process.env.SONAR_TOKEN;
  return { github: readPulls(repo), sonar: createSonar({ ...sonar, ...(token ? { token } : {}) }) };
}

async function verifyFolder(night: string, out: Out, deps: VerifyDeps): Promise<number> {
  const answers = await verifyNight({ night, ...(deps.outside ?? outsideOf)() });
  for (const answer of answers) out(`${answer.ok ? "yes" : "NO "} ${answer.what}: ${answer.sentence}`);
  const wrong = answers.filter((answer) => !answer.ok).length;
  out(
    wrong === 0
      ? `All ${answers.length} answers are good.`
      : `${wrong} of ${answers.length} answers are not good.`,
  );
  return wrong === 0 ? 0 : 1;
}

function verifyLog(file: string, out: Out): number {
  const result = verifyChain(readFileSync(file, "utf8"));
  if (result.ok) {
    out(`${result.lines} lines. Nothing was changed.`);
    return 0;
  }
  if (result.lines === 0) out("The file is empty; a night log starts with line 1.");
  else
    for (const problem of result.problems) out(`line ${problem.line} ${problem.what}: ${problem.sentence}`);
  return 1;
}

export async function run(argv: string[], out: Out, deps: VerifyDeps = {}): Promise<number> {
  const path = argv[0];
  if (path === undefined || path.startsWith("--")) {
    out("noctule verify needs a file: noctule verify <night folder or night.jsonl>.");
    return 2;
  }
  if (!existsSync(path)) {
    out(`noctule: no file "${path}".`);
    return 2;
  }
  if (statSync(path).isDirectory() && !existsSync(join(path, "night.jsonl"))) {
    out(`noctule: "${path}" is no night folder: it has no night.jsonl.`);
    return 2;
  }
  try {
    return statSync(path).isDirectory() ? await verifyFolder(path, out, deps) : verifyLog(path, out);
  } catch (error) {
    out(`noctule: could not read "${path}": ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
