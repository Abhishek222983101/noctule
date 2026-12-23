// noctule replay: the second night. Once for real on the demo till, with the
// fix in and with the fix out; then each answer it can give, with stand-ins.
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
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { copyApp } from "../src/bench/copy.ts";
import { runGit } from "../src/bench/git.ts";
import { freePort, startServer, stopServer, waitReady } from "../src/bench/server.ts";
import { type ReplayDeps, run } from "../src/commands/replay.ts";

const REPO = resolve(import.meta.dirname, "..");
const DEMO = join(REPO, "demo-app");
const JOB = "till-change-price";
const KEYS = ["Tab x 3", "Enter", "Control+a", '"2.10"', "Enter"];
const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function nightWith(route: unknown = { job: JOB, keys: KEYS, commit: "ca3f588235ff" }): string {
  const night = mkdtempSync(join(tmpdir(), "noctule-replay-"));
  folders.push(night);
  const job = join(night, "jobs", JOB);
  mkdirSync(job, { recursive: true });
  mkdirSync(join(night, "jobs", "till-never-opened"));
  writeFileSync(join(job, "card.json"), readFileSync(join(DEMO, "jobs", `${JOB}.json`), "utf8"));
  if (route !== null) writeFileSync(join(job, "route.json"), JSON.stringify(route));
  return night;
}

async function replayed(argv: string[], deps?: ReplayDeps): Promise<{ code: number; said: string }> {
  const lines: string[] = [];
  const code = await run(argv, (line) => lines.push(line), deps);
  return { code, said: lines.join("\n") };
}

const saved = (night: string): Record<string, unknown> => {
  const [file] = readdirSync(join(night, "replays"));
  return JSON.parse(readFileSync(join(night, "replays", file ?? ""), "utf8")) as Record<string, unknown>;
};

describe("noctule replay", () => {
  it("says a route works with the fix in, and names who is locked out with the fix gone", {
    timeout: 60_000,
  }, async () => {
    const night = nightWith();
    const till = await copyApp(DEMO, join(night, "till"));
    await runGit(till, ["apply", join(DEMO, "patches", `${JOB}.patch`)]);
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const server = startServer({ folder: till, start: ["node", "server.ts", String(port)] });
    try {
      await waitReady(url, "Till", 10_000);
      const asked = [night, "--app", DEMO, "--url", url];
      const good = await replayed(asked);
      expect(good.code, good.said).toBe(0);
      expect(good.said).toContain("still works, the same 7 keys");
      expect(good.said).toContain("no model, $0.00");
      await runGit(till, ["apply", "--reverse", join(DEMO, "patches", `${JOB}.patch`)]);
      const gone = await replayed(asked);
      expect(gone.code, gone.said).toBe(1);
      expect(gone.said).toContain("LOCKED OUT AGAIN");
      expect(gone.said).toContain("Last seen working at commit ca3f588");
    } finally {
      await stopServer(server);
    }
  });

  it("a longer way is no alarm: the new keys are kept", async () => {
    const night = nightWith();
    const { code, said } = await replayed([night, "--app", DEMO], {
      press: async () => ({ ok: false, sentence: "nothing changed" }),
      walk: async () => ({ result: "finished", sentence: "arrived", route: ["Tab x 4", "Enter"] }),
    });
    expect(code).toBe(0);
    expect(said).toContain("still works, by a new way: 5 keys now");
    expect(saved(night)).toMatchObject({ modelCalls: 0, costUsd: 0, answers: [{ state: "moved" }] });
  });

  it.each<[string, ReplayDeps]>([
    [
      "the walk can't say",
      {
        press: async () => ({ ok: false, sentence: "no" }),
        walk: async () => ({ result: "unclear", sentence: "it hung", route: undefined as never }),
      },
    ],
    [
      "the page is away",
      {
        press: async () => {
          throw new Error("the page is away");
        },
      },
    ],
  ])("is unclear, never fine, when %s", async (_what, deps) => {
    const { code, said } = await replayed([nightWith(), "--app", DEMO], deps);
    expect(code).toBe(1);
    expect(said).toContain("unclear.");
    expect(said).toContain("0 of 1 jobs");
  });

  it.each<[string, () => string[], string]>([
    ["no night", () => [], "needs a night and its app"],
    ["a folder that isn't there", () => ["/nowhere", "--app", DEMO], "there is no folder /nowhere"],
    ["an unknown app", () => [nightWith(), "--app", "nobody"], 'no app named "nobody"'],
    ["an unknown option", () => ["--fast"], "--fast"],
    ["a night that opened nothing", () => [nightWith(null), "--app", DEMO], "opened no route"],
    ["a route with no keys", () => [nightWith({ keys: [] }), "--app", DEMO], "has no keys in it"],
  ])("refuses %s", async (_what, argv, why) => {
    const { code, said } = await replayed(argv());
    expect(code).toBe(2);
    expect(said).toContain(why);
  });

  it("nothing it loads can reach a model or Tirion", () => {
    const seen = new Set<string>();
    const visit = (file: string): void => {
      if (seen.has(file) || !existsSync(file)) return;
      seen.add(file);
      const text = readFileSync(file, "utf8");
      for (const [, type, from] of text.matchAll(/^(?:import|export)( type)?[^;]*? from "([^"]+)";/gms)) {
        if (type !== undefined || from === undefined) continue;
        if (from.startsWith(".")) visit(resolve(dirname(file), from));
        else seen.add(from);
      }
    };
    visit(join(REPO, "src/commands/replay.ts"));
    const all = [...seen].map((file) => file.replace(`${REPO}/`, ""));
    expect(all).toContain("src/senses/sweep.ts");
    expect(all.filter((file) => /^src\/(brain|hands|senses\/ear)\/|omega/.test(file))).toEqual([]);
  });
});
