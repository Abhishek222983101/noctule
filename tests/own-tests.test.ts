import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { commitAll, diff, git } from "../src/bench/git.ts";
import { ownTests } from "../src/referee/ownTests.ts";

// The app's own scripts: one passes, one fails with coloured output that
// names a home path, one runs longer than any test wants to wait, and one
// dumps its environment so the clean-environment rule can be read back.
const PASS = `require("fs").writeFileSync("pass-marker", "1");`;
const FAIL = `console.log("Collecting tests");
console.log("Running till");
console.error("\\x1b[31mFAIL till prices\\x1b[0m");
console.error("Expected 2 to be 3");
console.error("    at /home/runner/project/till.js:1");
process.exit(1);`;
const SPAWN = `const { spawn } = require("node:child_process");
const fs = require("node:fs");
const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
fs.writeFileSync(process.argv[2], JSON.stringify({ parent: process.pid, child: child.pid }));
setInterval(() => {}, 1000);`;
const DIE = `process.kill(process.pid, "SIGKILL");`;
const SLOW = `setTimeout(() => process.exit(0), 10_000);`;
const ENV = `require("fs").writeFileSync(process.argv[2], JSON.stringify(process.env));`;

describe("ownTests", () => {
  let root: string;
  let appDir: string;
  let repo: string;
  let fixDiff: string;

  const check = (script: string, ...args: string[]): string[][] => [["node", script, ...args]];

  const input = (checks: string[][], extra: Partial<Parameters<typeof ownTests>[0]> = {}) => ({
    app: { dir: appDir, checks },
    diff: fixDiff,
    routes: [],
    replay: async () => ({ ok: true, sentence: "" }),
    shots: join(root, "evidence"),
    limitMs: 5_000,
    ...extra,
  });

  // Waits until a pid answers no signal, so a group that is dying on its way
  // out cannot flake the test.
  const gone = async (pid: number): Promise<boolean> => {
    const deadline = Date.now() + 3_000;
    for (;;) {
      try {
        process.kill(pid, 0);
      } catch {
        return true;
      }
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "own-tests-"));
    appDir = join(root, "app");
    repo = join(root, "fix");
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, "pass.js"), PASS);
    writeFileSync(join(appDir, "fail.js"), FAIL);
    writeFileSync(join(appDir, "slow.js"), SLOW);
    writeFileSync(join(appDir, "spawn.js"), SPAWN);
    writeFileSync(join(appDir, "die.js"), DIE);
    writeFileSync(join(appDir, "env.js"), ENV);
    // The fix under test: the code changes and a test comes with it.
    mkdirSync(join(repo, "tests"), { recursive: true });
    writeFileSync(join(repo, "src.js"), "export const price = 2;\n");
    writeFileSync(join(repo, "tests/till.test.js"), `it("prices", () => {});\n`);
    await git(repo, ["init"]);
    await git(repo, ["config", "user.email", "crew@example.invalid"]);
    await git(repo, ["config", "user.name", "fixture"]);
    await commitAll(repo, "base");
    writeFileSync(join(repo, "src.js"), "export const price = 3;\n");
    writeFileSync(
      join(repo, "tests/till.test.js"),
      `it("prices", () => {});\nit("prices more", () => {});\n`,
    );
    await commitAll(repo, "fix");
    fixDiff = await diff(repo, "HEAD~1", "HEAD");
  }, 30_000);

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("passing checks, working routes and a new test pass", async () => {
    const result = await ownTests(input(check("pass.js"), { diff: await diff(repo, "HEAD~1", "HEAD") }));
    expect(result.check).toBe("own_tests");
    expect(result.state).toBe("passed");
    expect(result.sentence).toMatch(/all 1 own checks passed/);
    // A pass without its proof on the disk is no pass for the verdict.
    expect(result.evidence).toHaveLength(1);
    expect(readFileSync(result.evidence[0] ?? "", "utf8")).toMatch(
      /^\$ node pass\.js\n[\s\S]*ended with 0\n$/,
    );
  });

  it("the first failing check stops and is reported cleaned", async () => {
    rmSync(join(appDir, "pass-marker"), { force: true });
    const result = await ownTests(
      input([
        ["node", "fail.js"],
        ["node", "pass.js"],
      ]),
    );
    expect(result.state).toBe("failed");
    expect(result.sentence).toContain("FAIL till prices");
    expect(result.sentence).toContain("Expected 2 to be 3");
    expect(result.sentence).not.toContain("[31m");
    expect(result.sentence).not.toContain("Collecting tests");
    expect(result.sentence).not.toContain("/home/");
    // The whole cleaned output went to the evidence file.
    const evidence = readFileSync(result.evidence[0] ?? "", "utf8");
    expect(evidence).toContain("Collecting tests");
    expect(evidence).not.toContain("/home/");
    // The check after the failure never ran.
    expect(existsSync(join(appDir, "pass-marker"))).toBe(false);
  });

  it("the time limit takes the check's own child too", async () => {
    const pids = join(appDir, "pids.json");
    rmSync(pids, { force: true });
    const result = await ownTests(input(check("spawn.js", pids), { limitMs: 300 }));
    expect(result.state).toBe("unclear");
    expect(result.sentence).toMatch(/stopped after 300 ms/);
    const { parent, child } = JSON.parse(readFileSync(pids, "utf8")) as { parent: number; child: number };
    expect(await gone(parent)).toBe(true);
    expect(await gone(child)).toBe(true);
  });

  it("a death by a signal we did not send is unclear", async () => {
    const result = await ownTests(input(check("die.js")));
    expect(result.state).toBe("unclear");
    expect(result.sentence).toMatch(/a signal we did not send/);
  });

  it("a file the system refuses to run is unclear", async () => {
    const refused = join(appDir, "refused.js");
    writeFileSync(refused, PASS);
    chmodSync(refused, 0o644);
    const result = await ownTests(input([[refused]]));
    expect(result.state).toBe("unclear");
    expect(result.sentence).toMatch(/could not be started/);
  });

  it("a renamed test is not a new one", async () => {
    const base = join(root, "rename");
    mkdirSync(join(base, "tests"), { recursive: true });
    await git(base, ["init"]);
    await git(base, ["config", "user.email", "crew@example.invalid"]);
    await git(base, ["config", "user.name", "fixture"]);
    writeFileSync(join(base, "src.js"), "export const price = 2;\n");
    writeFileSync(join(base, "tests/rename.test.js"), `it("prices", () => {});\n`);
    await commitAll(base, "base");
    writeFileSync(join(base, "tests/rename.test.js"), `test("prices", () => {});\n`);
    await commitAll(base, "fix");
    const result = await ownTests(input(check("pass.js"), { diff: await diff(base, "HEAD~1", "HEAD") }));
    expect(result.state).toBe("failed");
    expect(result.sentence).toMatch(/no new or changed test file/);
  });

  it("a comment that names a test is not a new one", async () => {
    const base = join(root, "comment");
    mkdirSync(join(base, "tests"), { recursive: true });
    await git(base, ["init"]);
    await git(base, ["config", "user.email", "crew@example.invalid"]);
    await git(base, ["config", "user.name", "fixture"]);
    writeFileSync(join(base, "src.js"), "export const price = 2;\n");
    await commitAll(base, "base");
    writeFileSync(join(base, "tests/comment.test.js"), `// it("prices", () => {});\n`);
    await commitAll(base, "fix");
    const result = await ownTests(input(check("pass.js"), { diff: await diff(base, "HEAD~1", "HEAD") }));
    expect(result.state).toBe("failed");
    expect(result.sentence).toMatch(/no new or changed test file/);
  });

  it("a command that cannot start is unclear", async () => {
    const result = await ownTests(input([["no-such-tool-own-tests", "--run"]]));
    expect(result.state).toBe("unclear");
    expect(result.sentence).toMatch(/could not be started/);
  });

  it("a command that runs out of time is unclear", async () => {
    const result = await ownTests(input(check("slow.js"), { limitMs: 300 }));
    expect(result.state).toBe("unclear");
    expect(result.sentence).toMatch(/stopped after 300 ms/);
  });

  it("no checks configured at all is unclear", async () => {
    const result = await ownTests(input([]));
    expect(result.state).toBe("unclear");
    expect(result.sentence).toMatch(/no own checks are configured/);
  });

  it("the checks run with nothing but PATH, HOME, LANG, CI=1 and a cap on test workers", async () => {
    const dump = join(root, "env.json");
    const result = await ownTests(input([["node", "env.js", dump]]));
    expect(result.state).toBe("passed");
    const seen = JSON.parse(readFileSync(dump, "utf8")) as Record<string, string>;
    expect(Object.keys(seen).sort()).toEqual(["CI", "HOME", "LANG", "PATH", "VITEST_MAX_WORKERS"]);
    expect(seen.CI).toBe("1");
  });

  it("a route that no longer works fails and names its job", async () => {
    const result = await ownTests(
      input(check("pass.js"), {
        routes: [
          { job: "budget-set-amount", route: "/budget" },
          { job: "till-open-sales", route: "/sales" },
        ],
        replay: async (route) => ({
          ok: route !== "/sales",
          sentence: route === "/sales" ? "the value is the old one" : "",
        }),
      }),
    );
    expect(result.state).toBe("failed");
    expect(result.sentence).toMatch(/till-open-sales/);
    expect(result.sentence).toMatch(/no longer works/);
  });

  it("a diff without a new test fails", async () => {
    const base = join(root, "no-test");
    mkdirSync(join(base, "tests"), { recursive: true });
    await git(base, ["init"]);
    await git(base, ["config", "user.email", "crew@example.invalid"]);
    await git(base, ["config", "user.name", "fixture"]);
    writeFileSync(join(base, "src.js"), "export const price = 2;\n");
    await commitAll(base, "base");
    writeFileSync(join(base, "src.js"), "export const price = 3;\n");
    await commitAll(base, "fix");
    const result = await ownTests(input(check("pass.js"), { diff: await diff(base, "HEAD~1", "HEAD") }));
    expect(result.state).toBe("failed");
    expect(result.sentence).toMatch(/no new or changed test file/);
  });

  it("a parametrised test counts, a skipped one does not", async () => {
    const base = join(root, "skip");
    mkdirSync(join(base, "tests"), { recursive: true });
    await git(base, ["init"]);
    await git(base, ["config", "user.email", "crew@example.invalid"]);
    await git(base, ["config", "user.name", "fixture"]);
    writeFileSync(join(base, "src.js"), "export const price = 2;\n");
    await commitAll(base, "base");
    writeFileSync(join(base, "tests/skip.test.js"), `it.skip("prices", () => {});\n`);
    await commitAll(base, "fix");
    const result = await ownTests(input(check("pass.js"), { diff: await diff(base, "HEAD~1", "HEAD") }));
    expect(result.state).toBe("failed");
    expect(result.sentence).toMatch(/no new or changed test file/);
  });

  it("a diff with CRLF line endings still shows its new test", async () => {
    const withCrlf = (await diff(repo, "HEAD~1", "HEAD")).replace(/\n/g, "\r\n");
    const result = await ownTests(input(check("pass.js"), { diff: withCrlf }));
    expect(result.state).toBe("passed");
  });

  it("an empty diff is an error, never a pass", async () => {
    const result = await ownTests(input(check("pass.js"), { diff: "" }));
    expect(result.state).toBe("unclear");
    expect(result.sentence).toMatch(/empty diff/);
  });
});
