import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/night/config.ts";

let folder = "";
afterEach(() => {
  if (folder !== "") rmSync(folder, { recursive: true, force: true });
  folder = "";
});

function write(text: string): string {
  folder = mkdtempSync(join(tmpdir(), "noctule-config-"));
  const file = join(folder, "noctule.config.json");
  writeFileSync(file, text);
  return file;
}

const GOOD = {
  repo: "octocat/noctule",
  base: "main",
  sonar: { project: "octocat_noctule", organization: "octocat" },
  models: {
    hands: { model: "z-ai/glm-5.3-flash", baseUrl: "https://api.example.test/v1", keyEnv: "NIGHT_KEY" },
    handsStrong: { model: "z-ai/glm-strong", baseUrl: "https://api.example.test/v1", keyEnv: "NIGHT_KEY" },
    ear: { model: "whisper-1", baseUrl: "https://api.example.test/v1", keyEnv: "EAR_KEY" },
  },
};

describe("loadConfig", () => {
  it("reads a good config field by field", () => {
    const config = loadConfig(write(JSON.stringify(GOOD)));
    expect(config.repo).toBe("octocat/noctule");
    expect(config.base).toBe("main");
    expect(config.sonar).toEqual({ project: "octocat_noctule", organization: "octocat" });
    expect(config.models.hands.model).toBe("z-ai/glm-5.3-flash");
    expect(config.models.handsStrong.keyEnv).toBe("NIGHT_KEY");
    expect(config.models.ear).toEqual({
      model: "whisper-1",
      baseUrl: "https://api.example.test/v1",
      keyEnv: "EAR_KEY",
    });
  });

  it("names the field that is missing", () => {
    const file = write(JSON.stringify({ ...GOOD, base: undefined }));
    expect(() => loadConfig(file)).toThrow(/base/);
  });

  it("refuses a repo without owner/name", () => {
    const file = write(JSON.stringify({ ...GOOD, repo: "noctule" }));
    expect(() => loadConfig(file)).toThrow(/repo/);
  });

  it("refuses a baseUrl that is not a url", () => {
    const file = write(
      JSON.stringify({
        ...GOOD,
        models: { ...GOOD.models, ear: { ...GOOD.models.ear, baseUrl: "api.example" } },
      }),
    );
    expect(() => loadConfig(file)).toThrow(/models\.ear\.baseUrl/);
  });

  it("refuses a keyEnv that is not an environment variable name", () => {
    const file = write(
      JSON.stringify({
        ...GOOD,
        models: { ...GOOD.models, hands: { ...GOOD.models.hands, keyEnv: "sk-live-123" } },
      }),
    );
    expect(() => loadConfig(file)).toThrow(/models\.hands\.keyEnv/);
  });

  it("refuses a field it does not know", () => {
    const file = write(JSON.stringify({ ...GOOD, modles: {} }));
    expect(() => loadConfig(file)).toThrow(/modles/);
  });

  it("refuses a file that is not JSON", () => {
    const file = write("{not json");
    expect(() => loadConfig(file)).toThrow(/not readable JSON/);
  });

  it("refuses a file that is not an object", () => {
    const file = write("[1,2]");
    expect(() => loadConfig(file)).toThrow(/JSON object/);
  });
});
