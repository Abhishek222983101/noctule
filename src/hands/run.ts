// One Tirion turn: stop a leftover orphan of this session, write the home,
// and run launch.ts through Omega's supervisor with only the environment we
// name. Every turn gets its own result file, so an old result is never read;
// the verdict comes from code — judge.ts — never from what Tirion says. The
// model key never leaves this module unredacted: every string that goes out
// passes redact().

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FileSubagentSessionStore,
  LocalSandbox,
  type SubagentProfile,
  type SubagentSessionRecord,
  SubagentSupervisor,
} from "@future-agi/omega-core";
import { LIMITS } from "../canon.ts";
import { DEFAULT_HOOKS, type HookSpec, writeHome } from "./home.ts";
import { type Judged, judge, type TirionResultFile } from "./judge.ts";
import { findOrphan, stopOrphan } from "./orphan.ts";

const LAUNCH = fileURLToPath(new URL("./launch.ts", import.meta.url));

// Tirion's own time limit and the supervisor's would race for the clean end,
// so the supervisor gets half a minute more.
const SUPERVISOR_EXTRA_MS = 30_000;

export type HandsResult = {
  result: "finished" | "timed_out" | "limit" | "failed";
  sentence: string;
  session: string;
  changed: string[];
  requests: number;
  tokensIn: number;
  tokensOut: number;
  cachedTokens: number;
  costUsd?: number;
  says: string;
  ms: number;
  resumed: boolean;
  // How often the Stop hook sent the turn back, from the lines it wrote.
  hookStops: number;
};

export type RunOptions = {
  session: string;
  dir: string;
  prompt: string;
  home: string;
  stateDir: string;
  provider: { name: string; baseUrl: string; model: string; keyEnv: string; key: string };
  limits?: { timeoutMs?: number; maxRequests?: number };
  tirion?: string;
  // The hooks given to Tirion; the real fence and Stop hook by default.
  hooks?: HookSpec[];
  // Aborting it cancels the run; Omega stops the whole process group.
  signal?: AbortSignal;
};

type Limits = { timeoutMs: number; maxRequests: number };

// What prepare sets up, and what the rest of the turn works from.
type Prepared = {
  // A missing hook file; nothing starts.
  refusal: string | null;
  resultFile: string;
  hooksPath: string;
  fenceBefore: number;
  stopBefore: number;
  sessionRecord: string;
  knownSession: string | null;
  resumed: boolean;
};

function readResultFile(path: string): TirionResultFile | null {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as TirionResultFile;
    if (typeof parsed !== "object" || parsed === null) return null;
    return parsed;
  } catch {
    return null;
  }
}

// The result file of this run's turn: the name counts up, so an earlier
// turn's file, even one left on disk, is never read.
function nextTurn(stateDir: string, session: string): number {
  const pattern = new RegExp(`^${session.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.(\\d+)\\.result\\.json$`);
  let next = 1;
  for (const entry of readdirSync(stateDir)) {
    const turn = pattern.exec(entry)?.[1];
    const number = turn === undefined ? 0 : Number(turn);
    if (number >= next) next = number + 1;
  }
  return next;
}

function inherit(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined ? fallback : value;
}

// The session id Tirion itself chose, kept from the first turn on.
function readSessionRecord(path: string): string | null {
  try {
    const record = JSON.parse(readFileSync(path, "utf8")) as { session_id?: unknown };
    return typeof record.session_id === "string" && record.session_id !== "" ? record.session_id : null;
  } catch {
    return null;
  }
}

function writeSessionRecord(path: string, session: string): void {
  try {
    writeFileSync(path, `${JSON.stringify({ session_id: session })}\n`, { mode: 0o600 });
  } catch {
    // Not written: the next turn then binds again from its own result.
  }
}

// What binds a result to this run is its own per-turn file name plus a time
// of writing after the start; on top of that, Tirion's own session id is
// kept from the first turn and a later turn must carry the same one. Returns
// the refusal sentence, or null when the session holds.
function sessionGate(tirionSession: string, known: string | null, record: string): string | null {
  if (tirionSession === "") {
    return "Tirion wrote no session id, so this turn cannot be bound to the session.";
  }
  if (known === null) {
    writeSessionRecord(record, tirionSession);
    return null;
  }
  if (tirionSession !== known) return "Tirion lost its earlier session.";
  return null;
}

// The result file was written after this turn started.
function writtenAfterStart(path: string, started: number): boolean {
  try {
    return statSync(path).mtimeMs >= started - 5_000;
  } catch {
    return false;
  }
}

// How many non-empty lines a log has; none when it is not there.
function fenceLines(path: string): number {
  try {
    return readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => line.trim() !== "").length;
  } catch {
    return 0;
  }
}

// Paths of `git status --porcelain -z`: NUL separated, each "XY path". After
// a rename or copy the old path follows as its own entry, without letters.
function parsePorcelain(out: string): string[] {
  const changed: string[] = [];
  const entries = out.split("\0");
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i] ?? "";
    if (entry.length <= 3) continue;
    changed.push(entry.slice(3));
    if (/^[RC]/.test(entry) && (entries[i + 1] ?? "") !== "") {
      changed.push(entries[i + 1] ?? "");
      i += 1;
    }
  }
  return changed;
}

function gitChanged(dir: string): { changed: string[]; error: string | null } {
  try {
    const status = spawnSync("git", ["status", "--porcelain", "-z"], {
      cwd: dir,
      encoding: "utf8",
    });
    if (status.status !== 0) {
      return { changed: [], error: String(status.stderr ?? "").trim() || "git status failed" };
    }
    if (typeof status.stdout !== "string") return { changed: [], error: "git status failed" };
    return { changed: parsePorcelain(status.stdout), error: null };
  } catch (error) {
    return { changed: [], error: error instanceof Error ? error.message : String(error) };
  }
}

function redact(text: string, key: string): string {
  return key === "" ? text : text.split(key).join("[redacted]");
}

// Exactly these environment names, and no others: no token can ride along.
function runEnvironment(home: string, stateDir: string, keyEnv: string): Record<string, string> {
  const env: Record<string, string> = {
    HOME: inherit("HOME", ""),
    PATH: inherit("PATH", ""),
    LANG: inherit("LANG", "C"),
    TERM: inherit("TERM", "dumb"),
    TIRION_HOME: home,
    NOCTULE_STATE: stateDir,
  };
  env[keyEnv] = "";
  return env;
}

// The turn before anything runs: the turn's own result file, the orphan of a
// killed driver, the hook files, the hook logs' line counts and the session
// record of earlier turns.
async function prepare(options: RunOptions): Promise<Prepared> {
  const pidFile = join(options.stateDir, `${options.session}.pid.json`);
  mkdirSync(options.stateDir, { recursive: true });
  const resultFile = join(
    options.stateDir,
    `${options.session}.${nextTurn(options.stateDir, options.session)}.result.json`,
  );
  rmSync(resultFile, { force: true });

  // The orphan of a killed night driver still holds the session; stop it
  // first, and say so.
  let resumed = false;
  const orphan = findOrphan(pidFile);
  if (orphan !== null) {
    await stopOrphan(orphan, pidFile);
    resumed = true;
  }

  // Without the fence Tirion never starts: every hook file must be there.
  const hooks = options.hooks ?? DEFAULT_HOOKS;
  const missingHook = hooks.find((hook) => !existsSync(hook.file));
  const refusal =
    missingHook === undefined
      ? null
      : `The hook file ${missingHook.file} does not exist, so the fence cannot hold; nothing starts.`;

  // How many lines the fence and the Stop hook have logged before this turn,
  // so a turn can be asked later whether they ran, and how often it was
  // sent back.
  const fenceBefore = fenceLines(join(options.stateDir, "fence.jsonl"));
  const stopBefore = fenceLines(join(options.stateDir, "stop.jsonl"));

  // What Tirion itself called this session in its first turn; a later turn
  // must carry the same one.
  const sessionRecord = join(options.stateDir, `${options.session}.session.json`);
  const knownSession = readSessionRecord(sessionRecord);

  let hooksPath = "";
  if (refusal === null) {
    ({ hooksPath } = writeHome(options.home, {
      provider: options.provider.name,
      baseUrl: options.provider.baseUrl,
      model: options.provider.model,
      keyEnv: options.provider.keyEnv,
      session: options.session,
      hooks,
    }));
  }
  return { refusal, resultFile, hooksPath, fenceBefore, stopBefore, sessionRecord, knownSession, resumed };
}

// The whole command line the supervisor runs: launch.ts records the process
// group, then Tirion itself with our limits and its own result file.
function launchArguments(setup: {
  tirion: string;
  session: string;
  dir: string;
  prompt: string;
  providerName: string;
  model: string;
  timeoutMs: number;
  maxRequests: number;
  pidFile: string;
  resultFile: string;
  hooksPath: string;
}): string[] {
  return [
    LAUNCH,
    setup.pidFile,
    setup.session,
    "--",
    setup.tirion,
    "--cd",
    setup.dir,
    "--prompt",
    setup.prompt,
    "--build-provider-profile",
    setup.providerName,
    "--build-base-model",
    setup.model,
    "--session-id",
    setup.session,
    "--resume-existing",
    "--timeout",
    String(Math.max(1, Math.round(setup.timeoutMs / 1000))),
    "--max-model-requests",
    String(setup.maxRequests),
    "--no-subagents",
    "--no-memory-auto-save",
    "--prompt-permission-mode",
    "fail-on-ask",
    "--format",
    "result-json",
    "--result-file",
    setup.resultFile,
    "--hooks-config",
    `@${setup.hooksPath}`,
  ];
}

// The run under Omega's supervisor: started, waited out, always disposed.
async function supervise(input: {
  options: RunOptions;
  limits: Limits;
  prepared: Prepared;
}): Promise<{ failure: string | null; done: SubagentSessionRecord | null }> {
  const env = runEnvironment(input.options.home, input.options.stateDir, input.options.provider.keyEnv);
  env[input.options.provider.keyEnv] = input.options.provider.key;
  const profile: SubagentProfile = {
    id: input.options.session,
    name: input.options.session,
    runtime: "code-agent",
    command: process.execPath,
    args: launchArguments({
      tirion: input.options.tirion ?? "tirion",
      session: input.options.session,
      dir: input.options.dir,
      prompt: input.options.prompt,
      providerName: input.options.provider.name,
      model: input.options.provider.model,
      timeoutMs: input.limits.timeoutMs,
      maxRequests: input.limits.maxRequests,
      pidFile: join(input.options.stateDir, `${input.options.session}.pid.json`),
      resultFile: input.prepared.resultFile,
      hooksPath: input.prepared.hooksPath,
    }),
    env,
    timeoutMs: input.limits.timeoutMs + SUPERVISOR_EXTRA_MS,
    cwd: input.options.dir,
  };
  const store = new FileSubagentSessionStore(join(input.options.stateDir, "supervisor-sessions.json"));
  const supervisor = new SubagentSupervisor({ store });
  const sandbox = new LocalSandbox(input.options.dir);
  let failure: string | null = null;
  let done: SubagentSessionRecord | null = null;
  try {
    const startedSession = await supervisor.start({
      task: input.options.prompt,
      profile,
      sandbox,
      ...(input.options.signal === undefined ? {} : { signal: input.options.signal }),
    });
    done = await supervisor.wait(startedSession.id);
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  } finally {
    supervisor.dispose();
    await sandbox.dispose().catch(() => {});
  }
  return { failure, done };
}

// The HandsResult: the judged verdict and the numbers of the turn, with the
// key redacted out of every string that leaves.
function assemble(input: {
  options: RunOptions;
  judged: Judged;
  file: TirionResultFile | null;
  changed: string[];
  hookStops: number;
  ms: number;
  resumed: boolean;
}): HandsResult {
  const turn = input.file?.usage?.turn;
  const key = input.options.provider.key;
  const outcome: HandsResult = {
    result: input.judged.result,
    sentence: redact(input.judged.sentence, key),
    session: input.options.session,
    changed: input.changed.map((path) => redact(path, key)),
    requests: turn?.provider_request_attempts ?? 0,
    tokensIn: turn?.input_tokens ?? 0,
    tokensOut: turn?.output_tokens ?? 0,
    cachedTokens: turn?.cached_input_tokens ?? 0,
    says: redact(input.file?.final_text ?? "", key),
    ms: input.ms,
    resumed: input.resumed,
    hookStops: input.hookStops,
  };
  const micros = turn?.estimated_usd_micros;
  if (typeof micros === "number") outcome.costUsd = micros / 1_000_000;
  return outcome;
}

// The refusal before anything starts: no hook file, no fence.
function refusedResult(
  options: RunOptions,
  sentence: string,
  started: number,
  resumed: boolean,
): HandsResult {
  return {
    result: "failed",
    sentence,
    session: options.session,
    changed: [],
    requests: 0,
    tokensIn: 0,
    tokensOut: 0,
    cachedTokens: 0,
    says: "",
    ms: Date.now() - started,
    resumed,
    hookStops: 0,
  };
}

export async function runTirion(options: RunOptions): Promise<HandsResult> {
  const started = Date.now();
  const limits: Limits = {
    timeoutMs: options.limits?.timeoutMs ?? LIMITS.TIRION_TIMEOUT,
    maxRequests: options.limits?.maxRequests ?? LIMITS.TIRION_REQUESTS,
  };
  const prepared = await prepare(options);
  if (prepared.refusal !== null) {
    return refusedResult(options, prepared.refusal, started, prepared.resumed);
  }
  const run = await supervise({ options, limits, prepared });

  const file = readResultFile(prepared.resultFile);
  const writtenHere = file !== null && writtenAfterStart(prepared.resultFile, started);
  const sessionRefusal =
    file !== null && writtenHere
      ? sessionGate(
          typeof file.session_id === "string" ? file.session_id : "",
          prepared.knownSession,
          prepared.sessionRecord,
        )
      : null;
  const judged = judge({
    status: run.done === null ? null : run.done.status,
    failure: run.failure,
    file,
    writtenHere,
    sessionRefusal,
    maxRequests: limits.maxRequests,
    fenceRan: fenceLines(join(options.stateDir, "fence.jsonl")) > prepared.fenceBefore,
  });

  const git = gitChanged(options.dir);
  if (git.error !== null) {
    judged.result = "failed";
    judged.sentence = `git status could not be read in ${options.dir}: ${git.error}`;
  }
  return assemble({
    options,
    judged,
    file,
    changed: git.changed,
    hookStops: Math.max(0, fenceLines(join(options.stateDir, "stop.jsonl")) - prepared.stopBefore),
    ms: Date.now() - started,
    resumed: prepared.resumed,
  });
}
