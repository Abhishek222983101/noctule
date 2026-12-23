// Makes data/story.json from the evidence in docs/, so that no number on the story page is typed by hand.
// Usage: node story-data.mjs [folder with the map files of a night]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const evidence = new URL("../docs/05-judges/evidence/", import.meta.url).pathname;
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const lines = (path) =>
  readFileSync(join(evidence, path), "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line));
const heard = (path, from, to) =>
  lines(path)
    .filter((line) => line.i >= from && line.i <= to)
    .map(({ key, said, ms }) => ({ key, said, ms }));

// Where the recording starts to matter: the keys around the Gift row, and nothing else is cut.
const untouched = lines("budget-gift/orca-untouched.jsonl");
const repaired = lines("budget-gift/orca-repaired.jsonl");
const arrival = repaired.find((line) => line.said.includes("budgeted amount for Gift"));
const spent = untouched.find((line) => line.said.startsWith("-258.48"));

const kills = json(join(evidence, "kills.json"));
const more = json(join(evidence, "kills-second.json"));
const score = json(join(evidence, "score.json"));
const answer = json(join(evidence, "heard-by-sonarqube/answer.json"));
const log = readFileSync(join(evidence, "demo-kill.txt"), "utf8").split("\n");
const cut = log.findIndex((line) => line.startsWith("*** Killed"));
const resumed = log.findIndex((line, at) => at > cut && line.includes("was resumed after the cut"));
const told = (line) => /^\d\d:\d\d /.test(line);

const NAMES = { root: "Start", accounts: "Accounts", budget: "Budget", payees: "Payees", tags: "Tags", reports: "Reports", schedules: "Schedules" };
// How much two boxes are the same place: 1 is the same box, 0 is apart.
function samePlace(a, b) {
  const wide = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const high = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (wide <= 0 || high <= 0) return 0;
  const shared = wide * high;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

// The dark parts a keyboard reaches now. Matched by place, because a repair
// turns a box into a button, and some of the app's names are new on every
// load. A lit part that was lit before counts for nobody.
function openedUp(before, after) {
  const same = (a, b) => samePlace(a.box, b.box) >= 0.6;
  const wasLit = before.filter((part) => part.lit);
  const fresh = after.filter((part) => part.lit && !wasLit.some((old) => same(old, part)));
  const opened = new Set();
  for (const part of fresh) {
    const [best] = before
      .filter((old) => !old.lit && !opened.has(old) && same(old, part))
      .sort((a, b) => samePlace(b.box, part.box) - samePlace(a.box, part.box));
    if (best !== undefined) opened.add(best);
  }
  return opened;
}

function floors(folder) {
  return readdirSync(folder)
    .filter((name) => name.endsWith("-before.json"))
    .map((name) => {
      const map = json(join(folder, name));
      const after = join(folder, name.replace("-before.json", "-after.json"));
      const opened = existsSync(after) ? openedUp(map.parts, json(after).parts) : new Set();
      const groups = [...new Set(map.parts.map((part) => part.group))];
      const bays = groups.map((group) => map.parts.filter((part) => part.group === group));
      return {
        name: `${/-2-before/.test(name) ? "More of " : ""}${NAMES[map.screen.path.split("/")[1] || "root"] ?? map.screen.path}`,
        path: map.screen.path,
        at: map.at,
        // One letter per control, bay by bay: l reached, d not reached, u could not say, o opened up tonight.
        windows: bays
          .map((bay) =>
            bay
              .map((part) => {
                if (part.lit) return "l";
                if (opened.has(part)) return "o";
                return part.does === "yes" ? "d" : "u";
              })
              .join(""),
          )
          .join(" "),
      };
    });
}

const old = new URL("./data/story.json", import.meta.url);
const folder = process.argv[2];
const story = {
  building: folder === undefined ? json(old).building : floors(folder),
  gift: {
    untouched: { keys: untouched.length, around: heard("budget-gift/orca-untouched.jsonl", spent.i - 6, spent.i + 6) },
    repaired: { keys: repaired.length, around: heard("budget-gift/orca-repaired.jsonl", arrival.i - 6, arrival.i + 4) },
    listener: { untouched: lines("budget-gift/ear-untouched.jsonl").length, repaired: lines("budget-gift/ear-repaired.jsonl").length },
  },
  stop: lines("till-price/stop.jsonl").map(({ time, result, sentence }) => ({ time, result, sentence })),
  kills: { nights: kills.nights + more.rounds.filter((round) => round.cuts.length > 0).length, cuts: kills.kills + more.kills, good: kills.good + more.good, twice: [...kills.rounds, ...more.rounds].reduce((sum, round) => sum + round.twice, 0) },
  score: { planted: score.planted, map: score.map.found.length, walks: score.walks.found.length, together: score.together.found.length, falseAlarms: score.together.falseAlarms.length },
  deadEndGate: { pullRequest: answer.pullRequest, status: answer.gate.status },
  log: { before: log.slice(0, cut).filter(told).slice(-7), after: log.slice(resumed).filter(told).slice(0, 7), resumed: log[resumed + 1].trim() },
};
writeFileSync(old, `${JSON.stringify(story, null, 1)}\n`);
