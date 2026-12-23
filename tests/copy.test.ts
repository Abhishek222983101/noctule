// src/bench/copy.ts: a copy of an app in its own repository — no node_modules
// and no .git at any depth, one commit by the fixed neutral author. Every test
// works in fresh temporary folders and cleans them up.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { copyApp } from "../src/bench/copy.ts";
import { git } from "../src/bench/git.ts";

let dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

function newDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

function source(): string {
  const from = newDir("noctule-copy-from-");
  writeFileSync(join(from, "app.json"), "{}\n");
  mkdirSync(join(from, "lib"));
  writeFileSync(join(from, "lib", "app.ts"), "app\n");
  // The parts that must never travel, at the top and nested.
  mkdirSync(join(from, "node_modules", "left"), { recursive: true });
  writeFileSync(join(from, "node_modules", "left", "index.js"), "left\n");
  mkdirSync(join(from, "lib", "node_modules"), { recursive: true });
  writeFileSync(join(from, "lib", "node_modules", "x.js"), "x\n");
  mkdirSync(join(from, "lib", ".git"));
  writeFileSync(join(from, "lib", ".git", "HEAD"), "nested\n");
  return from;
}

it("copies the app without node_modules and .git, and commits once as Noctule", async () => {
  const holder = newDir("noctule-copy-to-");
  const to = join(holder, "app");
  const made = await copyApp(source(), to);
  expect(made).toBe(to);
  expect(readFileSync(join(to, "app.json"), "utf8")).toBe("{}\n");
  expect(readFileSync(join(to, "lib", "app.ts"), "utf8")).toBe("app\n");
  expect(existsSync(join(to, "node_modules"))).toBe(false);
  expect(existsSync(join(to, "lib", "node_modules"))).toBe(false);
  expect(existsSync(join(to, "lib", ".git"))).toBe(false);
  expect(await git(to, ["log", "--format=%an <%ae>"])).toContain("Noctule <noctule@localhost>");
  expect((await git(to, ["rev-list", "--count", "HEAD"])).trim()).toBe("1");
  expect((await git(to, ["status", "--porcelain"])).trim()).toBe("");
});

it("refuses a destination that already holds files", async () => {
  const to = newDir("noctule-copy-full-");
  writeFileSync(join(to, "there.txt"), "there\n");
  await expect(copyApp(source(), to)).rejects.toThrow(/is not empty/);
  expect(existsSync(join(to, "there.txt"))).toBe(true);
});

it("accepts an empty destination that exists", async () => {
  const to = newDir("noctule-copy-empty-");
  expect(await copyApp(source(), to)).toBe(to);
  expect(readFileSync(join(to, "app.json"), "utf8")).toBe("{}\n");
});

it("refuses a source that is not a folder", async () => {
  const holder = newDir("noctule-copy-bad-");
  const file = join(holder, "file.txt");
  writeFileSync(file, "text\n");
  await expect(copyApp(file, join(holder, "app"))).rejects.toThrow(/is not a folder/);
});
