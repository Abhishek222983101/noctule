// noctule break <job>: can the check fail at all? In a copy of the demo app
// the recorded fix goes in, comes out and goes in again, and the job is walked
// by keyboard each time: it must finish, stop, and finish.
// Exit 0 it did just that, 1 it did not, 2 asked wrongly.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyApp } from "../bench/copy.ts";
import { runGit } from "../bench/git.ts";
import { freePort, startServer, stopServer, waitReady } from "../bench/server.ts";
import { type JobCard, loadCards } from "../jobs/card.ts";
import { freshSweep } from "../senses/freshSweep.ts";
import type { SweepResult } from "../senses/job.ts";
import { REPO_ROOT } from "./doctor.ts";
import { readOptions } from "./options.ts";

type Out = (line: string) => void;
export type BreakDeps = { walk?: (url: string, card: JobCard) => Promise<SweepResult> };

const DEMO = join(REPO_ROOT, "demo-app");
const PATCHES = join(DEMO, "patches");
const READY_MS = 10_000;

type Turn = { says: string; apply: string[]; finishes: boolean };

const TURNS: Turn[] = [
  { says: "The fix is in", apply: ["apply"], finishes: true },
  { says: "The fix is out", apply: ["apply", "--reverse"], finishes: false },
  { says: "The fix is back", apply: ["apply"], finishes: true },
];

async function takeTurns(
  copy: string,
  url: string,
  card: JobCard,
  out: Out,
  deps: BreakDeps,
): Promise<boolean> {
  const patch = join(PATCHES, `${card.id}.patch`);
  for (const turn of TURNS) {
    await runGit(copy, [...turn.apply, patch]);
    const { result, sentence } = await (deps.walk ?? freshSweep)(url, card);
    out(`${turn.says}: ${sentence}`);
    // "Unclear" is neither: a check that could not run proves nothing.
    if (result === "unclear" || (result === "finished") !== turn.finishes) {
      out(
        `That is wrong: with this the job must ${turn.finishes ? "finish" : "stop"}. The check proves nothing here.`,
      );
      return false;
    }
  }
  return true;
}

export async function run(argv: string[], out: Out, deps: BreakDeps = {}): Promise<number> {
  const asked = readOptions(argv, { command: "break", words: { max: 1, name: "job" } });
  if ("problem" in asked) {
    out(asked.problem);
    return 2;
  }
  const known = readdirSync(PATCHES)
    .filter((name) => name.endsWith(".patch"))
    .map((name) => name.slice(0, -".patch".length));
  const card = loadCards(join(DEMO, "jobs")).find((one) => one.id === asked.words[0]);
  if (card === undefined || !known.includes(card.id)) {
    out(`noctule break needs one of the fixed jobs: ${known.join(", ")}.`);
    return 2;
  }
  const folder = mkdtempSync(join(tmpdir(), "noctule-break-"));
  try {
    const copy = await copyApp(DEMO, join(folder, "till"));
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const server = startServer({ folder: copy, start: ["node", "server.ts", String(port)] });
    try {
      await waitReady(url, "Corner Till", READY_MS);
      if (!(await takeTurns(copy, url, card, out, deps))) return 1;
      out(`The check of ${card.id} goes red when the fix is gone. Nothing in this repository was changed.`);
      return 0;
    } finally {
      await stopServer(server);
    }
  } catch (error) {
    out(`noctule break: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
