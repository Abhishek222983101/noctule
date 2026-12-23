// Part 5.3e: the night command. Fakes stand in for the doctor, the bench, the
// driver and the tokens; the log, the lock, the durable steps and the git
// checkout are real, and every test works in a fresh temporary folder. One
// test kills a real child process with SIGKILL and carries the night on.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { NightDeps } from "../src/commands/night.ts";
import { run } from "../src/commands/night.ts";
import { openLog } from "../src/log/log.ts";
import type { NightInput } from "../src/night/driver.ts";
import { openDurable } from "../src/night/durable.ts";
import { clock, cutOff } from "../src/night/folder.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const folders: string[] = [];
const children: ChildProcess[] = [];
afterEach(() => {
  for (const child of children.splice(0)) {
    child.kill("SIGKILL");
    if (child.pid !== undefined) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // not a group leader, or already gone
      }
    }
  }
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const CONFIG = {
  repo: "owner/till",
  base: "main",
  sonar: { project: "owner_till", organization: "owner" },
  models: {
    hands: { model: "m", baseUrl: "http://127.0.0.1:1/v1", keyEnv: "NIGHT_TEST_KEY" },
    handsStrong: { model: "m", baseUrl: "http://127.0.0.1:1/v1", keyEnv: "NIGHT_TEST_KEY" },
    ear: { model: "m", baseUrl: "http://127.0.0.1:1/v1", keyEnv: "NIGHT_TEST_KEY" },
  },
};

const CARD = {
  id: "till-add-item",
  goal: "Add an item to the till",
  start: "/",
  ready: { text: "Till" },
  mouse: [{ click: "add" }],
  target: "add",
  mustHear: ["add"],
  finished: { there: "added", after: "reload" },
};

type Setup = { root: string; app: string; checkout: string; start: string };

function fresh(): Setup {
  const root = mkdtempSync(join(tmpdir(), "noctule-night-"));
  folders.push(root);
  const app = join(root, "apps", "till");
  const checkout = join(app, "checkout");
  mkdirSync(join(app, "jobs"), { recursive: true });
  mkdirSync(checkout, { recursive: true });
  writeFileSync(join(root, "noctule.config.json"), `${JSON.stringify(CONFIG, null, 2)}\n`);
  writeFileSync(
    join(app, "app.json"),
    `${JSON.stringify(
      {
        id: "till",
        name: "Till",
        url: "http://127.0.0.1:4173",
        shortcuts: [],
        edit: ["src"],
        checks: [],
        bench: {
          folder: "checkout",
          start: ["npm", "run", "dev"],
          serves: "plain",
          root: "app",
          ready: "Till",
          proof: "index.html",
        },
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(join(app, "jobs", "till-add-item.json"), `${JSON.stringify(CARD, null, 2)}\n`);
  const git = (args: string[]): void => {
    execFileSync("git", args, { cwd: checkout, stdio: "ignore" });
  };
  git(["init", "-b", "main"]);
  writeFileSync(join(checkout, "app.txt"), "till\n");
  git(["add", "."]);
  git(["-c", "user.email=noctule@example.com", "-c", "user.name=Noctule", "commit", "-m", "first"]);
  const start = execFileSync("git", ["rev-parse", "main"], { cwd: checkout }).toString().trim();
  return { root, app, checkout, start };
}

type RunCall = { input: NightInput };

function deps(root: string, over: Partial<NightDeps> = {}): { deps: NightDeps; calls: RunCall[] } {
  const calls: RunCall[] = [];
  return {
    calls,
    deps: {
      root,
      now: () => new Date("2026-01-01T02:00:00.000Z"),
      check: async () => [],
      openBench: (async () => ({
        serves: async () => ({ fresh: true, stale: [], unchecked: [] }),
        at: async <T>(_commit: string, fn: (seen: { unchecked: string[] }) => T): Promise<T> =>
          fn({ unchecked: [] }),
        current: async () => ({ commit: "a".repeat(40), branch: "main" }),
        close: async () => {},
      })) as never,
      blockSleep: () => null,
      githubToken: async () => "test-token",
      env: { NIGHT_TEST_KEY: "test-key" },
      marks: false,
      runNight: (async (input: NightInput) => {
        calls.push({ input });
        return { outcomes: [], endedBecause: "finished" };
      }) as never,
      ...over,
    },
  };
}

const capture = (): { lines: string[]; out: (line: string) => void } => {
  const lines: string[] = [];
  return { lines, out: (line) => lines.push(line) };
};

const NIGHT = "2026-01-01-till";
// The log keeps UTC; a person reads the clock on their own wall.
const CUT_AT = clock("2026-01-01T01:41:00.000Z");

// An older night of the same app and base, cut off mid-step, never ended.
function carriedOn(setup: Setup): string {
  const folder = join(setup.root, "runs", "2025-12-31-till");
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "night.json"),
    `${JSON.stringify(
      {
        app: "till",
        base: "main",
        until: "2026-01-01T09:00:00.000Z",
        jobs: ["till-add-item"],
        start: setup.start,
        started: "2025-12-31T23:00:00.000Z",
      },
      null,
      2,
    )}\n`,
  );
  const log = openLog(join(folder, "night.jsonl"), () => new Date("2026-01-01T01:41:00.000Z"));
  log.say("night", "night.started", "the night began with 1 job.");
  log.say("hands", "step.started", "Hands: starting budget-set-amount/fix#1.", {
    job: "budget-set-amount",
  });
  log.close();
  return folder;
}

const gitOf =
  (checkout: string): ((args: string[]) => string) =>
  (args: string[]) =>
    execFileSync("git", args, { cwd: checkout }).toString();

// The real bench, as tests/bench.test.ts runs it: a plain server that serves
// the checkout's files, a proof file committed in it, and the bench's own
// lock, which only bench.close() releases.
const READY = "bench ready";

const PLAIN_SERVER = `
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = process.argv[2];
const port = Number(process.argv[3]);
http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0].replace(/^\\/+/, ""));
  if (rel === "") { res.end(${JSON.stringify(`${READY}\n`)}); return; }
  fs.readFile(path.join(root, rel), (error, data) => {
    if (error) { res.statusCode = 404; res.end(""); return; }
    res.end(data);
  });
}).listen(port, "127.0.0.1");
`;

const sleep = (ms: number): Promise<void> => new Promise((settle) => setTimeout(settle, ms));

function writeScript(dir: string, name: string, text: string): string {
  const file = join(dir, name);
  writeFileSync(file, text);
  return file;
}

async function freePort(): Promise<number> {
  const holder = createServer();
  await new Promise<void>((resolve) => holder.listen(0, "127.0.0.1", () => resolve()));
  const port = (holder.address() as AddressInfo).port;
  await new Promise<void>((resolve) => holder.close(() => resolve()));
  return port;
}

async function waitUp(url: string): Promise<void> {
  for (let waited = 0; waited < 5_000; waited += 50) {
    try {
      await fetch(url);
      return;
    } catch {
      await sleep(50);
    }
  }
  throw new Error(`nothing answered ${url}`);
}

// app.json pointed at the real bench: the checkout itself, the proof file in
// it, and the server command the bench would start by itself.
function realBenchApp(setup: Setup, script: string, port: number): void {
  writeFileSync(
    join(setup.app, "app.json"),
    `${JSON.stringify(
      {
        id: "till",
        name: "Till",
        url: `http://127.0.0.1:${port}`,
        shortcuts: [],
        edit: ["src"],
        checks: [],
        bench: {
          folder: setup.checkout,
          start: ["node", script, setup.checkout, String(port)],
          serves: "plain",
          root: setup.checkout,
          ready: READY,
          proof: "app.txt",
        },
      },
      null,
      2,
    )}\n`,
  );
}

describe("noctule night", () => {
  it("a new night writes its settings and runs its jobs", async () => {
    const setup = fresh();
    const { deps: night, calls } = deps(setup.root);
    const { lines, out } = capture();
    const code = await run(["--app", "till"], out, night);
    // A night with no jobs prints no line of its own: only log lines are
    // printed. The assertion names whatever else was printed.
    expect(lines.join("\n")).toBe("");
    expect(code).toBe(0);
    const saved = JSON.parse(readFileSync(join(setup.root, "runs", NIGHT, "night.json"), "utf8")) as Record<
      string,
      unknown
    >;
    expect(saved.app).toBe("till");
    expect(saved.base).toBe("main");
    expect(saved.jobs).toEqual(["till-add-item"]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.input.until.getTime()).toBe(new Date("2026-01-01T09:00:00.000Z").getTime());
    expect(calls[0]?.input.resumedFrom).toBeUndefined();
  });

  it("the doctor's missing findings stop the start", async () => {
    const setup = fresh();
    const { deps: night, calls } = deps(setup.root, {
      check: async () => [{ what: "Node", state: "missing", found: "old Node", fix: "install Node 22" }],
    });
    const { lines, out } = capture();
    expect(await run(["--app", "till"], out, night)).toBe(1);
    expect(lines.some((line) => line.includes("Node"))).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("a night without night.ended is carried on with the same settings", async () => {
    const setup = fresh();
    const folder = carriedOn(setup);
    const before = readFileSync(join(folder, "night.json"), "utf8");
    const { deps: night, calls } = deps(setup.root);
    const { lines, out } = capture();
    expect(await run(["--app", "till"], out, night)).toBe(0);
    expect(readFileSync(join(folder, "night.json"), "utf8")).toBe(before);
    expect(
      lines.some((line) =>
        line.includes(
          `cut off at ${CUT_AT} during budget-set-amount: Hands: starting budget-set-amount/fix#1.`,
        ),
      ),
    ).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.input.resumedFrom).toContain(`cut at ${CUT_AT} during budget-set-amount`);
    expect(calls[0]?.input.until.getTime()).toBe(new Date("2026-01-01T09:00:00.000Z").getTime());
  });

  it("a night on another base is carried on when that base is named, and the doctor is told", async () => {
    const setup = fresh();
    const file = join(carriedOn(setup), "night.json");
    const settings = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify({ ...settings, base: "rehearsal" }));
    const told: unknown[] = [];
    const { deps: night, calls } = deps(setup.root, {
      check: async (options) => {
        told.push(options.carryingOn);
        return [];
      },
    });
    const { lines, out } = capture();
    expect(await run(["--app", "till", "--base", "rehearsal"], out, night), lines.join("\n")).toBe(0);
    expect(calls[0]?.input.resumedFrom).toContain("the cut");
    expect(told).toEqual([true]);
  });

  it("the command line cannot change a carried-on night's settings", async () => {
    const setup = fresh();
    carriedOn(setup);
    const conflicts = [
      ["--jobs", "till-add-item"],
      ["--base", "other"],
      ["--until", "23:00"],
      ["--hours", "3"],
    ];
    for (const pair of conflicts) {
      const { deps: night, calls } = deps(setup.root);
      const { lines, out } = capture();
      expect(await run(["--app", "till", ...(pair as string[])], out, night)).toBe(2);
      expect(calls).toHaveLength(0);
      expect(lines.some((line) => line.includes("carried on with its own settings"))).toBe(true);
    }
  });

  it("a new night never writes into an old folder", async () => {
    const setup = fresh();
    mkdirSync(join(setup.root, "runs", NIGHT), { recursive: true });
    const { deps: night, calls } = deps(setup.root);
    expect(await run(["--app", "till", "--new"], capture().out, night)).toBe(0);
    expect(calls).toHaveLength(1);
    expect(existsSync(join(setup.root, "runs", `${NIGHT}-2`, "night.json"))).toBe(true);
  });

  it("a fault is not an end: step.failed, not night.ended", async () => {
    const setup = fresh();
    const { deps: night, calls } = deps(setup.root, {
      runNight: (async () => {
        throw new Error("the bench exploded");
      }) as never,
    });
    const { lines, out } = capture();
    expect(await run(["--app", "till"], out, night)).toBe(1);
    expect(lines.some((line) => line.includes("the bench exploded"))).toBe(true);
    const logText = readFileSync(join(setup.root, "runs", NIGHT, "night.jsonl"), "utf8");
    expect(logText).toContain('"did":"step.failed"');
    expect(logText).not.toContain('"did":"night.ended"');
    expect(calls).toHaveLength(0);
  });

  it("cutOff reads a log the real durable steps wrote", async () => {
    const setup = fresh();
    const folder = join(setup.root, "runs", NIGHT);
    mkdirSync(folder, { recursive: true });
    const log = openLog(join(folder, "night.jsonl"));
    const durable = openDurable({ stateDir: join(folder, "state"), log });
    const plain = {
      who: "hands" as const,
      repeatable: true,
      run: async () => null,
      say: () => "done",
    };
    await durable.once("till-add-item/commit#1", plain);
    let release!: () => void;
    const gate = new Promise<void>((settle) => {
      release = settle;
    });
    const hanging = durable.once("budget-set-amount/fix#1", {
      ...plain,
      run: async () => {
        await gate;
        return null;
      },
    });
    await new Promise((settle) => setTimeout(settle, 100));
    const cut = cutOff(join(folder, "night.jsonl"));
    expect(cut).not.toBeNull();
    expect(cut?.job).toBe("budget-set-amount");
    expect(cut?.say).toContain("starting budget-set-amount/fix#1");
    release();
    await hanging;
    log.close();
  });

  it("a night cut with SIGKILL in a child process is carried on, changed files and all", async () => {
    const setup = fresh();
    const effects = join(setup.root, "effects.txt");
    const child = join(setup.root, "child.ts");
    writeFileSync(
      child,
      [
        'import { pathToFileURL } from "node:url";',
        'import { writeFileSync } from "node:fs";',
        'import { execFileSync } from "node:child_process";',
        "const [root, effectsFile, repo] = process.argv.slice(2);",
        'const { run } = await import(pathToFileURL(repo + "/src/commands/night.ts").href);',
        "await run(",
        '  ["--app", "till"],',
        "  (line: string) => console.log(line),",
        "  {",
        "    root,",
        '    now: () => new Date("2026-01-01T02:00:00.000Z"),',
        "    check: async () => [],",
        "    openBench: (async () => ({",
        "      serves: async () => ({ fresh: true, stale: [], unchecked: [] }),",
        "      at: async (_c: string, fn: (seen: unknown) => unknown) => fn({ unchecked: [] }),",
        '      current: async () => ({ commit: "a".repeat(40), branch: "main" }),',
        "      close: async () => {},",
        "    })) as never,",
        "    blockSleep: () => null,",
        '    githubToken: async () => "test-token",',
        '    env: { NIGHT_TEST_KEY: "test-key" },',
        "    runNight: (async (input: { parts: { begin(): Promise<void> } }) => {",
        "      try {",
        '        const git = (args: string[]) => execFileSync("git", args, { cwd: process.argv[2] + "/apps/till/checkout", stdio: "ignore" });',
        '        git(["switch", "-c", "noctule/till-add-item"]);',
        '        writeFileSync(process.argv[2] + "/apps/till/checkout/fixed.txt", "half a fix\\n");',
        "        await input.parts.begin();",
        '        writeFileSync(effectsFile, "started");',
        "      } catch (error) {",
        '        writeFileSync(effectsFile, "failed: " + String(error));',
        "      }",
        "      await new Promise(() => setInterval(() => {}, 1000));",
        "    }) as never,",
        "  },",
        ");",
      ].join("\n"),
    );
    const first = spawn(process.execPath, [child, setup.root, effects, REPO], { stdio: "ignore" });
    const exited = new Promise((settle) => first.once("exit", settle));
    try {
      for (let waited = 0; !existsSync(effects) && waited < 20_000; waited += 100) {
        await new Promise((settle) => setTimeout(settle, 100));
      }
      expect(existsSync(effects)).toBe(true);
      // The child got as far as its branch and its half-made fix.
      expect(readFileSync(effects, "utf8")).toBe("started");
      first.kill("SIGKILL");
      await exited;
    } finally {
      first.kill("SIGKILL");
    }
    // The next start carries on, on the same branch, with the fix still there.
    const { deps: night, calls } = deps(setup.root, {
      runNight: (async (input: NightInput) => {
        await input.parts.begin();
        calls.push({ input });
        return { outcomes: [], endedBecause: "finished" };
      }) as never,
    });
    const { lines, out } = capture();
    expect(await run(["--app", "till"], out, night)).toBe(0);
    expect(lines.some((line) => line.includes("Carrying on."))).toBe(true);
    expect(calls).toHaveLength(1);
    const git = gitOf(setup.checkout);
    expect(git(["branch", "--show-current"]).trim()).toBe("noctule/till-add-item");
    expect(readFileSync(join(setup.checkout, "fixed.txt"), "utf8")).toBe("half a fix\n");
  });
});

describe("noctule night with the real bench", () => {
  it("a night runs, the bench's lock is released, and a second start is refused", async () => {
    const setup = fresh();
    const port = await freePort();
    const script = writeScript(setup.root, "plain.cjs", PLAIN_SERVER);
    const server = spawn("node", [script, setup.checkout, String(port)], { stdio: "ignore" });
    children.push(server);
    await waitUp(`http://127.0.0.1:${port}`);
    realBenchApp(setup, script, port);
    // The first start holds the bench's own lock for as long as it runs.
    let release!: () => void;
    const gate = new Promise<void>((settle) => {
      release = settle;
    });
    const holding = deps(setup.root, {
      openBench: undefined,
      runNight: (async () => {
        await gate;
        return { outcomes: [], endedBecause: "finished" };
      }) as never,
    });
    const first = run(["--app", "till"], capture().out, holding.deps);
    for (let waited = 0; !existsSync(`${setup.checkout}.lock`) && waited < 10_000; waited += 100) {
      await sleep(100);
    }
    expect(existsSync(`${setup.checkout}.lock`)).toBe(true);
    // A second start is refused by that lock, and nothing was written.
    const { deps: second, calls } = deps(setup.root, { openBench: undefined });
    const { lines, out } = capture();
    expect(await run(["--app", "till"], out, second)).toBe(1);
    expect(lines.some((line) => line.includes("another writer holds"))).toBe(true);
    expect(calls).toHaveLength(0);
    expect(readdirSync(join(setup.root, "runs"))).toHaveLength(1);
    release();
    expect(await first).toBe(0);
    expect(existsSync(`${setup.checkout}.lock`)).toBe(false);
  }, 30_000);

  it("after a SIGKILL the next start takes the dead lock over and carries on", async () => {
    const setup = fresh();
    const port = await freePort();
    const script = writeScript(setup.root, "plain.cjs", PLAIN_SERVER);
    const server = spawn("node", [script, setup.checkout, String(port)], { stdio: "ignore" });
    children.push(server);
    await waitUp(`http://127.0.0.1:${port}`);
    realBenchApp(setup, script, port);
    const effects = join(setup.root, "effects.txt");
    const child = join(setup.root, "child-real.ts");
    writeFileSync(
      child,
      [
        'import { pathToFileURL } from "node:url";',
        'import { writeFileSync } from "node:fs";',
        'import { execFileSync } from "node:child_process";',
        "const [root, effectsFile, repo] = process.argv.slice(2);",
        'const { run } = await import(pathToFileURL(repo + "/src/commands/night.ts").href);',
        "await run(",
        '  ["--app", "till"],',
        "  (line: string) => console.log(line),",
        "  {",
        "    root,",
        '    now: () => new Date("2026-01-01T02:00:00.000Z"),',
        "    check: async () => [],",
        "    blockSleep: () => null,",
        '    githubToken: async () => "test-token",',
        '    env: { NIGHT_TEST_KEY: "test-key" },',
        "    runNight: (async (input: { parts: { begin(): Promise<void> } }) => {",
        "      try {",
        '        const git = (args: string[]) => execFileSync("git", args, { cwd: root + "/apps/till/checkout", stdio: "ignore" });',
        '        git(["switch", "-c", "noctule/till-add-item"]);',
        '        writeFileSync(root + "/apps/till/checkout/fixed.txt", "half a fix\\n");',
        "        await input.parts.begin();",
        '        writeFileSync(effectsFile, "started");',
        "      } catch (error) {",
        '        writeFileSync(effectsFile, "failed: " + String(error));',
        "      }",
        "      await new Promise(() => {});",
        "    }) as never,",
        "  },",
        ");",
      ].join("\n"),
    );
    const first = spawn(process.execPath, [child, setup.root, effects, REPO], { stdio: "ignore" });
    const exited = new Promise<number | null>((settle) => first.once("exit", settle));
    try {
      for (let waited = 0; !existsSync(effects) && waited < 20_000; waited += 100) {
        await sleep(100);
      }
      expect(existsSync(effects)).toBe(true);
      // The child got as far as its branch and its half-made fix.
      expect(readFileSync(effects, "utf8")).toBe("started");
      first.kill("SIGKILL");
      await exited;
    } finally {
      first.kill("SIGKILL");
    }
    // The dead lock is taken over; the working copy is where the cut left it.
    const { deps: next, calls } = deps(setup.root, {
      openBench: undefined,
      runNight: (async (input: NightInput) => {
        await input.parts.begin();
        calls.push({ input });
        return { outcomes: [], endedBecause: "finished" };
      }) as never,
    });
    const { lines, out } = capture();
    expect(await run(["--app", "till"], out, next)).toBe(0);
    expect(lines.some((line) => line.includes("Carrying on."))).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.input.resumedFrom).toBeDefined();
    const git = gitOf(setup.checkout);
    expect(git(["branch", "--show-current"]).trim()).toBe("noctule/till-add-item");
    expect(readFileSync(join(setup.checkout, "fixed.txt"), "utf8")).toBe("half a fix\n");
    expect(existsSync(`${setup.checkout}.lock`)).toBe(false);
  }, 60_000);
});
