// noctule.config.json at the repository's root: what one night is pointed at.
// Checked field by field, so a wrong entry is named outright, never guessed.

import { readFileSync } from "node:fs";
import type { ModelChoice, NightConfig } from "./place.ts";

const OWNER_NAME = /^[^\s/]+\/[^\s/]+$/;
const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/;
const FIELDS = ["repo", "base", "sonar", "models"] as const;
const MODEL_FIELDS = ["hands", "handsStrong", "ear"] as const;

function fail(field: string, why: string): never {
  throw new Error(`noctule.config.json: ${field} ${why}`);
}

function object(field: string, value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(field, "must be a JSON object");
  }
  return value as Record<string, unknown>;
}

function text(field: string, value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") fail(field, "must be a non-empty string");
  return value;
}

function unknownFields(field: string, seen: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(seen)) {
    if (!(allowed as readonly string[]).includes(key)) fail(`${field}.${key}`, "is not a known field");
  }
}

function choice(field: string, value: unknown): ModelChoice {
  const seen = object(field, value);
  unknownFields(field, seen, ["model", "baseUrl", "keyEnv"]);
  const model = text(`${field}.model`, seen.model);
  const baseUrl = text(`${field}.baseUrl`, seen.baseUrl);
  if (!/^https?:\/\//.test(baseUrl)) fail(`${field}.baseUrl`, "must start with http:// or https://");
  const keyEnv = text(`${field}.keyEnv`, seen.keyEnv);
  if (!ENV_NAME.test(keyEnv)) {
    fail(`${field}.keyEnv`, "must be the NAME of an environment variable, in capitals");
  }
  return { model, baseUrl, keyEnv };
}

// Reads and checks one config file; the path is given, so a test can point at
// its own fixture.
export function loadConfig(file: string): NightConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(
      `noctule.config.json: not readable JSON at ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const seen = object("the file", raw);
  unknownFields("the file", seen, FIELDS);
  const repo = text("repo", seen.repo);
  if (!OWNER_NAME.test(repo)) fail('repo', 'must be "owner/name", like "octocat/noctule"');
  const base = text("base", seen.base);
  const sonar = object("sonar", seen.sonar);
  unknownFields("sonar", sonar, ["project", "organization"]);
  const models = object("models", seen.models);
  unknownFields("models", models, MODEL_FIELDS);
  return {
    repo,
    base,
    sonar: {
      project: text("sonar.project", sonar.project),
      organization: text("sonar.organization", sonar.organization),
    },
    models: {
      hands: choice("models.hands", models.hands),
      handsStrong: choice("models.handsStrong", models.handsStrong),
      ear: choice("models.ear", models.ear),
    },
  };
}
