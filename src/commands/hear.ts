// noctule hear: one try by ear, now. One goal, one page, every phrase the Ear
// heard, then what came of it. Without --orca the tree driver listens and the
// run is marked "simulated". Nothing checks the page afterwards, so "done" is
// the listener's word and is printed as that.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { earProvider } from "../brain/provider.ts";
import { sessionName } from "../canon.ts";
import type { JobCard } from "../jobs/card.ts";
import { loadConfig } from "../night/config.ts";
import { type EarResult, listen } from "../senses/ear/ear.ts";
import { openOrca } from "../senses/ear/orca.ts";
import { openTree } from "../senses/ear/tree.ts";
import { REPO_ROOT } from "./doctor.ts";
import { readOptions } from "./options.ts";

type ModelChoice = ReturnType<typeof loadConfig>["models"]["ear"];
type Out = (line: string) => void;

export type HearDeps = {
  root?: string;
  openListener?: typeof openTree;
  listen?: typeof listen;
};

// The goal as a file-safe name: letters and digits, one dash between words.
function slug(goal: string): string {
  const words = goal.toLowerCase().split(/[^a-z0-9]/);
  return words.filter((word) => word !== "").join("-") || "goal";
}

function cardOf(goal: string, url: string, ready: string): JobCard {
  return {
    // A job id has at least three words, however short the goal is.
    id: `hear-one-${slug(goal)}`,
    goal,
    start: url,
    ready: { text: ready },
    mouse: [],
    target: "",
    mustHear: [],
    finished: { there: "text(Noctule)", after: "reload" },
  };
}

// The night's own model for the Ear, from noctule.config.json, with its key set.
function earModel(root: string): ModelChoice {
  const ear = loadConfig(join(root, "noctule.config.json")).models.ear;
  if ((process.env[ear.keyEnv] ?? "") === "") {
    throw new Error(`the environment has no ${ear.keyEnv}, so the Ear's model has no key`);
  }
  return ear;
}

// The last line, and the exit code: 0 the Ear has an answer, 1 it has none.
function answerOf(said: EarResult): { line: string; code: number } {
  const who = said.driver === "orca" ? "Orca" : "simulated, not a real screen reader";
  if (said.result === "stuck") return { line: `Stuck (${who}): ${said.claim}`, code: 0 };
  if (/\bDONE\b/.test(said.claim)) {
    return {
      line: `The listener says it is done (${who}); the page was not checked: ${said.claim}`,
      code: 0,
    };
  }
  const why = said.why === "" ? "the listener gave no clear answer." : said.why;
  return { line: `Unclear (${who}): ${why}`, code: 1 };
}

export async function run(argv: string[], out: Out, deps: HearDeps = {}): Promise<number> {
  const asked = readOptions(argv, {
    command: "hear",
    values: ["--url", "--ready"],
    switches: ["--orca"],
    words: { max: 1, name: "goal" },
  });
  if ("problem" in asked) {
    out(asked.problem);
    return 2;
  }
  const goal = asked.words[0];
  const url = asked.values.get("--url");
  if (goal === undefined || url === undefined) {
    out(`noctule hear needs a ${goal === undefined ? "goal" : "page"}: noctule hear "<goal>" --url <url>.`);
    return 2;
  }
  const ready = asked.values.get("--ready") ?? "";
  const card = cardOf(goal, url, ready);
  const folder = mkdtempSync(join(tmpdir(), "noctule-hear-"));
  try {
    const ear = earModel(deps.root ?? REPO_ROOT);
    const open = deps.openListener ?? (asked.switches.has("--orca") ? openOrca : openTree);
    const listener = await open({ url, ready, prepare: [], card, record: join(folder, "ear.jsonl") });
    try {
      const said = await (deps.listen ?? listen)({
        card,
        listener,
        provider: earProvider({ id: "noctule:ear", ...ear }, sessionName("hear", card.id, 1)),
        shortcuts: [],
        finished: async () => false,
      });
      for (const phrase of said.phrases) out(phrase);
      const answer = answerOf(said);
      out(answer.line);
      return answer.code;
    } finally {
      await listener.close();
    }
  } catch (error) {
    out(`noctule hear: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
