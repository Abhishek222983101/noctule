import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HookSpec } from "../src/hands/home.ts";
import { parseStat } from "../src/hands/orphan.ts";
import { type RunOptions, runTirion } from "../src/hands/run.ts";

const FAKE = fileURLToPath(new URL("./fixtures/fake-tirion.ts", import.meta.url));
const RUN_CHILD = fileURLToPath(new URL("./fixtures/run-child.ts", import.meta.url));
const HOLD = fileURLToPath(new URL("./fixtures/hold.js", import.meta.url));

const KEY = "sk-noctule-fake-key-7c31";
const SESSION = "job-008-try-1";

const OPTIONS = {
  session: SESSION,
  prompt: "make the row form keyboard friendly",
  provider: {
    name: "nightly",
    baseUrl: "https://api.example.test/v1",
    model: "z-ai/glm-5.3-flash",
    keyEnv: "COMMANDCODE_KEY",
    key: KEY,
  },
  tirion: FAKE,
};

let dir = "";
let home = "";
let stateDir = "";
let hooks: HookSpec[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "noctule-run-"));
  home = join(dir, "home");
  stateDir = join(dir, "state");
  spawnSync("git", ["init"], { cwd: dir });
  // Small stand-ins for hooks/fence.ts and hooks/stop.ts, which live on
  // other branches: the fence logs one line per run, the Stop hook allows.
  const hookDir = join(dir, "hook-standins");
  mkdirSync(hookDir, { recursive: true });
  const fence = join(hookDir, "fence.ts");
  writeFileSync(
    fence,
    'import { appendFileSync } from "node:fs";\n' +
      'import { join } from "node:path";\n' +
      'appendFileSync(join(process.env.NOCTULE_STATE ?? ".", "fence.jsonl"),\n' +
      '  JSON.stringify({ tool: "stand-in", at: Date.now() }) + "\\n");\n',
  );
  const stop = join(hookDir, "stop.ts");
  writeFileSync(
    stop,
    'import { appendFileSync } from "node:fs";\n' +
      'import { join } from "node:path";\n' +
      'appendFileSync(join(process.env.NOCTULE_STATE ?? ".", "stop.jsonl"),\n' +
      '  JSON.stringify({ sentBack: true, at: Date.now() }) + "\\n");\n' +
      "process.exit(0);\n",
  );
  hooks = [
    { when: "Stop", id: "stop-stand-in", file: stop, timeout: 5 },
    { when: "PreToolUse", id: "fence-stand-in", file: fence, timeout: 5 },
  ];
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function options(prompt: string): RunOptions {
  return { ...OPTIONS, dir, home, stateDir, prompt, hooks };
}

// The fake writes its records next to the result file of a named turn.
function recorded(turn: number, file: string): { argv: string[]; sessionId?: string } {
  return JSON.parse(readFileSync(join(stateDir, `${SESSION}.${turn}.result.json${file}`), "utf8"));
}

function readRecord(path: string): { pid: number } {
  return JSON.parse(readFileSync(path, "utf8")) as { pid: number };
}

function groupEmpty(pgrp: number): boolean {
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const stat = parseStat(readFileSync(`/proc/${entry}/stat`, "utf8"));
      if (stat !== null && stat.state !== "Z" && stat.pgrp === pgrp) return false;
    } catch {
      // Gone mid-scan is fine.
    }
  }
  return true;
}

function commit(file: string): void {
  writeFileSync(join(dir, file), "one\n");
  spawnSync("git", ["add", file], { cwd: dir });
  spawnSync("git", ["commit", "-m", "one"], {
    cwd: dir,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "test",
      GIT_AUTHOR_EMAIL: "test",
      GIT_COMMITTER_NAME: "test",
      GIT_COMMITTER_EMAIL: "test",
    },
  });
}

describe("runTirion", () => {
  it("finishes a round trip: edits, usage, changed files", async () => {
    const done = await runTirion(options("add the keyboard path"));
    expect(done.result).toBe("finished");
    expect(done.says).toBe("Added the three edits.");
    expect(done.requests).toBe(3);
    expect(done.tokensIn).toBe(120);
    expect(done.tokensOut).toBe(45);
    expect(done.cachedTokens).toBe(90);
    expect(done.costUsd).toBe(0.01);
    expect(done.resumed).toBe(false);
    expect(done.hookStops).toBe(0);
    expect(done.session).toBe(SESSION);
    expect(done.changed).toEqual(expect.arrayContaining(["e1.txt", "e2.txt", "e3.txt", "work.log"]));
  });

  it("reads the measured shapes of the real result files", async () => {
    const done = await runTirion({
      ...options("FAKE-REAL"),
      session: "sess_781b4852596cbd2c",
      provider: { ...OPTIONS.provider, key: "" },
    });
    expect(done.result).toBe("finished");
    expect(done.says).toBe("Done.");
    expect(done.tokensIn).toBe(8230973);
    expect(done.tokensOut).toBe(43613);
    expect(done.cachedTokens).toBe(8135680);
    expect(done.requests).toBe(52);
    expect(done.costUsd).toBeUndefined();
    const stepped = await runTirion({
      ...options("FAKE-REAL FAKE-STEP"),
      session: "step-limit-run",
      provider: { ...OPTIONS.provider, key: "" },
    });
    expect(stepped.result).toBe("limit");
    expect(stepped.sentence).toBe("Tirion used its steps up before it finished.");
    const cancelled = await runTirion({
      ...options("FAKE-REAL FAKE-CANCELT"),
      session: "own-time-run",
      provider: { ...OPTIONS.provider, key: "" },
    });
    expect(cancelled.result).toBe("timed_out");
    expect(cancelled.sentence).toBe("Tirion ran into its own time limit.");
  });

  it("gives the command exactly these environment names", async () => {
    process.env.GITHUB_TOKEN = "gh-planted";
    process.env.SONAR_TOKEN = "sq-planted";
    const savedHome = process.env.HOME;
    const savedLang = process.env.LANG;
    const savedTerm = process.env.TERM;
    delete process.env.HOME;
    delete process.env.LANG;
    delete process.env.TERM;
    try {
      await runTirion(options("record the environment"));
      const { names } = JSON.parse(
        readFileSync(join(stateDir, `${SESSION}.1.result.json.env.json`), "utf8"),
      ) as { names: string[] };
      // The seven names we set, plus the five the sandbox itself adds; no
      // planted token of ours may be among them.
      expect(names).toEqual([
        "COMMANDCODE_KEY",
        "HOME",
        "LANG",
        "NOCTULE_STATE",
        "OMEGA_SUBAGENT_DEPTH",
        "PATH",
        "TEMP",
        "TERM",
        "TIRION_HOME",
        "TMP",
        "TMPDIR",
        "_OMEGA_SBX_REAP_ID",
      ]);
      expect(names).not.toContain("GITHUB_TOKEN");
      expect(names).not.toContain("SONAR_TOKEN");
    } finally {
      delete process.env.GITHUB_TOKEN;
      delete process.env.SONAR_TOKEN;
      if (savedHome === undefined) delete process.env.HOME;
      else process.env.HOME = savedHome;
      if (savedLang === undefined) delete process.env.LANG;
      else process.env.LANG = savedLang;
      if (savedTerm === undefined) delete process.env.TERM;
      else process.env.TERM = savedTerm;
    }
  });

  it("starts and resumes with the same session id and command", async () => {
    await runTirion(options("first try"));
    const first = recorded(1, ".args.json");
    expect(first.sessionId).toBe(SESSION);
    expect(first.argv).toContain("--resume-existing");
    expect(first.argv).toContain("--build-provider-profile");
    expect(first.argv).toContain("nightly");
    await runTirion(options("second try"));
    const second = recorded(2, ".args.json");
    expect(second.sessionId).toBe(first.sessionId);
    expect(second.argv).toContain("--resume-existing");
    expect(second.argv).toContain("second try");
  });

  it("gives every turn its own result file and never reads another", async () => {
    await runTirion(options("first try"));
    await runTirion(options("second try"));
    expect(existsSync(join(stateDir, `${SESSION}.1.result.json`))).toBe(true);
    expect(existsSync(join(stateDir, `${SESSION}.2.result.json`))).toBe(true);
    expect(recorded(2, ".args.json").argv.join(" ")).toContain(`job-008-try-1.2.result.json`);
  });

  it("stops the orphan of a killed driver and edits once", async () => {
    const child = spawn(process.execPath, [RUN_CHILD, JSON.stringify(options("FAKE-LATE edits"))], {
      stdio: "ignore",
    });
    const pidFile = join(stateDir, `${SESSION}.pid.json`);
    const end = Date.now() + 10_000;
    while (!existsSync(pidFile) && Date.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(existsSync(pidFile)).toBe(true);
    // SIGKILL to our own child only: launch and the fake live on as orphans.
    child.kill("SIGKILL");
    await new Promise((resolve) => {
      child.on("exit", () => resolve(null));
    });
    const done = await runTirion(options("take over the session"));
    expect(done.resumed).toBe(true);
    expect(done.result).toBe("finished");
    expect(
      readFileSync(join(dir, "work.log"), "utf8")
        .split("\n")
        .filter((line) => line !== ""),
    ).toEqual(["edit e1.txt", "edit e2.txt", "edit e3.txt"]);
  });

  it("signals nothing when the pid file holds another start time", async () => {
    mkdirSync(stateDir, { recursive: true });
    const stranger = spawn(process.execPath, [HOLD, "hold", "10"]);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const pid = stranger.pid ?? 0;
    writeFileSync(
      join(stateDir, `${SESSION}.pid.json`),
      JSON.stringify({ pid, start: "999999999999", session: SESSION }),
    );
    const done = await runTirion(options("plain edits"));
    expect(done.resumed).toBe(false);
    expect(done.result).toBe("finished");
    expect(stranger.exitCode).toBeNull();
    expect(stranger.signalCode).toBeNull();
    stranger.kill("SIGKILL");
    await new Promise((resolve) => {
      stranger.on("exit", () => resolve(null));
    });
  });

  it("tirion's own time limit ends the run and leaves no process", async () => {
    const done = await runTirion({
      ...options("FAKE-OWNTIMEOUT edits"),
      limits: { timeoutMs: 1000 },
    });
    expect(done.result).toBe("timed_out");
    expect(done.sentence).toBe("Tirion ran into its own time limit.");
    const record = readRecord(join(stateDir, `${SESSION}.pid.json`));
    expect(groupEmpty(record.pid)).toBe(true);
  }, 45_000);

  it("the step limit is a limit, not a failure", async () => {
    const done = await runTirion(options("FAKE-STEPLIMIT edits"));
    expect(done.result).toBe("limit");
    expect(done.sentence).toBe("Tirion used its steps up before it finished.");
  });

  it("reports a cancelled run and leaves no process", async () => {
    const controller = new AbortController();
    const run = runTirion({ ...options("FAKE-SLOW edits"), signal: controller.signal });
    const pidFile = join(stateDir, `${SESSION}.pid.json`);
    const end = Date.now() + 10_000;
    while (!existsSync(pidFile) && Date.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    controller.abort();
    const done = await run;
    expect(done.result).toBe("failed");
    expect(done.sentence).toMatch(/cancelled/i);
    const record = readRecord(join(stateDir, `${SESSION}.pid.json`));
    expect(groupEmpty(record.pid)).toBe(true);
  });

  it("fails when the result file is missing or unreadable", async () => {
    const gone = await runTirion(options("FAKE-NORESULT edits"));
    expect(gone.result).toBe("failed");
    expect(gone.sentence).toMatch(/result of this run/i);
    expect(gone.says).toBe("");
    const broken = await runTirion(options("FAKE-BADRESULT edits"));
    expect(broken.result).toBe("failed");
    expect(broken.sentence).toMatch(/result of this run/i);
  }, 45_000);

  it("refuses a result that is not of this run's time", async () => {
    const stale = await runTirion(options("FAKE-OLDRESULT edits"));
    expect(stale.result).toBe("failed");
    expect(stale.sentence).toMatch(/result of this run/i);
  }, 45_000);

  it("keeps tirion's own session and refuses a lost one", async () => {
    await runTirion(options("first try"));
    const kept = JSON.parse(readFileSync(join(stateDir, `${SESSION}.session.json`), "utf8")) as {
      session_id: string;
    };
    expect(kept.session_id).toMatch(/^sess_/);
    const done = await runTirion(options("FAKE-NEWSOUL second try"));
    expect(done.result).toBe("failed");
    expect(done.sentence).toBe("Tirion lost its earlier session.");
  });

  it("never calls it finished unless every part says so", async () => {
    const unclassified = await runTirion(options("FAKE-FAIL edits"));
    expect(unclassified.result).toBe("failed");
    expect(unclassified.sentence).toMatch(/no classification/);
    expect(unclassified.says).toBe("I could not do it.");
    const cancelled = await runTirion(options("FAKE-CANCELLED edits"));
    expect(cancelled.result).toBe("failed");
    expect(cancelled.sentence).toMatch(/outcome is cancelled/);
    const badExit = await runTirion(options("FAKE-BADEXIT edits"));
    expect(badExit.result).toBe("failed");
    expect(badExit.sentence).toMatch(/exit code 3/);
  });

  it("fails when the fail-on-ask wall is hit", async () => {
    const denied = await runTirion(options("FAKE-DENIED edits"));
    expect(denied.result).toBe("failed");
    expect(denied.sentence).toMatch(/refused 2 times/);
    const stopped = await runTirion(options("FAKE-PERMISSIONSTOP edits"));
    expect(stopped.result).toBe("failed");
    expect(stopped.sentence).toMatch(/permission/);
  });

  it("fails when tirion cannot be started at all", async () => {
    // A path inside this test's own temporary folder, so the test never
    // starts a real tirion that happens to be installed.
    const absent = join(dir, "no", "such", "tirion");
    const done = await runTirion({ ...options("plain edits"), tirion: absent });
    expect(done.result).toBe("failed");
    expect(done.sentence).toMatch(/could not be started/);
  });

  it("does not let a success-shaped file overrule a failed status", async () => {
    const done = await runTirion(options("FAKE-SILENT edits"));
    expect(done.result).toBe("failed");
    expect(done.sentence).toMatch(/supervisor reported failed/);
  });

  it("refuses to start when a hook file of the list does not exist", async () => {
    const pidFile = join(stateDir, `${SESSION}.pid.json`);
    const done = await runTirion({
      ...options("plain edits"),
      hooks: [...hooks, { when: "Stop", id: "gone", file: join(dir, "no-such-hook.ts"), timeout: 5 }],
    });
    expect(done.result).toBe("failed");
    expect(done.sentence).toMatch(/does not exist/);
    expect(existsSync(pidFile)).toBe(false);
  });

  it("fails when tools were used but the fence never logged", async () => {
    const done = await runTirion(options("FAKE-NOFENCE edits"));
    expect(done.result).toBe("failed");
    expect(done.sentence).toBe("The fence did not run, so nothing of this turn counts.");
  });

  it("needs no fence line when no tool was used", async () => {
    const done = await runTirion(options("FAKE-NOTOOLS edits"));
    expect(done.result).toBe("finished");
  });

  it("counts how often the Stop hook sent the turn back", async () => {
    const quiet = await runTirion(options("plain edits"));
    expect(quiet.hookStops).toBe(0);
    const stopped = await runTirion(options("FAKE-STOPPED plain edits"));
    expect(stopped.result).toBe("finished");
    expect(stopped.hookStops).toBe(1);
  });

  it("reports the model request limit from code, not words", async () => {
    const done = await runTirion({ ...options("FAKE-LIMIT edits"), limits: { maxRequests: 3 } });
    expect(done.result).toBe("limit");
    expect(done.requests).toBe(3);
    expect(done.sentence).toMatch(/3 model requests/);
  });

  it("redacts the key out of every string that leaves", async () => {
    const done = await runTirion(options("FAKE-LEAK edits"));
    expect(done.result).toBe("finished");
    expect(done.says).toBe("[redacted]");
    expect(JSON.stringify(done)).not.toContain(KEY);
    expect(readFileSync(join(stateDir, `${SESSION}.1.result.json.args.json`), "utf8")).not.toContain(KEY);
  });

  it("reads a rename and its old path, accents whole", async () => {
    commit("café.txt");
    spawnSync("git", ["mv", "café.txt", "café-renamed.txt"], { cwd: dir });
    const done = await runTirion(options("plain edits"));
    expect(done.result).toBe("finished");
    expect(done.changed).toEqual(expect.arrayContaining(["café-renamed.txt", "café.txt"]));
  });

  it("fails when git status cannot be read", async () => {
    rmSync(join(dir, ".git"), { recursive: true, force: true });
    const done = await runTirion(options("plain edits"));
    expect(done.result).toBe("failed");
    expect(done.sentence).toMatch(/git status/);
  });
});
