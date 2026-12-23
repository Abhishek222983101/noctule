#!/usr/bin/env node
// A stand-in for the tirion command, run by launch.ts in the tests. Its
// behaviour is chosen by markers in the prompt text, never by the
// environment. It records its arguments and the names of its environment
// next to the result file, edits files in --cd slowly, and writes a result
// file in the measured shape of tests/fixtures/tirion-result-real.json.

import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const flags = new Map<string, string | boolean>();
const words = process.argv.slice(2);
for (let i = 0; i < words.length; i += 1) {
  const word = words[i] ?? "";
  if (word.startsWith("--")) {
    const next = words[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags.set(word, next);
      i += 1;
    } else {
      flags.set(word, true);
    }
  }
}

const text = (name: string): string => String(flags.get(`--${name}`) ?? "");
const cd = text("cd");
const prompt = text("prompt");
const resultFile = text("result-file");
const maxRequests = Number(text("max-model-requests") || "0");
const hooksConfig = text("hooks-config").replace(/^@/, "");

// An own number like the real tirion's, not our --session-id. It is derived
// from that id, so a resume answers with the same one, and FAKE-NEWSOUL with
// a fresh one, as a tirion that lost its session would.
function ownSession(): string {
  const seed = prompt.includes("FAKE-NEWSOUL") ? `${text("session-id")}-lost` : text("session-id");
  let hash = 2166136261;
  for (const char of seed) hash = ((hash ^ char.charCodeAt(0)) * 16777619) >>> 0;
  return `sess_${hash.toString(16)}`;
}

writeFileSync(`${resultFile}.args.json`, JSON.stringify({ argv: words, sessionId: text("session-id") }));
writeFileSync(`${resultFile}.env.json`, JSON.stringify({ names: Object.keys(process.env).sort() }));

const hold = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Three edits, slowly enough that a kill in the middle is observable, and
// each written whole, so a stopped orphan leaves no half line behind.
async function edits(): Promise<void> {
  for (const name of ["e1.txt", "e2.txt", "e3.txt"]) {
    await hold(80);
    writeFileSync(join(cd, name), `${name} written\n`);
    appendFileSync(join(cd, "work.log"), `edit ${name}\n`);
  }
}

// One result in the real shape; `extra` replaces whole fields, so a marker
// can name a different exit classification or outcome.
function finish(extra: Record<string, unknown>): void {
  writeFileSync(
    resultFile,
    JSON.stringify({
      schema_version: 1,
      session_id: ownSession(),
      outcome: { status: "completed" },
      exit_code: 0,
      exit_classification: "success",
      stop_reason: "end_turn",
      permissions: { mode: "fail-on-ask", auto_approved: 0, denied: 0 },
      tools: { calls: 3, successes: 3, errors: 0, denials: 0 },
      final_text: "Added the three edits.",
      usage: {
        turn: {
          input_tokens: 120,
          output_tokens: 45,
          cached_input_tokens: 90,
          provider_request_attempts: 3,
          estimated_usd_micros: 10000,
        },
      },
      ...extra,
    }),
  );
}

const REAL = join(dirname(fileURLToPath(import.meta.url)), "tirion-result-real.json");
const STEP_LIMIT = join(dirname(fileURLToPath(import.meta.url)), "tirion-result-step-limit.json");
const CANCELLED = join(dirname(fileURLToPath(import.meta.url)), "tirion-result-cancelled.json");

// Tirion itself would run its PreToolUse hooks for every tool call; the fake
// does the same once, so a test can prove the fence was in the chain.
function runFence(): void {
  if (prompt.includes("FAKE-NOFENCE") || hooksConfig === "") return;
  const config = JSON.parse(readFileSync(hooksConfig, "utf8")) as {
    hooks: { PreToolUse?: { hooks: { command: string }[] }[] };
  };
  for (const group of config.hooks.PreToolUse ?? []) {
    for (const hook of group.hooks ?? []) {
      spawnSync("bash", ["-c", hook.command], { stdio: "ignore" });
    }
  }
}

// When the prompt asks for it, the Stop hook fires once, as it would when it
// sends the turn back.
function runStop(): void {
  if (!prompt.includes("FAKE-STOPPED") || hooksConfig === "") return;
  const config = JSON.parse(readFileSync(hooksConfig, "utf8")) as {
    hooks: { Stop?: { hooks: { command: string }[] }[] };
  };
  for (const group of config.hooks.Stop ?? []) {
    for (const hook of group.hooks ?? []) {
      spawnSync("bash", ["-c", hook.command], { stdio: "ignore" });
    }
  }
}

async function main(): Promise<void> {
  if (prompt.includes("FAKE-OWNTIMEOUT")) {
    // Tirion's own time limit: it holds a moment past it, ends itself with
    // SIGTERM's exit code and says so, as the real one does.
    const ownLimit = Number(text("timeout") || "0") * 1000 + 150;
    await hold(ownLimit);
    finish({
      outcome: { status: "cancelled" },
      exit_code: 143,
      exit_classification: "cancelled",
      incomplete: { reason: "cancelled" },
      final_text: "...",
      tools: { calls: 0, successes: 0, errors: 0, denials: 0 },
    });
    process.exit(143);
  }
  if (prompt.includes("FAKE-STEPLIMIT")) {
    finish({
      outcome: { status: "incomplete", reason: "step_limit" },
      exit_code: 1,
      exit_classification: "incomplete",
      stop_reason: "tool_use",
      incomplete: { reason: "step_limit", had_tool_successes: true },
      final_text: "...",
      tools: { calls: 2, successes: 2, errors: 0, denials: 0 },
    });
    process.exit(1);
  }
  if (prompt.includes("FAKE-SLOW")) {
    await hold(60_000);
    await edits();
    finish({});
    return;
  }
  if (prompt.includes("FAKE-LATE")) {
    await hold(3_000);
  }
  if (prompt.includes("FAKE-REAL")) {
    // A measured result of a real run, word for word.
    const which = prompt.includes("FAKE-STEP")
      ? STEP_LIMIT
      : prompt.includes("FAKE-CANCELT")
        ? CANCELLED
        : REAL;
    copyFileSync(which, resultFile);
    runFence();
    return;
  }
  await edits();
  if (prompt.includes("FAKE-NOTOOLS")) {
    finish({ tools: { calls: 0, successes: 0, errors: 0, denials: 0 }, final_text: "Nothing to do." });
    return;
  }
  runFence();
  runStop();
  if (prompt.includes("FAKE-NORESULT")) return;
  if (prompt.includes("FAKE-BADRESULT")) {
    writeFileSync(resultFile, "{ not json");
    return;
  }
  if (prompt.includes("FAKE-LIMIT")) {
    finish({
      usage: {
        turn: {
          input_tokens: 120,
          output_tokens: 45,
          cached_input_tokens: 90,
          provider_request_attempts: maxRequests,
          estimated_usd_micros: 10000,
        },
      },
    });
    return;
  }
  if (prompt.includes("FAKE-LEAK")) {
    finish({ final_text: String(process.env.COMMANDCODE_KEY ?? "") });
    return;
  }
  if (prompt.includes("FAKE-DENIED")) {
    finish({ permissions: { mode: "fail-on-ask", auto_approved: 0, denied: 2 } });
    return;
  }
  if (prompt.includes("FAKE-PERMISSIONSTOP")) {
    finish({ stop_reason: "stopped_by_permission", exit_classification: "stopped" });
    return;
  }
  if (prompt.includes("FAKE-CANCELLED")) {
    finish({
      exit_classification: "cancelled",
      outcome: { status: "cancelled" },
      final_text: "I stopped.",
    });
    return;
  }
  if (prompt.includes("FAKE-BADEXIT")) {
    finish({ exit_code: 3 });
    return;
  }
  if (prompt.includes("FAKE-FAIL")) {
    // No classification fields on purpose: the run reads a result that names
    // neither exit_classification nor outcome.
    finish({
      exit_classification: undefined,
      outcome: { status: "completed" },
      exit_code: 1,
      final_text: "I could not do it.",
    });
    process.exit(1);
  }
  if (prompt.includes("FAKE-SILENT")) {
    // A result that says success all over, but the process failed: the
    // supervisor's status must win, never the file alone.
    finish({});
    process.exit(1);
  }
  if (prompt.includes("FAKE-OLDRESULT")) {
    finish({});
    const past = new Date(Date.now() - 10_000);
    utimesSync(resultFile, past, past);
    return;
  }
  finish({});
}

await main();
