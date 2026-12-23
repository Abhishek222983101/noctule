#!/usr/bin/env node
// The command line. Every command of SYSTEM-ARCHITECTURE section 18 answers
// --help with what it does, its options and an example; the table carries the
// commands, and each run is loaded with a dynamic import only when it is
// needed, so --help stays fast. The output is plain text for a person: short
// lines, no jargon, no colours, and no stack traces unless NOCTULE_DEBUG=1.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { nearest } from "./commands/args.ts";
import { version } from "./version.ts";

type Out = (line: string) => void;

export type Command = {
  name: string;
  summary: string;
  // What it does, its options, an example; printed line by line on --help.
  help: string;
  run: (argv: string[], out: Out) => Promise<number>;
};

// The one command that runs in the morning, not at night.
const secondNight: Command = {
  name: "replay",
  summary: "The second night: press every known route again, with no model",
  help: `noctule replay: the second night

Presses every route a night opened again, on the app as it is now. When the old keys no longer do it, the page is walked again: either the way has moved, or somebody is locked out again, and then the last good commit is named. No model, no key, no cost.

Options:
  --app <name>  the app the night worked on
  --url <url>   another address of the same app

Example:
  noctule replay runs/2026-12-23-actual --app actual`,
  run: async (argv, out) => (await import("./commands/replay.ts")).run(argv, out),
};

export const COMMANDS: Command[] = [
  {
    name: "doctor",
    summary:
      "Is everything here? Node, Docker, Orca image, Tirion, tokens, disk, memory. Says how to fix each",
    help: `noctule doctor: is everything here?

Checks the machine and the keys a night needs, one by one, and says how to fix each problem. Every check runs, even when one fails.

Options:
  --app <folder>  also check that app: its app.json, its job cards, a clean git checkout and its page

Example:
  noctule doctor --app demo-app`,
    run: async (argv, out) => (await import("./commands/doctor.ts")).run(argv, out),
  },
  {
    name: "night",
    summary: "Start the night, or carry on the one that was cut off",
    help: `noctule night: start the night, or carry on the one that was cut off

Runs jobs on one app until the end time, from a queue of job cards.

Options:
  --app <name>      the app to work on
  --until 23:00     the clock time the night runs until
  --hours 7         or how long it runs, from now
  --jobs a,b        only these jobs
  --base <branch>   the branch the fixes are merged into
  --new             never carry on a cut-off night

Example:
  noctule night --app demo-app`,
    run: async (argv, out) => (await import("./commands/night.ts")).run(argv, out),
  },
  {
    name: "hear",
    summary: "One job by ear, now. Prints what was heard",
    help: `noctule hear: one job by ear, now

Listens to one goal on one page and prints what was heard. No job card is written.

Options:
  --url <url>    the page to listen to
  --ready <text> the text the page shows when it is up
  --orca         the real Orca box; without it the tree driver listens

Example:
  noctule hear "Open the sales list" --url http://127.0.0.1:4173`,
    run: async (argv, out) => (await import("./commands/hear.ts")).run(argv, out),
  },
  {
    name: "map",
    summary: "The lights-off map of one page",
    help: `noctule map: the lights-off map of one page

Walks one page without a mouse: which parts light up by keyboard, which only by mouse, and which could not be tried.

Options:
  --app <folder>  the app whose app.json names the url and the fresh start's ready text

Example:
  noctule map / --app demo-app`,
    run: async (argv, out) => (await import("./commands/map.ts")).run(argv, out),
  },
  {
    name: "demo",
    summary: "The small app, start to finish. No keys needed",
    help: `noctule demo: the small app, start to finish

Runs one whole night on the demo app, with no keys and no network.

Options:
  --kill          the same run, killed inside a fix and inside a merge, and started again
  --orca          hear the fixed pages with Orca, the real screen reader (needs Docker)
  --folder <dir>  where the night is kept; a folder with an unfinished night is carried on
  --slow <ms>     wait before every fix and merge, to watch it

Example:
  noctule demo --kill`,
    run: async (argv, out) => (await import("./commands/demo.ts")).run(argv, out),
  },
  secondNight,
  {
    name: "break",
    summary: "Take one fix out and watch the check go red",
    help: `noctule break: take one fix out and watch the check go red

In a copy of the demo app: the recorded fix in, out, and in again, the job walked by keyboard each time. So nobody has to trust a check that cannot fail.

Options: none

Example:
  noctule break till-change-price`,
    run: async (argv, out) => (await import("./commands/break.ts")).run(argv, out),
  },
  {
    name: "score",
    summary: "How many planted dead ends the crew finds, misses, or imagines",
    help: `noctule score: the demo app against its answer key

Three dead ends are planted in the demo app and the crew is never told. This measures each sense alone and both together. A miss is printed, not hidden.

Options:
  --url <url>  a till that already runs
  --write      also write docs/05-judges/evidence/score.json

Example:
  noctule score`,
    run: async (argv, out) => (await import("./commands/score.ts")).run(argv, out),
  },
  {
    name: "plugin",
    summary: "Noctule by day: hear a page, replay known jobs after an interface change",
    help: `noctule plugin: Noctule by day, as Tirion runs it

noctule plugin listen   the MCP server over stdio: hear a page, replay one job card
noctule plugin stop     the Stop hook: replay the known jobs after an interface change

Options: none

Example:
  noctule plugin listen`,
    run: async (argv, out) => (await import("./commands/plugin.ts")).run(argv, out),
  },
  {
    name: "verify",
    summary:
      "Check the log's chain, the report's numbers, and the pull requests against GitHub and SonarQube",
    help: `noctule verify: is what we say still what the files say?

A log: every line's hash, in order, nothing changed.
A night folder: also the verdicts' chain, every number of the report counted again, nothing private, and each merged pull request against GitHub and SonarQube. No key is needed for a public repository. What could not be checked counts as a no.

Options: none

Examples:
  noctule verify runs/2026-12-23-actual
  noctule verify runs/2026-12-23-actual/night.jsonl`,
    run: async (argv, out) => (await import("./commands/verify.ts")).run(argv, out),
  },
  {
    name: "report",
    summary: "Build the morning report",
    help: `noctule report: build the morning report

Writes four files into the night's folder: report.json, REPORT.md, the words of the spoken bulletin, and the open dead ends in SonarQube's own import format.

Options:
  --sonar  only the file for SonarQube, and what was left out of it

Example:
  noctule report runs/2026-12-23-actual`,
    run: async (argv, out) => (await import("./commands/report.ts")).run(argv, out),
  },
];

const NAMES = COMMANDS.map((command) => command.name);

function helpLines(): string[] {
  const names = COMMANDS.map((command) => command.name).join(", ");
  const rows = COMMANDS.map((command) => `  ${command.name}  ${command.summary}`);
  return [`Usage: noctule <command>. Commands: ${names}. Try "noctule <command> --help".`, ...rows];
}

export async function main(argv: string[], out: Out): Promise<number> {
  const command = argv[0];
  if (command === undefined || command === "--help" || command === "-h") {
    for (const line of helpLines()) out(line);
    return 0;
  }
  if (command === "--version") {
    out(version);
    return 0;
  }
  if (command.startsWith("--")) {
    const close = nearest(command, ["--help", "--version"]);
    out(
      close === null
        ? `noctule: unknown option "${command}"; try "noctule --help".`
        : `noctule: unknown option "${command}"; the nearest known option is "${close}".`,
    );
    return 2;
  }
  const entry = COMMANDS.find((row) => row.name === command);
  if (entry === undefined) {
    const close = nearest(command, NAMES);
    out(
      close === null
        ? `noctule: unknown command "${command}"; try "noctule --help".`
        : `noctule: unknown command "${command}"; the nearest known command is "${close}". Try "noctule --help".`,
    );
    return 2;
  }
  const rest = argv.slice(1);
  if (rest[0] === "--help" || rest[0] === "-h") {
    for (const line of entry.help.split("\n")) out(line);
    return 0;
  }
  try {
    return await entry.run(rest, out);
  } catch (error) {
    // A person reads this output: no stack traces, unless NOCTULE_DEBUG=1.
    if (process.env.NOCTULE_DEBUG === "1") console.error(error);
    out(`noctule ${entry.name}: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

const entry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
if (entry) {
  main(process.argv.slice(2), console.log).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error);
      process.exitCode = 1;
    },
  );
}
