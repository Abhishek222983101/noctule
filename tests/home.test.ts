import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bashQuote, type HookSpec, tomlString, writeHome } from "../src/hands/home.ts";

const KEY = "sk-noctule-test-9f2c4b";
const OPTIONS = {
  provider: "nightly",
  baseUrl: "https://api.example.test/v1",
  model: "z-ai/glm-5.3-flash",
  keyEnv: "NOCTULE_MODEL_KEY",
  session: "job-007-try-2",
};

const stopStandIn = (): HookSpec => ({
  when: "Stop",
  id: "stop-stand-in",
  file: "/tmp/no-such-stop.ts",
  timeout: 5,
});

let home = "";

beforeEach(() => {
  home = join(tmpdir(), `noctule-home-${Date.now()}-${Math.floor(Math.random() * 1e6)}`);
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

function read(file: string): string {
  return readFileSync(join(home, "config", file), "utf8");
}

function mode(file: string): number {
  return statSync(file === "" ? home : join(home, file)).mode & 0o777;
}

describe("writeHome", () => {
  it("makes the home 0700 and its files 0600", () => {
    const { hooksPath } = writeHome(home, OPTIONS);
    expect(hooksPath).toBe(join(home, "noctule-hooks.json"));
    expect(mode("")).toBe(0o700);
    expect(mode("config")).toBe(0o700);
    expect(mode("config/user-settings.toml")).toBe(0o600);
    expect(mode("noctule-hooks.json")).toBe(0o600);
    expect(existsSync(join(home, "config", "hooks.json"))).toBe(false);
  });

  it("keeps a too-open folder from before", () => {
    mkdirSync(join(home, "config"), { recursive: true });
    chmodSync(home, 0o755);
    chmodSync(join(home, "config"), 0o755);
    writeHome(home, OPTIONS);
    expect(mode("config")).toBe(0o700);
    expect(mode("config/user-settings.toml")).toBe(0o600);
  });

  it("writes provider, model and the literal session header", () => {
    writeHome(home, OPTIONS);
    const settings = read("user-settings.toml");
    expect(settings).toContain(`[provider_profiles.nightly]`);
    expect(settings).toContain(`service = "openai_compatible"`);
    expect(settings).toContain(`base_url = "https://api.example.test/v1"`);
    expect(settings).toContain(`wire_api = "chat"`);
    expect(settings).toContain(`default_build_base_model = "z-ai/glm-5.3-flash"`);
    expect(settings).toContain(`"CommandCode-Session-Id" = "job-007-try-2"`);
  });

  it("takes the session header's name as an option", () => {
    writeHome(home, { ...OPTIONS, sessionHeader: "X-Session" });
    expect(read("user-settings.toml")).toContain(`"X-Session" = "job-007-try-2"`);
  });

  it("refuses a provider name outside [a-z][a-z0-9_-]*", () => {
    expect(() => writeHome(home, { ...OPTIONS, provider: "Nightly" })).toThrow(/provider profile name/);
    expect(() => writeHome(home, { ...OPTIONS, provider: "a b" })).toThrow(/provider profile name/);
    expect(() => writeHome(home, { ...OPTIONS, provider: "nightly" })).not.toThrow();
  });

  it("names the key's environment and never the key", () => {
    writeHome(home, OPTIONS);
    const settings = read("user-settings.toml");
    expect(settings).toContain(
      `authentication = { primary = { source = "environment", name = "NOCTULE_MODEL_KEY" } }`,
    );
    expect(settings).not.toContain(KEY);
  });

  it("escapes TOML strings so a value cannot break out", () => {
    expect(tomlString('say "hi" \\ go')).toBe('"say \\"hi\\" \\\\ go"');
    expect(tomlString("two\nlines")).toBe('"two\\u000alines"');
    expect(tomlString("tab\there")).toBe('"tab\\u0009here"');
    const hostile = { ...OPTIONS, session: 'job" \n \\ done' };
    writeHome(home, hostile);
    const settings = read("user-settings.toml");
    expect(settings).toContain(`"CommandCode-Session-Id" = "job\\" \\u000a \\\\ done"`);
    expect(settings).toContain(
      `authentication = { primary = { source = "environment", name = "NOCTULE_MODEL_KEY" } }`,
    );
  });

  it("points Stop and PreToolUse at our hook files, run with node", () => {
    const { hooksPath } = writeHome(home, OPTIONS);
    const hooks = JSON.parse(readFileSync(hooksPath, "utf8")) as {
      hooks: Record<string, { hooks: Record<string, unknown>[] }[]>;
    };
    for (const [id, tail, timeout] of [
      ["Stop", "hooks/stop.ts", 180],
      ["PreToolUse", "hooks/fence.ts", 20],
    ] as const) {
      const entries = hooks.hooks[id] ?? [];
      expect(entries.length).toBe(1);
      const hook = entries[0]?.hooks?.[0] as Record<string, unknown> | undefined;
      expect(hook?.shell).toBe("bash");
      expect(hook?.onFailure).toBe("block");
      expect(hook?.timeout).toBe(timeout);
      expect(hook?.command).toMatch(new RegExp(`^node '[^']*/${tail.replace(".", "\\.")}'$`));
    }
  });

  it("takes the hook list as a parameter, paths quoted for bash", () => {
    const spaced = join(home, "hook with space.ts");
    const { hooksPath } = writeHome(home, {
      ...OPTIONS,
      hooks: [{ when: "PreToolUse", id: "fence-stand-in", file: spaced, timeout: 7 }],
    });
    const hooks = JSON.parse(readFileSync(hooksPath, "utf8")) as {
      hooks: Record<string, { hooks: Record<string, unknown>[] }[]>;
    };
    expect(hooks.hooks.Stop?.[0]?.hooks ?? []).toEqual([]);
    const hook = hooks.hooks.PreToolUse?.[0]?.hooks?.[0] as Record<string, unknown>;
    expect(hook.id).toBe("fence-stand-in");
    expect(hook.timeout).toBe(7);
    expect(hook.command).toBe(`node '${spaced}'`);
  });

  it("refuses a hook list that names nothing tirion can run", () => {
    const wrongWhen = {
      ...OPTIONS,
      hooks: [{ ...stopStandIn(), when: "PreToolRun" as HookSpec["when"] }],
    };
    expect(() => writeHome(home, wrongWhen)).toThrow(/whole hook/);
    const noId = { ...OPTIONS, hooks: [{ ...stopStandIn(), id: "" }] };
    expect(() => writeHome(home, noId)).toThrow(/whole hook/);
    const noTimeout = {
      ...OPTIONS,
      hooks: [{ ...stopStandIn(), timeout: undefined as unknown as number }],
    };
    expect(() => writeHome(home, noTimeout)).toThrow(/whole hook/);
  });

  it("quotes the hook path for bash, spaces and all", () => {
    expect(bashQuote("/a b/c.ts")).toBe("'/a b/c.ts'");
    expect(bashQuote("/a'b/c.ts")).toBe("'/a'\\''b/c.ts'");
    expect(bashQuote("/a$b/c.ts")).toBe("'/a$b/c.ts'");
  });
});
