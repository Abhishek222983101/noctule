// The Stop hook: when Tirion wants to finish, the job is replayed on the live
// bench with keys alone. Finished: exit 0 and stop.json says "works". Not
// finished: exit 2 with one plain paragraph, and the refusal is counted in
// turn.json; after LIMITS.STOP_HOOK_REFUSALS refusals the turn may end and
// stop.json says "limit" so the caller counts the try as failed. A bench fault
// or a crash in the check itself is retried once, then stop.json says "bench".
// A sweep that cannot tell is not sent back as if the fix were wrong. Every
// decision is appended to NOCTULE_STATE/stop.jsonl.

import { appendFileSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openBrowser, openPage } from "../../bench/browser.ts";
import { LIMITS } from "../../canon.ts";
import { type App, loadApp } from "../../jobs/app.ts";
import { type JobCard, parseCard } from "../../jobs/card.ts";
import { isMain } from "../../main.ts";
import { type SweepResult, sweep } from "../../senses/job.ts";
import { SWEEP_LIMITS } from "../../senses/sweep.ts";

export type StopTurn = {
  app: string;
  card: unknown;
  url: string;
  refusals: number;
};

export type LetGo = "works" | "limit" | "bench";

export type Checked = { card: JobCard; result: SweepResult };

type StopLine = { time: string; job: string; result: string; sentence: string };

// turn.json in the state folder: the app folder, the card, the live address
// and the refusals so far. Null when it cannot be read: without it the check
// cannot be run, and the hook must not blame the fix for our state.
export function readTurn(state: string | null): StopTurn | null {
  if (state === null) return null;
  try {
    const turn: unknown = JSON.parse(readFileSync(join(state, "turn.json"), "utf8"));
    if (turn === null || typeof turn !== "object" || Array.isArray(turn)) return null;
    const fields = turn as Record<string, unknown>;
    if (typeof fields.app !== "string" || fields.app === "") return null;
    if (typeof fields.url !== "string" || fields.url === "") return null;
    if (fields.card === undefined) return null;
    const refusals =
      typeof fields.refusals === "number" && Number.isInteger(fields.refusals) && fields.refusals >= 0
        ? fields.refusals
        : 0;
    return { app: fields.app, card: fields.card, url: fields.url, refusals };
  } catch {
    return null;
  }
}

// The check itself: open the live bench, do the job with keys, close the
// browser. Throws when the bench is down or the check crashes; the caller
// retries once and then lets go as "bench".
export async function runCheck(turn: StopTurn): Promise<Checked> {
  const card = parseCard(turn.card, "turn.json");
  const app: App = loadApp(turn.app);
  const browser = await openBrowser({
    ...(app.profile === undefined ? {} : { profile: app.profile }),
    ...(app.channel === undefined ? {} : { channel: app.channel }),
  });
  try {
    await openPage(browser.page, turn.url, card.ready);
    const result = await sweep(browser.page, card, app.shortcuts, SWEEP_LIMITS);
    return { card, result };
  } finally {
    await browser.close();
  }
}

// The send-back: what was pressed, what was heard and what is missing, in one
// paragraph. The sweep's sentence already says all three in plain words; the
// goal is named first, so the item is never absent. Never a referee term, a
// test id of the check, or a variation.
export function paragraph(card: JobCard, result: SweepResult): string {
  return `${card.goal}: ${result.sentence}`;
}

export function record(state: string | null, line: StopLine): void {
  if (state === null) return;
  try {
    appendFileSync(join(state, "stop.jsonl"), `${JSON.stringify(line)}\n`);
  } catch {
    // An unwritable log must not decide the verdict.
  }
}

// stop.json says which: "works", "limit" or "bench". The caller reads it after
// the hook has ended.
export function letGo(state: string | null, which: LetGo): void {
  if (state === null) return;
  try {
    writeFileSync(join(state, "stop.json"), `${JSON.stringify({ let_go: which })}\n`);
  } catch {
    // An unwritable marker must not crash the hook; the log keeps the word.
  }
}

// The refusal count lives in turn.json, written to a temporary file and
// renamed, so a crash halfway cannot lose the count.
export function saveRefusal(state: string | null, turn: StopTurn): void {
  if (state === null) return;
  const tmp = join(state, "turn.json.tmp");
  try {
    writeFileSync(tmp, `${JSON.stringify({ ...turn, refusals: turn.refusals + 1 })}\n`);
    renameSync(tmp, join(state, "turn.json"));
  } catch {
    // An unwritable count must not hide the refusal; the send-back still goes.
  }
}

// Run when Node starts this file directly, not when a test imports it.
async function main(): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const state = process.env.NOCTULE_STATE ?? null;
  const turn = readTurn(state);
  if (turn === null) {
    // Without turn.json the check cannot be run. It is not a pass and not the
    // fix's fault: end the turn, the Referee decides later anyway.
    record(state, {
      time: new Date().toISOString(),
      job: "",
      result: "unclear",
      sentence: "turn.json could not be read",
    });
    process.exit(0);
  }
  let checked: Checked | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      checked = await runCheck(turn);
      break;
    } catch {
      // A bench fault or a crash in the check itself: retry once, then bench.
    }
  }
  if (checked === null) {
    letGo(state, "bench");
    record(state, {
      time: new Date().toISOString(),
      job: "",
      result: "bench",
      sentence: "the check crashed twice",
    });
    process.exit(0);
  }
  const { card, result } = checked;
  const time = new Date().toISOString();
  if (result.result === "finished") {
    letGo(state, "works");
    record(state, { time, job: card.id, result: "works", sentence: result.sentence });
    process.exit(0);
  }
  if (result.result === "unclear") {
    // The sweep could not tell: never sent back as if the fix were wrong.
    record(state, { time, job: card.id, result: "unclear", sentence: result.sentence });
    process.exit(0);
  }
  if (turn.refusals >= LIMITS.STOP_HOOK_REFUSALS) {
    // The cap: let the turn end without a pass; the try counts as failed.
    letGo(state, "limit");
    record(state, { time, job: card.id, result: "limit", sentence: "stopped without a pass" });
    process.exit(0);
  }
  saveRefusal(state, turn);
  const reason = paragraph(card, result);
  record(state, { time, job: card.id, result: "refused", sentence: reason });
  process.stderr.write(`${reason}\n`);
  process.exit(2);
}

if (isMain(import.meta.url)) await main();
