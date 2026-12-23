// The TIRION_HOME for one session: a settings file in the format Tirion reads
// (provider profile, literal session header) and our hooks file, which Tirion
// reads through --hooks-config @<file> — the config folder's hooks.json is
// not read by it. Folders 0700, files 0600. The key itself never lands here:
// only the name of the environment variable that holds it.

import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// One hook of our own: Tirion runs it with node, and its exit code 2 with a
// sentence on stderr means "no".
export type HookSpec = {
  when: "Stop" | "PreToolUse";
  id: string;
  file: string;
  timeout: number;
};

// The hook files of this folder; they arrive in other branches.
const STOP_HOOK = fileURLToPath(new URL("./hooks/stop.ts", import.meta.url));
const FENCE_HOOK = fileURLToPath(new URL("./hooks/fence.ts", import.meta.url));

// How long one hook may run, in seconds, before Tirion treats it as failed.
const STOP_TIMEOUT = 180;
const FENCE_TIMEOUT = 20;

export const DEFAULT_HOOKS: HookSpec[] = [
  { when: "Stop", id: "noctule-stop", file: STOP_HOOK, timeout: STOP_TIMEOUT },
  { when: "PreToolUse", id: "noctule-fence", file: FENCE_HOOK, timeout: FENCE_TIMEOUT },
];

export type HomeOptions = {
  provider: string;
  baseUrl: string;
  model: string;
  keyEnv: string;
  session: string;
  // The name of the header that carries the session id.
  sessionHeader?: string;
  // The hooks for the hooks file; the real two by default.
  hooks?: HookSpec[];
};

// A TOML basic string: backslash, quote and every control character escaped,
// so a value cannot break out and write its own settings.
export function tomlString(value: string): string {
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\p{Cc}/gu, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `"${escaped}"`;
}

// A path as one bash word, single-quoted: bash reads nothing inside it, not
// even a space, until the closing quote.
export function bashQuote(path: string): string {
  return `'${path.replaceAll("'", "'\\''")}'`;
}

// The profile name becomes a TOML table name, so hold it to simple ones.
function checkProvider(name: string): void {
  if (!/^[a-z][a-z0-9_-]*$/.test(name)) {
    throw new Error(`provider profile name ${tomlString(name)} is not [a-z][a-z0-9_-]*`);
  }
}

// Header values are written literally; environment names are not filled in.
// The key is given as the name of the environment variable that holds it.
function settingsText(options: HomeOptions): string {
  const name = options.provider;
  const header = options.sessionHeader ?? "CommandCode-Session-Id";
  return [
    "# Written by noctule. Values are literal; the key comes from the environment.",
    `[provider_profiles.${name}]`,
    `service = "openai_compatible"`,
    `base_url = ${tomlString(options.baseUrl)}`,
    `wire_api = "chat"`,
    `default_build_base_model = ${tomlString(options.model)}`,
    `authentication = { primary = { source = "environment", name = ${tomlString(options.keyEnv)} } }`,
    "",
    `[provider_profiles.${name}.headers]`,
    `${tomlString(header)} = ${tomlString(options.session)}`,
    "",
  ].join("\n");
}

// One entry per hook, in the shape Tirion reads through --hooks-config:
// exit code 2 with a sentence on stderr means "no".
function hooksText(hooks: HookSpec[]): string {
  const entry = (hook: HookSpec) => ({
    id: hook.id,
    shell: "bash",
    command: `node ${bashQuote(hook.file)}`,
    onFailure: "block",
    timeout: hook.timeout,
  });
  return JSON.stringify(
    {
      hooks: {
        Stop: [{ hooks: hooks.filter((hook) => hook.when === "Stop").map(entry) }],
        PreToolUse: [{ hooks: hooks.filter((hook) => hook.when === "PreToolUse").map(entry) }],
      },
    },
    null,
    2,
  );
}

// The list must name hooks tirion can run: a known `when`, an id, a file
// and a timeout. Anything else writes a hooks file that does nothing.
function checkHooks(hooks: HookSpec[]): void {
  for (const hook of hooks) {
    const known = hook.when === "Stop" || hook.when === "PreToolUse";
    const whole =
      known &&
      typeof hook.id === "string" &&
      hook.id !== "" &&
      typeof hook.file === "string" &&
      hook.file !== "" &&
      typeof hook.timeout === "number";
    if (!whole) {
      throw new Error(`hook ${JSON.stringify(hook)} is not a whole hook: when, id, file and timeout`);
    }
  }
}

export function writeHome(folder: string, options: HomeOptions): { hooksPath: string } {
  checkProvider(options.provider);
  checkHooks(options.hooks ?? DEFAULT_HOOKS);
  const config = join(folder, "config");
  mkdirSync(config, { recursive: true });
  writeFileSync(join(config, "user-settings.toml"), settingsText(options), { mode: 0o600 });
  const hooksPath = join(folder, "noctule-hooks.json");
  writeFileSync(hooksPath, hooksText(options.hooks ?? DEFAULT_HOOKS), { mode: 0o600 });
  chmodSync(folder, 0o700);
  chmodSync(config, 0o700);
  chmodSync(join(config, "user-settings.toml"), 0o600);
  chmodSync(hooksPath, 0o600);
  return { hooksPath };
}
