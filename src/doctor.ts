// Part 5.4a: doctor — is everything here? Every check runs, even when one
// fails, and each check has its own time limit: silence or a hang is a
// problem with a fix, never a pass. A check that depends on another one that
// failed is not counted again: it answers "not checked, because …" as a
// warning, so the last line counts true causes only. Everything outside this
// process is injected (run a program, fetch a page, files, free space), so
// the tests need none of it.
import { spawn } from "node:child_process";
import { statfs } from "node:fs/promises";
import { freemem } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser } from "./bench/browser.ts";
import { LIMITS } from "./canon.ts";
import { type App, loadApp } from "./jobs/app.ts";
import { loadCards } from "./jobs/card.ts";
import { lockIsLive } from "./lock.ts";
import { boxImage } from "./senses/ear/orca.ts";

export type FindingState = "ready" | "missing" | "warning";

export type Finding = {
  what: string;
  state: FindingState;
  found: string;
  // One sentence a person can follow, with the command. Empty when ready.
  fix: string;
};

export type RunResult = { code: number | null; timedOut: boolean; out: string; err: string };
export type RunProgram = (file: string, args: string[], timeoutMs: number) => Promise<RunResult>;
export type FetchPage = (url: string, timeoutMs: number) => Promise<{ status: number; text: string } | null>;
// One model request. The body and the headers (with the key) are built by the
// doctor; the answer's text is parsed here and never quoted further.
export type AskModel = (
  url: string,
  body: string,
  headers: Record<string, string>,
  timeoutMs: number,
) => Promise<{ status: number; text: string } | null>;
export type OpenChromium = () => Promise<{ close(): Promise<void> }>;

export type DoctorLimits = {
  // One program call, one fetch, the Chromium start, and the cap for any
  // single check, however it hangs.
  program: number;
  browser: number;
  fetch: number;
  check: number;
  // One small model request.
  model: number;
};

// What noctule.config.json names, read once: the env names of the model keys
// (their values are never printed), the models themselves (one entry per
// distinct model, address and key), the SonarQube project, and the base
// branch the app's checkout is held to.
export type DoctorModel = { name: string; model: string; baseUrl: string; keyEnv: string };

export type DoctorSettings = {
  keyEnvs: string[];
  models: DoctorModel[];
  sonar?: { project: string; organization: string };
  base?: string;
};

export type DoctorOptions = {
  // The resolved folder of --app; a name that is not there is a problem instead.
  app?: string;
  // The sentence for --app that could not be resolved; every app check then
  // answers "not checked".
  appProblem?: string;
  // The settings from noctule.config.json; the sentence explains why there
  // are none ("noctule.config.json is missing").
  settings?: DoctorSettings;
  settingsBecause?: string;
  // A cut-off night is carried on: its half-done repair in the app's folder is
  // what the night goes on with, so it is no reason to stop.
  carryingOn?: boolean;
  // The tirion command; a replacement for the tests.
  tirion?: string;
  // The repository's root, for the disk check and nothing else.
  root?: string;
  // The environment to read names from; the values are never printed.
  env?: Record<string, string | undefined>;
  // Node's own version, for the tests.
  node?: string;
  run?: RunProgram;
  fetch?: FetchPage;
  // One model request, POSTed; the key rides in the headers and is never printed.
  askModel?: AskModel;
  diskFree?: (path: string) => Promise<number>;
  memoryFree?: () => Promise<number>;
  openChromium?: OpenChromium;
  nightRunning?: (lock: string) => boolean;
  limits?: Partial<DoctorLimits>;
};

const GB = 1024 ** 3;
const DEFAULT_LIMITS: DoctorLimits = {
  program: 30_000,
  browser: 90_000,
  fetch: 15_000,
  check: 120_000,
  model: 30_000,
};
// A night uses about 5 GB; below that is a warning, below RAM_MIN a stop.
const NIGHT_MEMORY = 5 * GB;

// The repository's own root: src/doctor.ts sits one folder below it. The disk
// the night writes its runs/ folder on is this one.
const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const SLEEP_TOOLS = ["systemd-inhibit", "caffeinate"] as const;

export function sentence(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstLine(text: string): string {
  return text.trim().split("\n")[0] ?? "";
}

function gb(bytes: number): string {
  return `${(bytes / GB).toFixed(1)} GB`;
}

function ready(what: string, found: string): Finding {
  return { what, state: "ready", found, fix: "" };
}

function missing(what: string, found: string, fix: string): Finding {
  return { what, state: "missing", found, fix };
}

function warning(what: string, found: string, fix: string): Finding {
  return { what, state: "warning", found, fix };
}

// A check that hangs on another one that failed: not counted again.
function notChecked(what: string, because: string): Finding {
  return { what, state: "warning", found: `not checked, because ${because}`, fix: "" };
}

// One program run, its whole output collected; a program still running at the
// limit is killed and the answer says so. A program that cannot be started is
// answered too, so no check waits forever on its own.
export function defaultRun(file: string, args: string[], timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(file, args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      resolve({ code: null, timedOut: false, out: "", err: sentence(error) });
      return;
    }
    let out = "";
    let err = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      out += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      err += chunk;
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve({ code: null, timedOut: false, out, err: err === "" ? `${file} did not start` : err });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? null, timedOut, out, err });
    });
  });
}

// One page fetched; a refused or failed fetch answers null, never a pass.
export async function defaultFetch(
  url: string,
  timeoutMs: number,
): Promise<{ status: number; text: string } | null> {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return { status: answer.status, text: await answer.text() };
  } catch {
    return null;
  }
}

// One real model request: a Chat Completions POST. The key rides only in the
// headers; a failure here is answered as null, never as a pass.
export async function defaultAskModel(
  url: string,
  body: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<{ status: number; text: string } | null> {
  try {
    const answer = await fetch(url, {
      method: "POST",
      body,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: answer.status, text: await answer.text() };
  } catch {
    return null;
  }
}

// The real Chromium check: a headless browser opens and is closed at once.
async function defaultOpenChromium(): Promise<{ close(): Promise<void> }> {
  const browser = await openBrowser({ headless: true });
  return { close: browser.close };
}

async function defaultDiskFree(path: string): Promise<number> {
  const stats = await statfs(path);
  return Number(stats.bavail) * Number(stats.bsize);
}

type Check = {
  what: string;
  // The fix said when the check itself hangs past its limit.
  fix: string;
  ms: number;
  run: () => Promise<Finding> | Finding;
};

// One check inside its own time limit. A check that throws or hangs is a
// missing finding with a fix; it is never a pass.
async function limited(check: Check): Promise<Finding> {
  const work = Promise.resolve()
    .then(check.run)
    .catch((error: unknown) =>
      missing(check.what, `the check could not run: ${firstLine(sentence(error))}`, check.fix),
    );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<Finding>((resolve) => {
    timer = setTimeout(
      () => resolve(missing(check.what, "the check did not finish in time", check.fix)),
      check.ms,
    );
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

function answered(answer: RunResult): boolean {
  return answer.code === 0 && !answer.timedOut;
}

export function nodeCheck(version: string | undefined): Finding {
  const major = Number((version ?? "").split(".")[0]);
  if (Number.isInteger(major) && major >= 22) return ready("Node", `Node ${version} is here`);
  return missing(
    "Node",
    `this Node is ${version ?? "unknown"}; 22 or newer is needed`,
    'Install Node 22 or newer (for example "nvm install 22"), then run "noctule doctor" again.',
  );
}

// Tirion says its own build line ("tirion 0.6.0.998+810b44006d6a"); only the
// major and the minor are judged.
export function tirionIsZero6(said: string): boolean {
  const found = /\b(\d+)\.(\d+)\b/.exec(said);
  return found !== null && found[1] === "0" && found[2] === "6";
}

function checksFor(options: DoctorOptions): Check[] {
  const limits: DoctorLimits = { ...DEFAULT_LIMITS, ...options.limits };
  const run = options.run ?? defaultRun;
  const fetch = options.fetch ?? defaultFetch;
  const env = options.env ?? process.env;
  const openChromium = options.openChromium ?? defaultOpenChromium;
  const tirion = options.tirion ?? "tirion";
  const settings = options.settings;
  const settingsBecause = options.settingsBecause;
  const checks: Check[] = [
    {
      what: "Node",
      fix: 'Install Node 22 or newer (for example "nvm install 22"), then run "noctule doctor" again.',
      ms: limits.check,
      run: () => nodeCheck(options.node ?? process.versions.node),
    },
    {
      what: "git",
      fix: FIXES.git,
      ms: limits.program,
      run: async () => {
        const answer = await run("git", ["--version"], limits.program);
        if (!answered(answer)) return missing("git", "the git command did not answer", FIXES.git);
        return ready("git", firstLine(answer.out) === "" ? "git is installed" : firstLine(answer.out));
      },
    },
    {
      what: "Docker",
      fix: FIXES.docker,
      ms: limits.program,
      run: async () => {
        const answer = await run("docker", ["ps"], limits.program);
        if (!answered(answer)) return missing("Docker", "Docker did not answer", FIXES.docker);
        return ready("Docker", "Docker answers");
      },
    },
    {
      what: "Orca image",
      fix: FIXES.box,
      ms: limits.program,
      run: async () => {
        let image: string;
        try {
          image = await boxImage();
        } catch (error) {
          return missing(
            "Orca image",
            `the Ear's image could not be named: ${firstLine(sentence(error))}`,
            FIXES.box,
          );
        }
        const answer = await run("docker", ["image", "inspect", image], limits.program);
        if (answered(answer)) return ready("Orca image", `the Ear's image ${image} is built`);
        return warning(
          "Orca image",
          `the Ear's image ${image} is not built yet`,
          "Nothing to do now: it is built at the first listening, which takes about 5 minutes.",
        );
      },
    },
    {
      what: "Chromium",
      fix: 'Run "npx playwright install chromium", then run "noctule doctor" again.',
      ms: limits.browser,
      run: async () => {
        const browser = await openChromium();
        try {
          return ready("Chromium", "Playwright's Chromium starts");
        } finally {
          await browser.close();
        }
      },
    },
    {
      what: "Tirion",
      fix: FIXES.tirion,
      ms: limits.program,
      run: async () => {
        const answer = await run(tirion, ["--version"], limits.program);
        if (!answered(answer))
          return missing("Tirion", "the tirion command did not answer --version", FIXES.tirion);
        const said = firstLine(answer.out);
        if (tirionIsZero6(said)) return ready("Tirion", `Tirion ${said} is here`);
        return missing("Tirion", `Tirion ${said} is not 0.6.x`, FIXES.tirion);
      },
    },
    {
      what: "Tirion hooks",
      fix: FIXES.tirion,
      ms: limits.program,
      run: async () => {
        const answer = await run(tirion, ["--help"], limits.program);
        if (!answered(answer)) return missing("Tirion hooks", "tirion --help did not answer", FIXES.tirion);
        if (answer.out.includes("--hooks-config"))
          return ready("Tirion hooks", "tirion knows --hooks-config");
        return missing("Tirion hooks", "tirion does not know --hooks-config", FIXES.tirion);
      },
    },
    {
      what: "GitHub",
      fix: FIXES.github,
      ms: limits.program,
      run: async () => {
        if ((env.GH_TOKEN ?? env.GITHUB_TOKEN ?? "") !== "") {
          return ready("GitHub", "GitHub is reachable: a token is set");
        }
        const answer = await run("gh", ["auth", "status"], limits.program);
        if (answered(answer)) return ready("GitHub", "GitHub is reachable: gh is logged in");
        return missing("GitHub", "GitHub is not reachable: gh has no login", FIXES.github);
      },
    },
    {
      what: "SonarQube",
      fix: FIXES.sonar,
      ms: limits.fetch,
      run: async () => {
        if (settings === undefined)
          return notChecked("SonarQube", settingsBecause ?? "the settings are missing");
        return sonarCheck(settings.sonar, fetch, limits.fetch);
      },
    },
    {
      what: "disk",
      fix: FIXES.disk,
      ms: limits.check,
      run: async () => {
        const root = options.root ?? DEFAULT_ROOT;
        const free = await (options.diskFree ?? defaultDiskFree)(root);
        if (free >= LIMITS.DISK_MIN) return ready("disk", `free disk: ${gb(free)}`);
        return missing(
          "disk",
          `free disk: ${gb(free)}, less than the ${gb(LIMITS.DISK_MIN)} a night needs`,
          FIXES.disk,
        );
      },
    },
    {
      what: "memory",
      fix: FIXES.memory,
      ms: limits.check,
      run: async () => {
        const free = await (options.memoryFree ?? freemem)();
        if (free >= NIGHT_MEMORY) return ready("memory", `free memory: ${gb(free)}`);
        if (free >= LIMITS.RAM_MIN) {
          return warning(
            "memory",
            `free memory: ${gb(free)}; a night uses about ${gb(NIGHT_MEMORY)}`,
            "Close big programs so at least 5 GB of memory is free.",
          );
        }
        return missing(
          "memory",
          `free memory: ${gb(free)}, less than the ${gb(LIMITS.RAM_MIN)} a night needs`,
          FIXES.memory,
        );
      },
    },
    {
      what: "sleep",
      fix: "Install systemd-inhibit (it comes with systemd) or use caffeinate on macOS, so a night can keep the machine awake.",
      ms: limits.program,
      run: async () => sleepCheck(run, limits.program),
    },
  ];
  if (settings === undefined && settingsBecause !== undefined) {
    checks.push({
      what: "settings",
      fix: "Create or fix noctule.config.json at the root; it names the model keys, the SonarQube project and the base branch.",
      ms: limits.check,
      run: () => missing("settings", settingsBecause, FIXES.settings),
    });
  }
  checks.push(...keyChecks(settings, settingsBecause, env));
  checks.push(
    ...modelChecks(settings, settingsBecause, env, options.askModel ?? defaultAskModel, limits.model),
  );
  if (options.app !== undefined || options.appProblem !== undefined) {
    checks.push(...appChecks(options, run, fetch, limits));
  }
  return checks;
}

// Every fix is one sentence a person can follow, with the command.
const FIXES = {
  git: 'Install git (for example "sudo apt-get install git"), then run "noctule doctor" again.',
  docker: 'Start Docker (for example "sudo systemctl start docker"), then run "noctule doctor" again.',
  box: 'Fix the Ear\'s box files in src/senses/ear/box (the Dockerfile and its package-lock.json), then run "noctule doctor" again.',
  tirion: 'Install Tirion 0.6.x, then run "noctule doctor" again.',
  github: 'Run "gh auth login", or set GH_TOKEN, then run "noctule doctor" again.',
  sonar:
    'Open the project to anonymous readers in its SonarQube permissions, or name another project in noctule.config.json, then run "noctule doctor" again.',
  disk: "Free at least 2 GB of disk space.",
  memory: "Free memory (close big programs); a night cannot run without it.",
  settings:
    "Create or fix noctule.config.json at the root; it names the model keys, the SonarQube project and the base branch.",
};

// One finding per key name the settings carry; the value is never printed.
function keyChecks(
  settings: DoctorSettings | undefined,
  settingsBecause: string | undefined,
  env: Record<string, string | undefined>,
): Check[] {
  if (settings === undefined) {
    return settingsBecause === undefined
      ? []
      : [
          {
            what: "model key",
            fix: FIXES.settings,
            ms: DEFAULT_LIMITS.check,
            run: () => notChecked("model key", settingsBecause),
          },
        ];
  }
  const names = [...new Set(settings.keyEnvs)];
  return names.map((name) => ({
    what: `model key ${name}`,
    fix: `Set the key with "export ${name}=<your key>" (it is never printed), then run "noctule doctor" again.`,
    ms: DEFAULT_LIMITS.check,
    run: () => keyCheck(name, env),
  }));
}

function keyCheck(name: string, env: Record<string, string | undefined>): Finding {
  if ((env[name] ?? "") !== "") return ready(`model key ${name}`, `the key ${name} is set`);
  return missing(
    `model key ${name}`,
    `the environment variable ${name} is not set`,
    `Set the key with "export ${name}=<your key>" (it is never printed), then run "noctule doctor" again.`,
  );
}

// The one tool the model is asked to call, and the one sentence it is asked
// with: enough to prove the model exists at that address and answers with a
// tool call, and nothing more.
const MODEL_PROMPT = "Press the Tab key with the tool.";

function modelBody(model: string): string {
  return JSON.stringify({
    model,
    messages: [{ role: "user", content: MODEL_PROMPT }],
    tools: [
      {
        type: "function",
        function: {
          name: "press_key",
          description: "Press one key.",
          parameters: { type: "object", properties: { key: { type: "string" } }, required: ["key"] },
        },
      },
    ],
    max_tokens: 300,
  });
}

function hasToolCall(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as { choices?: Array<{ message?: { tool_calls?: unknown } }> };
    const calls = parsed.choices?.[0]?.message?.tool_calls;
    return Array.isArray(calls) && calls.length > 0;
  } catch {
    return false;
  }
}

function hostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

// One finding per distinct model, address and key, each asked in its own
// check, so all of them are asked at once and a slow one waits only for its
// own limit. The key is never printed, not even in an error's text.
function modelChecks(
  settings: DoctorSettings | undefined,
  settingsBecause: string | undefined,
  env: Record<string, string | undefined>,
  askModel: AskModel,
  ms: number,
): Check[] {
  if (settings === undefined) {
    return settingsBecause === undefined
      ? []
      : [
          {
            what: "models",
            fix: FIXES.settings,
            ms,
            run: () => notChecked("models", settingsBecause),
          },
        ];
  }
  return settings.models.map((combo) => ({
    what: "models",
    fix: `Change models.${combo.name}.model in noctule.config.json.`,
    ms,
    run: async () => modelCheck(combo, env, askModel, ms),
  }));
}

async function modelCheck(
  combo: DoctorModel,
  env: Record<string, string | undefined>,
  askModel: AskModel,
  ms: number,
): Promise<Finding> {
  const key = env[combo.keyEnv];
  if (key === undefined || key === "") return notChecked("models", "the key is missing");
  const host = hostOf(combo.baseUrl);
  const answer = await askModel(
    `${combo.baseUrl}/chat/completions`,
    modelBody(combo.model),
    { "content-type": "application/json", authorization: `Bearer ${key}` },
    ms,
  );
  if (answer === null) {
    return missing(
      "models",
      `${combo.model} did not answer at ${host}`,
      `Change models.${combo.name}.model in noctule.config.json, or check the network, then run "noctule doctor" again.`,
    );
  }
  if (answer.status === 200) {
    if (hasToolCall(answer.text)) {
      return ready("models", `${combo.model} answers with a tool call`);
    }
    return missing(
      "models",
      `${combo.model} gave no tool call at ${host} (200)`,
      `Change models.${combo.name}.model in noctule.config.json.`,
    );
  }
  if (answer.status === 401 || answer.status === 403) {
    return missing(
      "models",
      `${combo.model} is refused at ${host} (${answer.status})`,
      `Set the key with "export ${combo.keyEnv}=<your key>" (it is never printed), then run "noctule doctor" again.`,
    );
  }
  return missing(
    "models",
    `${combo.model} is not served at ${host} (${answer.status})`,
    `Change models.${combo.name}.model in noctule.config.json.`,
  );
}

// The gate's own way of asking: qualitygates/project_status with projectKey.
async function sonarCheck(sonar: DoctorSettings["sonar"], fetch: FetchPage, ms: number): Promise<Finding> {
  const project = sonar?.project;
  if (project === undefined || project === "") {
    return missing(
      "SonarQube",
      "no SonarQube project is named",
      'Name the project under "sonar" in noctule.config.json, then run "noctule doctor" again.',
    );
  }
  const answer = await fetch(
    `${"https://sonarcloud.io/api"}/qualitygates/project_status?projectKey=${encodeURIComponent(project)}`,
    ms,
  );
  if (answer === null) {
    return missing(
      "SonarQube",
      `SonarQube did not answer for project ${project}`,
      'Check the network and the "sonar" settings in noctule.config.json, then run "noctule doctor" again.',
    );
  }
  if (answer.status === 200) {
    return ready("SonarQube", `the SonarQube project ${project} is readable without a token`);
  }
  return missing(
    "SonarQube",
    `the SonarQube project ${project} is not readable without a token (answer ${answer.status})`,
    FIXES.sonar,
  );
}

async function sleepCheck(run: RunProgram, ms: number): Promise<Finding> {
  for (const tool of SLEEP_TOOLS) {
    const answer = await run("which", [tool], ms);
    if (answered(answer)) return ready("sleep", `${tool} can keep the machine awake`);
  }
  return warning(
    "sleep",
    "nothing here can block sleep",
    "Install systemd-inhibit (it comes with systemd) or use caffeinate on macOS, so a night can keep the machine awake.",
  );
}

type LoadedApp = { app: App } | { problem: string };

// The app checks and the night lock, which all hang on the app and its
// app.json: a failed dependency answers "not checked" and is not counted again.
function appChecks(options: DoctorOptions, run: RunProgram, fetch: FetchPage, limits: DoctorLimits): Check[] {
  const appFolder = options.app;
  let loaded: LoadedApp | undefined;
  const load = (): LoadedApp => {
    if (loaded === undefined) {
      try {
        loaded = { app: loadApp(appFolder as string) };
      } catch {
        loaded = { problem: "app.json is missing" };
      }
    }
    return loaded;
  };
  // The first failed dependency, in order: the --app itself, then app.json,
  // then the bench it names, then the settings.
  const benchOf = (): { folder: string } | { because: string } => {
    if (options.appProblem !== undefined) return { because: options.appProblem };
    const found = load();
    if ("problem" in found) return { because: found.problem };
    const bench = found.app.bench;
    if (bench === undefined) return { because: "app.json names no bench" };
    return { folder: bench.folder };
  };
  const bench = benchOf();
  const settingsBecause = options.settingsBecause;
  const benchBecause = "folder" in bench ? undefined : bench.because;
  const folder = "folder" in bench ? bench.folder : "";
  const again = `then run "noctule doctor" again`;
  const checks: Check[] = [
    {
      what: "app.json",
      fix: `Fix app.json in ${appFolder ?? ""}, ${again}.`,
      ms: limits.check,
      run: () => {
        if (options.appProblem !== undefined) return notChecked("app.json", options.appProblem);
        const found = load();
        if ("problem" in found) {
          return missing(
            "app.json",
            appJsonProblem(appFolder as string),
            `Fix app.json in ${appFolder ?? ""}, ${again}.`,
          );
        }
        return ready("app.json", `app.json in ${appFolder ?? ""} is valid`);
      },
    },
    {
      what: "job cards",
      fix: `Fix the job cards in ${appFolder ?? ""}, ${again}.`,
      ms: limits.check,
      run: () => {
        if (options.appProblem !== undefined) return notChecked("job cards", options.appProblem);
        try {
          const cards = loadCards(join(appFolder as string, "jobs"));
          return ready(
            "job cards",
            `${cards.length} job card(s) in ${join(appFolder as string, "jobs")} are valid`,
          );
        } catch (error) {
          return missing(
            "job cards",
            firstLine(sentence(error)),
            `Fix the job cards in ${join(appFolder as string, "jobs")}, ${again}.`,
          );
        }
      },
    },
    {
      what: "app checkout",
      fix: `Commit or undo the changes in ${folder}, or check out the base branch there, ${again}.`,
      ms: limits.program,
      run: async () => {
        const because = benchBecause ?? settingsBecause;
        if (because !== undefined) return notChecked("app checkout", because);
        const found = await checkoutCheck(folder, options.settings?.base, run, limits.program, again);
        return options.carryingOn === true ? leftByTheCut(found) : found;
      },
    },
    {
      what: "app page",
      fix: `Start the app and check its url in app.json, ${again}.`,
      ms: limits.fetch,
      run: async () => {
        if (options.appProblem !== undefined) return notChecked("app page", options.appProblem);
        const found = load();
        if ("problem" in found) return notChecked("app page", found.problem);
        return pageCheck(found.app.url, fetch, limits.fetch, again);
      },
    },
    {
      what: "night lock",
      fix: 'Wait for the running night to end, or stop it, then run "noctule doctor" again.',
      ms: limits.check,
      run: () => {
        if (benchBecause !== undefined) return notChecked("night lock", benchBecause);
        const lock = `${folder}.lock`;
        const busy = (options.nightRunning ?? lockIsLive)(lock);
        if (busy) {
          return missing(
            "night lock",
            `another night is running: the lock ${lock} is held`,
            'Wait for the running night to end, or stop it, then run "noctule doctor" again.',
          );
        }
        return ready("night lock", "no other night is running");
      },
    },
  ];
  return checks;
}

// The real problem of app.json, read once more for its own finding (the lazy
// load is shared, so this costs one extra read only when it is broken).
function appJsonProblem(app: string): string {
  try {
    loadApp(app);
    return "app.json could not be read";
  } catch (error) {
    return firstLine(sentence(error));
  }
}

// What a cut leaves in the app's folder: another branch, or half a repair.
function leftByTheCut(found: Finding): Finding {
  const expected = /uncommitted changes|not on the base branch/.test(found.found);
  return expected
    ? ready(found.what, `${found.found}; the cut left it so, and the night goes on from there`)
    : found;
}

async function checkoutCheck(
  folder: string,
  base: string | undefined,
  run: RunProgram,
  ms: number,
  again: string,
): Promise<Finding> {
  const status = await run("git", ["-C", folder, "status", "--porcelain"], ms);
  if (status.timedOut || status.code === null) {
    return missing("app checkout", "git did not answer", `Check git in ${folder}, ${again}.`);
  }
  if (status.code !== 0) {
    return missing(
      "app checkout",
      `${folder} is not a git checkout`,
      `Clone the app's repository into ${folder}, ${again}.`,
    );
  }
  if (status.out.trim() !== "") {
    return missing(
      "app checkout",
      `${folder} has uncommitted changes`,
      `Commit or undo the changes ("git -C ${folder} status" shows them), ${again}.`,
    );
  }
  const said = await run("git", ["-C", folder, "rev-parse", "--abbrev-ref", "HEAD"], ms);
  if (!answered(said)) {
    return missing("app checkout", "git did not name the branch", `Check git in ${folder}, ${again}.`);
  }
  const branch = firstLine(said.out);
  if (base === undefined) {
    return missing(
      "app checkout",
      `the checkout is on ${branch}, but no base branch is named`,
      'Name "base" in noctule.config.json, then run "noctule doctor" again.',
    );
  }
  if (branch !== base) {
    return missing(
      "app checkout",
      `the checkout is on ${branch}, not on the base branch ${base}`,
      `Check out ${base} in ${folder} ("git -C ${folder} switch ${base}"), ${again}.`,
    );
  }
  return ready("app checkout", `${folder} is on the base branch ${base} and has no changes`);
}

async function pageCheck(url: string, fetch: FetchPage, ms: number, again: string): Promise<Finding> {
  const answer = await fetch(url, ms);
  if (answer === null) {
    return missing(
      "app page",
      `nothing answers on ${url}`,
      `Start the app and check its url in app.json, ${again}.`,
    );
  }
  if (answer.status >= 400) {
    return missing(
      "app page",
      `${url} answers with ${answer.status}`,
      `Check the app's url in app.json, ${again}.`,
    );
  }
  return ready("app page", `${url} answers`);
}

// The doctor: every check, each inside its own limit, all of them even when
// one fails. The caller prints; the last word ("ready" or "not ready") is the
// command's, counted from the missing findings.
export async function doctor(options: DoctorOptions = {}): Promise<Finding[]> {
  return Promise.all(checksFor(options).map(limited));
}
