#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { verifyChain } from "./log/verify.ts";
import { version } from "./version.ts";

const HELP = 'Usage: noctule <command>. Commands: --version, verify <file>. Try "noctule --help".';

function verifyCommand(file: string | undefined, out: (line: string) => void): number {
  if (file === undefined) {
    out("noctule: verify needs a file: noctule verify <file>.");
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

export function main(argv: string[], out: (line: string) => void): number {
  const command = argv[0];
  if (command === "--version") {
    out(version);
    return 0;
  }
  if (command === "verify") {
    return verifyCommand(argv[1], out);
  }
  if (command === undefined || command === "--help") {
    out(HELP);
    return 0;
  }
  out(`noctule: unknown command "${command}"; try "noctule --help".`);
  return 2;
}

const entry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
if (entry) {
  process.exitCode = main(process.argv.slice(2), console.log);
}
