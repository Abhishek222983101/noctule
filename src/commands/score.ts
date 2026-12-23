// noctule score: how many planted dead ends of the demo app the crew's senses
// find, miss, or see where there are none. A miss is a result, not an error.
// Exit 0 measured, 1 it could not be measured, 2 asked wrongly.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { LIMITS } from "../canon.ts";
import { loadApp } from "../jobs/app.ts";
import { loadCards } from "../jobs/card.ts";
import { mapScreen } from "../map/map.ts";
import {
  type AnswerKey,
  readKey,
  type Score,
  type Sense,
  saidByMap,
  saidByWalks,
  score,
  together,
} from "../score.ts";
import { freshSweep } from "../senses/freshSweep.ts";
import { REPO_ROOT } from "./doctor.ts";
import { readOptions } from "./options.ts";

type Out = (line: string) => void;

const DEMO = join(REPO_ROOT, "demo-app");
const PROOF = join(REPO_ROOT, "docs", "05-judges", "evidence", "score.json");
const LIMIT = { clicks: 20, tabs: LIMITS.SWEEP_TABS, arrows: LIMITS.SWEEP_TABS };

// The basket holds one line, so its controls are on the page too.
const SCREEN = {
  path: "/",
  ready: { text: "Oat milk" },
  prepare: [{ click: "row(Oat milk) > add" }],
};

async function measure(url: string): Promise<{ map: Sense; walks: Sense }> {
  const app = { ...loadApp(DEMO), url };
  const cards = loadCards(join(DEMO, "jobs"));
  const [map, walks] = await Promise.all([
    mapScreen(app, SCREEN, LIMIT),
    Promise.all(
      cards.map(async (card) => ({ card, result: (await freshSweep(url, card, app.shortcuts)).result })),
    ),
  ]);
  return { map: saidByMap(map), walks: saidByWalks(walks) };
}

function lineOf(name: string, key: AnswerKey, one: Score): string {
  const names = (list: string[]): string => (list.length === 0 ? "" : ` (${list.join(", ")})`);
  return [
    `${name}: found ${one.found.length} of ${key.deadEnds.length}${names(one.found)}`,
    `missed ${one.missed.length}${names(one.missed)}`,
    `false alarms ${one.falseAlarms.length}${names(one.falseAlarms)}`,
    `could not say ${one.unclear.length}`,
  ].join("; ");
}

export async function run(argv: string[], out: Out): Promise<number> {
  const asked = readOptions(argv, { command: "score", values: ["--url"], switches: ["--write"] });
  if ("problem" in asked) {
    out(asked.problem);
    return 2;
  }
  const { startDemo } = await import("../../demo-app/server.ts");
  const given = asked.values.get("--url");
  const demo = given === undefined ? await startDemo() : null;
  try {
    const key = readKey(join(DEMO, "answer-key.json"));
    const { map, walks } = await measure(given ?? demo?.url ?? "");
    const scores = {
      map: score(key, map),
      walks: score(key, walks),
      together: score(key, together([map, walks])),
    };
    out(lineOf("The lights-off map alone", key, scores.map));
    out(lineOf("The keyboard walks alone", key, scores.walks));
    out(lineOf("Both senses", key, scores.together));
    for (const { control, why } of key.deadEnds) out(`  ${control}: ${why}`);
    if (asked.switches.has("--write")) {
      mkdirSync(dirname(PROOF), { recursive: true });
      const proof = { made: new Date().toISOString(), planted: key.deadEnds.length, ...scores };
      writeFileSync(PROOF, `${JSON.stringify(proof, null, 2)}\n`);
      out(`written: ${PROOF}`);
    }
    return 0;
  } catch (error) {
    out(`noctule score: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    await demo?.close();
  }
}
