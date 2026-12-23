// noctule verify <file>: the log's chain, for now. The report's numbers and
// the pull requests against GitHub and SonarQube are wired later.
import { existsSync, readFileSync } from "node:fs";
import { verifyChain } from "../log/verify.ts";

type Out = (line: string) => void;

export async function run(argv: string[], out: Out): Promise<number> {
  const file = argv[0];
  if (file === undefined || file.startsWith("--")) {
    out("noctule verify needs a file: noctule verify <file>.");
    return 2;
  }
  if (!existsSync(file)) {
    out(`noctule: no file "${file}".`);
    return 2;
  }
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    out(`noctule: could not read "${file}": ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  const result = verifyChain(text);
  if (result.ok) {
    out(`${result.lines} lines. Nothing was changed.`);
    return 0;
  }
  if (result.lines === 0) {
    out("The file is empty; a night log starts with line 1.");
    return 1;
  }
  for (const problem of result.problems) {
    out(`line ${problem.line} ${problem.what}: ${problem.sentence}`);
  }
  return 1;
}
