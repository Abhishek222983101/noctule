// The checks part, with every outside call replaced, and one test against the
// demo till in a real browser: the fresh pages it opens are real, the ear is
// replaced.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterEach, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import type { Bench } from "../src/bench/bench.ts";
import { type BenchBrowser, BenchFault } from "../src/bench/browser.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import type { Checked } from "../src/night/parts.ts";
import type { Place } from "../src/night/place.ts";
import { type CheckTools, checkParts, readRoutes, writeRoute } from "../src/night/real/checks.ts";
import type { Dodge } from "../src/referee/dodges.ts";
import type { FirstFour, FirstFourInput } from "../src/referee/first.ts";
import type { CheckResult } from "../src/referee/result.ts";

const DEMO = join(import.meta.dirname, "..", "demo-app");
const JOBS = join(DEMO, "jobs");

const folders: string[] = [];

function tempFolder(): string {
  const made = mkdtempSync(join(tmpdir(), "noctule-checks-"));
  folders.push(made);
  return made;
}

function demoCard(id: string): JobCard {
  return parseCard(JSON.parse(readFileSync(join(JOBS, `${id}.json`), "utf8")), `demo-app/jobs/${id}.json`);
}

function makePlace(over: Partial<Place> = {}): Place {
  const model = { model: "m", baseUrl: "http://127.0.0.1:1", keyEnv: "NOCTULE_CHECKS_TEST_KEY" };
  return {
    app: {
      id: "till",
      name: "Corner Till",
      url: "http://127.0.0.1:9",
      shortcuts: [],
      edit: [],
      checks: [["echo", "ok"]],
    },
    appFolder: DEMO,
    work: tempFolder(),
    night: tempFolder(),
    config: {
      repo: "owner/app",
      base: "main",
      sonar: { project: "p", organization: "o" },
      models: { hands: model, handsStrong: model, ear: model },
    },
    env: {},
    ...over,
  };
}

// The bench stands on the commit to check; the checks never switch it with
// at(), so at() refuses here.
function fakeBench(commit = "b2222"): Bench {
  return {
    at: async () => {
      throw new Error("the checks must not switch the bench with at()");
    },
    serves: async () => ({ fresh: true, stale: [], unchecked: [] }),
    current: async () => ({ commit, branch: null }),
    close: async () => undefined,
  } as unknown as Bench;
}

function staleBench(): Bench {
  return {
    at: async () => {
      throw new Error("the checks must not switch the bench with at()");
    },
    serves: async () => ({ fresh: false, stale: ["src/app.ts"], unchecked: [] }),
    current: async () => ({ commit: "b2222", branch: null }),
    close: async () => undefined,
  } as unknown as Bench;
}

const outcome = (
  check: CheckResult["check"],
  state: CheckResult["state"],
  sentence: string,
): CheckResult => ({
  check,
  state,
  sentence,
  evidence: [],
  ms: 1,
});

const DIFF = [
  "diff --git a/src/app.ts b/src/app.ts",
  "--- a/src/app.ts",
  "+++ b/src/app.ts",
  "@@ -1,1 +1,2 @@",
  " const x = 1;",
  "+const y = 2;",
].join("\n");

function baseTools(over: CheckTools = {}): CheckTools & { gitArgs: string[][] } {
  const gitArgs: string[][] = [];
  const fail = async () => {
    throw new Error("no check was supposed to run");
  };
  // Only the tools the test gives are set: one left out falls back to the
  // real default inside checkParts, which is what some tests watch.
  const tools: CheckTools & { gitArgs: string[][] } = {
    gitArgs,
    git:
      over.git ??
      (async (args: string[]) => {
        gitArgs.push(args);
        if (args[0] === "log") return "fix the till\n";
        if (args[0] === "merge-base") return "aaa111\n";
        if (args[1] === "--name-only") return "src/app.ts\n";
        return DIFF;
      }),
    dodges: over.dodges ?? ((): Dodge[] => []),
    firstFour: over.firstFour ?? fail,
    looksSame: over.looksSame ?? fail,
    ownTests: over.ownTests ?? fail,
  };
  if (over.browser !== undefined) tools.browser = over.browser;
  if (over.openListener !== undefined) tools.openListener = over.openListener;
  if (over.replayRoute !== undefined) tools.replayRoute = over.replayRoute;
  return tools;
}

// A pass of the first four names every check of the four: one left out is
// not passed (see the checks part's own guard).
const firstFourPassed =
  (
    results: CheckResult[] = [
      outcome("saved", "passed", "the value came back"),
      outcome("heard", "passed", "the job finished by keyboard"),
      outcome("variation", "passed", "it also works for another row"),
      outcome("red_without", "passed", "it fails again without the fix"),
    ],
  ): ((input: FirstFourInput) => Promise<FirstFour>) =>
  async () => ({ results, notRun: [], verdict: "passed" });

const failIf = (message: string) => async () => {
  throw new Error(message);
};

function fakePage(visited?: string[]): Page {
  return {
    goto: async (url: string) => {
      visited?.push(url);
      return null;
    },
    getByText: () => ({ first: () => ({ waitFor: async () => undefined }) }),
    evaluate: async () => true,
  } as unknown as Page;
}

afterEach(() => {
  for (const made of folders.splice(0)) rmSync(made, { recursive: true, force: true });
});

describe("the checks part", () => {
  it("fails on a dodge and runs no other check", async () => {
    const place = makePlace();
    const tools = baseTools({
      dodges: () => [
        {
          dodge: "hidden-focusable",
          file: "src/a.ts",
          line: 3,
          sentence: "a control is hidden from the keyboard",
        },
      ],
    });
    const seen = await checkParts(place, fakeBench(), tools).check(demoCard("till-add-item"), "b2222", {
      route: [],
    });
    expect(seen.verdict).toBe("failed");
    expect(seen.results).toEqual([]);
    expect(seen.reason).toContain("a control is hidden from the keyboard");
    expect(seen.reason).toContain("src/a.ts:3");
    expect(tools.gitArgs).toEqual([
      ["log", "-1", "--format=%B", "b2222"],
      ["merge-base", "main", "b2222"],
      ["diff", "--name-only", "aaa111..b2222"],
      ["diff", "aaa111..b2222"],
    ]);
    const file = JSON.parse(
      readFileSync(join(place.night, "jobs", "till-add-item", "try-1", "checks.json"), "utf8"),
    );
    expect(file.commit).toBe("b2222");
    expect(file.route).toEqual([]);
  });

  it("takes the try number from the commit's Noctule-Try trailer", async () => {
    const place = makePlace();
    const tools = baseTools({
      git: async (args: string[]) => {
        if (args[0] === "log") return "fix the till\n\nNoctule-Try: till-add-item/3.1\n";
        if (args[0] === "merge-base") return "aaa111\n";
        if (args[1] === "--name-only") return "src/app.ts\n";
        return DIFF;
      },
      firstFour: async () => ({
        results: [outcome("saved", "failed", "the value is gone after a reload")],
        notRun: [],
        verdict: "failed",
      }),
    });
    const seen = await checkParts(place, fakeBench(), tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Enter"],
    });
    expect(seen.verdict).toBe("failed");
    expect(existsSync(join(place.night, "jobs", "till-add-item", "try-3", "checks.json"))).toBe(true);
  });

  it("throws when the bench stands on another commit", async () => {
    const place = makePlace();
    await expect(
      checkParts(place, fakeBench("dead111"), baseTools()).check(demoCard("till-add-item"), "b2222", {
        route: [],
      }),
    ).rejects.toThrow("dead111");
  });

  it("comes back unclear when the bench does not serve the changed files", async () => {
    const place = makePlace();
    const seen = await checkParts(place, staleBench(), baseTools()).check(
      demoCard("till-add-item"),
      "b2222",
      { route: [] },
    );
    expect(seen.verdict).toBe("unclear");
    expect(seen.reason).toContain("does not serve the changed files");
    expect(seen.reason).toContain("src/app.ts");
  });

  it("passes a first-four failure on, with what was left out", async () => {
    const place = makePlace();
    const tools = baseTools({
      firstFour: async () => ({
        results: [outcome("saved", "failed", "the value is gone after a reload")],
        notRun: ["heard", "variation", "red_without"],
        verdict: "failed",
      }),
    });
    const seen = await checkParts(place, fakeBench(), tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Enter"],
    });
    expect(seen.verdict).toBe("failed");
    expect(seen.results.map((result) => result.check)).toEqual(["saved"]);
    expect(seen.reason).toContain("After a reload, is the new value really there?");
    expect(seen.reason).toContain("the value is gone after a reload");
    expect(seen.reason).toContain("these were not run");
  });

  it("is unclear when a check is missing or unclear", async () => {
    const place = makePlace();
    const missing = await checkParts(
      place,
      fakeBench(),
      baseTools({
        firstFour: async () => ({ results: [], notRun: ["saved"], verdict: "unclear" }),
      }),
    ).check(demoCard("till-add-item"), "b2222", { route: [] });
    expect(missing.verdict).toBe("unclear");
    expect(missing.reason).toContain("these were not run");

    const unclear = await checkParts(
      makePlace(),
      fakeBench(),
      baseTools({
        firstFour: firstFourPassed(),
        looksSame: async () => outcome("looks_same", "unclear", "the page is not steady against itself"),
        ownTests: async () => outcome("own_tests", "passed", "all own checks passed"),
      }),
    ).check(demoCard("till-add-item"), "b2222", { route: [] });
    expect(unclear.verdict).toBe("unclear");
    expect(unclear.reason).toContain("the page is not steady against itself");
  });

  it("passes when every check passed", async () => {
    const place = makePlace();
    const tools = baseTools({
      firstFour: firstFourPassed(),
      looksSame: async () => outcome("looks_same", "passed", "the screens differ under the share limit"),
      ownTests: async () => outcome("own_tests", "passed", "own"),
    });
    const said = await checkParts(place, fakeBench(), tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Tab", "Enter"],
    });
    expect(said.verdict).toBe("passed");
    expect(said.reason).toBe("every check passed");
    expect(said.results.map((result) => result.check)).toEqual([
      "saved",
      "heard",
      "variation",
      "red_without",
      "looks_same",
      "own_tests",
    ]);
    const file = JSON.parse(
      readFileSync(join(place.night, "jobs", "till-add-item", "try-1", "checks.json"), "utf8"),
    );
    expect(file.route).toEqual(["Tab", "Enter"]);
  });

  it("gives the app's own checks the routes read from the night folder, not this job's", async () => {
    const place = makePlace();
    writeRoute(place, "till-add-item", ["Tab", "Enter"], "aaa111");
    writeRoute(place, "other-job", ['"Corner Shop"', "Tab x 3"], "aaa111");
    let asked: { dir: string; routes: { job: string; route: string }[] } | undefined;
    const tools = baseTools({
      firstFour: firstFourPassed(),
      looksSame: async () => outcome("looks_same", "passed", "the screens agree"),
      ownTests: async (input) => {
        asked = { dir: input.app.dir, routes: input.routes };
        return outcome("own_tests", "passed", "own");
      },
    });
    await checkParts(place, fakeBench(), tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Enter"],
    });
    expect(asked?.dir).toBe(place.work);
    expect(asked?.routes).toEqual([
      {
        job: "other-job",
        route: JSON.stringify({ job: "other-job", keys: ['"Corner Shop"', "Tab x 3"] }),
      },
    ]);
  });

  it("keeps a route's spaces through the night folder", () => {
    const place = makePlace();
    const keys = ['"Corner Shop"', "Tab x 3", "Enter"];
    writeRoute(place, "other-job", keys, "aaa111");
    const saved = readRoutes(place);
    expect(saved).toEqual([
      { job: "other-job", route: JSON.stringify({ job: "other-job", keys }), commit: "aaa111" },
    ]);
    expect(JSON.parse(saved[0]?.route ?? "{}").keys).toEqual(keys);
  });

  it("replays an earlier route through the job's own card", async () => {
    const place = makePlace();
    writeRoute(place, "other-job", ["Tab", "Enter"], "aaa111");
    const { variation: _leftOut, ...withoutVariation } = demoCard("till-add-item");
    mkdirSync(join(place.night, "jobs", "other-job"), { recursive: true });
    writeFileSync(join(place.night, "jobs", "other-job", "card.json"), JSON.stringify(withoutVariation));
    const tools = baseTools({
      browser: async (): Promise<BenchBrowser> => ({
        page: fakePage(),
        dialogs: [],
        close: async () => undefined,
      }),
      firstFour: firstFourPassed(),
      looksSame: async () => outcome("looks_same", "passed", "the screens agree"),
      ownTests: async (input) => {
        try {
          const said = await input.replay(input.routes[0]?.route ?? "not a route");
          return outcome("own_tests", said.ok ? "passed" : "unclear", said.sentence);
        } catch (error) {
          return outcome("own_tests", "unclear", error instanceof Error ? error.message : String(error));
        }
      },
    });
    const seen = await checkParts(place, fakeBench(), tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Enter"],
    });
    expect(seen.verdict).toBe("unclear");
    expect(seen.results.map((result) => result.check)).toContain("own_tests");
  });

  it("replays the right job when two jobs share the same keys", async () => {
    const place = makePlace();
    const visited: string[] = [];
    const refused: string[] = [];
    writeRoute(place, "first-job", ["Tab", "Enter"], "aaa111");
    writeRoute(place, "second-job", ["Tab", "Enter"], "aaa111");
    const base = demoCard("till-add-item");
    const { variation: _leftOut, ...firstCard } = base;
    const { variation: _alsoLeftOut, ...secondCard } = base;
    mkdirSync(join(place.night, "jobs", "first-job"), { recursive: true });
    writeFileSync(join(place.night, "jobs", "first-job", "card.json"), JSON.stringify(firstCard));
    mkdirSync(join(place.night, "jobs", "second-job"), { recursive: true });
    writeFileSync(
      join(place.night, "jobs", "second-job", "card.json"),
      JSON.stringify({ ...secondCard, start: "/gift" }),
    );
    const tools = baseTools({
      browser: async (): Promise<BenchBrowser> => ({
        page: fakePage(visited),
        dialogs: [],
        close: async () => undefined,
      }),
      firstFour: firstFourPassed(),
      looksSame: async () => outcome("looks_same", "passed", "the screens agree"),
      ownTests: async (input) => {
        for (const entry of input.routes) {
          try {
            await input.replay(entry.route);
          } catch (error) {
            // The fake page cannot press keys; which page was opened is what
            // this test watches.
            refused.push(error instanceof Error ? error.message : String(error));
          }
        }
        return outcome("own_tests", "passed", "own");
      },
    });
    const seen = await checkParts(place, fakeBench(), tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Enter"],
    });
    expect(seen.verdict).toBe("passed");
    expect(refused).toHaveLength(2);
    expect(visited).toHaveLength(2);
    expect(visited.every((url) => url.startsWith("http://127.0.0.1:9"))).toBe(true);
    expect(visited.filter((url) => url.endsWith("/gift"))).toHaveLength(1);
  });

  it("comes back unclear, naming the file, when a route.json cannot be read", async () => {
    const place = makePlace();
    mkdirSync(join(place.night, "jobs", "other-job"), { recursive: true });
    writeFileSync(join(place.night, "jobs", "other-job", "route.json"), "not json");
    const seen = await checkParts(
      place,
      fakeBench(),
      baseTools({
        firstFour: firstFourPassed(),
        looksSame: async () => outcome("looks_same", "passed", "the screens agree"),
        ownTests: failIf("own tests must not run on an unreadable route"),
      }),
    ).check(demoCard("till-add-item"), "b2222", { route: ["Enter"] });
    expect(seen.verdict).toBe("unclear");
    expect(seen.reason).toContain("route.json");
    expect(seen.reason).toContain("other-job");
  });

  it("keeps the variation's row and value out of the send-back", async () => {
    const place = makePlace();
    const tools = baseTools({
      firstFour: async () => ({
        results: [
          {
            ...outcome("variation", "failed", "It works for one row but not for others."),
            evidence: ["Gift 5", "£4.50"],
          },
        ],
        notRun: [],
        verdict: "failed",
      }),
    });
    const seen = await checkParts(place, fakeBench(), tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Enter"],
    });
    expect(seen.verdict).toBe("failed");
    expect(seen.reason).toContain("It works for one row but not for others.");
    expect(seen.reason).not.toContain("£4.50");
    expect(seen.reason).not.toContain("Gift 5");
  });

  it("comes back unclear when the diff cannot be read, and lets bench faults through", async () => {
    const place = makePlace();
    const unclear = await checkParts(
      place,
      fakeBench(),
      baseTools({
        git: failIf("no such commit"),
      }),
    ).check(demoCard("till-add-item"), "b2222", { route: [] });
    expect(unclear.verdict).toBe("unclear");
    expect(unclear.reason).toBe("the checks could not run: no such commit.");

    await expect(
      checkParts(
        makePlace(),
        fakeBench(),
        baseTools({
          git: async () => {
            throw new BenchFault("net::ERR_NETWORK_CHANGED");
          },
        }),
      ).check(demoCard("till-add-item"), "b2222", { route: [] }),
    ).rejects.toThrow(BenchFault);
  });
});

describe("the demo till, for real", () => {
  it("opens the check pages on the demo app in a real browser, the ear replaced", {
    timeout: 55_000,
  }, async () => {
    const demo = await startDemo();
    try {
      const place = makePlace({
        app: {
          id: "till",
          name: "Corner Till",
          url: demo.url,
          shortcuts: [],
          edit: [],
          checks: [["echo", "ok"]],
        },
      });
      let closed = 0;
      const tools = baseTools({
        firstFour: async (input) => {
          for (const open of [input.saved?.open, input.heard.open]) {
            if (open === undefined) continue;
            const page = await open();
            expect((page.page as Page).url()).toContain(demo.url.replace("http://", ""));
            await page.close();
            closed += 1;
          }
          return {
            results: [outcome("variation", "failed", "It works for one row but not for others.")],
            notRun: [],
            verdict: "failed",
          };
        },
        looksSame: async () => outcome("looks_same", "passed", "the screens agree"),
        ownTests: async () => outcome("own_tests", "passed", "own"),
      });
      const said: Checked = await checkParts(place, fakeBench(), tools).check(
        demoCard("till-add-item"),
        "b2222",
        { route: ["Tab", "Enter"] },
      );
      expect(said.verdict, said.reason).toBe("failed");
      expect(said.results.map((result) => result.check)).toEqual(["variation"]);
      expect(closed).toBe(2);
      expect(existsSync(join(place.night, "jobs", "till-add-item", "try-1", "checks.json"))).toBe(true);
    } finally {
      await demo.close();
    }
  });
});
