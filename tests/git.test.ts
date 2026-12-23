// Tests for src/bench/git.ts. Every test gets its own repository in a fresh
// temporary folder and cleans it up. Nothing here runs through a shell.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  changedFiles,
  commitAll,
  diff,
  git,
  head,
  isClean,
  switchTo,
  uncommittedFiles,
} from "../src/bench/git.ts";

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length > 0) {
    const dir = dirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

// A fresh repository per test, with an identity so commits can be made.
async function newRepo(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "noctule-git-test-"));
  dirs.push(dir);
  await git(dir, ["init", "-b", "main"]);
  await git(dir, ["config", "user.name", "Noctule Tests"]);
  await git(dir, ["config", "user.email", "noctule@example.invalid"]);
  return dir;
}

function write(dir: string, name: string, text: string): void {
  writeFileSync(join(dir, name), text);
}

const sorted = (list: string[]) => [...list].sort();

describe("bench git", () => {
  it("commitAll stages everything, commits and answers the new head with trailers", async () => {
    const dir = await newRepo();
    write(dir, "page.md", "first\n");
    const first = await commitAll(dir, "Add the page", {
      "Noctule-Job": "test-job-here",
      "Noctule-Try": "1",
    });
    expect(await isClean(dir)).toBe(true);
    expect(await head(dir)).toBe(first);
    const text = await git(dir, ["log", "-1", "--format=%B"]);
    expect(text).toContain("Add the page");
    expect(text).toContain("Noctule-Job: test-job-here");
    expect(text).toContain("Noctule-Try: 1");
  });

  it("isClean, changedFiles and diff see the next commit", async () => {
    const dir = await newRepo();
    write(dir, "one.txt", "one\n");
    const first = await commitAll(dir, "First");
    write(dir, "one.txt", "one changed\n");
    write(dir, "two.txt", "two\n");
    const second = await commitAll(dir, "Second");
    expect(await isClean(dir)).toBe(true);
    write(dir, "three.txt", "three\n");
    expect(await isClean(dir)).toBe(false);
    expect(sorted(await changedFiles(dir, first, second))).toEqual(["one.txt", "two.txt"]);
    const patch = await diff(dir, first, second);
    expect(patch).toContain("+one changed");
  });

  it("uncommittedFiles names the working tree's changes", async () => {
    const dir = await newRepo();
    write(dir, "tracked.txt", "one\n");
    await commitAll(dir, "First");
    write(dir, "tracked.txt", "one changed\n");
    write(dir, "untracked.txt", "two\n");
    const { changed, error } = await uncommittedFiles(dir);
    expect(error).toBeNull();
    expect(sorted(changed)).toEqual(["tracked.txt", "untracked.txt"]);
  });

  it("uncommittedFiles keeps a rename and its old path, accents whole", async () => {
    const dir = await newRepo();
    write(dir, "café.txt", "one\n");
    await commitAll(dir, "First");
    await git(dir, ["mv", "café.txt", "café-renamed.txt"]);
    const { changed, error } = await uncommittedFiles(dir);
    expect(error).toBeNull();
    expect(sorted(changed)).toEqual(["café-renamed.txt", "café.txt"]);
  });

  it("uncommittedFiles answers the error when git cannot be read", async () => {
    const dir = mkdtempSync(join(tmpdir(), "noctule-git-test-"));
    dirs.push(dir);
    const { changed, error } = await uncommittedFiles(dir);
    expect(changed).toEqual([]);
    expect(error).toContain("not a git repository");
  });

  it("switchTo moves between branches and reaches a commit detached", async () => {
    const dir = await newRepo();
    write(dir, "a.txt", "a\n");
    const mainHead = await commitAll(dir, "On main");
    await git(dir, ["switch", "-c", "feature"]);
    write(dir, "b.txt", "b\n");
    const featureHead = await commitAll(dir, "On feature");
    await git(dir, ["switch", "main"]);
    await switchTo(dir, "feature");
    expect(await head(dir)).toBe(featureHead);
    await switchTo(dir, mainHead);
    expect(await head(dir)).toBe(mainHead);
    const kind = await git(dir, ["symbolic-ref", "-q", "HEAD"]).then(
      () => "branch",
      () => "detached",
    );
    expect(kind).toBe("detached");
  });

  it("a ref that starts with a dash is refused", async () => {
    const dir = await newRepo();
    await expect(switchTo(dir, "--upload-pack=evil")).rejects.toThrow(/refused as a ref/);
    await expect(changedFiles(dir, "-q", "main")).rejects.toThrow(/refused as a ref/);
    await expect(diff(dir, "-q", "main")).rejects.toThrow(/refused as a ref/);
  });

  it("arguments reach git as arguments, not as a shell line", async () => {
    const dir = await newRepo();
    write(dir, "a.txt", "a\n");
    const message = "Add a; $(touch pwned) `touch pwned`";
    await commitAll(dir, message);
    expect(await git(dir, ["log", "-1", "--format=%B"])).toContain(message);
    expect(existsSync(join(dir, "pwned"))).toBe(false);
    await expect(switchTo(dir, "main; touch pwned")).rejects.toThrow();
    expect(existsSync(join(dir, "pwned"))).toBe(false);
  });

  it("hooks configured in the repository do not run", async () => {
    const dir = await newRepo();
    mkdirSync(join(dir, "hooks"));
    writeFileSync(join(dir, "hooks", "pre-commit"), "#!/bin/sh\nexit 1\n");
    chmodSync(join(dir, "hooks", "pre-commit"), 0o755);
    await git(dir, ["config", "core.hooksPath", "hooks"]);
    write(dir, "a.txt", "a\n");
    await commitAll(dir, "A hook would refuse this");
    expect(await isClean(dir)).toBe(true);
  });

  it("changedFiles answers an accented name unquoted, thanks to -z", async () => {
    const dir = await newRepo();
    write(dir, "é.ts", "un\n");
    const first = await commitAll(dir, "First");
    write(dir, "é.ts", "deux\n");
    const second = await commitAll(dir, "Second");
    expect(await changedFiles(dir, first, second)).toEqual(["é.ts"]);
    expect(await diff(dir, first, second)).toContain("+deux");
  });

  it("diff does not depend on the reader's own git settings", async () => {
    const dir = await newRepo();
    await git(dir, ["config", "diff.noprefix", "true"]);
    write(dir, "x.ts", "one\n");
    const first = await commitAll(dir, "First");
    write(dir, "x.ts", "two\n");
    const second = await commitAll(dir, "Second");
    const patch = await diff(dir, first, second);
    expect(patch).toContain("diff --git a/x.ts b/x.ts");
    expect(patch).toContain("+two");
  });

  it("commitAll refuses a trailer that is not a trailer", async () => {
    const dir = await newRepo();
    await expect(commitAll(dir, "Bad trailer", { "bad key": "x" })).rejects.toThrow(/not a trailer key/);
  });
});
