// The clean-up lane with its real parts (SYSTEM-ARCHITECTURE §16, second
// lane): SonarQube issues in files that tonight's routes run through. Each is
// fixed by Hands, the routes are walked again, and SonarQube's own list of the
// pull request must no longer name the issue before it is merged.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { type BenchBrowser, type BrowserOptions, openBrowser, openPage } from "../../bench/browser.ts";
import { branchOf, runGit, safeRef, switchTo } from "../../bench/git.ts";
import { branchName } from "../../canon.ts";
import type { GitHub } from "../../gate/github.ts";
import type { Sonar } from "../../gate/sonar.ts";
import type { JobCard } from "../../jobs/card.ts";
import { filesOfRoute, type RouteFile } from "../../leads/coverage.ts";
import { type OpenIssue, openIssues } from "../../leads/sonar.ts";
import type { NightLog } from "../../log/log.ts";
import { expandKeys, replay } from "../../senses/replay.ts";
import { type CleanParts, cleanKey, cleanLane, type Verdict } from "../clean.ts";
import { type Place, tryFolder } from "../place.ts";
import type { Durable } from "../types.ts";
import { cardFor } from "./checks.ts";
import { GITHUB_TOKEN, moveBase } from "./gate.ts";
import { fixIssue, type HandsParts, type HandsTools } from "./hands.ts";
import { profileOf, writeJson } from "./look.ts";

const ISSUES_MAX = 4;
const JOB_BRANCH = "noctule/";
// The lane's steps carry no signal of their own; this one never fires.
const NEVER = new AbortController().signal;

export type Route = { job: string; route: string[] };

export type CleanTools = {
  maxIssues?: number;
  issues?: (folders: string[]) => Promise<OpenIssue[]>;
  filesOfRoute?: typeof filesOfRoute;
  browser?: (options?: BrowserOptions) => Promise<BenchBrowser>;
  hands?: HandsTools;
};

export type CleanInput = {
  place: Place;
  github: GitHub;
  sonar: Sonar;
  hands: HandsParts;
  durable: Durable;
  log: NightLog;
  now: () => Date;
  tools: CleanTools;
};

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// Opens the job's page fresh, does one thing on it, and closes the browser.
async function onFreshPage<T>(
  input: CleanInput,
  job: string,
  act: (page: Page, card: JobCard) => Promise<T>,
): Promise<T> {
  const { place, tools } = input;
  const card = cardFor(place, job);
  if (card === undefined) throw new Error(`no card is known for ${job}`);
  const opened = await (tools.browser ?? openBrowser)(profileOf(place.app));
  try {
    await openPage(opened.page, new URL(card.start, place.app.url).toString(), card.ready);
    return await act(opened.page, card);
  } finally {
    await opened.close();
  }
}

// The source files one route runs through. A route that can't be walked
// covers nothing: the lane then skips the issues there and says why.
async function filesUnder(input: CleanInput, { job, route }: Route): Promise<RouteFile[]> {
  try {
    return await onFreshPage(input, job, (page, card) =>
      (input.tools.filesOfRoute ?? filesOfRoute)(
        page,
        async (seen) => {
          await replay(seen, card, expandKeys(route));
        },
        input.place.app.url,
      ),
    );
  } catch {
    return [];
  }
}

// Every route through the issue's file, walked again on untouched data.
async function stillFinish(input: CleanInput, routes: readonly Route[]): Promise<Verdict> {
  if (routes.length === 0) return { passed: false, reason: "no route tonight runs through the issue's file" };
  const problems: string[] = [];
  for (const { job, route } of routes) {
    try {
      const said = await onFreshPage(input, job, (page, card) => replay(page, card, expandKeys(route)));
      if (!said.ok) problems.push(`${job}: ${said.sentence}`);
    } catch (error) {
      problems.push(`${job}: ${words(error)}`);
    }
  }
  return problems.length === 0 ? { passed: true } : { passed: false, reason: problems.join(" ") };
}

function pullRequestText(issue: OpenIssue, routes: readonly Route[]): string {
  const where = issue.line === null ? issue.file : `${issue.file}:${issue.line}`;
  const jobs = routes.map((one) => one.job).join(", ");
  return [
    `## Noctule: clean ${cleanKey(issue)}`,
    "",
    `**What was wrong:** [${issue.rule}](${issue.url}) in ${where}: ${issue.message}`,
    "",
    `**Proof:** every route through this file was walked again by keyboard and still finishes (${jobs}). SonarQube's own analysis of this pull request must no longer list the issue.`,
    "",
  ].join("\n");
}

const cardOf = (issue: OpenIssue): { id: string; goal: string } => ({
  id: cleanKey(issue),
  goal: `Fix the SonarQube issue ${issue.rule}: ${issue.message}`,
});

// The issue whose branch the working copy stands on, from the file its fix
// wrote: a carried-on night commits the right one without asking anybody.
async function issueInWork(place: Place): Promise<OpenIssue> {
  const branch = await branchOf(place.work);
  if (!branch?.startsWith(JOB_BRANCH))
    throw new Error("commit: the working copy is not on a clean-up branch");
  const file = join(tryFolder(place, branch.slice(JOB_BRANCH.length), 1), "issue.json");
  try {
    return JSON.parse(readFileSync(file, "utf8")) as OpenIssue;
  } catch (error) {
    throw new Error(`commit: the issue cannot be read from ${file}: ${words(error)}`);
  }
}

function partsOf(input: CleanInput, routesOf: (issue: OpenIssue) => Route[]): CleanParts {
  const { place, github, sonar, hands, tools } = input;
  const base = (step: string): string => safeRef(step, place.config.base);
  return {
    fix: async (issue, ask) => {
      const fixed = await fixIssue(place, issue, ask, { resumed: false, signal: NEVER }, tools.hands);
      writeJson(join(tryFolder(place, cleanKey(issue), 1), "issue.json"), issue);
      return fixed;
    },
    commit: async () => {
      const made = await hands.commit(cardOf(await issueInWork(place)), 1, 1);
      if (made.commit === null) throw new Error("the fix changed nothing that can be committed");
      return made.commit;
    },
    check: (issue) => stillFinish(input, routesOf(issue)),
    open: async (issue, commit) => {
      const branch = branchName(cleanKey(issue));
      await github.pushBranch(place.work, branch, commit);
      const opened = await github.openPullRequest({
        branch,
        base: base("open"),
        title: cardOf(issue).goal,
        body: pullRequestText(issue, routesOf(issue)),
      });
      return String(opened.number);
    },
    gate: async (_issue, pullRequest, commit) => {
      const gate = await sonar.gateFor({ pullRequest, commit });
      if (gate.state === "passed") return { passed: true };
      const reason = gate.words.length > 0 ? gate.words.join(" ") : gate.reason;
      return { passed: false, reason: reason ?? "SonarQube gave no verdict" };
    },
    gone: async (issue, pullRequest) => {
      const component = `${place.config.sonar.project}:${issue.file}`;
      try {
        const listed = (await sonar.issues(pullRequest)).some(
          (row) =>
            row.key === issue.key ||
            (row.rule === issue.rule && row.component === component && row.line === issue.line),
        );
        return listed ? { gone: false, reason: `SonarQube still lists ${issue.key}` } : { gone: true };
      } catch (error) {
        return { gone: "unclear", reason: words(error) };
      }
    },
    merge: async (_issue, pullRequest, commit) => {
      await github.merge(Number(pullRequest), commit);
      await moveBase(place, place.env[GITHUB_TOKEN] ?? "");
    },
    // The working copy goes back to the merged code; a person gets the issue.
    giveUp: async () => {
      await runGit(place.work, ["reset", "--hard"]);
      await runGit(place.work, ["clean", "-fd"]);
      await switchTo(place.work, base("giveUp"));
    },
  };
}

export async function cleanUp(input: CleanInput, routes: Route[], until: Date): Promise<void> {
  const { place, log, tools } = input;
  const covered: RouteFile[][] = [];
  const through = new Map<string, Route[]>();
  for (const route of routes) {
    const files = await filesUnder(input, route);
    covered.push(files);
    for (const { file } of files) through.set(file, [...(through.get(file) ?? []), route]);
  }
  const { project, organization } = place.config.sonar;
  const issues = await (tools.issues?.(place.app.edit) ??
    openIssues({ project, organization, folders: place.app.edit }));
  const lane = await cleanLane({
    issues,
    routes: covered,
    parts: partsOf(input, (issue) => through.get(issue.file) ?? []),
    durable: input.durable,
    log,
    until,
    now: input.now,
    max: tools.maxIssues ?? ISSUES_MAX,
  }).catch(async (error: unknown) => {
    // Whatever broke, dawn must look at the merged code.
    await runGit(place.work, ["reset", "--hard"]);
    await runGit(place.work, ["clean", "-fd"]);
    await switchTo(place.work, safeRef("clean", place.config.base));
    throw error;
  });
  const cleaned = lane.cleaned.filter((one) => one.outcome === "cleaned").length;
  log.say(
    "desk",
    "step.done",
    `Desk: the clean-up lane cleaned ${cleaned} ${cleaned === 1 ? "issue" : "issues"} and left ${
      lane.cleaned.length - cleaned + lane.skipped.length
    } alone.`,
  );
}
