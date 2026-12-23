// The Gate of the night: pull request, SonarQube verdict, the verdict part's
// decision, and the merge, on real local repositories, the existing fake
// GitHub helper and a local SonarQube server with the measured answers from
// the fixtures. The verdicts are the real ones: decide() writes the ledger,
// and merge reads it back. Every git call here is asynchronous: the fake
// GitHub server lives in this process, and a synchronous git would wait for
// a server that can never answer.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commitAll, git as runGitCmd } from "../src/bench/git.ts";
import { createGitHub } from "../src/gate/github.ts";
import { createSonar, type GateResult, type Sonar } from "../src/gate/sonar.ts";
import type { Checked, Opened } from "../src/night/parts.ts";
import type { Place } from "../src/night/place.ts";
import { checkFromGate, type GateCard, gateParts } from "../src/night/real/gate.ts";
import { lastWord } from "../src/night/verdict.ts";
import type { CheckResult } from "../src/referee/result.ts";
import sonarDuplications from "./fixtures/sonar/duplications.json" with { type: "json" };
import passedGate from "./fixtures/sonar/gate-1c11852-passed.json" with { type: "json" };
import refusedGate from "./fixtures/sonar/gate-9e8500c-refused.json" with { type: "json" };
import pullIssues from "./fixtures/sonar/issues-pull-11.json" with { type: "json" };
import { type FakeGitHub, startFakeGitHub } from "./helpers/fake-github.ts";

const TOKEN = "sup3r-secret-noctule-token";
const JOB = "till-change-price";
const GOAL = "Change the price of Oat milk to 2.10";
const CARD: GateCard = { id: JOB, goal: GOAL };

// Six checks passed, as the referee and the eye leave them; the seventh, the
// gate's own, comes from the GateResult.
const SIX_PASSED: Checked = {
  results: (["heard", "saved", "variation", "red_without", "looks_same", "own_tests"] as const).map(
    (check): CheckResult => ({
      check,
      state: "passed",
      sentence: `${check} passed.`,
      evidence: [`evidence/${check}.txt`],
      ms: 5,
    }),
  ),
  verdict: "passed",
  reason: "",
};

type Answer = { status?: number; body: unknown };
type Route = () => Answer;
type Site = { origin: string };

let root = "";
let place: Place;
const closers: (() => Promise<void>)[] = [];

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "noctule-gate-"));
  const work = join(root, "checkout");
  mkdirSync(work, { recursive: true });
  await git(work, ["init", "-b", "main"]);
  await git(work, ["config", "user.name", "Noctule Tests"]);
  await git(work, ["config", "user.email", "noctule@example.invalid"]);
  writeFileSync(join(work, "README.md"), "the app\n");
  await commitAll(work, "the app as it is");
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
    night: join(root, "night"),
    config: {
      repo: "octo/hello",
      base: "main",
      sonar: { project: "noctule-test", organization: "noctule-org" },
      models: {
        hands: { model: "m", baseUrl: "https://api.example.test/v1", keyEnv: "NIGHT_KEY" },
        handsStrong: { model: "m", baseUrl: "https://api.example.test/v1", keyEnv: "NIGHT_KEY" },
        ear: { model: "m", baseUrl: "https://api.example.test/v1", keyEnv: "EAR_KEY" },
      },
    },
    env: { GITHUB_TOKEN: TOKEN, SONAR_TOKEN: "n0ctule-test-token" },
  };
  // The six passes name their proof files under the night folder; the proof
  // has to be on the disk for a verdict to promote.
  mkdirSync(join(place.night, "evidence"), { recursive: true });
  for (const check of ["heard", "saved", "variation", "red_without", "looks_same", "own_tests"]) {
    writeFileSync(join(place.night, "evidence", `${check}.txt`), "proof\n");
  }
});

afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  rmSync(root, { recursive: true, force: true });
  root = "";
});

// The gate step writes the proof of the sonarqube receipt into the night
// folder; a test that calls decide directly writes it here first.
function writeGateFile(sha: string): void {
  mkdirSync(join(place.night, "gates"), { recursive: true });
  writeFileSync(join(place.night, "gates", `${sha}.json`), "the gate said OK\n");
}

// Git without a shell and without prompts, asynchronous, so the http servers
// of this process keep answering while git works.
async function git(dir: string, args: string[]): Promise<string> {
  try {
    return await runGitCmd(dir, args);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`git ${args.join(" ")}: ${why}`);
  }
}

async function startFake(): Promise<FakeGitHub> {
  const fake = await startFakeGitHub();
  closers.push(() => fake.close());
  return fake;
}

// A local http server that answers the SonarQube paths with what its routes
// say, in the measured shape of the fixtures.
async function startSite(routes: Record<string, Route>): Promise<Site> {
  const server = createServer((request, response) => {
    void handle(request, response);
  });
  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    const route = routes[path];
    if (route === undefined) {
      response.writeHead(404, { "content-type": "application/json; charset=utf-8" });
      response.end("{}");
      return;
    }
    const answer = await route();
    response.writeHead(answer.status ?? 200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(answer.body));
  }
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  closers.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  const address = server.address();
  const port = address !== null && typeof address === "object" ? address.port : 0;
  return { origin: `http://127.0.0.1:${port}` };
}

// The SonarQube client against a site, with waits of 1 ms instead of the
// night's, and the pull request list naming the commit named here.
function siteFor(commit: string, status: unknown): Promise<Site> {
  return startSite({
    "/api/project_pull_requests/list": () => ({
      body: { pullRequests: [{ key: "1", commit: { sha: commit } }] },
    }),
    "/api/qualitygates/project_status": () => ({ body: status }),
    "/api/issues/search": () => ({ body: pullIssues }),
    "/api/duplications/show": () => ({ body: sonarDuplications }),
  });
}

function sonarOf(site: Site): Sonar {
  return createSonar({
    project: "noctule-test",
    organization: "noctule-org",
    api: `${site.origin}/api`,
    pollMs: 1,
    waitMs: 200,
    timeoutMs: 200,
    token: "n0ctule-test-token",
  });
}

// A SonarQube stand-in without a server, for the tests that need one fixed
// verdict for a named commit.
function stubSonar(_commit: string): Sonar {
  return {
    gateFor: async (input) => ({
      commit: input.commit,
      pullRequest: String(input.pullRequest),
      status: "OK",
      state: "passed",
      conditions: [],
      words: [],
      checkedAt: new Date().toISOString(),
    }),
    conditions: async () => [],
    issues: async () => [],
    duplicatedBlocks: async () => [],
  };
}

function parts(fake: FakeGitHub | null, sonar: Sonar) {
  const tools: { github?: ReturnType<typeof createGitHub>; sonar: Sonar } = { sonar };
  if (fake !== null) {
    tools.github = createGitHub({
      repo: "octo/hello",
      token: TOKEN,
      api: fake.origin,
      gitBase: fake.origin,
      allowed: ["octo/hello"],
      mergeableWaitMs: 1_000,
      mergeablePollMs: 10,
    });
  }
  return gateParts(place, tools);
}

// The pull request the gate is working on, as the night holds it.
function opened(number: number): Opened {
  return { number, url: `https://github.invalid/octo/hello/pull/${number}` };
}

// The Ear's recording before the job, as the Ear's part leaves it.
function earBefore(phrases: string[]): void {
  mkdirSync(join(place.night, "jobs", JOB, "before"), { recursive: true });
  writeFileSync(
    join(place.night, "jobs", JOB, "before", "ear.jsonl"),
    `${phrases.map((said, i) => JSON.stringify({ i: i + 1, key: "Tab", said, ms: 10, driver: "orca" })).join("\n")}\n`,
  );
}

// A change in the work folder, committed.
async function commit(
  name: string,
  text: string,
  message: string,
  trailers: Record<string, string> = {},
): Promise<string> {
  writeFileSync(join(place.work, name), text);
  await runGitCmd(place.work, ["add", "-A"]);
  return commitAll(place.work, message, trailers);
}

// A commit that names its job and try, as the Hands' commit does.
async function tryCommit(tryNumber: number): Promise<string> {
  return commit("price.js", "2.10\n", "Change the price", { "Noctule-Try": `${JOB}/${tryNumber}.1` });
}

// The work folder's remote, its commit, and a pull request with the job's
// branch open on the fake.
async function withPullRequest(): Promise<{ fake: FakeGitHub; sha: string; next: string }> {
  const fake = await startFake();
  await git(place.work, ["remote", "add", "origin", `${fake.origin}/octo/hello.git`]);
  mkdirSync(join(place.work, "src"), { recursive: true });
  const sha = await commit("src/price.js", "2.10\n", "Change the price");
  await git(place.work, ["switch", "-c", `noctule/${JOB}`]);
  const gate = parts(fake, stubSonar(sha));
  await gate.open(CARD, sha, SIX_PASSED);
  writeGateFile(sha);
  const verdict = await gate.decide(
    CARD,
    sha,
    SIX_PASSED,
    await stubSonar(sha).gateFor({ pullRequest: 1, commit: sha }),
  );
  expect(verdict.word).toBe("promote");
  await git(place.work, ["switch", "main"]);
  writeFileSync(join(place.work, "later.txt"), "from another job\n");
  await runGitCmd(place.work, ["add", "-A"]);
  const next = await commitAll(place.work, "Another job merged");
  await git(place.work, ["push", "origin", "main"]);
  await git(place.work, ["switch", `noctule/${JOB}`]);
  return { fake, sha, next };
}

function ledgerLines(): string[] {
  return readFileSync(join(place.night, "verdicts.jsonl"), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");
}

describe("gateParts open", () => {
  it("pushes the branch and opens the pull request once; a second look finds it", async () => {
    const fake = await startFake();
    await git(place.work, ["remote", "add", "origin", `${fake.origin}/octo/hello.git`]);
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    const first = await parts(fake, stubSonar(sha)).open(CARD, sha, SIX_PASSED);
    expect(first.number).toBe(1);
    expect(fake.pull(1)?.title).toBe(GOAL);
    expect(fake.pull(1)?.body).toContain(`Noctule: ${JOB}`);
    // What the night never heard is said so, never claimed.
    expect(fake.pull(1)?.body).toContain("What the Ear heard before:** not recorded");
    expect(fake.pull(1)?.body).toContain("Nobody could finish this without a mouse");
    expect(fake.pull(1)?.body).toMatch(/sonarqube.*unclear/);
    const writes = fake.writes();
    const second = await parts(fake, stubSonar(sha)).open(CARD, sha, SIX_PASSED);
    expect(second).toEqual(first);
    // The branch is there and the pull request is found: nothing is written
    // again.
    expect(fake.writes()).toBe(writes);
  }, 15_000);

  it("the body carries what the Ear really heard, and the cause file", async () => {
    const fake = await startFake();
    await git(place.work, ["remote", "add", "origin", `${fake.origin}/octo/hello.git`]);
    earBefore(["Amount for Oat milk, edit text", "one", "two", "three", "four"]);
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    const full = {
      id: JOB,
      goal: GOAL,
      cause: "src/price.js",
      mustHear: ["Never claimed"],
      start: "/",
    } as GateCard;
    await parts(fake, stubSonar(sha)).open(full, sha, SIX_PASSED);
    const body = fake.pull(1)?.body ?? "";
    expect(body).toContain("What the Ear heard before:** two; three; four");
    expect(body).toContain("src/price");
    expect(body).not.toContain("Never claimed");
    expect(body).toMatch(/heard.*passed/);
  }, 15_000);

  it("the Ear's silence is recorded as what it is, with the key that was pressed", async () => {
    const fake = await startFake();
    await git(place.work, ["remote", "add", "origin", `${fake.origin}/octo/hello.git`]);
    earBefore([
      "Price, edit text",
      "one",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
      "eight",
      "nine",
      "ten",
      "eleven",
    ]);
    // The last line is a key press Orca said nothing about.
    const file = join(place.night, "jobs", JOB, "before", "ear.jsonl");
    const lines = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.trim() !== "");
    lines.push(JSON.stringify({ i: 13, key: "Tab", said: "", ms: 10, driver: "orca" }));
    writeFileSync(file, `${lines.join("\n")}\n`);
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    await parts(fake, stubSonar(sha)).open(CARD, sha, SIX_PASSED);
    const body = fake.pull(1)?.body ?? "";
    // The colon is escaped in the pull request body; the words are there.
    expect(body).toContain("What the Ear heard before:** ten; eleven; Tab");
    expect(body).toContain("(silence)");
  }, 15_000);

  it("a recording with a line that is not JSON says so, never claims silence", async () => {
    const fake = await startFake();
    await git(place.work, ["remote", "add", "origin", `${fake.origin}/octo/hello.git`]);
    earBefore(["Price, edit text"]);
    const file = join(place.night, "jobs", JOB, "before", "ear.jsonl");
    writeFileSync(file, `${readFileSync(file, "utf8")}not json\n`);
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    await parts(fake, stubSonar(sha)).open(CARD, sha, SIX_PASSED);
    expect(fake.pull(1)?.body).toContain("What the Ear heard before:** not recorded");
  }, 15_000);
});

describe("gateParts gate", () => {
  it("waits for exactly this commit and writes gate.json beside the others", async () => {
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    const site = await siteFor(sha, passedGate);
    const gate = await parts(null, sonarOf(site)).gate(opened(1), sha);
    expect(gate.state).toBe("passed");
    expect(gate.commit).toBe(sha);
    const saved = JSON.parse(readFileSync(join(place.night, "gates", `${sha}.json`), "utf8")) as GateResult;
    expect(saved.state).toBe("passed");
    expect(saved.commit).toBe(sha);
  }, 15_000);

  it("a commit with the try trailer writes gate.json in its try folder", async () => {
    const sha = await tryCommit(2);
    const site = await siteFor(sha, passedGate);
    await parts(null, sonarOf(site)).gate(opened(1), sha);
    expect(readFileSync(join(place.night, "jobs", JOB, "try-2", "gate.json"), "utf8")).toContain("passed");
  }, 15_000);

  it("refuses in plain words, with the places of the copies", async () => {
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    const site = await siteFor(sha, refusedGate);
    const gate = await parts(null, sonarOf(site)).gate(opened(1), sha);
    expect(gate.state).toBe("refused");
    expect(gate.words.length).toBeGreaterThan(0);
    expect(gate.words.join(" ")).toContain("copies of other lines");
    const saved = JSON.parse(readFileSync(join(place.night, "gates", `${sha}.json`), "utf8")) as GateResult;
    expect(saved.words.length).toBeGreaterThan(0);
  }, 15_000);

  it("a commit the server never analysed is unclear, never a pass", async () => {
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    const site = await siteFor("9e8500c00000000000000000000000000000000a", passedGate);
    const gate = await parts(null, sonarOf(site)).gate(opened(1), sha);
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("never ours");
  }, 15_000);
});

describe("gateParts decide", () => {
  it("asks the verdict part with all seven checks, the gate's own among them", async () => {
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    const sonar = stubSonar(sha);
    writeGateFile(sha);
    const decided = await parts(null, sonar).decide(
      CARD,
      sha,
      SIX_PASSED,
      await sonar.gateFor({ pullRequest: 1, commit: sha }),
    );
    expect(decided.word).toBe("promote");
    expect(decided.sentence).not.toBe("");
    // The ledger holds the verdict, under the commit.
    expect(lastWord(join(place.night, "verdicts.jsonl"), sha)).toBe("promote");
    expect(ledgerLines().join("\n")).toContain(sha);
  }, 15_000);

  it("a failed check is not merged on: the verdict refuses", async () => {
    const sha = (await commit("price.js", "2.10\n", "Change the price")).trim();
    const failed: Checked = {
      results: SIX_PASSED.results.map((row) => (row.check === "saved" ? { ...row, state: "failed" } : row)),
      verdict: "failed",
      reason: "the saved value is not there after a reload",
    };
    const sonar = stubSonar(sha);
    const decided = await parts(null, sonar).decide(
      CARD,
      sha,
      failed,
      await sonar.gateFor({ pullRequest: 1, commit: sha }),
    );
    expect(decided.word).not.toBe("promote");
    expect(lastWord(join(place.night, "verdicts.jsonl"), sha)).toBe(decided.word);
  }, 15_000);

  it("the gate's receipt is named the way the night log names files", async () => {
    const sha = await tryCommit(2);
    const gate = await stubSonar(sha).gateFor({ pullRequest: 1, commit: sha });
    const check = checkFromGate(gate, sha, "jobs/till-change-price/try-2/gate.json");
    expect(check.check).toBe("sonarqube");
    expect(check.evidence[0]).toBe("jobs/till-change-price/try-2/gate.json");
  }, 15_000);
});

describe("gateParts merge", () => {
  it("merges on promote, and leaves the working copy on the base, clean", async () => {
    const { fake, sha, next } = await withPullRequest();
    const merged = await parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha);
    expect(fake.pull(1)?.merged).toBe(true);
    expect(merged.commit).toBe(next);
    expect((await git(place.work, ["branch", "--show-current"])).trim()).toBe("main");
    expect((await git(place.work, ["rev-parse", "HEAD"])).trim()).toBe(next);
    expect((await git(place.work, ["status", "--porcelain"])).trim()).toBe("");
  }, 15_000);

  it("called again after a cut, it merges nothing twice and answers the same", async () => {
    const { fake, sha, next } = await withPullRequest();
    const once = await parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha);
    const writes = fake.writes();
    const again = await parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha);
    expect(again).toEqual(once);
    expect(again.commit).toBe(next);
    expect(fake.writes()).toBe(writes);
  }, 15_000);

  it("refuses to merge when the verdict is not promote", async () => {
    const { fake } = await withPullRequest();
    const other = "9e8500c00000000000000000000000000000000a";
    await expect(parts(fake, stubSonar(other)).merge(CARD, opened(1), other)).rejects.toThrow(
      /not promote|missing/,
    );
    expect(fake.pull(1)?.merged).toBe(false);
  }, 15_000);

  it("a broken ledger is never a reason to merge", async () => {
    const { fake, sha } = await withPullRequest();
    // A second, different verdict gives the chain something to break.
    const other = "9e8500c00000000000000000000000000000000a";
    const sonar = stubSonar(other);
    writeGateFile(other);
    await parts(null, sonar).decide(
      CARD,
      other,
      SIX_PASSED,
      await sonar.gateFor({ pullRequest: 1, commit: other }),
    );
    expect(ledgerLines().length).toBe(2);
    // Delete the first entry: the second's chain no longer holds.
    writeFileSync(join(place.night, "verdicts.jsonl"), `${ledgerLines().slice(1).join("\n")}\n`);
    await expect(parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha)).rejects.toThrow(/broken/);
    expect(fake.pull(1)?.merged).toBe(false);
  }, 15_000);

  it("a base that cannot fast-forward is refused, never forced", async () => {
    const { fake, sha } = await withPullRequest();
    // A remote main with a different history: a root commit of its own.
    const other = join(root, "other");
    mkdirSync(other, { recursive: true });
    await git(other, ["clone", `${fake.origin}/octo/hello.git`, "."]);
    await git(other, ["config", "user.name", "Noctule Tests"]);
    await git(other, ["config", "user.email", "noctule@example.invalid"]);
    await git(other, ["checkout", "--orphan", "divergent"]);
    writeFileSync(join(other, "divergent.txt"), "from another history\n");
    const diverged = await commitAll(other, "A divergent history");
    // The force is the test's way of seeding a divergent remote; the gate
    // itself never forces.
    await git(other, ["push", "--force", "origin", "divergent:refs/heads/main"]);
    expect(diverged).not.toBe("");
    await expect(parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha)).rejects.toThrow(/fast-forward/);
  }, 15_000);
});
