// Part 5.3c: the real Gate of the night. It only connects what exists: the
// GitHub side and the SonarQube side from src/gate, the plain refusal words
// from src/gate/words.ts, the git helpers from src/bench, and the verdict
// part src/night/verdict.ts. Nothing here needs more of a job than its id
// and its goal: the clean-up lane calls open, gate and merge with a
// card-shaped object too.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { branchOf, changedFiles, isClean, runGit, safeRef } from "../../bench/git.ts";
import { branchName, CHECKS, type CheckId, type CheckState, isJobId, LIMITS } from "../../canon.ts";
import { bodyFor, createGitHub, type GitHub } from "../../gate/github.ts";
import { createSonar, type GateResult, type Sonar } from "../../gate/sonar.ts";
import { type RefusalDetails, refusalWords } from "../../gate/words.ts";
import type { CheckResult } from "../../referee/result.ts";
import type { Checked, Decided, Opened } from "../parts.ts";
import type { Place } from "../place.ts";
import { decide as decideVerdict, lastWord, type Verdict } from "../verdict.ts";

export type GateTools = {
  github?: GitHub;
  sonar?: Sonar;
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
export const GITHUB_TOKEN = "GITHUB_TOKEN";
export const SONAR_TOKEN = "SONAR_TOKEN";

// An optional field a full job card carries and a card-shaped object does
// not: read it when it is there, leave it out when it is not.
function cardText(card: GateCard, field: string): string {
  const value = (card as Record<string, unknown>)[field];
  return typeof value === "string" ? value : "";
}

// The last phrases the Ear heard before the job was fixed, from its own
// recording. Nothing recorded is said so, plainly, never claimed otherwise.
function earWords(place: Place, job: string, count: number): string {
  const file = join(place.night, "jobs", job, "before", "ear.jsonl");
  let lines: string[];
  try {
    lines = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.trim() !== "");
  } catch {
    return "";
  }
  const phrases: string[] = [];
  for (const line of lines) {
    try {
      const row = JSON.parse(line) as { said?: unknown; key?: unknown };
      // Silence is what the Ear recorded, and often it is the finding: it is
      // never mistaken for nothing recorded.
      const said = typeof row.said === "string" ? row.said : "";
      const key = typeof row.key === "string" ? row.key : "";
      phrases.push(said !== "" ? said : key === "" ? "(silence)" : `${key}: (silence)`);
    } catch {
      // A line that is not JSON makes the whole recording unreadable.
      return "";
    }
  }
  return phrases.slice(-count).join("; ");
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
// The evidence path is named the way the night log names files: relative to
// the night's folder.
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
  const state: CheckState =
    gate.state === "passed" ? "passed" : gate.state === "refused" ? "failed" : "unclear";
  const sentence =
    state === "passed"
      ? `SonarQube passed this commit: the gate said ${gate.status ?? "OK"}.`
      : gate.state === "refused" && gate.words.length > 0
        ? gate.words.join(" ")
        : `SonarQube gave no verdict: ${gate.reason ?? "the answer said nothing"}.`;
  return { check: "sonarqube", state, sentence, evidence: [ref], ms: 0 };
}

// Where a commit's gate.json belongs: in the try the commit's own trailer
// names, and for a commit without one — the clean-up lane's — beside the
// others, under its commit id.
async function gateTarget(place: Place, commit: string): Promise<{ file: string; ref: string }> {
  let message = "";
  try {
    message = await runGit(place.work, ["log", "-1", "--format=%B", commit]);
  } catch {
    // Unreadable here: the clean-up lane's place then.
  }
  for (const line of message.split("\n")) {
    const match = /^Noctule-Try: (\S+)\/(\d+)\.\d+\s*$/.exec(line.trim());
    const job = match?.[1] ?? "";
    const tryNumber = Number(match?.[2] ?? 0);
    if (isJobId(job) && tryNumber >= 1 && tryNumber <= LIMITS.TRIES_MAX) {
      return {
        file: join(place.night, "jobs", job, `try-${tryNumber}`, "gate.json"),
        ref: `jobs/${job}/try-${tryNumber}/gate.json`,
      };
    }
  }
  return { file: join(place.night, "gates", `${commit}.json`), ref: `gates/${commit}.json` };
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

// The base branch of the working copy to the merged commit: fetched, and
// moved only when that is a fast-forward. Afterwards the working copy is on
// the base branch, clean, so the next job sees the merged code. Called again
// after a cut, it does the same and makes nothing twice. The clean-up lane
// uses it too, after its own merge.
export async function moveBase(place: Place, token: string): Promise<string> {
  const base = safeRef("merge", place.config.base);
  const origin = (await runGit(place.work, ["remote", "get-url", "origin"])).trim();
  const env = authEnv(origin, token);
  await runGit(place.work, ["fetch", "origin", base], env);
  const fetched = (await runGit(place.work, ["rev-parse", "FETCH_HEAD"])).trim();
  const local = (await runGit(place.work, ["rev-parse", `refs/heads/${base}`])).trim();
  if (fetched !== local) {
    if (!(await isAncestor(place.work, local, fetched))) {
      throw new Error(`merge: ${base} cannot fast-forward to ${fetched}`);
    }
    if ((await branchOf(place.work)) === base) {
      await runGit(place.work, ["merge", "--ff-only", "FETCH_HEAD"]);
    } else {
      await runGit(place.work, ["update-ref", `refs/heads/${base}`, fetched]);
    }
  }
  if ((await branchOf(place.work)) !== base) await runGit(place.work, ["switch", base]);
  if (!(await isClean(place.work))) {
    throw new Error(`merge: the working copy is left unclean on ${base}`);
  }
  return (await runGit(place.work, ["rev-parse", `refs/heads/${base}`])).trim();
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

  const open = async (card: GateCard, commit: string, checked: Checked): Promise<Opened> => {
    const branch = branchName(card.id);
    await github.pushBranch(place.work, branch, commit);
    const heard = checked.results.find((row) => row.check === "heard");
    const ear = earWords(place, card.id, 3);
    const cause = cardText(card, "cause");
    const wrong = [`Nobody could finish this without a mouse: ${card.goal}.`];
    if (ear !== "") wrong.push(ear);
    if (cause !== "") wrong.push(cause);
    const made = await github.openPullRequest({
      branch,
      base: safeRef("open", place.config.base),
      title: card.goal,
      body: bodyFor({
        job: card.id,
        whatWasWrong: wrong.join(" "),
        heardBefore: ear === "" ? "not recorded" : ear,
        heardAfter: heard === undefined ? "" : heard.sentence,
        checks: checkStates(checked),
        howToRepeat: cardText(card, "start"),
      }),
    });
    return { number: made.number, url: made.url };
  };

  // The refusal in words for Tirion: what was measured, what the limit is,
  // and where the copies or the uncovered lines are, for every file the pull
  // request changes. A lost detail answer loses no verdict: the conditions
  // still speak.
  async function wordsFor(gate: GateResult): Promise<string[]> {
    const details: RefusalDetails = {};
    try {
      details.issues = await sonar.issues(gate.pullRequest);
    } catch {
      // No issue words then; the conditions still speak.
    }
    try {
      const base = safeRef("gate", place.config.base);
      const together = (await runGit(place.work, ["merge-base", base, gate.commit])).trim();
      const files = await changedFiles(place.work, together, gate.commit);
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
    const target = await gateTarget(place, commit);
    mkdirSync(dirname(target.file), { recursive: true });
    writeFileSync(target.file, `${JSON.stringify(result, null, 2)}\n`);
    return result;
  };

  const decide = async (
    card: GateCard,
    commit: string,
    checked: Checked,
    gate: GateResult,
  ): Promise<Decided> => {
    const target = await gateTarget(place, commit);
    const sonarCheck = checkFromGate(gate, commit, target.ref);
    const verdict: Verdict = decideVerdict({
      job: card.id,
      commit,
      results: [...checked.results, sonarCheck],
      // The evidence paths of the checks and of the gate's own receipt are
      // relative to the night folder.
      root: place.night,
      ledgerFile,
    });
    return { word: verdict.word, sentence: verdict.sentence };
  };

  const merge = async (card: GateCard, opened: Opened, commit: string): Promise<{ commit: string }> => {
    const word = lastWord(ledgerFile, commit);
    if (word !== "promote") {
      throw new Error(
        `merge ${card.id}: the last verdict for ${commit} is ${word === null ? "missing" : `"${word}"`}, not promote`,
      );
    }
    await github.merge(opened.number, commit);
    return { commit: await moveBase(place, place.env[GITHUB_TOKEN] ?? "") };
  };

  return { open, gate, decide, merge };
}
