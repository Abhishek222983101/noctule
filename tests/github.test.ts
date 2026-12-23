// Tests for src/gate/github.ts against tests/helpers/fake-github.ts, a real
// http server that keeps state, can fail at a chosen moment, and counts every
// write. Every test gets its own fake, its own repositories, and cleans up.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { commitAll, git } from "../src/bench/git.ts";
import { CHECKS, type CheckId, type CheckState } from "../src/canon.ts";
import { bodyFor, createGitHub, type GitHub, type GitHubOptions } from "../src/gate/github.ts";
import { type FakeGitHub, startFakeGitHub } from "./helpers/fake-github.ts";

const TOKEN = "sup3r-secret-noctule-token";
const BRANCH = "noctule/test-job-here";

const dirs: string[] = [];
const fakes: FakeGitHub[] = [];

afterEach(async () => {
  for (const fake of fakes.splice(0)) await fake.close();
  while (dirs.length > 0) {
    const dir = dirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

function startFake(): Promise<FakeGitHub> {
  return startFakeGitHub().then((fake) => {
    fakes.push(fake);
    return fake;
  });
}

function gate(fake: FakeGitHub, options: Partial<GitHubOptions> = {}): GitHub {
  return createGitHub({
    repo: "octo/hello",
    token: TOKEN,
    api: fake.origin,
    gitBase: fake.origin,
    allowed: ["octo/hello"],
    ...options,
  });
}

// A local repository whose origin is a repository on the fake.
async function localRepo(fake: FakeGitHub, remotePath = "/octo/hello.git"): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "noctule-github-test-"));
  dirs.push(dir);
  await git(dir, ["init", "-b", "main"]);
  await git(dir, ["config", "user.name", "Noctule Tests"]);
  await git(dir, ["config", "user.email", "noctule@example.invalid"]);
  await git(dir, ["remote", "add", "origin", `${fake.origin}${remotePath}`]);
  return dir;
}

async function commit(dir: string, name: string, text: string, message: string): Promise<string> {
  writeFileSync(join(dir, name), text);
  return commitAll(dir, message);
}

const caught = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    (value) => value,
    (error: unknown) => error,
  );

describe("gate github: pushBranch", () => {
  it("refuses a repository that is not owner/name at once", () => {
    expect(() => createGitHub({ repo: "nope", token: TOKEN, allowed: ["octo/hello"] })).toThrow(
      /owner\/name/,
    );
  });

  it("refuses another repository before any request", () => {
    expect(() =>
      createGitHub({
        repo: "octo/other",
        token: TOKEN,
        api: "http://127.0.0.1:9",
        allowed: ["octo/hello"],
      }),
    ).toThrow(/not in the allowed list/);
  });

  it("pushes a new branch once; the second run finds it there", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    expect(await github.pushBranch(dir, BRANCH, sha)).toEqual({ made: true });
    expect(await github.pushBranch(dir, BRANCH, sha)).toEqual({ made: false });
    expect(await fake.branchHead("octo", "hello", BRANCH)).toBe(sha);
    expect(fake.writes()).toBe(1);
    // The remote is an ancestor: a normal push.
    const second = await commit(dir, "page.md", "one\ntwo\n", "Second");
    expect(await github.pushBranch(dir, BRANCH, second)).toEqual({ made: true });
    expect(fake.writes()).toBe(2);
  });

  it("refuses other branch names before any request", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await expect(github.pushBranch(dir, "main", sha)).rejects.toThrow(/must start with "noctule\/"/);
    await expect(github.pushBranch(dir, "noctule/-evil", sha)).rejects.toThrow();
    await expect(github.pushBranch(dir, "noctule/../escape", sha)).rejects.toThrow();
    expect(fake.writes()).toBe(0);
  });

  it("refuses a git folder whose origin is another repository", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake, "/octo/other.git");
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await expect(github.pushBranch(dir, BRANCH, sha)).rejects.toThrow(/the remote of/);
    expect(fake.writes()).toBe(0);
    expect(fake.requests("/octo/other.git")).toBe(0);
  });

  it("refuses a remote that has commits of its own; never force", async () => {
    const fake = await startFake();
    const dirA = await localRepo(fake);
    const shaA = await commit(dirA, "a.md", "from a\n", "From a");
    const github = gate(fake);
    expect(await github.pushBranch(dirA, BRANCH, shaA)).toEqual({ made: true });
    const dirB = await localRepo(fake);
    const shaB = await commit(dirB, "b.md", "from b\n", "From b");
    await expect(github.pushBranch(dirB, BRANCH, shaB)).rejects.toThrow(/not an ancestor/);
    expect(fake.writes()).toBe(1);
    expect(await fake.branchHead("octo", "hello", BRANCH)).toBe(shaA);
  });

  it("the push happened but the answer was lost: the second run finds it", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    fake.failWith({
      method: "POST",
      pathIncludes: "/git-receive-pack",
      occurrence: 1,
      action: "drop-after-write",
    });
    expect(await github.pushBranch(dir, BRANCH, sha)).toEqual({ made: false });
    fake.clearFailures();
    expect(await github.pushBranch(dir, BRANCH, sha)).toEqual({ made: false });
    expect(fake.writes()).toBe(1);
    expect(await fake.branchHead("octo", "hello", BRANCH)).toBe(sha);
  });

  it("the token travels in a header and nowhere else", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    const encoded = Buffer.from(`x-access-token:${TOKEN}`).toString("base64");
    expect(fake.authHeaders().some((header) => header.includes(encoded))).toBe(true);
    expect(await git(dir, ["config", "--local", "--list"])).not.toContain(TOKEN);
    expect(await git(dir, ["remote", "get-url", "origin"])).not.toContain(TOKEN);
    const error = await caught(github.pushBranch(dir, "main", sha));
    expect(String(error)).not.toContain(TOKEN);
  });
});

describe("gate github: openPullRequest", () => {
  it("opens the pull request once; the second run finds it", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    const input = {
      branch: BRANCH,
      base: "main",
      title: "Noctule: fix test-job-here",
      body: "What was wrong.",
    };
    const first = await github.openPullRequest(input);
    expect(first).toMatchObject({ made: true, number: 1 });
    expect(first.url).toContain("/pull/1");
    const again = await github.openPullRequest(input);
    expect(again).toMatchObject({ made: false, number: 1 });
    expect(fake.writes()).toBe(2);
  });

  it("a closed, unmerged pull request is not reused", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    const input = { branch: BRANCH, base: "main", title: "t", body: "b" };
    await github.openPullRequest(input);
    fake.closePullRequest(1);
    expect(await github.openPullRequest(input)).toMatchObject({ made: true, number: 2 });
  });

  it("the pull request was opened but the answer was lost: the second run finds it", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    const input = { branch: BRANCH, base: "main", title: "t", body: "b" };
    fake.failWith({ method: "POST", pathIncludes: "/pulls", occurrence: 1, action: "drop-after-write" });
    expect(await github.openPullRequest(input)).toMatchObject({ made: false, number: 1 });
    fake.clearFailures();
    expect(await github.openPullRequest(input)).toMatchObject({ made: false, number: 1 });
    expect(fake.writes()).toBe(2);
  });

  it("opening a pull request for a branch that was never pushed fails", async () => {
    const fake = await startFake();
    const github = gate(fake);
    const error = await caught(
      github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: "b" }),
    );
    expect(String(error)).toMatch(/failed|does not exist/);
    expect(fake.writes()).toBe(0);
  });
});

describe("gate github: merge", () => {
  it("merges with the checked sha; the second run finds it merged", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    await github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: "b" });
    expect(await github.merge(1, sha)).toEqual({ made: true });
    expect(await github.merge(1, sha)).toEqual({ made: false });
    expect(fake.writes()).toBe(3);
    expect(fake.pull(1)).toMatchObject({ merged: true });
  });

  it("the merge happened but the answer was lost: the second run finds it", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    await github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: "b" });
    fake.failWith({ method: "PUT", pathIncludes: "/merge", occurrence: 1, action: "drop-after-write" });
    expect(await github.merge(1, sha)).toEqual({ made: false });
    fake.clearFailures();
    expect(await github.merge(1, sha)).toEqual({ made: false });
    expect(fake.writes()).toBe(3);
  });

  it("merging with a head that has moved is refused before any write", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    await github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: "b" });
    const moved = await commit(dir, "page.md", "one\ntwo\n", "Second");
    expect(await github.pushBranch(dir, BRANCH, moved)).toEqual({ made: true });
    await expect(github.merge(1, sha)).rejects.toThrow(/head of pull request #1/);
    expect(fake.writes()).toBe(3);
    expect(await github.merge(1, moved)).toEqual({ made: true });
  });

  it("not mergeable yet: it asks again", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake, { mergeablePollMs: 100 });
    await github.pushBranch(dir, BRANCH, sha);
    await github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: "b" });
    fake.makeNotMergeableYet(1, 2);
    const started = Date.now();
    expect(await github.merge(1, sha)).toEqual({ made: true });
    expect(Date.now() - started).toBeGreaterThanOrEqual(180);
  });

  it("not mergeable for good is an error, never a merge", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake, { mergeableWaitMs: 700, mergeablePollMs: 100 });
    await github.pushBranch(dir, BRANCH, sha);
    await github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: "b" });
    fake.makeNotMergeableYet(1, 1_000_000);
    await expect(github.merge(1, sha)).rejects.toThrow(/not mergeable/);
    expect(fake.writes()).toBe(2);
  });
});

describe("gate github: bodyFor", () => {
  const allPassed = (): Record<CheckId, CheckState> => ({
    heard: "passed",
    saved: "passed",
    variation: "passed",
    red_without: "passed",
    looks_same: "passed",
    own_tests: "passed",
    sonarqube: "passed",
  });

  it("page text cannot make links, mentions or html", () => {
    const body = bodyFor({
      job: "test-job-here",
      whatWasWrong: "@eviluser says press [this](http://evil.example) and <script>alert(1)</script>",
      heardBefore: "before @ear",
      heardAfter: "after",
      checks: allPassed(),
      howToRepeat: "see https://noctule.example/repeat",
    });
    expect(body).not.toContain("@eviluser");
    expect(body).not.toContain("[this]");
    expect(body).not.toContain("](http");
    expect(body).not.toContain("http://");
    expect(body).not.toContain("https://");
    expect(body).not.toContain("<script>");
    expect(body).toContain("@\u200b");
    for (const check of CHECKS) {
      expect(body).toContain(`| ${check.id} |`);
    }
    expect(body.match(/\| passed \|/g)?.length).toBe(7);
  });

  it("the body of the opened pull request is the text as sent", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    const text = bodyFor({
      job: "test-job-here",
      whatWasWrong: "@eviluser did it",
      heardBefore: "before",
      heardAfter: "after",
      checks: allPassed(),
      howToRepeat: "npm test",
    });
    await github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: text });
    expect(fake.pull(1)?.body).toBe(text);
  });

  it("issue references, back-ticks, pipes and line breaks in page text are broken", () => {
    const body = bodyFor({
      job: "test-job-here",
      whatWasWrong: "fixes #12 and GH-12\n## injected\n| p | `c` @u",
      heardBefore: "b",
      heardAfter: "a",
      checks: allPassed(),
      howToRepeat: "npm test",
    });
    expect(body).not.toContain("fixes #12");
    expect(body).not.toContain("GH-12");
    expect(body).not.toMatch(/^## injected/m);
    expect(body).toContain("&#124;");
    expect(body).not.toContain("| p |");
    expect(body).not.toContain("`c`");
    expect(body).toContain("#\u200b");
    expect(body).toContain("GH-\u200b");
    expect(body).toContain("@\u200b");
  });
});

describe("gate github: only our own place, with full ids", () => {
  it("refuses a remote whose host, repository, pushurl or scheme differs", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await git(dir, ["remote", "set-url", "origin", "https://evil.example/octo/hello.git"]);
    await expect(github.pushBranch(dir, BRANCH, sha)).rejects.toThrow(/evil\.example/);
    await git(dir, ["remote", "set-url", "origin", "http://evil.example/octo/hello.git"]);
    await expect(github.pushBranch(dir, BRANCH, sha)).rejects.toThrow(/plain http/);
    await git(dir, ["remote", "set-url", "origin", `${fake.origin}/octo/other.git`]);
    await expect(github.pushBranch(dir, BRANCH, sha)).rejects.toThrow(/octo\/other, not octo\/hello/);
    await git(dir, ["remote", "set-url", "origin", `${fake.origin}/octo/hello.git`]);
    await git(dir, ["remote", "set-url", "--push", "origin", "https://evil.example/octo/hello.git"]);
    await expect(github.pushBranch(dir, BRANCH, sha)).rejects.toThrow(/evil\.example/);
    expect(fake.writes()).toBe(0);
    expect(fake.requests("/octo/hello.git")).toBe(0);
  });

  it("refuses plain http as gitBase away from 127.0.0.1", () => {
    expect(() =>
      createGitHub({
        repo: "octo/hello",
        token: TOKEN,
        allowed: ["octo/hello"],
        gitBase: "http://evil.example",
      }),
    ).toThrow(/plain http/);
  });

  it("accepts a scp-style address of the same place and pushes to the address it built itself", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const scp = `noctule@${fake.origin.replace("http://", "")}:octo/hello.git`;
    await git(dir, ["remote", "set-url", "origin", scp]);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    expect(await github.pushBranch(dir, BRANCH, sha)).toEqual({ made: true });
    expect(fake.authHeaders().length).toBeGreaterThan(0);
    expect(await fake.branchHead("octo", "hello", BRANCH)).toBe(sha);
  });

  it("a conflict is refused at once, without trying the merge", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    await github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: "b" });
    fake.makeConflicting(1);
    await expect(github.merge(1, sha)).rejects.toThrow(/conflict/);
    expect(fake.writes()).toBe(2);
  });

  it("a short commit id is refused, in the call and in the answers", async () => {
    const fake = await startFake();
    const dir = await localRepo(fake);
    const sha = await commit(dir, "page.md", "one\n", "First");
    const github = gate(fake);
    await github.pushBranch(dir, BRANCH, sha);
    await github.openPullRequest({ branch: BRANCH, base: "main", title: "t", body: "b" });
    await expect(github.merge(1, sha.slice(0, 7))).rejects.toThrow(/40-character/);
    await expect(github.pushBranch(dir, BRANCH, sha.slice(0, 7))).rejects.toThrow(/40-character/);
    fake.sabotagePullHead(1, "abc1234");
    const input = { branch: BRANCH, base: "main", title: "t", body: "b" };
    await expect(github.openPullRequest(input)).rejects.toThrow(/40-character/);
    await expect(github.merge(1, sha)).rejects.toThrow(/40-character/);
  });
});
