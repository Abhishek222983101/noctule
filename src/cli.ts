#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { version } from "./version.ts";

const HELP = 'Usage: noctule <command>. Try "noctule --help".';

export function main(argv: string[], out: (line: string) => void): number {
  const command = argv[0];
  if (command === "--version") {
    out(version);
    return 0;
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
