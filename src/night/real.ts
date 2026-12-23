// Part 5.3e sheet 1: the real parts of the night, wired together. The look
// half, the checks, Hands, the Gate and the crew come from the part files;
// this file only joins them and adds what the whole night needs: the bench
// opened on the base branch, room from LIMITS, the clean-up lane along
// tonight's routes, and an end that closes everything and never throws.
// The clean-up lane is SYSTEM-ARCHITECTURE §16's second lane: SonarQube
// issues in files that tonight's routes run through, at most four of them,
// each fixed by Hands with the work order of that one issue and gone from
// SonarQube's own issue list of the pull request before it is merged.

import { readFileSync, statfsSync } from "node:fs";
import { freemem } from "node:os";
import { join } from "node:path";
import type { Bench } from "../bench/bench.ts";
import { type BenchBrowser, type BrowserOptions, openBrowser, openPage } from "../bench/browser.ts";
import { branchOf, isClean, runGit, safeRef, switchTo } from "../bench/git.ts";
import { branchName, LIMITS } from "../canon.ts";
import { createGitHub, type GitHub } from "../gate/github.ts";
import { createSonar, type Sonar } from "../gate/sonar.ts";
import { filesOfRoute, type RouteFile } from "../leads/coverage.ts";
import { type OpenIssue, openIssues } from "../leads/sonar.ts";
import { type NightLog, openLog } from "../log/log.ts";
import { expandKeys, replay } from "../senses/replay.ts";
import { type CleanParts, cleanKey, cleanLane, type Verdict as LaneVerdict } from "./clean.ts";
import { type Crew, type OpenCrewInput, openCrew } from "./crew.ts";
import { openDurable } from "./durable.ts";
import type { NightParts } from "./parts.ts";
import { type Place, tryFolder } from "./place.ts";
import { type CheckTools, cardFor, checkParts } from "./real/checks.ts";
import { type GateTools, GITHUB_TOKEN, gateParts, moveBase, SONAR_TOKEN } from "./real/gate.ts";
import { fixIssue, type HandsTools, handsParts } from "./real/hands.ts";
import { type LookTools, lookParts, profileOf, writeJson } from "./real/look.ts";
import type { Durable } from "./types.ts";

// At most four issues in one night's clean-up lane.
const CLEAN_ISSUES_MAX = 4;

// The lane's parts run inside its own durable steps, which carry no signal of
// their own; one that never fires stands in, as openDurable does.
const STEP_SIGNAL = new AbortController().signal;

function plain(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const gb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

function defaultDiskFree(path: string): number {
  try {
    const stats = statfsSync(path);
    return Number(stats.bavail) * Number(stats.bsize);
  } catch {
    return 0; // no folder, no room
  }
}

export type RealTools = {
  // The night's own log and step store. The night command opens one of each
  // and hands them in, so the whole night writes one log; alone, this file
  // opens its own on the night folder.
  log?: NightLog;
  durable?: Durable;
  now?: () => Date;
  // At most this many issues are cleaned in one night; four by default.
  maxIssues?: number;
  // The parts' own seams, for tests.
  look?: LookTools;
  checks?: CheckTools;
  hands?: HandsTools;
  gate?: GateTools;
  crew?: Pick<OpenCrewInput, "crashAfter" | "hidden">;
  // The clean-up lane's seams, for tests.
  issues?: (folders: string[]) => Promise<OpenIssue[]>;
  filesOfRoute?: typeof filesOfRoute;
  browser?: (options?: BrowserOptions) => Promise<BenchBrowser>;
  diskFree?: (path: string) => number;
  memoryFree?: () => number;
};

// The bench opened on the base branch, the tree clean — unless a cut left the
// working copy on a job's own branch: there the driver's next step owns the
// branch and its changed files, and nothing here moves or cleans it.
async function begin(place: Place, bench: Bench): Promise<void> {
  const base = safeRef("begin", place.config.base);
  const branch = await branchOf(place.work);
  if (branch === null || !branch.startsWith("noctule/")) {
    if (!(await isClean(place.work))) {
      throw new Error(`begin: ${place.work} is not clean, and unsaved work is never lost`);
    }
    if (branch !== base) await switchTo(place.work, base);
  }
  // Starting data ready: the bench answers on the app's address.
  await bench.serves([]);
}

// Disk and memory from LIMITS: below either, no new job starts.
function room(
  place: Place,
  tools: Pick<RealTools, "diskFree" | "memoryFree">,
): { ok: boolean; sentence: string } {
  const disk = (tools.diskFree ?? defaultDiskFree)(place.work);
  const memory = (tools.memoryFree ?? freemem)();
  const problems: string[] = [];
  if (disk < LIMITS.DISK_MIN) {
    problems.push(`free disk ${gb(disk)}, less than the ${gb(LIMITS.DISK_MIN)} a night needs`);
  }
  if (memory < LIMITS.RAM_MIN) {
    problems.push(`free memory ${gb(memory)}, less than the ${gb(LIMITS.RAM_MIN)} a night needs`);
  }
  return {
    ok: problems.length === 0,
    sentence:
      problems.length === 0
        ? `room to run: ${gb(disk)} of disk, ${gb(memory)} of memory.`
        : `${problems.join("; ")}.`,
  };
}

// The pull request body of a clean-up fix: what the issue is, and the proof
// the lane itself looks for.
function cleanBody(issue: OpenIssue, jobs: string[]): string {
  const where = issue.line === null ? issue.file : `${issue.file}:${issue.line}`;
  return [
    `## Noctule: clean ${cleanKey(issue)}`,
    "",
    `**What was wrong:** [${issue.rule}](${issue.url}) in ${where}: ${issue.message}`,
    "",
    `**Proof:** the routes through ${issue.file} were replayed and still finish${
      jobs.length === 0 ? "" : ` (${jobs.join(", ")})`
    }; SonarQube's own analysis of this pull request must no longer list the issue.`,
    "",
  ].join("\n");
}

// The source files tonight's routes run through: each route replayed once in
// its own browser, watched by the coverage profiler. A route that cannot be
// replayed covers nothing, and the issues in its files are skipped, each with
// its reason, by the lane itself.
async function coverageOf(
  place: Place,
  routes: { job: string; route: string[] }[],
  tools: Pick<RealTools, "browser" | "filesOfRoute">,
): Promise<RouteFile[][]> {
  const browser = tools.browser ?? openBrowser;
  const filesOf = tools.filesOfRoute ?? filesOfRoute;
  const covered: RouteFile[][] = [];
  for (const { job, route } of routes) {
    let card: ReturnType<typeof cardFor>;
    try {
      card = cardFor(place, job);
    } catch {
      // No card to replay, no coverage: the issues of the file are skipped.
      card = undefined;
    }
    if (card === undefined) {
      covered.push([]);
      continue;
    }
    try {
      const opened = await browser(profileOf(place.app));
      try {
        await openPage(opened.page, new URL(card.start, place.app.url).toString(), card.ready);
        covered.push(
          await filesOf(
            opened.page,
            async (page) => {
              await replay(page, card, expandKeys(route));
            },
            place.app.url,
          ),
        );
      } finally {
        await opened.close();
      }
    } catch {
      covered.push([]);
    }
  }
  return covered;
}

// The lane's check: the routes through the issue's file still finish, each on
// a fresh page of untouched starting data. One that does not is the refusal,
// in its own words.
async function routesStillFinish(
  place: Place,
  through: { job: string; route: string[] }[],
  tools: Pick<RealTools, "browser">,
): Promise<LaneVerdict> {
  if (through.length === 0) {
    return { passed: false, reason: "no route tonight runs through the issue's file" };
  }
  const browser = tools.browser ?? openBrowser;
  const problems: string[] = [];
  for (const { job, route } of through) {
    const card = cardFor(place, job);
    if (card === undefined) {
      problems.push(`no card is known for ${job}`);
      continue;
    }
    try {
      const opened = await browser(profileOf(place.app));
      try {
        await openPage(opened.page, new URL(card.start, place.app.url).toString(), card.ready);
        const said = await replay(opened.page, card, expandKeys(route));
        if (!said.ok) problems.push(`${job}: ${said.sentence}`);
      } finally {
        await opened.close();
      }
    } catch (error) {
      problems.push(`${job}: ${plain(error)}`);
    }
  }
  return problems.length === 0 ? { passed: true } : { passed: false, reason: problems.join(" ") };
}

// The clean-up lane's parts, made from the same Hands, the same Gate clients
// and the same coverage the night itself uses. `through` says which routes
// run through each file the coverage heard.
function cleanPartsOf(
  place: Place,
  github: GitHub,
  sonar: Sonar,
  hands: ReturnType<typeof handsParts>,
  through: Map<string, { job: string; route: string[] }[]>,
  tools: RealTools,
): CleanParts {
  const card = (issue: OpenIssue): { id: string; goal: string } => ({
    id: cleanKey(issue),
    goal: `Fix the SonarQube issue ${issue.rule}: ${issue.message}`,
  });
  // The job the working copy stands on: the fix put it on the issue's branch.
  const jobOfBranch = async (): Promise<string> => {
    const branch = await branchOf(place.work);
    const job = typeof branch === "string" && branch.startsWith("noctule/") ? branch.slice(8) : "";
    if (job === "") throw new Error("commit: the working copy is not on a clean-up branch");
    return job;
  };
  // The issue the fix worked on, from the file the fix part wrote, so a
  // carried-on night commits the right message without asking anything.
  const issueOf = (job: string): OpenIssue => {
    const file = join(tryFolder(place, job, 1), "issue.json");
    try {
      return JSON.parse(readFileSync(file, "utf8")) as OpenIssue;
    } catch (error) {
      throw new Error(`commit: the issue of ${job} cannot be read from ${file}: ${plain(error)}`);
    }
  };
  return {
    fix: async (issue, ask) => {
      const answer = await fixIssue(place, issue, ask, { resumed: false, signal: STEP_SIGNAL }, tools.hands);
      writeJson(join(tryFolder(place, cleanKey(issue), 1), "issue.json"), issue);
      return answer;
    },
    commit: async () => {
      const made = await hands.commit(card(issueOf(await jobOfBranch())), 1, 1);
      if (made.commit === null) throw new Error("the fix changed nothing that can be committed");
      return made.commit;
    },
    check: (issue) => routesStillFinish(place, through.get(issue.file) ?? [], tools),
    open: async (issue, commit) => {
      const branch = branchName(cleanKey(issue));
      await github.pushBranch(place.work, branch, commit);
      const made = await github.openPullRequest({
        branch,
        base: safeRef("open", place.config.base),
        title: card(issue).goal,
        body: cleanBody(
          issue,
          (through.get(issue.file) ?? []).map((entry) => entry.job),
        ),
      });
      return String(made.number);
    },
    gate: async (_issue, pullRequest, commit) => {
      const gate = await sonar.gateFor({ pullRequest, commit });
      return gate.state === "passed"
        ? { passed: true }
        : {
            passed: false,
            reason:
              gate.words.length > 0 ? gate.words.join(" ") : (gate.reason ?? "SonarQube gave no verdict"),
          };
    },
    gone: async (issue, pullRequest) => {
      try {
        const rows = await sonar.issues(pullRequest);
        const still = rows.some(
          (row) =>
            row.key === issue.key ||
            (row.rule === issue.rule &&
              row.component === `${place.config.sonar.project}:${issue.file}` &&
              row.line === issue.line),
        );
        return still ? { gone: false, reason: `SonarQube still lists ${issue.key}` } : { gone: true };
      } catch (error) {
        return { gone: "unclear", reason: plain(error) };
      }
    },
    merge: async (_issue, pullRequest, commit) => {
      await github.merge(Number(pullRequest), commit);
      await moveBase(place, place.env[GITHUB_TOKEN] ?? "");
    },
    giveUp: async () => {
      // The working copy back on the merged code; the issue goes to a person.
      await runGit(place.work, ["reset", "--hard"]);
      await runGit(place.work, ["clean", "-fd"]);
      await switchTo(place.work, safeRef("giveUp", place.config.base));
    },
  };
}

export function realParts(place: Place, bench: Bench, tools: RealTools = {}): NightParts {
  const now = tools.now ?? ((): Date => new Date());
  // A log handed in belongs to its caller: the command prints every line and
  // the driver may still write after end(), so end() leaves it open.
  const ownLog = tools.log === undefined;
  const log = tools.log ?? openLog(join(place.night, "night.jsonl"), now);
  const durable = tools.durable ?? openDurable({ stateDir: join(place.night, "state"), log, now });
  const look = lookParts(place, bench, tools.look);
  const check = checkParts(place, bench, tools.checks);
  const hands = handsParts(place, tools.hands);
  const github =
    tools.gate?.github ??
    createGitHub({
      repo: place.config.repo,
      token: place.env[GITHUB_TOKEN] ?? "",
      allowed: [place.config.repo],
    });
  const sonar =
    tools.gate?.sonar ??
    createSonar({
      project: place.config.sonar.project,
      organization: place.config.sonar.organization,
      ...(place.env[SONAR_TOKEN] === undefined ? {} : { token: place.env[SONAR_TOKEN] }),
    });
  const gate = gateParts(place, { github, sonar });

  // The crew is opened on its first handoff, not at the start: a night that
  // ends before its first job never needs it. One opening, shared.
  let opening: Promise<Crew> | null = null;
  const crewOnce = (): Promise<Crew> => {
    opening ??= openCrew({ folder: place.night, ...(tools.crew ?? {}) });
    return opening;
  };
  const closeCrew = async (): Promise<void> => {
    const made = await (opening?.catch(() => null) ?? null);
    if (made !== null) await made.close();
  };

  const clean = async (routes: { job: string; route: string[] }[], until: Date): Promise<void> => {
    const covered = await coverageOf(place, routes, tools);
    const through = new Map<string, { job: string; route: string[] }[]>();
    covered.forEach((files, at) => {
      const entry = routes[at];
      if (entry === undefined) return;
      for (const file of files) {
        const known = through.get(file.file) ?? [];
        known.push({ job: entry.job, route: entry.route });
        through.set(file.file, known);
      }
    });
    const issues = tools.issues
      ? await tools.issues(place.app.edit)
      : await openIssues({
          project: place.config.sonar.project,
          organization: place.config.sonar.organization,
          folders: place.app.edit,
        });
    const lane = await cleanLane({
      issues,
      routes: covered,
      parts: cleanPartsOf(place, github, sonar, hands, through, tools),
      durable,
      log,
      until,
      now,
      max: tools.maxIssues ?? CLEAN_ISSUES_MAX,
    });
    const skipped = lane.skipped.length;
    log.say(
      "desk",
      "step.done",
      `Desk: the clean-up lane cleaned ${lane.cleaned.length} issue${
        lane.cleaned.length === 1 ? "" : "s"
      } and left ${skipped} alone.`,
    );
  };

  return {
    begin: () => begin(place, bench),
    room: () => room(place, tools),
    end: async (): Promise<void> => {
      // Everything is closed, whatever shape it is in; never throws. A log
      // handed in stays open: its owner closes it.
      const closing: (() => void | Promise<void>)[] = [closeCrew, (): Promise<void> => bench.close()];
      if (ownLog) closing.push((): void => log.close());
      for (const close of closing) {
        try {
          await close();
        } catch {
          // Closed all the same.
        }
      }
    },
    eye: look.eye,
    sweep: look.sweep,
    ear: look.ear,
    map: look.map,
    replay: look.replay,
    fix: hands.fix,
    commit: hands.commit,
    giveUp: hands.giveUp,
    check: check.check,
    open: gate.open,
    gate: gate.gate,
    decide: gate.decide,
    merge: gate.merge,
    handoff: async (note) => {
      (await crewOnce()).handoff(note);
    },
    finished: async (job, says) => {
      (await crewOnce()).finish(job, says);
    },
    clean,
  };
}
