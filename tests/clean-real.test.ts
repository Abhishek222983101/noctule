// The clean-up lane with its real parts: a real git repository, the real demo
// page in a real browser. Only GitHub, SonarQube and Tirion are stand-ins.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import type { GitHub } from "../src/gate/github.ts";
import type { GateResult, Sonar } from "../src/gate/sonar.ts";
import type { HandsResult, RunOptions } from "../src/hands/run.ts";
import type { OpenIssue } from "../src/leads/sonar.ts";
import { type NightLog, openLog } from "../src/log/log.ts";
import { openDurable } from "../src/night/durable.ts";
import type { Place } from "../src/night/place.ts";
import { type CleanInput, cleanUp } from "../src/night/real/clean.ts";
import { handsParts } from "../src/night/real/hands.ts";

const DEMO = join(dirname(fileURLToPath(import.meta.url)), "..", "demo-app");
const ROUTE = { job: "till-add-item", route: ["Tab x 2", "Enter"] };
const FILE = "src/till.js";
const ISSUE: OpenIssue = {
  key: "K1",
  rule: "typescript:S1234",
  message: "Remove this unused value.",
  severity: "MAJOR",
  type: "CODE_SMELL",
  file: FILE,
  line: 2,
  url: "https://sonar.example/K1",
};

let demo: { url: string; close: () => Promise<void> };
let root: string;
let work: string;
let log: NightLog;

const git = (dir: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd: dir }).toString().trim();

beforeAll(async () => {
  demo = await startDemo();
});
afterAll(() => demo.close());

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "noctule-clean-"));
  work = join(root, "work");
  mkdirSync(join(work, "src"), { recursive: true });
  mkdirSync(join(root, "2026-01-01-till"));
  git(work, "init", "-q", "-b", "main");
  writeFileSync(join(work, FILE), "one\nunused\n");
  git(work, "add", ".");
  git(work, "-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "-qm", "first");
  git(root, "clone", "-q", "--bare", work, "origin.git");
  git(work, "remote", "add", "origin", join(root, "origin.git"));
  log = openLog(join(root, "2026-01-01-till", "night.jsonl"));
});
afterEach(() => {
  log.close();
  rmSync(root, { recursive: true, force: true });
});

const TURN: HandsResult = {
  result: "finished",
  sentence: "Tirion finished.",
  says: "done",
  changed: [FILE],
  tokensIn: 0,
  cachedTokens: 0,
  tokensOut: 0,
} as unknown as HandsResult;

const PASSED = { state: "passed", words: [], conditions: [], status: "OK" } as unknown as GateResult;

type Fakes = { gate?: GateResult; stillListed?: boolean; edit?: string; route?: string[] };

// Runs the lane once on the one issue; answers what GitHub was asked for.
async function lane(fakes: Fakes = {}): Promise<{ bodies: string[]; merged: number; said: string }> {
  const bodies: string[] = [];
  let merged = 0;
  const github: GitHub = {
    pushBranch: async (dir, branch, commit) => {
      git(dir, "push", "-q", "origin", `${commit}:refs/heads/${branch}`);
      return { made: true };
    },
    openPullRequest: async (input) => {
      bodies.push(input.body);
      return { made: true, number: 7, url: "https://github.example/7" };
    },
    merge: async (_number, commit) => {
      merged += 1;
      git(join(root, "origin.git"), "update-ref", "refs/heads/main", commit);
      return { made: true };
    },
  };
  const sonar = {
    gateFor: async () => fakes.gate ?? PASSED,
    issues: async () => (fakes.stillListed === true ? [{ key: "K1" }] : []),
  } as unknown as Sonar;
  const model = { model: "glm-5.3-flash", baseUrl: "https://api.example.test/v1", keyEnv: "NIGHT_KEY" };
  const place: Place = {
    app: { id: "till", name: "Till", url: demo.url, shortcuts: [], edit: ["src/"], checks: [] },
    appFolder: DEMO,
    work,
    night: join(root, "2026-01-01-till"),
    config: {
      repo: "octo/till",
      base: "main",
      sonar: { project: "octo_till", organization: "octo" },
      models: { hands: model, handsStrong: model, ear: model },
    },
    env: { NIGHT_KEY: "key" },
  };
  const run = async (options: RunOptions): Promise<HandsResult> => {
    writeFileSync(join(options.dir, FILE), fakes.edit ?? "one\n");
    // The Stop hook's own word: without it no turn counts as finished.
    writeFileSync(
      join(options.stateDir, "stop.json"),
      JSON.stringify({ session: options.session, end: "works" }),
    );
    return TURN;
  };
  const input: CleanInput = {
    place,
    github,
    sonar,
    hands: handsParts(place, { run }),
    durable: openDurable({ stateDir: join(place.night, "state"), log }),
    log,
    now: () => new Date(),
    tools: {
      hands: { run },
      issues: async () => [ISSUE],
      filesOfRoute: async (page, walk) => {
        await walk(page);
        return [{ file: FILE, lines: [1, 2] }] as never;
      },
    },
  };
  await cleanUp(input, [{ ...ROUTE, route: fakes.route ?? ROUTE.route }], new Date(Date.now() + 3_600_000));
  return {
    bodies,
    merged,
    said: log
      .read()
      .map((line) => line.say)
      .join("\n"),
  };
}

describe("the clean-up lane with its real parts", () => {
  it("fixes the issue, walks the route again, merges, and stands on the merged code", async () => {
    const { bodies, merged, said } = await lane();
    expect(said).toContain("cleaned 1 issue and left 0 alone");
    expect(merged).toBe(1);
    expect(bodies[0]).toContain("typescript:S1234");
    expect(bodies[0]).toContain("still finishes (till-add-item)");
    expect(git(work, "branch", "--show-current")).toBe("main");
    expect(readFileSync(join(work, FILE), "utf8")).toBe("one\n");
  }, 40_000);

  it.each<[string, Fakes]>([
    ["the gate refuses", { gate: { ...PASSED, state: "refused", words: ["Too many copies."] } }],
    ["SonarQube still lists the issue", { stillListed: true }],
    ["the route no longer finishes", { route: ["Tab x 1"] }],
  ])(
    "merges nothing and goes back to the base when %s",
    async (_why, fakes) => {
      const { merged, said } = await lane(fakes);
      expect(merged).toBe(0);
      expect(said).toContain("cleaned 0 issues and left 1 alone");
      expect(git(work, "branch", "--show-current")).toBe("main");
      expect(git(work, "status", "--porcelain")).toBe("");
      expect(readFileSync(join(work, FILE), "utf8")).toBe("one\nunused\n");
    },
    40_000,
  );
});
