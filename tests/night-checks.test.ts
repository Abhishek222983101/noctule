// The checks part, with every outside call replaced, and one test against the
// demo till in a real browser: the fresh pages it opens are real, the ear is
// replaced.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterEach, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import type { Bench } from "../src/bench/bench.ts";
import { BenchFault } from "../src/bench/browser.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import type { Checked } from "../src/night/parts.ts";
import type { Place } from "../src/night/place.ts";
import { type CheckTools, checkParts } from "../src/night/real/checks.ts";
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

function fakeBench(): Bench {
  return {
    at: async (_commit: string, fn: (seen: { unchecked: string[] }) => unknown) => fn({ unchecked: [] }),
    serves: async () => ({ fresh: true, files: [] }),
    current: async () => ({ commit: "x", branch: null }),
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
  return {
    gitArgs,
    git:
      over.git ??
      (async (args: string[]) => {
        gitArgs.push(args);
        return args[0] === "merge-base" ? "aaa111\n" : DIFF;
      }),
    dodges: over.dodges ?? ((): Dodge[] => []),
    firstFour: over.firstFour ?? fail,
    looksSame: over.looksSame ?? fail,
    ownTests: over.ownTests ?? fail,
    replayRoute: over.replayRoute ?? fail,
  };
}

const firstFourPassed =
  (
    results: CheckResult[] = [outcome("saved", "passed", "the value came back")],
  ): ((input: FirstFourInput) => Promise<FirstFour>) =>
  async () => ({ results, notRun: [], verdict: "passed" });

const failIf = (message: string) => async () => {
  throw new Error(message);
};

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
    const seen = await checkParts(place, fakeBench(), [], tools).check(demoCard("till-add-item"), "b2222", {
      route: [],
    });
    expect(seen.verdict).toBe("failed");
    expect(seen.results).toEqual([]);
    expect(seen.reason).toContain("a control is hidden from the keyboard");
    expect(seen.reason).toContain("src/a.ts:3");
    expect(tools.gitArgs).toEqual([
      ["merge-base", "main", "b2222"],
      ["diff", "aaa111..b2222"],
    ]);
    const file = JSON.parse(
      readFileSync(join(place.night, "jobs", "till-add-item", "try-1", "checks.json"), "utf8"),
    );
    expect(file.commit).toBe("b2222");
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
    const seen = await checkParts(place, fakeBench(), [], tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Enter"],
    });
    expect(seen.verdict).toBe("failed");
    expect(seen.results.map((result) => result.check)).toEqual(["saved"]);
    expect(seen.reason).toContain("saved: the value is gone after a reload");
    expect(seen.reason).toContain("not run: heard, variation, red_without");
  });

  it("is unclear when a check is missing or unclear", async () => {
    const place = makePlace();
    const missing = await checkParts(
      place,
      fakeBench(),
      [],
      baseTools({
        firstFour: async () => ({ results: [], notRun: ["saved"], verdict: "unclear" }),
      }),
    ).check(demoCard("till-add-item"), "b2222", { route: [] });
    expect(missing.verdict).toBe("unclear");
    expect(missing.reason).toContain("not run: saved");

    const unclear = await checkParts(
      makePlace(),
      fakeBench(),
      [],
      baseTools({
        firstFour: firstFourPassed(),
        looksSame: async () => outcome("looks_same", "unclear", "the page is not steady against itself"),
        ownTests: async () => outcome("own_tests", "passed", "all own checks passed"),
      }),
    ).check(demoCard("till-add-item"), "b2222", { route: [] });
    expect(unclear.verdict).toBe("unclear");
    expect(unclear.reason).toContain("looks_same: the page is not steady against itself");
  });

  it("passes when every check passed", async () => {
    const place = makePlace();
    const routes = [{ job: "till-add-item", route: "Tab Enter" }];
    const seen: CheckResult[][] = [];
    const tools = baseTools({
      firstFour: firstFourPassed([
        outcome("saved", "passed", "the value came back"),
        outcome("heard", "passed", "the job finished by keyboard"),
      ]),
      looksSame: async () => outcome("looks_same", "passed", "the screens differ under the share limit"),
      ownTests: async (input) => {
        seen.push([outcome("own_tests", "passed", input.routes.length.toString())]);
        return seen[0] !== undefined
          ? seen[0][0] !== undefined
            ? outcome("own_tests", "passed", "own")
            : outcome("own_tests", "failed", "x")
          : outcome("own_tests", "failed", "x");
      },
    });
    const said = await checkParts(place, fakeBench(), routes, tools).check(
      demoCard("till-add-item"),
      "b2222",
      { route: ["Enter"] },
    );
    expect(said.verdict).toBe("passed");
    expect(said.reason).toBe("every check passed");
    expect(said.results.map((result) => result.check)).toEqual(["saved", "heard", "looks_same", "own_tests"]);
  });

  it("gives the app's own checks the routes opened earlier, and this folder", async () => {
    const place = makePlace();
    const routes = [{ job: "till-add-item", route: "Tab Enter" }];
    let asked: { dir: string; routes: { job: string; route: string }[] } | undefined;
    const tools = baseTools({
      firstFour: firstFourPassed(),
      looksSame: async () => outcome("looks_same", "passed", "the screens agree"),
      ownTests: async (input) => {
        asked = { dir: input.app.dir, routes: input.routes };
        return outcome("own_tests", "passed", "own");
      },
    });
    await checkParts(place, fakeBench(), routes, tools).check(demoCard("till-add-item"), "b2222", {
      route: ["Enter"],
    });
    expect(asked?.dir).toBe(place.work);
    expect(asked?.routes).toEqual(routes);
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
    const seen = await checkParts(place, fakeBench(), [], tools).check(demoCard("till-add-item"), "b2222", {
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
      [],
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
        [],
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
      const said: Checked = await checkParts(place, fakeBench(), [], tools).check(
        demoCard("till-add-item"),
        "b2222",
        { route: ["Tab", "Enter"] },
        2,
      );
      expect(said.verdict, said.reason).toBe("failed");
      expect(said.results.map((result) => result.check)).toEqual(["variation"]);
      expect(closed).toBe(2);
      expect(existsSync(join(place.night, "jobs", "till-add-item", "try-2", "checks.json"))).toBe(true);
    } finally {
      await demo.close();
    }
  });
});
