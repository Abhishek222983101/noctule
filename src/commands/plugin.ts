// noctule plugin: the day half, as Tirion runs it. "listen" is the MCP
// server on stdin and stdout, where nothing but the protocol may appear, so
// its errors go to stderr instead of the out the command line hands over.
// "stop" is the Stop hook, and its exit code is its answer: 0 let go, 1 let
// go with the reason a check could not be done, 2 send Tirion back.
import { runMcp } from "../plugin/listen.ts";
import { runStopHook } from "../plugin/stop.ts";

type Out = (line: string) => void;

const HELP = `noctule plugin: the day half, as Tirion runs it

noctule plugin listen   the MCP server over stdio: hear a page, replay one job card
noctule plugin stop     the Stop hook: replay the known jobs after an interface change`;

export async function run(argv: string[], out: Out): Promise<number> {
  const what = argv[0];
  if (what === "--help" || what === "-h" || what === undefined) {
    for (const line of HELP.split("\n")) out(line);
    return 0;
  }
  if (what === "listen") {
    if (argv.length !== 1) {
      out(`noctule plugin: listen takes no options; try "noctule plugin --help".`);
      return 2;
    }
    try {
      await runMcp();
      return 0;
    } catch (error) {
      // The protocol stream stays clean: a fault of the server itself goes
      // to stderr, and the exit code says it failed.
      process.stderr.write(
        `noctule plugin listen: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      return 1;
    }
  }
  if (what === "stop") {
    if (argv.length !== 1) {
      out(`noctule plugin: stop takes no options; try "noctule plugin --help".`);
      return 2;
    }
    return await runStopHook();
  }
  out(`noctule plugin: unknown command "${String(what)}"; try "noctule plugin --help".`);
  return 2;
}
