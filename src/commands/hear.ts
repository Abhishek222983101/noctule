// noctule hear: one try by ear, now. One goal, one page, the phrases the Ear
// heard printed as they were heard, then what the try came to. Without --orca
// the tree driver listens and the run is "simulated"; with --orca the real
// Orca box does. The model and its key come from noctule.config.json and the
// environment; the record lives in a fresh temporary folder and is removed.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { earProvider } from "../brain/provider.ts";
import { sessionName } from "../canon.ts";
import type { JobCard } from "../jobs/card.ts";
import { type EarResult, listen } from "../senses/ear/ear.ts";
import { openOrca } from "../senses/ear/orca.ts";
import { openTree } from "../senses/ear/tree.ts";
import { unknownOption } from "./args.ts";
import { REPO_ROOT, readSettings } from "./doctor.ts";

type Out = (line: string) => void;

export type HearDeps = {
  root?: string;
  // The listener opener and the listening, replaceable for the tests.
  openListener?: typeof openTree;
  listen?: typeof listen;
};

// A card of one try: only what the Ear may see reaches the prompt.
function cardOf(goal: string, url: string, ready: string): JobCard {
  const slug = goal
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return {
    id: `hear-${slug === "" ? "goal" : slug}`,
    goal,
    start: url,
    ready: { text: ready },
    mouse: [],
    target: "",
    mustHear: [],
    // Never called on this try: the Ear's own claim decides, and the finished
    // rule of a real job is the night's business, not a probe's.
    finished: { there: "text(Noctule)", after: "reload" },
  };
}

export async function run(argv: string[], out: Out, deps: HearDeps = {}): Promise<number> {
  const known = ["--url", "--ready", "--orca"];
  let goal: string | undefined;
  let url: string | undefined;
  let ready = "";
  let orca = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] as string;
    const value = argv[index + 1];
    if (argument === "--url" || argument === "--ready") {
      if (value === undefined) {
        out(`noctule hear: ${argument} needs a value; see --help.`);
        return 2;
      }
      if (argument === "--url") url = value;
      else ready = value;
      index += 1;
      continue;
    }
    if (argument === "--orca") {
      orca = true;
      continue;
    }
    if (argument.startsWith("--")) {
      out(unknownOption(argument, known, "hear"));
      return 2;
    }
    if (goal !== undefined) {
      out('noctule hear: one goal at a time: noctule hear "<goal>" --url <url>.');
      return 2;
    }
    goal = argument;
  }
  if (goal === undefined) {
    out('noctule hear needs a goal: noctule hear "<goal>" --url <url>.');
    return 2;
  }
  if (url === undefined) {
    out('noctule hear needs a page: noctule hear "<goal>" --url <url>.');
    return 2;
  }

  // The Ear's model: from the settings file, the key from the environment.
  const root = deps.root ?? REPO_ROOT;
  const settings = readSettings(root);
  const ear =
    "settings" in settings ? settings.settings.models.find((model) => model.name === "ear") : undefined;
  const keyEnv = ear === undefined ? "" : ear.keyEnv;
  const key = keyEnv === "" ? undefined : process.env[keyEnv];
  if (ear === undefined || keyEnv === "") {
    throw new Error("noctule.config.json names no ear model, so nothing can be heard");
  }
  if (key === undefined || key === "") {
    throw new Error(`the environment has no ${keyEnv}, so the Ear has no key`);
  }

  const card = cardOf(goal, url, ready);
  const folder = mkdtempSync(join(tmpdir(), "noctule-hear-"));
  try {
    const listener = await (deps.openListener ?? (orca ? openOrca : openTree))({
      url,
      ready,
      prepare: [],
      card,
      record: join(folder, "ear.jsonl"),
    });
    let said: EarResult;
    try {
      said = await (deps.listen ?? listen)({
        card,
        listener,
        provider: earProvider(
          { id: "noctule:ear", baseUrl: ear.baseUrl, model: ear.model, keyEnv },
          sessionName("hear", card.id, 1),
        ),
        shortcuts: [],
        // No job rule on a probe: the listening alone answers.
        finished: async (): Promise<boolean> => false,
      });
    } finally {
      await listener.close();
    }
    for (const phrase of said.phrases) out(phrase);
    out(
      said.driver === "orca"
        ? `orca: ${said.result}: ${said.claim}`
        : `simulated (tree driver): ${said.result}: ${said.claim}`,
    );
    return 0;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
