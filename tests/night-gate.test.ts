// The Gate of the night: pull request, SonarQube verdict, decision and
// merge, on real local repositories, the existing fake GitHub helper and a
// local SonarQube server with the measured answers from the fixtures. The
// verdict part is injected, so the tests never need src/night/verdict.ts.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commitAll, git as benchGit } from "../src/bench/git.ts";
import { createGitHub } from "../src/gate/github.ts";
import { createSonar, type GateResult, type Sonar } from "../src/gate/sonar.ts";
import type { CheckResult } from "../src/referee/result.ts";
import type { Checked, Opened } from "../src/night/parts.ts";
import type { Place } from "../src/night/place.ts";
import { gateParts, type GateCard, type VerdictDecide } from "../src/night/real/gate.ts";
import { startFakeGitHub, type FakeGitHub } from "./helpers/fake-github.ts";
import sonarDuplications from "./fixtures/sonar/duplications.json" with { type: "json" };
import passedGate from "./fixtures/sonar/gate-1c11852-passed.json" with { type: "json" };
import refusedGate from "./fixtures/sonar/gate-9e8500c-refused.json" with { type: "json" };
import pullIssues from "./fixtures/sonar/issues-pull-11.json" with { type: "json" };

const TOKEN = "sup3r-secret-noctule-token";
const JOB = "till-change-price";
const GOAL = "Change the price of Oat milk to 2.10";
const CARD: GateCard = { id: JOB, goal: GOAL };

const HEARD: CheckResult = {
  check: "heard",
  state: "passed",
  sentence: "Enter and Space now do what a click does.",
  evidence: [],
  ms: 5,
};
const CHECKED: Checked = { results: [HEARD], verdict: "passed", reason: "" };

type Answer = { status?: number; body: unknown };
type Route = () => Answer;
type Site = { origin: string };

let root = "";
let place: Place;
const closers: (() => Promise<void>)[] = [];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "noctule-gate-"));
  const work = join(root, "checkout");
  mkdirSync(work, { recursive: true });
  git(work, ["init", "-b", "main"]);
  git(work, ["config", "user.name", "Noctule Tests"]);
  git(work, ["config", "user.email", "noctule@example.invalid"]);
  writeFileSync(join(work, "README.md"), "the app\n");
  void benchGit(work, ["add", "-A"]);
  void benchGit(work, ["commit", "-m", "the app as it is"]);
  place = {
    app: { id: "till", name: "Corner Till", url: "http://127.0.0.1:4173", shortcuts: [], edit: ["src/"], checks: [] },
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
});

afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  rmSync(root, { recursive: true, force: true });
  root = "";
});

function git(dir: string, args: string[]): string {
  const done = spawnSync("git", args, { cwd: dir });
  if (done.status !== 0) throw new Error(`git ${args.join(" ")}: ${done.stderr.toString()}`);
  return done.stdout.toString();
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
    "/api/project_pull_requests/list": () => ({ body: { pullRequests: [{ key: "1", commit: { sha: commit } }] } }),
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
function stubSonar(commit: string): Sonar {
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

function parts(fake: FakeGitHub | null, sonar: Sonar, decide?: VerdictDecide) {
  const tools: { github?: ReturnType<typeof createGitHub>; sonar: Sonar; decide?: VerdictDecide } = { sonar };
  if (fake !== null) {
    tools.github = createGitHub({
      repo: "octo/hello",
      token: TOKEN,
      api: fake.origin,
      gitBase: fake.origin,
      allowed: ["octo/hello"],
    });
  }
  if (decide !== undefined) tools.decide = decide;
  return gateParts(place, tools);
}

// The pull request the gate is working on, as the night holds it.
function opened(number: number): Opened {
  return { number, url: `https://github.invalid/octo/hello/pull/${number}` };
}

// The work folder's remote, its current commit, and a pull request with the
// job's branch open on the fake.
async function withPullRequest(): Promise<{ fake: FakeGitHub; sha: string; next: string }> {
  const fake = await startFake();
  git(place.work, ["remote", "add", "origin", `${fake.origin}/octo/hello.git`]);
  mkdirSync(join(place.work, "src"), { recursive: true });
  writeFileSync(join(place.work, "src", "price.js"), "2.10\n");
  void benchGit(place.work, ["add", "-A"]);
  const sha = await commitAll(place.work, "Change the price");
  git(place.work, ["switch", "-c", `noctule/${JOB}`]);
  await parts(fake, stubSonar(sha)).open(CARD, sha, CHECKED);
  // The remote base moves on while the pull request is open, as another
  // merged job would move it.
  git(place.work, ["switch", "main"]);
  writeFileSync(join(place.work, "later.txt"), "from another job\n");
  void benchGit(place.work, ["add", "-A"]);
  const next = await commitAll(place.work, "Another job merged");
  void benchGit(place.work, ["push", "origin", "main"]);
  git(place.work, ["switch", `noctule/${JOB}`]);
  return { fake, sha, next };
}

function ledger(entries: unknown[]): void {
  mkdirSync(place.night, { recursive: true });
  writeFileSync(join(place.night, "verdicts.jsonl"), `${entries.map((row) => JSON.stringify(row)).join("\n")}\n`);
}

describe("gateParts open", () => {
  it("pushes the branch and opens the pull request once; a second look finds it", async () => {
    const fake = await startFake();
    git(place.work, ["remote", "add", "origin", `${fake.origin}/octo/hello.git`]);
    const sha = (await commitAll(place.work, "Change the price")).trim();
    const first = await parts(fake, stubSonar(sha)).open(CARD, sha, CHECKED);
    expect(first.number).toBe(1);
    expect(fake.pull(1)?.title).toBe(GOAL);
    expect(fake.pull(1)?.body).toContain(`Noctule: ${JOB}`);
    expect(fake.pull(1)?.body).toContain("| sonarqube |");
    // The check the night has not run yet is unclear, never a pass.
    expect(fake.pull(1)?.body).toContain("| sonarqube | unclear |");
    const second = await parts(fake, stubSonar(sha)).open(CARD, sha, CHECKED);
    expect(second).toEqual(first);
    expect(fake.writes()).toBe(1);
  });

  it("the body tells what was wrong and what the Ear heard, when the card says", async () => {
    const fake = await startFake();
    git(place.work, ["remote", "add", "origin", `${fake.origin}/octo/hello.git`]);
    const sha = (await commitAll(place.work, "Change the price")).trim();
    const full = {
      id: JOB,
      goal: GOAL,
      cause: "The price field ignores the keyboard.",
      mustHear: ["Oat milk"],
      start: "/",
    } as GateCard;
    await parts(fake, stubSonar(sha)).open(full, sha, CHECKED);
    const body = fake.pull(1)?.body ?? "";
    expect(body).toContain("The price field ignores the keyboard.");
    expect(body).toContain("What the Ear heard before:** Oat milk");
    expect(body).toContain("| heard | passed |");
  });
});

describe("gateParts gate", () => {
  it("waits for exactly this commit and writes gate.json", async () => {
    const sha = git(place.work, ["rev-parse", "HEAD"]).trim();
    const site = await siteFor(sha, passedGate);
    const gate = await parts(null, sonarOf(site)).gate(opened(1), sha);
    expect(gate.state).toBe("passed");
    expect(gate.commit).toBe(sha);
    const saved = JSON.parse(readFileSync(join(place.night, "gate.json"), "utf8")) as GateResult;
    expect(saved.state).toBe("passed");
    expect(saved.commit).toBe(sha);
  });

  it("refuses in plain words, with the places of the copies", async () => {
    const sha = (await commitAll(place.work, "Change the price")).trim();
    const site = await siteFor(sha, refusedGate);
    const gate = await parts(null, sonarOf(site)).gate(opened(1), sha);
    expect(gate.state).toBe("refused");
    expect(gate.words.length).toBeGreaterThan(0);
    expect(gate.words.join(" ")).toContain("copies of other lines");
    const saved = JSON.parse(readFileSync(join(place.night, "gate.json"), "utf8")) as GateResult;
    expect(saved.words.length).toBeGreaterThan(0);
  });

  it("a commit the server never analysed is unclear, never a pass", async () => {
    const sha = git(place.work, ["rev-parse", "HEAD"]).trim();
    const site = await siteFor("9e8500c00000000000000000000000000000000a", passedGate);
    const gate = await parts(null, sonarOf(site)).gate(opened(1), sha);
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("never ours");
  });
});

describe("gateParts decide", () => {
  it("appends the sonarqube receipt and asks the verdict part", async () => {
    const sha = git(place.work, ["rev-parse", "HEAD"]).trim();
    const seen: { job: string; commit: string; results: CheckResult[]; ledgerFile: string }[] = [];
    const decide: VerdictDecide = (input) => {
      seen.push(input);
      return { word: "promote", sentence: "Merge it.", reasons: [], entry: {} };
    };
    const decided = await parts(null, stubSonar(sha), decide).decide(CARD, sha, CHECKED, stubSonar(sha).gateFor === undefined ? ({} as GateResult) : (await stubSonar(sha).gateFor({ pullRequest: 1, commit: sha })));
    expect(decided).toEqual({ word: "promote", sentence: "Merge it." });
    expect(seen[0]?.job).toBe(JOB);
    expect(seen[0]?.commit).toBe(sha);
    expect(seen[0]?.ledgerFile).toBe(join(place.night, "verdicts.jsonl"));
    const last = seen[0]?.results[seen[0].results.length - 1];
    expect(last?.check).toBe("sonarqube");
    expect(last?.state).toBe("passed");
    expect(last?.sentence).toContain("SonarQube passed");
  });

  it("a verdict for another commit is an unclear check, not a pass", async () => {
    const sha = git(place.work, ["rev-parse", "HEAD"]).trim();
    const other = "9e8500c00000000000000000000000000000000a";
    const seen: { results: CheckResult[] }[] = [];
    const decide: VerdictDecide = (input) => {
      seen.push(input);
      return { word: "needs_human", sentence: "A person looks.", reasons: [], entry: {} };
    };
    const gate = await stubSonar(other).gateFor({ pullRequest: 1, commit: other });
    await parts(null, stubSonar(other), decide).decide(CARD, sha, CHECKED, gate);
    const last = seen[0]?.results[seen[0].results.length - 1];
    expect(last?.state).toBe("unclear");
    expect(last?.sentence).toContain("not for");
  });
});

describe("gateParts merge", () => {
  it("merges when the last verdict for the commit said promote, and moves the base", async () => {
    const { fake, sha, next } = await withPullRequest();
    ledger([
      { commit: sha, word: "reject" },
      { commit: sha, word: "promote" },
    ]);
    const merged = await parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha);
    expect(fake.pull(1)?.merged).toBe(true);
    expect(merged.commit).toBe(next);
    expect(git(place.work, ["rev-parse", "refs/heads/main"]).trim()).toBe(next);
  });

  it("refuses to merge when the last verdict is not promote", async () => {
    const { fake, sha } = await withPullRequest();
    ledger([{ commit: sha, word: "reject" }]);
    await expect(parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha)).rejects.toThrow(/not promote/);
    expect(fake.pull(1)?.merged).toBe(false);
  });

  it("refuses to merge without a verdict at all", async () => {
    const { fake, sha } = await withPullRequest();
    await expect(parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha)).rejects.toThrow(/missing/);
    expect(fake.pull(1)?.merged).toBe(false);
  });

  it("a ledger line that is not an entry refuses the merge", async () => {
    const { fake, sha } = await withPullRequest();
    ledger([{ commit: sha, word: "promote" }, "not json"]);
    await expect(parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha)).rejects.toThrow(/ledger/);
    expect(fake.pull(1)?.merged).toBe(false);
  });

  it("a base that cannot fast-forward is refused, never forced", async () => {
    const { fake, sha } = await withPullRequest();
    // A remote main with a different history: a root commit of its own.
    const other = join(root, "other");
    mkdirSync(other, { recursive: true });
    git(other, ["clone", `${fake.origin}/octo/hello.git`, "."]);
    git(other, ["config", "user.name", "Noctule Tests"]);
    git(other, ["config", "user.email", "noctule@example.invalid"]);
    git(other, ["checkout", "--orphan", "divergent"]);
    writeFileSync(join(other, "divergent.txt"), "from another history\n");
    void benchGit(other, ["add", "-A"]);
    const diverged = await commitAll(other, "A divergent history");
    void benchGit(other, ["push", "origin", "divergent:refs/heads/main"]);
    expect(diverged).not.toBe("");
    ledger([{ commit: sha, word: "promote" }]);
    await expect(parts(fake, stubSonar(sha)).merge(CARD, opened(1), sha)).rejects.toThrow(/fast-forward/);
  });
});
