// Part 5.3c: the real Gate of the night. It only connects what exists: the
// GitHub side and the SonarQube side from src/gate, the plain refusal words
// from src/gate/words.ts, the git helpers from src/bench, and the verdict
// part, which is reached lazily and may be injected for tests. Nothing here
// needs more of a job than its id and its goal: the clean-up lane calls
// open, gate and merge with a card-shaped object too.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { branchOf, changedFiles, runGit, safeRef } from "../../bench/git.ts";
import { CHECKS, type CheckId, type CheckState, branchName } from "../../canon.ts";
import { bodyFor, createGitHub, type GitHub } from "../../gate/github.ts";
import { createSonar, type GateResult, type Sonar } from "../../gate/sonar.ts";
import { type RefusalDetails, refusalWords } from "../../gate/words.ts";
import type { Checked, Decided, NightParts, Opened } from "../parts.ts";
import type { Place } from "../place.ts";
import type { CheckResult } from "../../referee/result.ts";

// What src/night/verdict.ts answers. It is written on another branch, so it
// is imported lazily in decide and may be injected here for tests.
export type VerdictDecide = (input: {
  job: string;
  commit: string;
  results: CheckResult[];
  ledgerFile: string;
  now?: Date;
}) =>
  | Promise<{ word: Decided["word"]; sentence: string; reasons: string[]; entry: unknown }>
  | { word: Decided["word"]; sentence: string; reasons: string[]; entry: unknown };

export type GateTools = {
  github?: GitHub;
  sonar?: Sonar;
  decide?: VerdictDecide;
};

// Only what every caller has, the clean-up lane included. A full job card is
// accepted wherever a GateCard is asked for, and this object is a part of
// NightParts wherever the night's driver asks for one.
export type GateCard = { id: string; goal: string };

export type GateParts = {
  open: (card: GateCard, commit: string, checked: Checked) => Promise<Opened>;
  gate: (opened: Opened, commit: string) => Promise<GateResult>;
  decide: (card: GateCard, commit: string, checked: Checked, gate: GateResult) => Promise<Decided>;
  merge: (card: GateCard, opened: Opened, commit: string) => Promise<{ commit: string }>;
};

// The token names the night runs with. They come from the place's
// environment and are handed to the clients only; they are never written.
const GITHUB_TOKEN = "GITHUB_TOKEN";
const SONAR_TOKEN = "SONAR_TOKEN";

// An optional field a full job card carries and a card-shaped object does
// not: read it when it is there, leave it out when it is not.
function cardText(card: GateCard, field: string): string {
  const value = (card as Record<string, unknown>)[field];
  return typeof value === "string" ? value : "";
}

function cardList(card: GateCard, field: string): string[] {
  const value = (card as Record<string, unknown>)[field];
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

// The seven checks for the pull request body; one the night has not run yet
// is honestly "unclear", never a pass.
function checkStates(checked: Checked): Record<CheckId, CheckState> {
  const states = {} as Record<CheckId, CheckState>;
  for (const check of CHECKS) {
    const found = checked.results.find((row) => row.check === check.id);
    states[check.id] = found === undefined ? "unclear" : found.state;
  }
  return states;
}

// The sonarqube receipt, made from the gate's answer for the same commit.
export function checkFromGate(gate: GateResult, commit: string, ref: string): CheckResult {
  if (gate.commit !== commit) {
    return {
      check: "sonarqube",
      state: "unclear",
      sentence: `SonarQube's verdict is for ${gate.commit}, not for ${commit}.`,
      evidence: [ref],
      ms: 0,
    };
  }
  const state: CheckState = gate.state === "passed" ? "passed" : gate.state === "refused" ? "failed" : "unclear";
  const sentence =
    state === "passed"
      ? `SonarQube passed this commit: the gate said ${gate.status ?? "OK"}.`
      : gate.state === "refused" && gate.words.length > 0
        ? gate.words.join(" ")
        : `SonarQube gave no verdict: ${gate.reason ?? "the answer said nothing"}.`;
  return { check: "sonarqube", state, sentence, evidence: [ref], ms: 0 };
}

// The token reaches git as an http extraHeader in the environment, never in
// an address or .git/config — the same way src/gate/github.ts pushes.
function authEnv(url: string, token: string): Record<string, string> {
  const header = `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`;
  return {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `http.${url}.extraHeader`,
    GIT_CONFIG_VALUE_0: header,
  };
}

// False when git says the first commit is not an ancestor of the second.
async function isAncestor(dir: string, maybeAncestor: string, descendant: string): Promise<boolean> {
  try {
    await runGit(dir, ["merge-base", "--is-ancestor", maybeAncestor, descendant]);
    return true;
  } catch {
    return false;
  }
}

export function gateParts(place: Place, tools?: GateTools): GateParts {
  const github =
    tools?.github ??
    createGitHub({
      repo: place.config.repo,
      token: place.env[GITHUB_TOKEN] ?? "",
      allowed: [place.config.repo],
    });
  const sonar =
    tools?.sonar ??
    createSonar({
      project: place.config.sonar.project,
      organization: place.config.sonar.organization,
      ...(place.env[SONAR_TOKEN] === undefined ? {} : { token: place.env[SONAR_TOKEN] }),
    });
  const ledgerFile = join(place.night, "verdicts.jsonl");
  const gateFile = join(place.night, "gate.json");

  const open = async (card: GateCard, commit: string, checked: Checked): Promise<Opened> => {
    const branch = branchName(card.id);
    await github.pushBranch(place.work, branch, commit);
    const heard = checked.results.find((row) => row.check === "heard");
    const made = await github.openPullRequest({
      branch,
      base: safeRef("open", place.config.base),
      title: card.goal,
      body: bodyFor({
        job: card.id,
        whatWasWrong: cardText(card, "cause") || card.goal,
        heardBefore: cardList(card, "mustHear").join("; "),
        heardAfter: heard === undefined ? "" : heard.sentence,
        checks: checkStates(checked),
        howToRepeat: cardText(card, "start"),
      }),
    });
    return { number: made.number, url: made.url };
  };

  // The refusal in words for Tirion: what was measured, what the limit is,
  // and where the copies or the uncovered lines are. A lost detail answer
  // loses no verdict: the conditions still speak.
  async function wordsFor(gate: GateResult): Promise<string[]> {
    const details: RefusalDetails = {};
    try {
      details.issues = await sonar.issues(gate.pullRequest);
    } catch {
      // No issue words then; the conditions still speak.
    }
    try {
      const files = await changedFiles(place.work, `${gate.commit}^`, gate.commit);
      const groups = await Promise.all(
        files.map((path) => sonar.duplicatedBlocks(gate.pullRequest, path).catch(() => [])),
      );
      details.duplications = groups.flat();
    } catch {
      // No duplication words then.
    }
    return refusalWords(gate, details);
  }

  const gate = async (opened: Opened, commit: string): Promise<GateResult> => {
    const result = await sonar.gateFor({ pullRequest: opened.number, commit });
    if (result.state === "refused") result.words = await wordsFor(result);
    mkdirSync(place.night, { recursive: true });
    writeFileSync(gateFile, `${JSON.stringify(result, null, 2)}\n`);
    return result;
  };

  const decide = async (card: GateCard, commit: string, checked: Checked, gate: GateResult): Promise<Decided> => {
    const sonarCheck = checkFromGate(gate, commit, gateFile);
    const decideVerdict: VerdictDecide = tools?.decide ?? (await loadVerdict());
    const answer = await decideVerdict({
      job: card.id,
      commit,
      results: [...checked.results, sonarCheck],
      ledgerFile,
    });
    return { word: answer.word, sentence: answer.sentence };
  };

  // The last verdict the ledger holds for this commit decides. No ledger, no
  // promote: nothing merges without one.
  async function lastWord(commit: string): Promise<Decided["word"] | null> {
    let lines: string[] = [];
    try {
      lines = readFileSync(ledgerFile, "utf8").split("\n").filter((line) => line.trim() !== "");
    } catch {
      return null;
    }
    let word: Decided["word"] | null = null;
    for (const line of lines) {
      let row: unknown;
      try {
        row = JSON.parse(line);
      } catch {
        throw new Error(`merge: the verdict ledger has a line that is not JSON`);
      }
      if (typeof row !== "object" || row === null) {
        throw new Error("merge: the verdict ledger has a line that is not an entry");
      }
      const entry = row as Record<string, unknown>;
      if (typeof entry.word !== "string" || typeof entry.commit !== "string") {
        throw new Error("merge: a verdict entry has no commit or no word");
      }
      if (entry.commit.toLowerCase() === commit.toLowerCase()) {
        word = entry.word as Decided["word"];
      }
    }
    return word;
  }

  // The base branch of the working copy to the merged commit: fetched, and
  // moved only when that is a fast-forward.
  async function moveBase(): Promise<string> {
    const base = safeRef("merge", place.config.base);
    const origin = (await runGit(place.work, ["remote", "get-url", "origin"])).trim();
    const env = authEnv(origin, place.env[GITHUB_TOKEN] ?? "");
    await runGit(place.work, ["fetch", "origin", base], env);
    const fetched = (await runGit(place.work, ["rev-parse", "FETCH_HEAD"])).trim();
    const local = (await runGit(place.work, ["rev-parse", `refs/heads/${base}`])).trim();
    if (fetched === local) return local;
    if (!(await isAncestor(place.work, local, fetched))) {
      throw new Error(`merge: ${base} cannot fast-forward to ${fetched}`);
    }
    if ((await branchOf(place.work)) === base) {
      await runGit(place.work, ["merge", "--ff-only", "FETCH_HEAD"]);
    } else {
      await runGit(place.work, ["update-ref", `refs/heads/${base}`, fetched]);
    }
    return fetched;
  }

  const merge = async (card: GateCard, opened: Opened, commit: string): Promise<{ commit: string }> => {
    const word = await lastWord(commit);
    if (word !== "promote") {
      throw new Error(
        `merge ${card.id}: the last verdict for ${commit} is ${word === null ? "missing" : `"${word}"`}, not promote`,
      );
    }
    await github.merge(opened.number, commit);
    return { commit: await moveBase() };
  };

  return { open, gate, decide, merge };
}

// The verdict part of the night, reached only when it is needed: a night
// without a verdict never reads it, and a test never imports it.
async function loadVerdict(): Promise<VerdictDecide> {
  // The path is held in a variable on purpose: the verdict part is written on
  // another branch, so the module is looked for only when it is needed, and
  // nothing here fails to compile before it exists.
  const path = "../verdict.ts";
  const verdict = (await import(path)) as { decide: VerdictDecide };
  return verdict.decide;
}
