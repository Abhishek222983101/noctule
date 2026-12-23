// The command line table: every command of section 18 answers --help with
// what it does, its options and an example; unknown commands and options get
// one plain sentence with the nearest known one; the commands not built yet
// say so with exit 3. Nothing here runs a real program: the commands that
// need one take it injected.
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { COMMANDS, main } from "../src/cli.ts";
import { hashLine, type LogLine, lineText, ZERO_HASH } from "../src/log/line.ts";
import { version } from "../src/version.ts";

const run = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));

function capture(): { lines: string[]; out: (line: string) => void } {
  const lines: string[] = [];
  return { lines, out: (line) => lines.push(line) };
}

const SECTION_18 = ["doctor", "night", "hear", "map", "demo", "break", "plugin", "verify", "report"];
const NOT_BUILT = ["demo", "break"];

// A small intact night log: each line's hash covers the line before it.
function chain(count: number): string {
  const lines: string[] = [];
  let prev = ZERO_HASH;
  for (let n = 1; n <= count; n += 1) {
    const line: LogLine = {
      n,
      t: `2026-01-01T00:00:0${n}`,
      who: "night",
      did: "night.started",
      say: "The night starts.",
      prev,
      hash: "",
    };
    line.hash = hashLine(line);
    lines.push(lineText(line));
    prev = line.hash;
  }
  return `${lines.join("\n")}\n`;
}

describe("noctule cli", () => {
  it("prints the version and returns 0", async () => {
    const { lines, out } = capture();
    expect(await main(["--version"], out)).toBe(0);
    expect(lines).toEqual([version]);
  });

  it("lists the commands of section 18 on --help and with no argument", async () => {
    for (const argv of [[], ["--help"], ["-h"]]) {
      const { lines, out } = capture();
      expect(await main(argv, out)).toBe(0);
      expect(lines[0]).toContain("--help");
      const said = lines.join("\n");
      for (const name of SECTION_18) expect(said).toContain(name);
    }
  });

  it("the table holds exactly the commands of section 18, each with help", () => {
    expect(COMMANDS.map((command) => command.name)).toEqual(SECTION_18);
    for (const command of COMMANDS) {
      expect(command.summary).not.toBe("");
      expect(command.help).toContain(command.name);
      expect(command.help).toContain("Options");
      expect(command.help).toContain("Example");
    }
  });

  it("every command answers --help with its own help and returns 0", async () => {
    for (const command of COMMANDS) {
      const { lines, out } = capture();
      expect(await main([command.name, "--help"], out), command.name).toBe(0);
      expect(lines[0]).toContain(command.name);
    }
  });

  it("a command answers -h the same as --help", async () => {
    const { lines, out } = capture();
    expect(await main(["map", "-h"], out)).toBe(0);
    expect(lines[0]).toContain("map");
  });

  it("a command that is not built yet says so in one line and ends with 3", async () => {
    for (const name of NOT_BUILT) {
      const { lines, out } = capture();
      expect(await main([name], out), name).toBe(3);
      expect(lines).toEqual([`noctule ${name}: not built yet.`]);
    }
  });

  it("names an unknown command and points to --help, and returns 2", async () => {
    const { lines, out } = capture();
    expect(await main(["flap"], out)).toBe(2);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("flap");
    expect(lines[0]).toContain("--help");
  });

  it("names the nearest known command for a typo", async () => {
    const { lines, out } = capture();
    expect(await main(["docter"], out)).toBe(2);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("docter");
    expect(lines[0]).toContain('"doctor"');
  });

  it("names an unknown option with the nearest known one and returns 2", async () => {
    const { lines, out } = capture();
    expect(await main(["doctor", "--apps"], out)).toBe(2);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("--apps");
    expect(lines[0]).toContain('"--app"');
  });

  it("names the nearest known option at the top level too", async () => {
    const { lines, out } = capture();
    expect(await main(["--hel"], out)).toBe(2);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("--hel");
    expect(lines[0]).toContain('"--help"');
  });

  it("a doctor run that is ready ends with ready and 0", async () => {
    const { run: doctorRun } = await import("../src/commands/doctor.ts");
    const { lines, out } = capture();
    const code = await doctorRun([], out, {
      check: () =>
        Promise.resolve([
          { what: "Node", state: "ready", found: "Node 22 is here", fix: "" },
          { what: "Docker", state: "warning", found: "the image is not built", fix: "Nothing to do now." },
        ]),
    });
    expect(code).toBe(0);
    expect(lines[lines.length - 1]).toBe("ready");
  });

  it("a doctor run with problems says how many things to fix and ends with 1", async () => {
    const { run: doctorRun } = await import("../src/commands/doctor.ts");
    const { lines, out } = capture();
    const code = await doctorRun([], out, {
      check: () =>
        Promise.resolve([
          { what: "Node", state: "ready", found: "Node 22 is here", fix: "" },
          {
            what: "Docker",
            state: "missing",
            found: "Docker did not answer",
            fix: 'Start Docker ("sudo systemctl start docker").',
          },
        ]),
    });
    expect(code).toBe(1);
    expect(lines).toContain("missing Docker  Docker did not answer");
    expect(lines).toContain('    Start Docker ("sudo systemctl start docker").');
    expect(lines[lines.length - 1]).toBe("not ready: 1 thing to fix");
  });

  it("doctor refuses an unknown option with the nearest known one", async () => {
    const { run: doctorRun } = await import("../src/commands/doctor.ts");
    const { lines, out } = capture();
    expect(await doctorRun(["--ap"], out)).toBe(2);
    expect(lines).toEqual(['noctule doctor: unknown option "--ap"; the nearest known option is "--app".']);
  });

  it("doctor refuses loose arguments and a --app without a folder", async () => {
    const { run: doctorRun } = await import("../src/commands/doctor.ts");
    const loose = capture();
    expect(await doctorRun(["extra"], loose.out)).toBe(2);
    expect(loose.lines).toEqual(['noctule doctor: unexpected argument "extra"; use --app <app>.']);
    const bare = capture();
    expect(await doctorRun(["--app"], bare.out)).toBe(2);
    expect(bare.lines).toEqual([
      "noctule doctor: --app needs a name or a folder: noctule doctor --app <app>.",
    ]);
  });

  it("doctor reads the settings and resolves --app, a name or a folder", async () => {
    const { readSettings, resolveApp, run: doctorRun } = await import("../src/commands/doctor.ts");
    const folder = mkdtempSync(join(tmpdir(), "cli-doctor-"));
    try {
      expect(readSettings(folder)).toEqual({ because: "noctule.config.json is missing" });
      writeFileSync(join(folder, "noctule.config.json"), "not json");
      expect(readSettings(folder)).toEqual({ because: "noctule.config.json is not valid JSON" });
      writeFileSync(
        join(folder, "noctule.config.json"),
        JSON.stringify({ base: "master", models: { hands: { keyEnv: "KEY_A" } } }),
      );
      const thin = readSettings(folder);
      expect("because" in thin && thin.because).toContain("models.handsStrong.keyEnv is missing");
      expect("because" in thin && thin.because).toContain("no sonar project is named");
      writeFileSync(
        join(folder, "noctule.config.json"),
        JSON.stringify({
          base: "master",
          sonar: { project: "p_fork", organization: "p" },
          models: {
            hands: { model: "a/model", baseUrl: "https://api.example.test/v1", keyEnv: "KEY_A" },
            handsStrong: { model: "b/model", baseUrl: "https://api.example.test/v1", keyEnv: "KEY_A" },
            ear: { model: "c/model", baseUrl: "https://api.example.test/v1", keyEnv: "KEY_B" },
          },
        }),
      );
      const whole = readSettings(folder);
      expect("settings" in whole && whole.settings).toEqual({
        keyEnvs: ["KEY_A", "KEY_B"],
        models: [
          { name: "hands", model: "a/model", baseUrl: "https://api.example.test/v1", keyEnv: "KEY_A" },
          { name: "handsStrong", model: "b/model", baseUrl: "https://api.example.test/v1", keyEnv: "KEY_A" },
          { name: "ear", model: "c/model", baseUrl: "https://api.example.test/v1", keyEnv: "KEY_B" },
        ],
        sonar: { project: "p_fork", organization: "p" },
        base: "master",
      });

      mkdirSync(join(folder, "apps", "actual"), { recursive: true });
      expect(resolveApp("actual", folder)).toEqual({ folder: join(folder, "apps", "actual") });
      const unknown = resolveApp("nope", folder);
      expect("problem" in unknown && unknown.problem).toContain('no app named "nope"');
      expect("problem" in unknown && unknown.problem).toContain("the apps are actual");
      expect(resolveApp("work/actual", folder)).toEqual({ folder: "work/actual" });
      expect("problem" in resolveApp("nope", join(folder, "gone"))).toBe(true);

      const named = capture();
      await doctorRun([], named.out, {
        marks: true,
        check: () =>
          Promise.resolve([
            {
              what: "app.json",
              state: "warning",
              found: 'not checked, because no app named "nope"',
              fix: "",
            },
          ]),
      });
      expect(named.lines[0]).toBe('! app.json  not checked, because no app named "nope"');
      expect(named.lines[named.lines.length - 1]).toBe("ready");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("verify checks a file the chain way", async () => {
    const { run: verifyRun } = await import("../src/commands/verify.ts");
    const folder = mkdtempSync(join(tmpdir(), "cli-verify-"));
    try {
      const good = join(folder, "empty.jsonl");
      writeFileSync(good, "");
      const { lines, out } = capture();
      expect(await verifyRun([good], out)).toBe(1);
      expect(lines).toEqual(["The file is empty; a night log starts with line 1."]);

      const unreadable = join(folder, "unreadable.jsonl");
      writeFileSync(unreadable, "{}\n{}\n");
      const unreadableLines = capture();
      expect(await verifyRun([unreadable], unreadableLines.out)).toBe(1);
      expect(unreadableLines.lines[0]).toContain("line 1 unreadable");

      const torn = join(folder, "torn.jsonl");
      writeFileSync(torn, "not json");
      const tornLines = capture();
      expect(await verifyRun([torn], tornLines.out)).toBe(1);
      expect(tornLines.lines[0]).toContain("line 1 torn");

      const missing = join(folder, "no.jsonl");
      const gone = capture();
      expect(await verifyRun([missing], gone.out)).toBe(2);
      expect(gone.lines[0]).toContain(`no file "${missing}"`);

      const strange = capture();
      expect(await verifyRun(["--weird"], strange.out)).toBe(2);
      expect(strange.lines).toEqual([
        "noctule verify needs a file: noctule verify <night folder or night.jsonl>.",
      ]);

      const folderFile = join(folder, "a-folder");
      mkdirSync(folderFile);
      const cannot = capture();
      expect(await verifyRun([folderFile], cannot.out)).toBe(2);
      expect(cannot.lines[0]).toContain("is no night folder");

      const intact = join(folder, "intact.jsonl");
      writeFileSync(intact, chain(2));
      const whole = capture();
      expect(await verifyRun([intact], whole.out)).toBe(0);
      expect(whole.lines).toEqual(["2 lines. Nothing was changed."]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("map needs a page and an app, and prints the groups of the map", async () => {
    const { run: mapRun } = await import("../src/commands/map.ts");
    const app = mkdtempSync(join(tmpdir(), "cli-map-"));
    try {
      writeFileSync(
        join(app, "app.json"),
        JSON.stringify({
          id: "till",
          name: "Corner Till",
          url: "http://127.0.0.1:4173",
          shortcuts: [],
          edit: ["."],
          checks: [],
          fresh: { start: "/", ready: { text: "Oat milk" }, prepare: [{ click: "open-sales" }] },
        }),
      );
      const none = capture();
      expect(await mapRun([], none.out)).toBe(2);
      expect(none.lines).toEqual(["noctule map needs a page: noctule map <path> --app <folder>."]);

      const wrong = capture();
      expect(await mapRun(["/", "--bogus"], wrong.out)).toBe(2);
      expect(wrong.lines).toEqual(['noctule map: unknown option "--bogus"; try "noctule --help".']);

      const mapped = capture();
      const code = await mapRun(["/", "--app", app], mapped.out, {
        map: (loaded, screen, limits) => {
          expect(loaded.url).toBe("http://127.0.0.1:4173");
          expect(screen).toEqual({
            path: "/",
            ready: { text: "Oat milk" },
            prepare: [{ click: "open-sales" }],
          });
          expect(limits.tabs).toBeGreaterThan(0);
          return Promise.resolve({
            screen,
            at: "now",
            parts: [],
            groups: [
              { group: "button|open-sales", count: 2, dark: 1, does: "no", example: "button.open-sales" },
            ],
            lit: 1,
            dark: 1,
            unknown: 0,
            tabs: 4,
            arrows: 0,
            fullRound: true,
          });
        },
      });
      expect(code).toBe(0);
      expect(mapped.lines[0]).toContain("map of http://127.0.0.1:4173/: 1 lit, 1 dark, 0 unknown");
      expect(mapped.lines[1]).toContain("does not work by keyboard");

      writeFileSync(
        join(app, "app.json"),
        JSON.stringify({
          id: "till",
          name: "Corner Till",
          url: "http://127.0.0.1:4173",
          shortcuts: [],
          edit: ["."],
          checks: [],
        }),
      );
      const noFresh = capture();
      expect(
        await mapRun(["/", "--app", app], noFresh.out, { map: () => Promise.reject(new Error("never")) }),
      ).toBe(2);
      expect(noFresh.lines[0]).toContain("no fresh start");
    } finally {
      rmSync(app, { recursive: true, force: true });
    }
  });

  it("map refuses loose arguments, a broken app.json and a map that fails", async () => {
    const { run: mapRun } = await import("../src/commands/map.ts");
    const app = mkdtempSync(join(tmpdir(), "cli-map-"));
    try {
      const bare = capture();
      expect(await mapRun(["/", "--app"], bare.out)).toBe(2);
      expect(bare.lines).toEqual(["noctule map: --app needs a folder: noctule map <path> --app <folder>."]);

      const two = capture();
      expect(await mapRun(["/", "/x", "--app", app], two.out)).toBe(2);
      expect(two.lines).toEqual(["noctule map: one page at a time: noctule map <path> --app <folder>."]);

      writeFileSync(join(app, "app.json"), "not json");
      const broken = capture();
      expect(await mapRun(["/", "--app", app], broken.out)).toBe(2);
      expect(broken.lines[0]).toContain("is not JSON");

      writeFileSync(
        join(app, "app.json"),
        JSON.stringify({
          id: "till",
          name: "Corner Till",
          url: "http://127.0.0.1:4173",
          shortcuts: [],
          edit: ["."],
          checks: [],
          fresh: { start: "/", ready: { text: "Oat milk" }, prepare: [{ click: "open-sales" }] },
        }),
      );
      const failed = capture();
      expect(
        await mapRun(["/", "--app", app], failed.out, {
          map: () => Promise.reject(new Error("the page is down")),
        }),
      ).toBe(1);
      expect(failed.lines).toEqual(["noctule map: the map of / failed: the page is down"]);

      const whole = capture();
      await mapRun(["https://example.com/settings", "--app", app], whole.out, {
        map: (_loaded, screen) => {
          expect(screen.path).toBe("/settings");
          return Promise.reject(new Error("stop here"));
        },
      });
      expect(whole.lines[0]).toContain("the map of /settings failed: stop here");
    } finally {
      rmSync(app, { recursive: true, force: true });
    }
  });

  it("runs as a real child process with node", async () => {
    const { stdout, stderr } = await run("node", ["src/cli.ts", "--version"], { cwd: root });
    expect(stdout.trim()).toBe(version);
    expect(stderr).toBe("");
  });
});
