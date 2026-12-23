// The Hands of the night: Tirion's turns, the commit and the way back, on
// real local git repositories. Most turns run through a stand-in for
// runTirion that records what it was given; one runs the existing fake
// Tirion end to end, so the real wiring is exercised too.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HandsResult, RunOptions } from "../src/hands/run.ts";
import type { JobCard } from "../src/jobs/card.ts";
import type { Listened, Swept } from "../src/night/parts.ts";
import { type Place, tryFolder } from "../src/night/place.ts";
import { type FixAsk, handsParts } from "../src/night/real/hands.ts";
import type { StepContext } from "../src/night/types.ts";

const FAKE = fileURLToPath(new URL("./fixtures/fake-tirion.ts", import.meta.url));
const NIGHT = "2026-01-05-till";
const JOB = "till-change-price";

const CARD: JobCard = {
  id: JOB,
  goal: "Change the price of Oat milk to 2.10",
  start: "/",
  ready: { text: "Oat milk" },
  mouse: [{ click: "row(Oat milk) > price" }, { type: "2.10" }, { press: "Enter" }],
  target: "row(Oat milk) > price",
  mustHear: ["Oat milk"],
  cause: "src/price.js",
  finished: { read: "row(Oat milk) > price", equals: "£2.10", after: "reload" },
  variation: { row: "Cheddar cheese", value: "5.25", equals: "£5.25" },
};

const LISTENED: Listened = {
  result: "finished",
  says: "",
  heard: ["the price of Oat milk", "Oat milk"],
  evidence: [],
};
const SWEPT: Swept = {
  result: "reached_but_dead",
  sentence: "The control is there but the keyboard does nothing.",
  heard: ["Oat milk"],
  route: ["Tab", "Enter"],
  evidence: [],
};

const CONTEXT: StepContext = { resumed: false, signal: new AbortController().signal };

// sessionName(night, job, try), as the canon builds it.
const SESSION = (tryNumber: number): string => `noctule.${NIGHT}.${JOB}.t${tryNumber}`;

function ask(over: Partial<FixAsk> = {}): FixAsk {
  return { try: 1, round: 1, strong: false, reason: null, swept: SWEPT, listened: LISTENED, ...over };
}

let root = "";
let place: Place;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "noctule-hands-"));
  const work = join(root, "checkout");
  mkdirSync(work, { recursive: true });
  mkdirSync(join(root, "app"));
  mkdirSync(join(root, NIGHT), { recursive: true });
  git(work, ["init", "-b", "main"]);
  writeFileSync(join(work, ".gitignore"), "node_modules/\n");
  writeFileSync(join(work, "README.md"), "the app\n");
  git(work, ["add", "-A"]);
  git(work, ["commit", "-m", "the app as it is"]);
  place = {
    app: {
      id: "till",
      name: "Corner Till",
      url: "http://127.0.0.1:4173",
      shortcuts: [],
      edit: ["src/"],
      checks: [],
    },
    appFolder: join(root, "app"),
    work,
    night: join(root, NIGHT),
    config: {
      repo: "octocat/noctule",
      base: "main",
      sonar: { project: "octocat_noctule", organization: "octocat" },
      models: {
        hands: { model: "glm-5.3-flash", baseUrl: "https://api.example.test/v1", keyEnv: "NIGHT_KEY" },
        handsStrong: { model: "glm-5.4-strong", baseUrl: "https://api.example.test/v1", keyEnv: "NIGHT_KEY" },
        ear: { model: "whisper-1", baseUrl: "https://api.example.test/v1", keyEnv: "EAR_KEY" },
      },
    },
    env: { NIGHT_KEY: "sk-night-key-123" },
  };
});

afterEach(() => {
  if (process.env.NOCTULE_KEEP === undefined) rmSync(root, { recursive: true, force: true });
  root = "";
});

function git(dir: string, args: string[]): string {
  const done = spawnSync("git", args, {
    cwd: dir,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "test",
      GIT_AUTHOR_EMAIL: "test",
      GIT_COMMITTER_NAME: "test",
      GIT_COMMITTER_EMAIL: "test",
    },
  });
  if (done.status !== 0) throw new Error(`git ${args.join(" ")}: ${done.stderr.toString()}`);
  return done.stdout.toString();
}

// A stand-in for runTirion: it records what it was given and answers a
// finished turn in the measured shape.
type RunOver = Partial<Omit<HandsResult, "costUsd">> & { costUsd?: number | undefined; marker?: string };

function recordedRun(over: RunOver = {}): {
  calls: RunOptions[];
  run: (o: RunOptions) => Promise<HandsResult>;
} {
  const calls: RunOptions[] = [];
  return {
    calls,
    run: async (options) => {
      calls.push(options);
      // The Stop hook runs while the turn is in flight; when it spoke, its
      // marker is on disk before the turn ends.
      if (over.marker !== undefined) {
        mkdirSync(join(place.night, "state"), { recursive: true });
        writeFileSync(
          join(place.night, "state", "stop.json"),
          `${JSON.stringify({ let_go: over.marker })}\n`,
        );
      }
      const { marker: _marker, costUsd, ...rest } = over;
      const answer: HandsResult = {
        result: "finished",
        sentence: "Tirion finished and wrote its result.",
        session: options.session,
        changed: ["src/price.js"],
        requests: 3,
        tokensIn: 120,
        tokensOut: 45,
        cachedTokens: 90,
        says: "Added the three edits.",
        ms: 5,
        resumed: false,
        hookStops: 0,
        ...rest,
      };
      // The provider's own measurement; absent in the tests that took it away
      // on purpose, so hands.ts must work the cost out from the tokens.
      if (costUsd !== undefined) answer.costUsd = costUsd;
      else if (!("costUsd" in over)) answer.costUsd = 0.01;
      return answer;
    },
  };
}

// The Stop hook's marker, as a real turn would have left it.
function stopSays(word: string): void {
  mkdirSync(join(place.night, "state"), { recursive: true });
  writeFileSync(join(place.night, "state", "stop.json"), `${JSON.stringify({ let_go: word })}\n`);
}

describe("handsParts fix", () => {
  it("runs on a new branch made from the base, and answers the measured cost", async () => {
    const run = recordedRun({ marker: "works" });
    const parts = handsParts(place, { run: run.run });
    const fixed = await parts.fix(CARD, ask(), CONTEXT);
    expect(fixed.result).toBe("finished");
    expect(fixed.stop).toBe("works");
    expect(fixed.costUsd).toBe(0.01);
    expect(fixed.session).toBe(SESSION(1));
    expect(fixed.changed).toEqual(["src/price.js"]);
    expect(git(place.work, ["branch", "--show-current"]).trim()).toBe(`noctule/${JOB}`);
    const order = readFileSync(join(tryFolder(place, JOB, 1), "order.md"), "utf8");
    expect(order).toContain("Change the price of Oat milk to 2.10");
    expect(order).toContain("what a listener heard, word for word");
    expect(order).toContain("the price of Oat milk");
    expect(order).toContain("which component the control comes from: row(Oat milk) > price");
    expect(order).toContain("The file to change");
    expect(order).toContain("src/price.js");
    expect(order).not.toContain("Cheddar cheese");
    const turn = JSON.parse(readFileSync(join(place.night, "state", "turn.json"), "utf8")) as Record<
      string,
      unknown
    >;
    expect(turn.allowed).toEqual(["src/"]);
    expect(turn.settings).toBe(place.appFolder);
    expect(turn.url).toBe("http://127.0.0.1:4173/");
    expect(turn.refusals).toBe(0);
    const withoutVariation = turn.card as Record<string, unknown>;
    expect("variation" in withoutVariation).toBe(false);
    expect(withoutVariation.goal).toBe(CARD.goal);
    expect(run.calls[0]?.provider.model).toBe("glm-5.3-flash");
    expect(run.calls[0]?.provider.key).toBe("sk-night-key-123");
    expect(run.calls[0]?.home.startsWith(place.night)).toBe(true);
  });

  it("refuses a dirty tree on try 1 round 1", async () => {
    writeFileSync(join(place.work, "leftover.txt"), "half an edit\n");
    const parts = handsParts(place, { run: recordedRun().run });
    await expect(parts.fix(CARD, ask(), CONTEXT)).rejects.toThrow(/clean/);
  });

  it("nothing heard is said so, and mustHear reaches no word of the order", async () => {
    // A word only the referee knows; the goal does not hold it.
    const referee: JobCard = { ...CARD, mustHear: ["the amount row says paid"] };
    const run = recordedRun({ marker: "works" });
    await handsParts(place, { run: run.run }).fix(
      referee,
      ask({ listened: { ...LISTENED, heard: [] } }),
      CONTEXT,
    );
    const prompt = run.calls[0]?.prompt ?? "";
    expect(prompt).toContain("(nothing was said)");
    expect(prompt).not.toContain("the amount row says paid");
    expect(readFileSync(join(tryFolder(place, JOB, 1), "order.md"), "utf8")).toBe(prompt);
  });

  it("a silent phrase among the heard ones is named silence", async () => {
    const referee: JobCard = { ...CARD, mustHear: ["the amount row says paid"] };
    const run = recordedRun({ marker: "works" });
    await handsParts(place, { run: run.run }).fix(
      referee,
      ask({ listened: { ...LISTENED, heard: ["Price, edit text", "   ", "Enter"] } }),
      CONTEXT,
    );
    const prompt = run.calls[0]?.prompt ?? "";
    expect(prompt).toContain("Price, edit text");
    expect(prompt).toContain("(silence)");
    expect(prompt).toContain("Enter");
    expect(prompt).not.toContain("the amount row says paid");
  });

  it("an interrupted turn goes back to the same session with the refusals kept", async () => {
    writeFileSync(join(place.work, "half-made.js"), "half\n");
    const expected = SESSION(1);
    mkdirSync(join(place.night, "state"), { recursive: true });
    writeFileSync(
      join(place.night, "state", "turn.json"),
      `${JSON.stringify({ session: expected, refusals: 3 })}\n`,
    );
    const run = recordedRun({ marker: "works" });
    const fixed = await handsParts(place, { run: run.run }).fix(CARD, ask(), { ...CONTEXT, resumed: true });
    expect(fixed.result).toBe("finished");
    expect(run.calls[0]?.session).toBe(expected);
    // The word of interruption, and the whole order again below it: what the
    // earlier process may never have delivered.
    expect(
      run.calls[0]?.prompt.startsWith("You were interrupted. Look at your own changes and carry on."),
    ).toBe(true);
    expect(run.calls[0]?.prompt).toContain("This was the order:");
    expect(run.calls[0]?.prompt).toContain("# Work order");
    expect(readFileSync(join(tryFolder(place, JOB, 1), "order.md"), "utf8")).toBe(run.calls[0]?.prompt);
    const turn = JSON.parse(readFileSync(join(place.night, "state", "turn.json"), "utf8")) as Record<
      string,
      unknown
    >;
    expect(turn.refusals).toBe(3);
  });

  it("a send-back goes to the same session with the reason in it", async () => {
    const run = recordedRun();
    await handsParts(place, { run: run.run }).fix(
      CARD,
      ask({ round: 2, reason: "The price still reads £1.50 after the change." }),
      CONTEXT,
    );
    expect(run.calls[0]?.prompt).toContain("Send-back:");
    expect(run.calls[0]?.prompt).toContain("The price still reads £1.50 after the change.");
    expect(run.calls[0]?.prompt).toContain("src/");
    expect(run.calls[0]?.session).toBe(SESSION(1));
  });

  it("a new try gets the work order with what was tried before", async () => {
    const run = recordedRun();
    await handsParts(place, { run: run.run }).fix(
      CARD,
      ask({ try: 2, round: 1, reason: "Tirion used its 60 model requests." }),
      CONTEXT,
    );
    expect(run.calls[0]?.prompt).toContain("# Work order");
    expect(run.calls[0]?.prompt).toContain("What was tried before and why it was refused");
    expect(run.calls[0]?.prompt).toContain("Tirion used its 60 model requests.");
    expect(run.calls[0]?.session).toBe(SESSION(2));
  });

  it("a strong ask runs the strong model", async () => {
    const run = recordedRun();
    await handsParts(place, { run: run.run }).fix(CARD, ask({ strong: true }), CONTEXT);
    expect(run.calls[0]?.provider.model).toBe("glm-5.4-strong");
  });

  it("the cost is worked out from the tokens when the provider gave none", async () => {
    const run = recordedRun({ costUsd: undefined });
    const fixed = await handsParts(place, { run: run.run }).fix(CARD, ask(), CONTEXT);
    // (120 - 90) * $0.15 + 90 * $0.03 + 45 * $0.50, per million.
    expect(fixed.costUsd).toBeCloseTo(29.7 / 1_000_000, 12);
  });

  it("the total counts every turn of a try, and one unknown price makes it unknown", async () => {
    const run = recordedRun({ costUsd: 0.5, requests: 4 });
    const file = join(tryFolder(place, JOB, 1), "tirion.json");
    const total = () => JSON.parse(readFileSync(file, "utf8")).total;
    const parts = handsParts(place, { run: run.run });
    await parts.fix(CARD, ask(), CONTEXT);
    expect(total()).toEqual({ requests: 4, costUsd: 0.5 });
    await parts.fix(CARD, ask({ round: 2 }), CONTEXT);
    expect(total()).toEqual({ requests: 8, costUsd: 1 });
    writeFileSync(file, "{}");
    await parts.fix(CARD, ask({ round: 2 }), CONTEXT);
    expect(total()).toEqual({ requests: 4, costUsd: null });
  });

  it("an earlier session's search index goes, its records stay", async () => {
    const old = join(place.night, "state", "home", "earlier", "workspaces", "app");
    mkdirSync(join(old, "cache", "index"), { recursive: true });
    mkdirSync(join(old, "state"), { recursive: true });
    const lock = join(old, "..", ".tirion-storage-admission.lifetime.lock");
    writeFileSync(lock, "");
    const run = recordedRun({});
    await handsParts(place, { run: run.run }).fix(CARD, ask(), CONTEXT);
    expect(existsSync(join(old, "cache"))).toBe(false);
    expect(existsSync(join(old, "state"))).toBe(true);
    expect(existsSync(lock)).toBe(true);
  });

  it("a model its provider calls free costs 0, and that is a known price", async () => {
    const run = recordedRun({ costUsd: undefined });
    const free = {
      ...place,
      config: {
        ...place.config,
        models: {
          ...place.config.models,
          hands: { ...place.config.models.hands, model: "stealth/crux-alpha:free" },
        },
      },
    };
    const fixed = await handsParts(free, { run: run.run }).fix(CARD, ask(), CONTEXT);
    expect(fixed.costUsd).toBe(0);
    expect(fixed.sentence).not.toContain("no price is known");
  });

  it("a model without a listed price costs 0 and the sentence says so", async () => {
    const run = recordedRun({ costUsd: undefined });
    const unknown = {
      ...place,
      config: {
        ...place.config,
        models: { ...place.config.models, hands: { ...place.config.models.hands, model: "madeup-9" } },
      },
    };
    const fixed = await handsParts(unknown, { run: run.run }).fix(CARD, ask(), CONTEXT);
    expect(fixed.costUsd).toBe(0);
    expect(fixed.sentence).toContain("no price is known for madeup-9");
  });

  it("tirion.json keeps the turn without keys, home paths or a long says", async () => {
    const run = recordedRun({
      marker: "works",
      says: "x".repeat(2_500),
      sentence: "Tirion finished with sk-night-key-123 in the way.",
    });
    await handsParts(place, { run: run.run }).fix(CARD, ask(), CONTEXT);
    const raw = readFileSync(join(tryFolder(place, JOB, 1), "tirion.json"), "utf8");
    expect(raw).not.toContain("sk-night-key-123");
    expect(raw).not.toContain(join(place.night, "state", "home"));
    const saved = JSON.parse(raw) as { says: string; session: string };
    expect(saved.says.length).toBe(2_000);
    expect(saved.session).toBe(SESSION(1));
  });

  it("an old stop marker of an earlier turn is not read as this turn's end", async () => {
    stopSays("works");
    const run = recordedRun({ result: "timed_out", sentence: "Tirion ran into its own time limit." });
    const fixed = await handsParts(place, { run: run.run }).fix(CARD, ask(), CONTEXT);
    expect(fixed.result).toBe("timed_out");
    expect(fixed.stop).toBe("none");
  });

  it("runs the existing fake Tirion end to end", async () => {
    const parts = handsParts(place, { tirion: FAKE });
    const fixed = await parts.fix(CARD, ask(), CONTEXT);
    // The fake never fires the real Stop hook, so no marker appears: a
    // finished turn whose hook never spoke is not counted as fixed.
    expect(fixed.result).toBe("failed");
    expect(fixed.stop).toBe("none");
    expect(fixed.sentence).toContain('not "works"');
    expect(fixed.costUsd).toBe(0.01);
    expect(fixed.session).toBe(SESSION(1));
    expect(fixed.changed).toEqual(expect.arrayContaining(["e1.txt", "e2.txt", "e3.txt", "work.log"]));
    expect(existsSync(join(tryFolder(place, JOB, 1), "tirion.json"))).toBe(true);
  }, 45_000);
});

describe("handsParts commit", () => {
  it("commits the changed files inside the edit folders with the trailer", async () => {
    mkdirSync(join(place.work, "src"), { recursive: true });
    writeFileSync(join(place.work, "src", "price.js"), "2.10\n");
    const parts = handsParts(place);
    const done = await parts.commit(CARD, 1, 1);
    if (done.commit === null) throw new Error("expected a commit");
    expect(done.files).toEqual(["src/price.js"]);
    const message = git(place.work, ["log", "-1", "--format=%B"]);
    expect(message).toContain("Change the price of Oat milk to 2.10");
    expect(message).toContain(`Noctule-Try: ${JOB}/1.1`);
    expect(message).toContain(`Tirion-Session: ${SESSION(1)}`);
    const patch = readFileSync(join(tryFolder(place, JOB, 1), "diff.patch"), "utf8");
    expect(patch).toContain("price.js");
  });

  it("commits on a machine that has no git identity at all", async () => {
    const global = process.env.GIT_CONFIG_GLOBAL;
    const system = process.env.GIT_CONFIG_SYSTEM;
    process.env.GIT_CONFIG_GLOBAL = "/dev/null";
    process.env.GIT_CONFIG_SYSTEM = "/dev/null";
    try {
      mkdirSync(join(place.work, "src"), { recursive: true });
      writeFileSync(join(place.work, "src", "price.js"), "2.10\n");
      const done = await handsParts(place).commit(CARD, 1, 1);
      if (done.commit === null) throw new Error("expected a commit");
      const author = git(place.work, ["log", "-1", "--format=%an <%ae>"]);
      expect(author).toContain("Noctule <noctule@localhost>");
      expect(git(place.work, ["log", "-1", "--format=%B"])).toContain(`Noctule-Try: ${JOB}/1.1`);
    } finally {
      if (global === undefined) delete process.env.GIT_CONFIG_GLOBAL;
      else process.env.GIT_CONFIG_GLOBAL = global;
      if (system === undefined) delete process.env.GIT_CONFIG_SYSTEM;
      else process.env.GIT_CONFIG_SYSTEM = system;
    }
  });

  it("looks first and answers the commit it already made", async () => {
    mkdirSync(join(place.work, "src"), { recursive: true });
    writeFileSync(join(place.work, "src", "price.js"), "2.10\n");
    const parts = handsParts(place);
    const first = await parts.commit(CARD, 2, 1);
    // Nothing changed any more: the second look must find the commit, and a
    // cut between the commit and its patch is healed here too.
    rmSync(join(tryFolder(place, JOB, 2), "diff.patch"), { force: true });
    const second = await parts.commit(CARD, 2, 1);
    expect(first).toEqual(second);
    expect(second.commit).not.toBeNull();
    expect(readFileSync(join(tryFolder(place, JOB, 2), "diff.patch"), "utf8")).toContain("price.js");
  });

  it("refuses a change outside the edit folders", async () => {
    writeFileSync(join(place.work, "outside.txt"), "no\n");
    const parts = handsParts(place);
    await expect(parts.commit(CARD, 1, 1)).rejects.toThrow(/outside/);
  });

  it("answers null when nothing changed", async () => {
    const parts = handsParts(place);
    expect(await parts.commit(CARD, 1, 1)).toEqual({ commit: null, files: [] });
  });
});

describe("handsParts giveUp", () => {
  it("saves the leftover edits and goes back to the base, clean", async () => {
    const parts = handsParts(place);
    // On the job's branch, as a failed try would leave the working copy.
    git(place.work, ["switch", "-c", `noctule/${JOB}`]);
    mkdirSync(join(place.work, "src"), { recursive: true });
    writeFileSync(join(place.work, "src", "tracked.js"), "half\n");
    writeFileSync(join(place.work, "untracked.js"), "new file\n");
    mkdirSync(join(place.work, "node_modules"), { recursive: true });
    writeFileSync(join(place.work, "node_modules", "lib.js"), "ignored\n");
    await parts.giveUp(CARD);
    // A cut, then the second run: nothing is lost, nothing ignored is
    // deleted.
    await parts.giveUp(CARD);
    expect(git(place.work, ["branch", "--show-current"]).trim()).toBe("main");
    expect(git(place.work, ["status", "--porcelain"]).trim()).toBe("");
    // The job's branch stays.
    git(place.work, ["rev-parse", "--verify", `refs/heads/noctule/${JOB}`]);
    const left = readFileSync(join(tryFolder(place, JOB, 1), "left.patch"), "utf8");
    expect(left).toContain("tracked.js");
    expect(left).toContain("new file\n");
    expect(existsSync(join(place.work, "node_modules", "lib.js"))).toBe(true);
  });

  it("a clean tree needs no patch and still goes back", async () => {
    const parts = handsParts(place);
    git(place.work, ["switch", "-c", `noctule/${JOB}`]);
    await parts.giveUp(CARD);
    expect(git(place.work, ["branch", "--show-current"]).trim()).toBe("main");
    expect(existsSync(join(tryFolder(place, JOB, 1), "left.patch"))).toBe(false);
  });
});
