// The answer key and the score: what counts as found, missed, imagined or
// unknown, that nothing else reads the key, and one real measurement.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "../src/commands/score.ts";
import { loadCards } from "../src/jobs/card.ts";
import type { Part, ScreenMap } from "../src/map/map.ts";
import { type AnswerKey, readKey, type Said, saidByMap, saidByWalks, score, together } from "../src/score.ts";

const ROOT = join(import.meta.dirname, "..");
const KEY_FILE = join(ROOT, "demo-app", "answer-key.json");

const key: AnswerKey = {
  deadEnds: [
    { control: "price", job: "a", why: "" },
    { control: "remove", job: "b", why: "" },
  ],
  fine: [{ control: "add" }, { control: "pay" }],
};
const sense = (said: Record<string, Said>) => new Map(Object.entries(said));

describe("the score", () => {
  it("counts what was found, missed, imagined and not said", () => {
    expect(score(key, sense({ price: "dead", remove: "fine", add: "dead", ghost: "dead" }))).toEqual({
      found: ["price"],
      missed: ["remove"],
      falseAlarms: ["add", "ghost"],
      unclear: ["pay"],
      fine: [],
    });
    expect(score(key, sense({ price: "unclear" })).unclear).toEqual(["price", "remove", "add", "pay"]);
  });

  it("two senses together keep the worst that was said", () => {
    const all = together([sense({ price: "fine", add: "unclear" }), sense({ price: "dead", add: "fine" })]);
    expect(Object.fromEntries(all)).toEqual({ price: "dead", add: "unclear" });
  });

  it("the map calls dead only what it knows, by test id or by name", () => {
    const part = (over: Partial<Part>): Part =>
      ({ id: "p", name: "", role: "", group: "|||", example: "", lit: false, does: "yes", ...over }) as Part;
    const parts = [
      part({ group: "||generic|price" }),
      part({ name: "Pay", lit: true }),
      part({ name: "Lost", known: false }),
      part({ name: "Untried", does: "not_tried" }),
    ];
    expect(Object.fromEntries(saidByMap({ parts } as ScreenMap))).toEqual({
      price: "dead",
      Pay: "fine",
      Lost: "unclear",
      Untried: "unclear",
    });
  });

  it("a walk that could not say is not a dead end", () => {
    const card = loadCards(join(ROOT, "demo-app", "jobs"))[0];
    if (card === undefined) throw new Error("the demo app has no jobs");
    const of = (result: Parameters<typeof saidByWalks>[0][number]["result"]) =>
      [...saidByWalks([{ card, result }]).values()][0];
    expect([of("finished"), of("unclear"), of("never_reached")]).toEqual(["fine", "unclear", "dead"]);
  });
});

describe("the answer key", () => {
  it("names a job card for every planted dead end", () => {
    const jobs = loadCards(join(ROOT, "demo-app", "jobs")).map((card) => card.id);
    for (const one of readKey(KEY_FILE).deadEnds) expect(jobs).toContain(one.job);
    expect(() => readKey(join(ROOT, "package.json"))).toThrow("no answer key");
  });

  it("is read by the score alone: no part of the crew and no card gives it away", () => {
    const sources = readdirSync(join(ROOT, "src"), { recursive: true, encoding: "utf8" }).filter((path) =>
      path.endsWith(".ts"),
    );
    const naming = sources.filter((path) =>
      readFileSync(join(ROOT, "src", path), "utf8").includes("answer-key.json"),
    );
    expect(naming).toEqual([join("commands", "score.ts")]);
    const cards = readdirSync(join(ROOT, "demo-app", "jobs"))
      .map((name) => readFileSync(join(ROOT, "demo-app", "jobs", name), "utf8"))
      .join("\n");
    for (const { why } of readKey(KEY_FILE).deadEnds) expect(cards).not.toContain(why);
  });
});

describe("noctule score", () => {
  it("measures the real demo app: together the senses find all three", { timeout: 60_000 }, async () => {
    const lines: string[] = [];
    expect(await run([], (line) => lines.push(line))).toBe(0);
    expect(lines[0]).toContain("The lights-off map alone: found 2 of 3");
    expect(lines[2]).toContain("Both senses: found 3 of 3");
    expect(lines[2]).toContain("missed 0; false alarms 0; could not say 0");
  });

  it("says when it could not measure, and what it does not know", { timeout: 60_000 }, async () => {
    const lines: string[] = [];
    expect(await run(["--url", "http://127.0.0.1:9"], (line) => lines.push(line))).toBe(1);
    expect(lines[0]).toContain("noctule score:");
    expect(await run(["--loud"], () => {})).toBe(2);
  });
});
