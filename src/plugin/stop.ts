// The plugin's Stop hook: when files of the interface were changed in this
// session, every job card of the project's own in .noctule/jobs/ is replayed
// with the sweep. One that broke sends Tirion back with one paragraph on
// stderr and exit 2. A check that could not be done is never silent: exit 1
// says "noctule could not check the known jobs: <reason>", which the hook
// settings let go and show, so the turn ends and the person reads why. No
// cards, or nothing of the interface changed: the hook lets go and says
// nothing. Whether the interface changed is read from git status; when git
// cannot tell, the replay runs anyway, because silence must never be the
// answer to an unknown break. A break that keeps coming back is counted in
// .noctule/plugin-stop.json and, at the night's own cap, let go, so a fix
// nobody can find cannot hold a session for ever.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { openBrowser, openPage } from "../bench/browser.ts";
import { runGit } from "../bench/git.ts";
import { LIMITS } from "../canon.ts";
import { type App, loadApp } from "../jobs/app.ts";
import { type JobCard, parseCard } from "../jobs/card.ts";
import { type SweepResult, sweep } from "../senses/job.ts";
import { SWEEP_LIMITS } from "../senses/sweep.ts";

const JOBS = join(".noctule", "jobs");
const STATE = join(".noctule", "plugin-stop.json");
const SETTINGS = ".noctule";

// The files of the interface: markup, styles and the scripts a browser runs.
// Plain .ts is left out, because a library file is not what a person looks at.
const INTERFACE = /\.(?:html?|css|jsx?|mjs|cjs|tsx|vue|svelte)$/i;
// Folders that are never the interface: our own plugin and installed packages.
const NEVER = ["node_modules/", "plugin/"];

export type CardFile = { file: string; card: JobCard | null; error: string | null };
export type Broken = { goal: string; reason: string };
export type Verdict = "whole" | { unclear: string } | { broken: string };

function plain(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The interface files git says changed, or null when git cannot tell. Paths
// come NUL-separated, so spaces and quotes survive; the old path of a rename
// is the field after the new one and is skipped.
export async function changedInterfaceFiles(workspace: string): Promise<string[] | null> {
  let out: string;
  try {
    out = await runGit(workspace, ["status", "--porcelain", "-z"]);
  } catch {
    return null;
  }
  const paths: string[] = [];
  let rename = false;
  for (const field of out.split("\0")) {
    if (field === "") continue;
    if (rename) {
      rename = false;
      continue;
    }
    const status = field.slice(0, 2);
    if (status[0] === "R" || status[0] === "C") rename = true;
    paths.push(field.slice(3));
  }
  return paths.filter(isInterfaceFile);
}

function isInterfaceFile(path: string): boolean {
  if (!INTERFACE.test(path)) return false;
  return !NEVER.some((prefix) => path.startsWith(prefix));
}

export function readCards(workspace: string): CardFile[] {
  const folder = join(workspace, JOBS);
  let names: string[];
  try {
    names = readdirSync(folder);
  } catch {
    return [];
  }
  const out: CardFile[] = [];
  const cards = names
    .filter((entry) => entry.endsWith(".json"))
    .sort((one, other) => (one < other ? -1 : one > other ? 1 : 0));
  for (const name of cards) {
    try {
      const card = parseCard(JSON.parse(readFileSync(join(folder, name), "utf8")), name);
      out.push({ file: name, card, error: null });
    } catch (error) {
      out.push({ file: name, card: null, error: plain(error) });
    }
  }
  return out;
}

function loadAppOrNull(workspace: string): App | null {
  try {
    return loadApp(join(workspace, SETTINGS));
  } catch {
    return null;
  }
}

function readRefusals(workspace: string): number {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(workspace, STATE), "utf8"));
    const refusals = (parsed as { refusals?: unknown }).refusals;
    return typeof refusals === "number" && Number.isInteger(refusals) && refusals >= 0 ? refusals : 0;
  } catch {
    return 0;
  }
}

// Best effort: an unwritable count must never silence a real break.
function writeRefusals(workspace: string, refusals: number): void {
  try {
    mkdirSync(join(workspace, SETTINGS), { recursive: true });
    writeFileSync(join(workspace, STATE), `${JSON.stringify({ refusals })}\n`);
  } catch {
    // The count stays behind; the paragraph goes out all the same.
  }
}

// One card replayed on the live app. "whole" is finished; "unclear" covers a
// start that cannot be resolved and a bench that would not run: none of them
// blames the fix, and none of them may pass in silence. Twice, because a
// bench fault is not the app's fault either.
async function checkCard(entry: CardFile, app: App | null): Promise<Verdict> {
  if (entry.card === null) return { broken: entry.error ?? "the card could not be read" };
  const card = entry.card;
  let url: string;
  if (app === null) {
    try {
      url = new URL(card.start).toString();
    } catch {
      return { unclear: `no app record at .noctule/app.json to resolve the start of ${card.id}` };
    }
  } else {
    url = new URL(card.start, app.url).toString();
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const browser = await openBrowser({
        ...(app?.profile === undefined ? {} : { profile: app.profile }),
        ...(app?.channel === undefined ? {} : { channel: app.channel }),
      });
      try {
        await openPage(browser.page, url, card.ready);
        const result: SweepResult = await sweep(browser.page, card, app?.shortcuts ?? [], SWEEP_LIMITS);
        if (result.result === "finished") return "whole";
        if (result.result === "unclear") return { unclear: result.sentence };
        return { broken: result.sentence };
      } finally {
        await browser.close();
      }
    } catch {
      // A bench fault or a crash in the check itself: try once more.
    }
  }
  return { unclear: `the check of ${card.id} crashed twice` };
}

// The whole decision, testable in one process: read git, read the cards, run
// the checks, count a refusal, and build the words. Code 0 lets go, code 1
// lets go with the reason a check could not be done, code 2 sends Tirion
// back. Never throws: a decision that crashed would leave Tirion with
// silence, which is not an answer.
export async function decideStop(workspace: string): Promise<{ code: 0 | 1 | 2; say: string }> {
  const changed = await changedInterfaceFiles(workspace);
  if (changed !== null && changed.length === 0) return { code: 0, say: "" };
  const cards = readCards(workspace);
  if (cards.length === 0) return { code: 0, say: "" };
  const refusals = readRefusals(workspace);
  if (refusals >= LIMITS.STOP_HOOK_REFUSALS) return { code: 0, say: "" };
  const app = loadAppOrNull(workspace);
  const broken: Broken[] = [];
  const unclear: string[] = [];
  for (const entry of cards) {
    const verdict = await checkCard(entry, app);
    if (verdict === "whole") continue;
    if ("unclear" in verdict) {
      unclear.push(verdict.unclear);
      continue;
    }
    broken.push({ goal: entry.card?.goal ?? entry.file, reason: verdict.broken });
  }
  if (broken.length > 0) {
    writeRefusals(workspace, refusals + 1);
    const first = broken[0];
    if (first === undefined) return { code: 0, say: "" };
    const more =
      broken.length > 1
        ? ` ${broken.length - 1} more ${broken.length === 2 ? "job" : "jobs"} broke too.`
        : "";
    // The send-back carries its own line break: the caller writes say as it is.
    return { code: 2, say: `${first.goal}: ${first.reason}${more}\n` };
  }
  const reason = unclear[0];
  if (reason !== undefined) {
    // Said, never silent: a check that could not be done lets the turn end,
    // and the reason goes out with it.
    return { code: 1, say: `noctule could not check the known jobs: ${reason}\n` };
  }
  writeRefusals(workspace, 0);
  return { code: 0, say: "" };
}

// Stdin holds the hook payload; it is read to the end so the writer cannot be
// left waiting, and nothing in it is needed: the workspace is where the hook
// runs.
function drained(stream: Readable): Promise<void> {
  return new Promise((settle) => {
    stream.resume();
    stream.once("end", settle);
    stream.once("error", settle);
  });
}

// The hook as the command line runs it: drain the payload, decide, and put
// the words on stderr, where the hook contract reads them. The exit code is
// the answer: 0 let go, 1 let go with the reason, 2 send Tirion back.
export async function runStopHook(
  input: Readable = process.stdin,
  workspace: string = process.cwd(),
  tell: (words: string) => void = (words) => void process.stderr.write(words),
): Promise<0 | 1 | 2> {
  await drained(input);
  const { code, say } = await decideStop(workspace);
  tell(say);
  return code;
}
