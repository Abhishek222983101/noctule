// Part 5.3c: the real Hands of the night. It only connects what exists: the
// work order and the run of Tirion from src/hands, the git helpers from
// src/bench, and the place of the night. Tirion's home and state live in the
// night's state/ folder, outside the app; the model key reaches run.ts's
// provider and nothing else.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import {
  branchOf,
  changedFiles,
  commitAll,
  diff,
  head,
  isClean,
  runGit,
  safeRef,
  switchTo,
  uncommittedFiles,
} from "../../bench/git.ts";
import { branchName, LIMITS, sessionName } from "../../canon.ts";
import { type HandsCard as OrderCard, sendBack, workOrder } from "../../hands/order.ts";
import { type HandsResult, type RunOptions, runTirion } from "../../hands/run.ts";
import type { JobCard } from "../../jobs/card.ts";
import type { Fixed, Listened, NightParts, Swept } from "../parts.ts";
import { type Place, tryFolder } from "../place.ts";
import type { StepContext } from "../types.ts";

export type FixAsk = {
  try: number;
  round: number;
  strong: boolean;
  reason: string | null;
  swept: Swept;
  listened: Listened;
};

export type HandsTools = {
  // A stand-in for runTirion, for tests.
  run?: (options: RunOptions) => Promise<HandsResult>;
  // The tirion command, for tests: the real one by default.
  tirion?: string;
};

export type HandsParts = Pick<NightParts, "fix" | "commit" | "giveUp">;

// The turn ends with the Stop hook's word, when it wrote one.
const LET_GO = ["works", "limit", "bench", "unclear"] as const;

const RESUMED_PROMPT = "You were interrupted. Look at your own changes and carry on.";

// Per million tokens, from docs/02-architecture/TECH-STACK.md and
// SYSTEM-ARCHITECTURE §22. A model whose prices no doc names is not here.
const PRICES: Record<string, { in: number; out: number; cached?: number }> = {
  "glm-5.3-flash": { in: 0.15, out: 0.5, cached: 0.03 },
  "deepseek-v4.1-flash": { in: 0.15, out: 0.6 },
};

function normalized(model: string): string {
  return model.toLowerCase().replaceAll(/[\s_]+/g, "-");
}

function priceOf(model: string): { in: number; out: number; cached?: number } | null {
  const whole = normalized(model);
  const bare = whole.includes("/") ? normalized(whole.slice(whole.lastIndexOf("/") + 1)) : whole;
  const price = PRICES[whole] ?? PRICES[bare];
  return price === undefined ? null : price;
}

// The turn's cost: what run.ts measured, else worked out from the tokens and
// the prices the docs name. Unknown price: 0, and the sentence says so.
function costOf(result: HandsResult, model: string): { costUsd: number; known: boolean } {
  if (result.costUsd !== undefined) return { costUsd: result.costUsd, known: true };
  const price = priceOf(model);
  if (price === null) return { costUsd: 0, known: false };
  const cached = price.cached ?? price.in;
  const cost =
    ((result.tokensIn - result.cachedTokens) * price.in +
      result.cachedTokens * cached +
      result.tokensOut * price.out) /
    1_000_000;
  return { costUsd: cost, known: true };
}

// A goal or a reason as one plain line: line breaks cannot forge a subject.
function oneLine(text: string): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join(" ");
}

// What the Ear actually heard, never what should have been heard: mustHear
// is the referee's knowledge and reaches Tirion through no word here.
function heardOf(heard: string[]): string[] {
  if (heard.length === 0) return ["(nothing was said)"];
  return heard.map((phrase) => (phrase.trim() === "" ? "(silence)" : phrase));
}

// What Tirion may see, built field by field so the variation cannot get in by
// copying the card.
function orderCard(card: JobCard, place: Place, heard: string[]): OrderCard {
  return {
    goal: card.goal,
    mouse: card.mouse,
    heard: heardOf(heard),
    component: card.target,
    file: card.cause ?? place.app.edit.join(", "),
    edit: place.app.edit,
  };
}

// The prompt of one turn: the work order, or a send-back to the same
// session. A resumed step cannot know whether the earlier order ever reached
// Tirion, so it carries the whole prompt again below the word of
// interruption.
function promptFor(card: JobCard, ask: FixAsk, context: StepContext, place: Place): string {
  const card2 = orderCard(card, place, ask.listened.heard);
  const reason = ask.reason === null ? "" : ask.reason.trim();
  let prompt: string;
  if (ask.round > 1 && reason !== "") prompt = sendBack(ask.reason ?? "", card2);
  else {
    const order = workOrder(card2);
    prompt =
      ask.try > 1 && reason !== ""
        ? `${order}\n\n## What was tried before and why it was refused\n\n${oneLine(ask.reason ?? "")}\n`
        : order;
  }
  if (!context.resumed) return prompt;
  return `${RESUMED_PROMPT}\n\nThis was the order:\n${prompt}`;
}

// turn.json for the hooks: the fence's allowed folders, the settings folder,
// the card without its variation, the live address and the refusals so far.
// An old count of the same session is kept; anything else starts at 0.
function writeTurn(place: Place, card: JobCard, session: string): void {
  const stateDir = join(place.night, "state");
  mkdirSync(stateDir, { recursive: true });
  const file = join(stateDir, "turn.json");
  let refusals = 0;
  try {
    const old = JSON.parse(readFileSync(file, "utf8")) as { session?: unknown; refusals?: unknown };
    if (old.session === session && typeof old.refusals === "number" && Number.isInteger(old.refusals)) {
      refusals = old.refusals;
    }
  } catch {
    // No earlier turn: the count starts at 0.
  }
  const { variation: _hidden, ...withoutVariation } = card;
  const turn = {
    app: place.work,
    allowed: place.app.edit,
    settings: place.appFolder,
    card: withoutVariation,
    url: new URL(card.start, place.app.url).toString(),
    refusals,
    session,
  };
  writeFileSync(file, `${JSON.stringify(turn, null, 2)}\n`);
}

// The working copy onto the job's branch: switched to it when it exists,
// made from the config's base when it does not.
async function ontoBranch(place: Place, job: string): Promise<void> {
  const branch = branchName(job);
  if ((await branchOf(place.work)) === branch) return;
  let exists = true;
  try {
    await runGit(place.work, ["rev-parse", "--verify", `refs/heads/${branch}`]);
  } catch {
    exists = false;
  }
  if (exists) await switchTo(place.work, branch);
  else await runGit(place.work, ["switch", "-c", branch, safeRef("fix", place.config.base)]);
}

// stop.json's word, or "none" when the hook never wrote one.
function stopOf(place: Place): Fixed["stop"] {
  try {
    const raw = JSON.parse(readFileSync(join(place.night, "state", "stop.json"), "utf8")) as {
      let_go?: unknown;
    };
    const word = raw.let_go;
    if (typeof word === "string" && (LET_GO as readonly string[]).includes(word)) {
      return word as Fixed["stop"];
    }
  } catch {
    // No marker: the hook never decided.
  }
  return "none";
}

// Strings that must never be read back out of tirion.json.
function scrubbed(value: unknown, secrets: string[]): unknown {
  if (typeof value === "string") {
    let text = value;
    for (const secret of secrets) {
      if (secret !== "") text = text.split(secret).join("[redacted]");
    }
    return text;
  }
  if (Array.isArray(value)) return value.map((entry) => scrubbed(entry, secrets));
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = scrubbed(entry, secrets);
    return out;
  }
  return value;
}

export function handsParts(place: Place, tools?: HandsTools): HandsParts {
  const run = tools?.run ?? runTirion;

  const fix = async (card: JobCard, ask: FixAsk, context: StepContext): Promise<Fixed> => {
    await ontoBranch(place, card.id);
    if (ask.try === 1 && ask.round === 1 && !context.resumed && !(await isClean(place.work))) {
      throw new Error(`fix ${card.id}: try 1 round 1 starts on a clean tree, and it is not clean`);
    }
    const session = sessionName(basename(place.night), card.id, ask.try);
    const stateDir = join(place.night, "state");
    // An old marker must not be read as this turn's end.
    rmSync(join(stateDir, "stop.json"), { force: true });
    const home = join(stateDir, "home", session);
    const folder = tryFolder(place, card.id, ask.try);
    mkdirSync(folder, { recursive: true });
    const prompt = promptFor(card, ask, context, place);
    writeFileSync(join(folder, "order.md"), prompt);
    writeTurn(place, card, session);
    const choice = ask.strong ? place.config.models.handsStrong : place.config.models.hands;
    const key = place.env[choice.keyEnv];
    if (key === undefined || key === "") {
      throw new Error(`fix ${card.id}: the environment has no ${choice.keyEnv}, so no turn can start`);
    }
    const result = await run({
      session,
      dir: place.work,
      prompt,
      home,
      stateDir,
      provider: { name: "night", baseUrl: choice.baseUrl, model: choice.model, keyEnv: choice.keyEnv, key },
      ...(tools?.tirion === undefined ? {} : { tirion: tools.tirion }),
      signal: context.signal,
    });
    const stop = stopOf(place);
    const cost = costOf(result, choice.model);
    let sentence = result.sentence;
    if (!cost.known) {
      sentence = `${sentence} Its cost could not be worked out: no price is known for ${choice.model}.`;
    }
    if (result.result === "finished" && stop !== "works") {
      sentence = `${sentence} stop.json says "${stop}", not "works", so nothing counts as fixed.`;
    }
    const trimmed = result.says.length > 2_000 ? result.says.slice(0, 2_000) : result.says;
    writeFileSync(
      join(folder, "tirion.json"),
      `${JSON.stringify(scrubbed({ ...result, says: trimmed }, [key, home]), null, 2)}\n`,
    );
    return {
      result: result.result === "finished" && stop !== "works" ? "failed" : result.result,
      stop,
      sentence,
      changed: result.changed,
      costUsd: cost.costUsd,
      session: result.session,
    };
  };

  const commit = async (
    card: JobCard,
    tryNumber: number,
    round: number,
  ): Promise<{ commit: string; files: string[] } | { commit: null; files: [] }> => {
    const trailer = `Noctule-Try: ${card.id}/${tryNumber}.${round}`;
    // Looks first: the commit may already exist from an earlier process.
    const existing = await findTryCommit(place.work, trailer);
    const session = sessionName(basename(place.night), card.id, tryNumber);
    if (existing !== null) {
      // A cut between the commit and the patch: the patch is written here too.
      const files = await changedFiles(place.work, `${existing}^`, existing);
      await writeDiff(place, card.id, tryNumber, existing);
      return { commit: existing, files };
    }
    const { changed, error } = await uncommittedFiles(place.work);
    if (error !== null) throw new Error(`commit ${card.id}: the changes cannot be read: ${error}`);
    if (changed.length === 0) return { commit: null, files: [] };
    const roots = editRoots(place.work, place.app.edit);
    const outside = changed.filter((path) => !insideRoots(resolve(place.work, path), roots));
    if (outside.length > 0) {
      throw new Error(`commit ${card.id}: ${outside.join(", ")} is outside the folders Hands may edit`);
    }
    // commitAll stages -A (a rename leaves an old path that no longer
    // exists, and every changed path is inside the edit folders anyway, or we
    // threw), names the author when the machine has none, and takes the
    // message whole.
    await commitAll(place.work, oneLine(card.goal), {
      "Noctule-Try": trailer.slice("Noctule-Try: ".length),
      "Tirion-Session": session,
    });
    const sha = await head(place.work);
    await writeDiff(place, card.id, tryNumber, sha);
    return { commit: sha, files: await changedFiles(place.work, `${sha}^`, sha) };
  };

  const giveUp = async (card: JobCard): Promise<void> => {
    const folder = newestTryFolder(place, card.id);
    const leftover = await leftoverPatch(place.work);
    const left = join(folder, "left.patch");
    if (leftover !== "" && !keepsBigger(left, leftover)) {
      // Called again after a cut: an empty or smaller patch never replaces
      // what is already saved.
      mkdirSync(folder, { recursive: true });
      writeFileSync(left, leftover);
    }
    await runGit(place.work, ["reset", "--hard"]);
    // -fd, never -x: what git ignores, such as node_modules, is not ours to
    // delete.
    await runGit(place.work, ["clean", "-fd"]);
    await switchTo(place.work, safeRef("giveUp", place.config.base));
  };

  return { fix, commit, giveUp };
}

// The commit on this branch whose message carries the trailer, or null.
async function findTryCommit(work: string, trailer: string): Promise<string | null> {
  let out: string;
  try {
    out = await runGit(work, ["log", "-n", "200", "--format=%H%x00%B%x00"]);
  } catch {
    return null; // No history yet.
  }
  const entries = out.split("\0");
  for (let at = 0; at + 1 < entries.length; at += 2) {
    const message = entries[at + 1] ?? "";
    if (message.split("\n").some((line) => line.trim() === trailer)) return entries[at] ?? "";
  }
  return null;
}

// The folders Hands may edit, as absolute roots; a trailing /** is a folder.
function editRoots(work: string, edit: readonly string[]): string[] {
  return edit.map((entry) => {
    const bare = entry.endsWith("/**") ? entry.slice(0, -3) : entry;
    return isAbsolute(bare) ? bare : resolve(work, bare);
  });
}

function insideRoots(path: string, roots: string[]): boolean {
  return roots.some((root) => {
    const rel = relative(root, path);
    return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
  });
}

// The commit's own changes as one patch, in the try's folder.
async function writeDiff(place: Place, job: string, tryNumber: number, sha: string): Promise<void> {
  const folder = tryFolder(place, job, tryNumber);
  mkdirSync(folder, { recursive: true });
  const patch = await diff(place.work, `${sha}^`, sha);
  writeFileSync(join(folder, "diff.patch"), patch);
}

// False when the saved patch already holds at least as much as the new one.
function keepsBigger(existing: string, fresh: string): boolean {
  let saved: string;
  try {
    saved = readFileSync(existing, "utf8");
  } catch {
    return false;
  }
  return fresh === "" || saved.length >= fresh.length;
}

// The newest try folder this job already has; try-1 when it has none.
function newestTryFolder(place: Place, job: string): string {
  for (let n = LIMITS.TRIES_MAX; n >= 1; n -= 1) {
    if (existsSync(tryFolder(place, job, n))) return tryFolder(place, job, n);
  }
  return tryFolder(place, job, 1);
}

// The leftover edits of a failed try as one patch: the tracked changes, then
// each untracked file as a whole-file diff, so nothing is lost but nothing
// undeletable is left behind either.
async function leftoverPatch(work: string): Promise<string> {
  const parts: string[] = [];
  const tracked = await runGit(work, ["diff", "HEAD"]).catch(() => "");
  if (tracked !== "") parts.push(tracked);
  const others = await runGit(work, ["ls-files", "--others", "--exclude-standard", "-z"]);
  for (const path of others.split("\0")) {
    if (path === "") continue;
    const whole = await runGit(work, ["diff", "--no-index", "--", "/dev/null", path])
      .then((out) => out)
      .catch((error: unknown) => (error as { stdout?: string }).stdout ?? "");
    if (whole !== "") parts.push(whole);
  }
  return parts.join("\n");
}
