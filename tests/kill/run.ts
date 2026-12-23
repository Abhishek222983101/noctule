// npm run kills -- --times 20 [--seed 7] [--at-once 4]
// Proof that a cut does no harm. Each round is one demo night in its own
// folder, killed with SIGKILL and started again until it ends. The first
// rounds are cut inside one kind of step each, the others at a random moment,
// and every third round twice. A round is good only with three jobs opened
// up, one fine already, nothing done twice and a whole log.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readOptions } from "../../src/commands/options.ts";
import type { LogLine } from "../../src/log/log.ts";
import { type CutWhen, cutNight, demoResult, wentWell } from "../../src/night/demoNight.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLI = join(ROOT, "src", "cli.ts");
const PROOF = join(ROOT, "docs", "05-judges", "evidence", "kills.json");
const STEPS = ["eye", "sweep", "ear", "fix", "commit", "check", "open", "gate", "decide", "merge", "dawn"];
const NIGHT_MS = 110_000;

type Cut = { name: string; when: CutWhen };
type Round = {
  round: number;
  cuts: { planned: string; during: string }[];
  good: boolean;
  ended: string;
  twice: number;
  seconds: number;
};

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

// mulberry32: the same seed gives the same rounds.
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function logOf(folder: string): LogLine[] {
  try {
    return readFileSync(join(folder, "night.jsonl"), "utf8")
      .split("\n")
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as LogLine];
        } catch {
          return []; // the line the cut tore
        }
      });
  } catch {
    return []; // the night has not begun to write
  }
}

// The step that is open right now: started, and not yet closed.
function openStep(folder: string): string {
  const last = logOf(folder)
    .filter((line) => line.did.startsWith("step."))
    .at(-1);
  const named = /starting ([^ ]+)#\d+/.exec(last?.did === "step.started" ? last.say : "");
  return named?.[1] ?? "between steps";
}

const inside = (step: string): Cut => ({
  name: `inside ${step}`,
  when: (folder) => openStep(folder).endsWith(`/${step}`),
});

const after = (ms: number): Cut => ({
  name: `after ${(ms / 1000).toFixed(1)} s`,
  when: (_folder, running) => running >= ms,
});

function planOf(round: number, chance: () => number): Cut[] {
  const step = STEPS[round - 1];
  const moment = (): Cut => after(500 + Math.floor(chance() * NIGHT_MS));
  const cuts = [step === undefined ? moment() : inside(step)];
  if (round % 3 === 0) cuts.push(after(500 + Math.floor((chance() * NIGHT_MS) / 3)));
  return cuts;
}

async function play(round: number, plan: Cut[]): Promise<Round> {
  const folder = mkdtempSync(join(tmpdir(), "noctule-kill-"));
  const started = Date.now();
  const cuts: Round["cuts"] = [];
  const noted = plan.map(({ name, when }) => ({
    name,
    when: (at: string, running: number): boolean => {
      if (!when(at, running)) return false;
      cuts.push({ planned: name, during: openStep(at) });
      return true;
    },
  }));
  const said: string[] = [];
  await cutNight({ cli: CLI, folder, cuts: noted }, (line) => said.push(line));
  const result = demoResult(folder);
  // A round whose first cut never fell proves nothing about cuts.
  const good = wentWell(result) && cuts.length > 0;
  if (good) rmSync(folder, { recursive: true, force: true });
  else writeFileSync(join(folder, "said.txt"), said.join("\n"));
  return {
    round,
    cuts,
    good,
    ended: `${result.openedUp} opened up, ${result.fineAlready} fine already, ${result.other} other`,
    twice: result.twice.length,
    seconds: Math.round((Date.now() - started) / 1000),
    ...(good ? {} : { kept: folder }),
  };
}

// A step can be over before the cut falls. Such a night was never cut: it is
// no failure, and no proof either.
const markOf = (round: Round): string => (round.good ? "good" : round.cuts.length === 0 ? "uncut" : "BAD ");

const asked = readOptions(process.argv.slice(2), {
  command: "kills",
  values: ["--times", "--seed", "--at-once"],
});
if ("problem" in asked) throw new Error(asked.problem);
const wanted = (option: string, otherwise: number): number => Number(asked.values.get(option) ?? otherwise);
const times = wanted("--times", 20);
const seed = wanted("--seed", 23);
const chance = random(seed);
const plans = Array.from({ length: times }, (_, at) => ({ round: at + 1, plan: planOf(at + 1, chance) }));
const rounds: Round[] = [];
say(`${times} nights, seed ${seed}`);
await Promise.all(
  Array.from({ length: wanted("--at-once", 4) }, async () => {
    for (let next = plans.shift(); next !== undefined; next = plans.shift()) {
      const done = await play(next.round, next.plan);
      rounds.push(done);
      const where = done.cuts.map((cut) => `${cut.planned} (${cut.during})`).join(", then ");
      say(
        `${markOf(done)} ${done.round}: killed ${where || "never"}; ${done.ended}; ${done.twice} twice; ${done.seconds} s`,
      );
    }
  }),
);
rounds.sort((one, other) => one.round - other.round);
const good = rounds.filter((one) => one.good).length;
const kills = rounds.reduce((sum, one) => sum + one.cuts.length, 0);
say(`${good} of ${times} nights ended well after ${kills} kills.`);
mkdirSync(dirname(PROOF), { recursive: true });
writeFileSync(
  PROOF,
  `${JSON.stringify({ made: new Date().toISOString(), seed, nights: times, kills, good, rounds }, null, 2)}\n`,
);
process.exitCode = good === times ? 0 : 1;
