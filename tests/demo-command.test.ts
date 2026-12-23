// noctule demo: what it answers when asked wrongly, how it counts, and the
// real thing: a night killed twice that still ends well.
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearLeftLocks, restoreMissing, runGit } from "../src/bench/git.ts";
import { run } from "../src/commands/demo.ts";
import { openLog } from "../src/log/log.ts";
import {
  cutNight,
  demoResult,
  duringAct,
  happenedTwice,
  nightProcess,
  wentWell,
} from "../src/night/demoNight.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "noctule-demo-command-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const put = (name: string, text: string): string => {
  const file = join(folder, name);
  writeFileSync(file, text);
  return file;
};
const effect = (over: Record<string, unknown>): string =>
  `${JSON.stringify({ what: "merge", job: "a", state: "done", commit: "c1", ...over })}\n`;

function endLog(outcomes: string[]): void {
  const log = openLog(join(folder, "night.jsonl"));
  outcomes.forEach((say, at) => {
    log.say("night", "job.done", say, { job: `till-job-${at}` });
  });
  log.say("night", "night.ended", "Night: the night ended.");
  log.close();
}
const GOOD = ["Opened up: a", "Opened up: b", "Opened up: c", "Fine already: d"];

describe("how the demo is judged", () => {
  it("an act done again counts, one only found again does not", () => {
    expect(happenedTwice(folder)).toEqual([]);
    put(
      "effects.jsonl",
      effect({ state: "start" }) + effect({}) + effect({ found: true }) + effect({ commit: "c2" }),
    );
    expect(happenedTwice(folder)).toEqual([]);
    put("effects.jsonl", `${effect({})}${effect({})}{"torn`);
    expect(happenedTwice(folder)).toEqual(["merge/a/c1"]);
  });

  it("only three opened, one fine, nothing twice and a whole log is good", () => {
    expect(wentWell(demoResult(folder))).toBe(false);
    endLog(GOOD);
    expect(demoResult(folder)).toMatchObject({ openedUp: 3, fineAlready: 1, other: 0, chain: "whole" });
    expect(wentWell(demoResult(folder))).toBe(true);
    put("effects.jsonl", effect({}) + effect({}));
    expect(wentWell(demoResult(folder))).toBe(false);
  });

  it("a job left for a person, or an edited log, is not good", () => {
    endLog([...GOOD.slice(1), "Needs a person: x"]);
    expect(wentWell(demoResult(folder))).toBe(false);
    const file = join(folder, "night.jsonl");
    writeFileSync(file, readFileSync(file, "utf8").replace("Needs a person: x", "Opened up: x"));
    expect(demoResult(folder).chain).toBe("broken");
    expect(wentWell(demoResult(folder))).toBe(false);
  });
});

describe("noctule demo, asked wrongly", () => {
  it.each([[["--slow", "soon"]], [["--slow"]], [["--loud"]], [["--slow", "-1"]]])(
    "%j is refused",
    async (argv) => {
      const lines: string[] = [];
      expect(await run(argv, (line) => lines.push(line))).toBe(2);
      expect(lines).toHaveLength(1);
    },
  );
});

describe("cutting a night", () => {
  // Stands in for the command line: writes an effect, then waits to be killed.
  const waiting = `import { appendFileSync } from "node:fs";
const folder = process.argv[process.argv.indexOf("--folder") + 1];
console.log("slow " + process.argv.includes("--slow"));
appendFileSync(folder + "/effects.jsonl", '{"what":"merge","job":"a","state":"start"}\\n');
setInterval(() => {}, 1000);`;

  it("kills inside the act, says so, and starts again", async () => {
    const cli = put("waiting.mjs", waiting);
    const lines: string[] = [];
    const cuts = [
      { name: "inside a merge", when: duringAct("merge") },
      { name: "after half a second", when: (_: string, ms: number) => ms > 500 },
    ];
    const done = put("done.mjs", 'console.log("carried on");');
    const runs = await cutNight({ cli, folder, slow: 5, cuts: cuts.slice(0, 1) }, (line) => {
      lines.push(line);
      // The next start finds a night that can end.
      if (line.startsWith("***")) writeFileSync(cli, readFileSync(done));
    });
    expect(runs.map((one) => one.cut)).toEqual([true, false]);
    expect(runs[1]?.code).toBe(0);
    expect(lines).toContain("slow true");
    expect(lines).toContain("carried on");
    expect(lines.join("\n")).toContain("Killed with SIGKILL inside a merge");
  });

  it("a night that ends before its cut is not called killed", async () => {
    const cli = put("done.mjs", "process.exit(4);");
    const runs = await cutNight({ cli, folder, cuts: [{ name: "never", when: () => false }] }, () => {});
    expect(runs).toEqual([{ cut: false, code: 4, ms: expect.any(Number) }]);
    expect((await nightProcess({ cli, folder }, () => {})).code).toBe(4);
  });

  it("lock files a killed git left are cleared, and git works again", async () => {
    await runGit(folder, ["init", "-q", "-b", "main"]);
    put("a.txt", "a");
    put(".git/index.lock", "");
    put(".git/refs/heads/x.lock", "");
    await expect(runGit(folder, ["add", "-A"])).rejects.toThrow("index.lock");
    expect(await clearLeftLocks(folder)).toHaveLength(2);
    await runGit(folder, ["add", "-A"]);
    expect(await clearLeftLocks(folder)).toEqual([]);
  });

  it("a file a killed git took away comes back, and only the one asked for", async () => {
    await runGit(folder, ["init", "-q", "-b", "main"]);
    put("a.txt", "a");
    put("b.txt", "b");
    await runGit(folder, ["add", "-A"]);
    rmSync(join(folder, "a.txt"));
    rmSync(join(folder, "b.txt"));
    expect(await restoreMissing(folder, ["a.txt"])).toEqual(["a.txt"]);
    expect(existsSync(join(folder, "b.txt"))).toBe(false);
    expect(await restoreMissing(folder)).toEqual(["b.txt"]);
    expect(await restoreMissing(folder)).toEqual([]);
  });
});

const free = (port: number): Promise<boolean> =>
  new Promise((settle) => {
    const probe = createServer();
    probe.once("error", () => settle(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => settle(true)));
  });

describe("noctule demo --kill", () => {
  it("killed inside a fix and inside a merge, it still ends well", { timeout: 300_000 }, async () => {
    const { code, text } = await new Promise<{ code: number; text: string }>((settle) => {
      execFile(process.execPath, [CLI, "demo", "--kill", "--folder", folder], (error, stdout) =>
        settle({ code: error === null ? 0 : Number(error.code), text: stdout }),
      );
    });
    expect(code, text.slice(-3000)).toBe(0);
    expect(text).toContain("3 opened up, 1 fine already, 0 left for a person.");
    expect(text).toContain("0 things happened twice.");
    expect(text).toContain("Killed 2 times.");
    const { port } = JSON.parse(readFileSync(join(folder, "setup.json"), "utf8")) as { port: number };
    expect(await free(port)).toBe(true);
  });
});
