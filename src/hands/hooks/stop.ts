// The Stop hook: when Tirion wants to finish, the job is replayed on the live
// bench with keys alone. Finished: exit 0 and stop.json says "works". Not
// finished: exit 2 with one plain paragraph, and the refusal is counted in
// turn.json; after LIMITS.STOP_HOOK_REFUSALS refusals the turn may end and
// stop.json says "limit" so the caller counts the try as failed. A bench fault
// or a crash in the check itself is retried once, then stop.json says "bench".
// A sweep that cannot tell is not sent back as if the fix were wrong. Every
// decision is appended to NOCTULE_STATE/stop.jsonl, and stop.json always says
// which: "works", "limit", "bench" or "unclear".

import { appendFileSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openBrowser, openPage } from "../../bench/browser.ts";
import { LIMITS } from "../../canon.ts";
import { type App, loadApp } from "../../jobs/app.ts";
import { type JobCard, parseCard } from "../../jobs/card.ts";
import { isMain } from "../../main.ts";
import { type SweepResult, sweep } from "../../senses/job.ts";
import { SWEEP_LIMITS } from "../../senses/sweep.ts";

export type StopTurn = {
  // Every field the file holds, kept whole: turn.json is shared with the
  // fence, which needs "allowed" in it; only refusals is ever changed.
  file: Record<string, unknown>;
  // "settings": the folder of app.json, for loadApp. "app" is the fence's
  // work folder and means nothing here.
  settings: string;
  card: unknown;
  url: string;
  refusals: number;
};

export type LetGo = "works" | "limit" | "bench" | "unclear";

export type Checked = { card: JobCard; result: SweepResult };

type StopLine = { time: string; job: string; result: string; sentence: string };

// turn.json in the state folder: the settings folder, the card, the live
// address and the refusals so far, kept whole for the fence. Null when it
// cannot be read: without it the check cannot be run, and the hook must not
// blame the fix for our state.
export function readTurn(state: string | null): StopTurn | null {
  if (state === null) return null;
  try {
    const turn: unknown = JSON.parse(readFileSync(join(state, "turn.json"), "utf8"));
    if (turn === null || typeof turn !== "object" || Array.isArray(turn)) return null;
    const file = turn as Record<string, unknown>;
    if (typeof file.settings !== "string" || file.settings === "") return null;
    if (typeof file.url !== "string" || file.url === "") return null;
    if (file.card === undefined) return null;
    const refusals =
      typeof file.refusals === "number" && Number.isInteger(file.refusals) && file.refusals >= 0
        ? file.refusals
        : 0;
    return { file, settings: file.settings, card: file.card, url: file.url, refusals };
  } catch {
    return null;
  }
}

// The check itself: open the live bench, do the job with keys, close the
// browser. Throws when the bench is down or the check crashes; the caller
// retries once and then lets go as "bench".
export async function runCheck(turn: StopTurn): Promise<Checked> {
  const card = parseCard(turn.card, "turn.json");
  const app: App = loadApp(turn.settings);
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

// stop.json says which: "works", "limit", "bench" or "unclear". The caller
// reads it after the hook has ended.
export function letGo(state: string | null, which: LetGo): void {
  if (state === null) return;
  try {
    writeFileSync(join(state, "stop.json"), `${JSON.stringify({ let_go: which })}\n`);
  } catch {
    // An unwritable marker must not crash the hook; the log keeps the word.
  }
}

// The refusal count lives in turn.json, written to a temporary file and
// renamed, so a crash halfway cannot lose the count. Every other field of the
// file is kept. False when it cannot be written: the count would never rise,
// so the caller lets go instead of sending Tirion round for ever.
export function saveRefusal(state: string | null, turn: StopTurn): boolean {
  if (state === null) return false;
  const tmp = join(state, "turn.json.tmp");
  try {
    writeFileSync(tmp, `${JSON.stringify({ ...turn.file, refusals: turn.refusals + 1 })}\n`);
    renameSync(tmp, join(state, "turn.json"));
    return true;
  } catch {
    return false;
  }
}

// An old answer from a stopped check must not be mistaken for this one's.
function dropStop(state: string | null): void {
  if (state === null) return;
  try {
    rmSync(join(state, "stop.json"), { force: true });
  } catch {
    // An old marker that cannot be removed must not stop the check.
  }
}

// The whole decision, testable in one process: read the turn, run the check,
// write stop.json, stop.jsonl and the count, and build the paragraph. `say`
// carries the send-back; it is empty whenever the turn may end. It never
// throws: every failure inside is a verdict, not a crash.
export async function decideStop(state: string | null): Promise<{ code: 0 | 2; say: string }> {
  const turn = readTurn(state);
  if (turn === null) {
    // Without turn.json the check cannot be run. It is not a pass and not the
    // fix's fault: end the turn, the Referee decides later anyway.
    letGo(state, "unclear");
    record(state, {
      time: new Date().toISOString(),
      job: "",
      result: "unclear",
      sentence: "turn.json could not be read",
    });
    return { code: 0, say: "" };
  }
  let checked: Checked | null = null;
  dropStop(state);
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
    return { code: 0, say: "" };
  }
  const { card, result } = checked;
  const time = new Date().toISOString();
  if (result.result === "finished") {
    letGo(state, "works");
    record(state, { time, job: card.id, result: "works", sentence: result.sentence });
    return { code: 0, say: "" };
  }
  if (result.result === "unclear") {
    // The sweep could not tell: never sent back as if the fix were wrong.
    letGo(state, "unclear");
    record(state, { time, job: card.id, result: "unclear", sentence: result.sentence });
    return { code: 0, say: "" };
  }
  if (turn.refusals >= LIMITS.STOP_HOOK_REFUSALS) {
    // The cap: let the turn end without a pass; the try counts as failed.
    letGo(state, "limit");
    record(state, { time, job: card.id, result: "limit", sentence: "stopped without a pass" });
    return { code: 0, say: "" };
  }
  if (!saveRefusal(state, turn)) {
    // A count that cannot be written never rises, so Tirion would be sent
    // round for ever: our fault, let go as bench.
    letGo(state, "bench");
    record(state, {
      time,
      job: card.id,
      result: "bench",
      sentence: "the refusal could not be written down",
    });
    return { code: 0, say: "" };
  }
  const reason = paragraph(card, result);
  record(state, { time, job: card.id, result: "refused", sentence: reason });
  // The send-back carries its own line break: main writes say as it is.
  return { code: 2, say: `${reason}\n` };
}

// Run when Node starts this file directly, not when a test imports it.
async function main(): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const { code, say } = await decideStop(process.env.NOCTULE_STATE ?? null);
  // An empty say writes nothing: only a refusal has words for Tirion.
  process.stderr.write(say);
  process.exit(code);
}

if (isMain(import.meta.url)) await main();
