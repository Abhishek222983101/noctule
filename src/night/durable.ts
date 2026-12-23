// Durable steps: nothing happens twice. Each once(key, step) is one small
// Omega workflow whose only tool runs the step (SYSTEM-ARCHITECTURE §10). The
// runner's checkpoints are written to disk before the next step, so a process
// killed mid-step is resumed from the checkpoint; Omega's tool journal refuses
// a step that was started and is not marked repeatable. A finished result
// lives in a file under <stateDir>/result/, so a later night answers from disk
// and runs nothing (§14, §17).

import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  type AgentWorkflowCheckpoint,
  AgentWorkflowRunner,
  defineWorkflow,
  FileOmegaDurableTaskJournalStore,
  inputStep,
  type JsonValue,
  OmegaRuntime,
  outputStep,
  ProviderRegistry,
  ToolRegistry,
  tool,
  toolStep,
} from "@future-agi/omega-core";
import { CREW, isJobId } from "../canon.ts";
import type { Did, Who } from "../log/line.ts";
import type { NightLog, SayExtra } from "../log/log.ts";
import { type Durable, IndeterminateStep, type Step } from "./types.ts";

// Fixed names, so a rebuilt workflow is byte-identical to the one a checkpoint
// came from: the runner refuses a resume under a different graph.
const TOOL_NAME = "night_step";
const TOOL_STEP_ID = "step";
const OUTPUT_STEP_ID = "final";

export interface OpenDurableOptions {
  stateDir: string;
  log: NightLog;
  now?: () => Date;
}

interface KeyPaths {
  journal: string;
  checkpoint: string;
  result: string;
}

// What a result file holds (SYSTEM-ARCHITECTURE §17: a step's note on disk).
interface StoredResult {
  key: string;
  at: string;
  result: JsonValue;
}

type SavedCheckpoint = AgentWorkflowCheckpoint & { state?: { input?: JsonValue } };

const defaultNow = (): Date => new Date();

export function openDurable(options: OpenDurableOptions): Durable {
  const stateDir = options.stateDir;
  const log = options.log;
  const now = options.now ?? defaultNow;
  mkdirSync(join(stateDir, "journal"), { recursive: true });
  mkdirSync(join(stateDir, "checkpoint"), { recursive: true });
  mkdirSync(join(stateDir, "result"), { recursive: true });
  // The night can pass no signal through once(), so a step's signal is one
  // that never fires; nothing in Noctule aborts a durable step today.
  const signal = new AbortController().signal;

  const once = async <T>(key: string, step: Step<T>): Promise<T> => {
    checkKey(key);
    const job = jobOf(key);
    const paths = pathsFor(stateDir, key);
    const stored = readResult(paths.result, key);
    if (stored !== undefined) return answerFromDisk(log, step, stored, job);

    const started = await journalStarted(paths.journal);
    if (started && !step.repeatable) {
      log.say(
        step.who,
        "step.failed",
        sentenceOf(step.who, `${key} was cut off and is not marked as safe to repeat`),
        extra(job),
      );
      throw new IndeterminateStep(key);
    }
    announceStart(log, step, key, job);
    try {
      const beganAt = Date.now();
      const result = await runWorkflow(key, step, paths, started, signal);
      writeResult(paths, key, now().toISOString(), result as JsonValue);
      announceDone(log, step, result, job, Date.now() - beganAt);
      return result;
    } catch (error) {
      throw stepFailed(log, step, error, job);
    }
  };

  return {
    once,
    isDone: (key: string): boolean => {
      checkKey(key);
      return readResult(pathsFor(stateDir, key).result, key) !== undefined;
    },
    peek: <T>(key: string): T | undefined => {
      checkKey(key);
      const stored = readResult(pathsFor(stateDir, key).result, key);
      return stored === undefined ? undefined : (stored.result as T);
    },
  };
}

function checkKey(key: string): void {
  if (key.trim() === "") throw new Error("a step key cannot be empty");
  if (/[\n\r]/.test(key))
    throw new Error(`the step key ${JSON.stringify(key)} has a line break; a log line is one line`);
}

// The path of one step's stored result, shared with the report, which reads
// the same file (DATA-MODEL §8: a fact from disk is re-read from disk).
export function resultPath(stateDir: string, key: string): string {
  // The hash suffix makes two different keys two different files, whatever
  // characters they hold; the cleaned prefix keeps the folder readable.
  const clean = key.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 64);
  const digest = createHash("sha256").update(key).digest("hex").slice(0, 32);
  return join(stateDir, "result", `${clean}-${digest}.json`);
}

function pathsFor(stateDir: string, key: string): KeyPaths {
  const result = resultPath(stateDir, key);
  const name = result.slice(result.lastIndexOf("/") + 1, -5);
  return {
    journal: join(stateDir, "journal", `${name}.jsonl`),
    checkpoint: join(stateDir, "checkpoint", `${name}.json`),
    result,
  };
}

function readResult(file: string, key: string): StoredResult | undefined {
  if (!existsSync(file)) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`the result file of step ${key} cannot be read: ${firstLine(messageOf(error))}`);
  }
  if (typeof value !== "object" || value === null) {
    throw new Error(`the result file of step ${key} does not hold a result`);
  }
  const stored = value as Partial<StoredResult>;
  if (stored.key !== key) throw new Error(`the result file of step ${key} names step ${String(stored.key)}`);
  if (typeof stored.at !== "string" || !("result" in stored)) {
    throw new Error(`the result file of step ${key} is not shaped { key, at, result }`);
  }
  return value as StoredResult;
}

function writeResult(paths: KeyPaths, key: string, at: string, result: JsonValue): void {
  // The result file is on disk before step.done is logged: a cut between the
  // two is healed on the next call, which answers from disk and logs first.
  writeAtomically(paths.result, `${JSON.stringify({ key, at, result })}\n`);
}

// Temporary file, fsync, rename: a power cut mid-write leaves the previous
// whole file (SYSTEM-ARCHITECTURE §10).
function writeAtomically(file: string, text: string): void {
  const temp = `${file}.tmp`;
  const fd = openSync(temp, "w");
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temp, file);
}

// Any record at all means the step ran at least once: Omega writes "started"
// before the tool runs, and its outcome after. Read through Omega's own store,
// so a torn last line is handled the way the runner handles it.
async function journalStarted(file: string): Promise<boolean> {
  if (!existsSync(file)) return false;
  const store = new FileOmegaDurableTaskJournalStore(file);
  return (await store.list({})).length > 0;
}

function readCheckpoint(file: string): SavedCheckpoint | undefined {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as SavedCheckpoint;
  } catch {
    // A torn checkpoint cannot be resumed from; the journal still guards the
    // step itself, so starting the workflow again cannot repeat an effect.
    return undefined;
  }
}

async function runWorkflow<T>(
  key: string,
  step: Step<T>,
  paths: KeyPaths,
  resumed: boolean,
  signal: AbortSignal,
): Promise<T> {
  // The tool's error is masked on its way through Omega, so the original is
  // kept here and thrown after the run instead.
  let failure: unknown;
  const nightTool = tool({
    name: TOOL_NAME,
    description: "one step of the night",
    annotations: { idempotent: step.repeatable },
    execute: async (): Promise<JsonValue> => {
      try {
        const result = await step.run({ resumed, signal });
        assertJsonStable(key, result);
        return result as unknown as JsonValue;
      } catch (error) {
        failure = error;
        throw error;
      }
    },
  });
  const registry = new ToolRegistry();
  registry.register(nightTool);
  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools: registry, providers: new ProviderRegistry() }),
    agents: [],
    journal: { store: new FileOmegaDurableTaskJournalStore(paths.journal), runId: key },
    onCheckpoint: (checkpoint) => writeAtomically(paths.checkpoint, `${JSON.stringify(checkpoint)}\n`),
  });
  const workflow = defineWorkflow({
    id: key,
    name: "night step",
    steps: [
      inputStep(),
      toolStep(TOOL_STEP_ID, TOOL_NAME, { arguments: { key } }),
      outputStep(OUTPUT_STEP_ID, { inputFrom: `nodes.${TOOL_STEP_ID}.content` }),
    ],
  }).workflow;
  const checkpoint = readCheckpoint(paths.checkpoint);
  const outcome =
    checkpoint !== undefined
      ? await runner.resume(workflow, { input: checkpointInput(checkpoint, key) }, { checkpoint })
      : await runner.run(workflow, { input: { key } });
  if (outcome.status !== "succeeded") {
    throw failure ?? new Error(`step ${key}: the workflow ended ${outcome.status}`);
  }
  return outcome.output as T;
}

function checkpointInput(checkpoint: SavedCheckpoint, key: string): JsonValue {
  const input = checkpoint.state?.input;
  return input === undefined ? { key } : input;
}

// A result that changes by JSON cannot be kept: it would come back as
// something else after a restart. undefined, a function, a Date and NaN all
// change; so does anything JSON.stringify refuses to write.
function assertJsonStable(key: string, result: unknown): void {
  let round: unknown;
  try {
    round = JSON.parse(JSON.stringify(result) ?? "null") as unknown;
  } catch (error) {
    throw new Error(`the result of step ${key} does not survive JSON: ${firstLine(messageOf(error))}`);
  }
  if (!isDeepStrictEqual(round, result)) {
    throw new Error(`the result of step ${key} does not survive JSON`);
  }
}

function answerFromDisk<T>(log: NightLog, step: Step<T>, stored: StoredResult, job: string | undefined): T {
  const result = stored.result as T;
  const sentence = step.say(result);
  const ref = step.ref?.(result);
  if (!hasLine(log, "step.done", sentence, ref, job)) {
    log.say(step.who, "step.done", sentence, extra(job, ref));
  }
  log.say(step.who, "step.reused", reusedSentence(step.who, stored.at), extra(job));
  return result;
}

function announceStart<T>(log: NightLog, step: Step<T>, key: string, job: string | undefined): void {
  const sentence = startedSentence(step.who, key);
  if (!hasLine(log, "step.started", sentence, undefined, job)) {
    log.say(step.who, "step.started", sentence, extra(job));
  }
}

function announceDone<T>(log: NightLog, step: Step<T>, result: T, job: string | undefined, ms: number): void {
  const sentence = step.say(result);
  const ref = step.ref?.(result);
  log.say(step.who, "step.done", sentence, extra(job, ref, ms));
}

// The refusal is logged once, as the failure that needs a person, and nothing
// is run again silently.
function stepFailed<T>(log: NightLog, step: Step<T>, error: unknown, job: string | undefined): unknown {
  log.say(step.who, "step.failed", failureSentence(step.who, error), extra(job));
  return error;
}

// A line already on the log with the same sentence, ref and job is not written
// again: a run resumed after a cut does not repeat its start or end line.
function hasLine(
  log: NightLog,
  did: Did,
  sentence: string,
  ref: string | undefined,
  job: string | undefined,
): boolean {
  return log
    .read()
    .some(
      (line) =>
        line.did === did &&
        line.say === sentence &&
        (ref === undefined ? line.ref === undefined : line.ref === ref) &&
        line.job === job,
    );
}

// Every line carries the job: the part of the key before "/", when it is one.
function jobOf(key: string): string | undefined {
  const slash = key.indexOf("/");
  if (slash <= 0) return undefined;
  const job = key.slice(0, slash);
  return isJobId(job) ? job : undefined;
}

function extra(job: string | undefined, ref?: string, ms?: number): SayExtra {
  const out: SayExtra = {};
  if (job !== undefined) out.job = job;
  if (ref !== undefined) out.ref = ref;
  if (ms !== undefined) out.ms = ms;
  return out;
}

function whoName(who: Who): string {
  if (who === "night") return "Night";
  return CREW.find((member) => member.id === who)?.name ?? String(who);
}

function startedSentence(who: Who, key: string): string {
  return `${whoName(who)}: starting ${key}.`;
}

function reusedSentence(who: Who, at: string): string {
  return `${whoName(who)}: already done at ${clockText(at)}.`;
}

function failureSentence(who: Who, error: unknown): string {
  return sentenceOf(who, firstLine(messageOf(error)) || "it failed without a message");
}

function sentenceOf(who: Who, text: string): string {
  // One plain sentence: the log line is one line, judged on 25 words at most.
  const words = text
    .trim()
    .split(/\s+/)
    .filter((word) => word !== "");
  const body = words.slice(0, 24).join(" ");
  const sentence = `${whoName(who)}: ${body === "" ? "it failed" : body}`;
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

function clockText(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "??";
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstLine(text: string): string {
  return text.split("\n")[0]?.trim() ?? "";
}
