// Part 4.4: the SonarQube gate. The night waits until SonarQube Cloud has
// analysed exactly our commit, then reads the gate's verdict. A pass for any
// other commit is never a pass, even when the list says OK. Unclear beats
// wrong: a half answer, a strange status or a lost request is "unclear", never
// a pass. See SYSTEM-ARCHITECTURE.md §13 and DATA-MODEL.md §6.

import { LIMITS } from "../canon.ts";
import { type JsonResponse, requestJson } from "./http.ts";

const POLL_MS = 10_000;
const FULL_COMMIT = /^[0-9a-f]{40}$/;
const ISSUE_PAGES_MAX = 100;

export type SonarOptions = {
  project: string;
  // The SonarCloud organization the project belongs to; the quality gate
  // endpoints need it.
  organization: string;
  token?: string;
  api?: string;
  // Test seams, as in github.ts: how often to ask for the analysed commit,
  // how long to wait in total, and where the time comes from.
  pollMs?: number;
  waitMs?: number;
  clock?: () => number;
  // The time limit of one request attempt; the default is http.ts's.
  timeoutMs?: number;
};

export type GateInput = { pullRequest: string | number; commit: string };

export type GateCondition = {
  metric: string;
  status: string;
  comparator?: string;
  actual?: string;
  limit?: string;
};

// GateResult is what goes into gate.json (DATA-MODEL §6): the server's own
// status plus our reading of it. `words` is filled by words.ts.
export type GateResult = {
  commit: string;
  pullRequest: string;
  // The project status as the server said it, or null when it gave none.
  status: string | null;
  // Our reading: passed, refused, or unclear (with the reason).
  state: "passed" | "refused" | "unclear";
  reason?: string;
  conditions: GateCondition[];
  words: string[];
  checkedAt: string;
};

// A condition of a quality gate as qualitygates returns it.
export type BuiltInCondition = { metric: string; op: string; error: string };

// The built-in "Sonar way" gate, with the values the fixtures carry
// (tests/fixtures/sonar/gate-built-in.json). The gate is never touched; a
// night must not start with a weakened one.
export const SONAR_WAY: readonly BuiltInCondition[] = [
  { metric: "new_security_rating", op: "GT", error: "1" },
  { metric: "new_reliability_rating", op: "GT", error: "1" },
  { metric: "new_maintainability_rating", op: "GT", error: "1" },
  { metric: "new_coverage", op: "LT", error: "80" },
  { metric: "new_duplicated_lines_density", op: "GT", error: "3" },
  { metric: "new_security_hotspots_reviewed", op: "LT", error: "100" },
];

// What words.ts needs from the issue search: where, what, and of which kind
// (BUG, VULNERABILITY, CODE_SMELL). An issue about a whole file has no line.
export type SonarIssue = {
  key: string;
  rule: string;
  component: string;
  line: number | null;
  message: string;
  type: string;
};

export type DuplicationBlock = { from: number; size: number; file: string };
export type DuplicationGroup = { blocks: DuplicationBlock[] };

export type Sonar = {
  gateFor(input: GateInput, options?: { waitMs?: number; pollMs?: number }): Promise<GateResult>;
  // The conditions of the quality gate this project is held to, from the server.
  conditions(): Promise<BuiltInCondition[]>;
  issues(pullRequest: string | number): Promise<SonarIssue[]>;
  // The path is the file inside the project; the project key is added here.
  duplicatedBlocks(pullRequest: string | number, path: string): Promise<DuplicationGroup[]>;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function fullCommit(commit: string): string {
  const id = commit.toLowerCase();
  if (!FULL_COMMIT.test(id)) {
    throw new Error(`gateFor: "${commit}" is not a full 40-character commit id`);
  }
  return id;
}

// True when the conditions are exactly the built-in "Sonar way": the same
// metrics, the same comparisons, the same limits. Order does not matter.
export function sameAsBuiltIn(conditions: readonly BuiltInCondition[]): boolean {
  if (conditions.length !== SONAR_WAY.length) return false;
  const theirs = new Map<string, BuiltInCondition>();
  for (const condition of conditions) {
    theirs.set(condition.metric, condition);
  }
  for (const ours of SONAR_WAY) {
    const condition = theirs.get(ours.metric);
    if (condition === undefined || condition.op !== ours.op || condition.error !== ours.error) {
      return false;
    }
  }
  return true;
}

// One pull request out of project_pull_requests/list. A malformed answer is a
// problem, never a pass.
function readEntry(
  body: unknown,
  key: string,
): { found: boolean; sha: string | null; problem: string | null } {
  if (!isObject(body) || !Array.isArray(body.pullRequests)) {
    return { found: false, sha: null, problem: "the pull request list has no pullRequests" };
  }
  for (const row of body.pullRequests) {
    if (!isObject(row) || row.key !== key) continue;
    const sha = isObject(row.commit) ? row.commit.sha : undefined;
    if (typeof sha !== "string" || !FULL_COMMIT.test(sha.toLowerCase())) {
      return { found: true, sha: null, problem: "the pull request's analysed commit is not a commit id" };
    }
    return { found: true, sha: sha.toLowerCase(), problem: null };
  }
  return { found: false, sha: null, problem: null };
}

// The verdict of qualitygates/project_status. Missing or malformed parts are a
// problem: nothing here is silently dropped.
function readProjectStatus(
  body: unknown,
): { status: string; conditions: GateCondition[] } | { problem: string } {
  if (!isObject(body) || !isObject(body.projectStatus)) {
    return { problem: "the answer has no project status" };
  }
  const status = body.projectStatus;
  if (typeof status.status !== "string" || status.status === "") {
    return { problem: "the project status has no status" };
  }
  if (status.conditions === undefined) return { status: status.status, conditions: [] };
  if (!Array.isArray(status.conditions)) {
    return { problem: "the project status has conditions that are not a list" };
  }
  const conditions: GateCondition[] = [];
  for (const row of status.conditions) {
    if (!isObject(row) || typeof row.metricKey !== "string" || typeof row.status !== "string") {
      return { problem: "a condition has no metric or no status" };
    }
    conditions.push({
      metric: row.metricKey,
      status: row.status,
      ...(typeof row.comparator === "string" ? { comparator: row.comparator } : {}),
      ...(row.actualValue === undefined ? {} : { actual: String(row.actualValue) }),
      ...(row.errorThreshold === undefined ? {} : { limit: String(row.errorThreshold) }),
    });
  }
  return { status: status.status, conditions };
}

// Waiting cannot help when we asked wrongly (400, 404) or the server refuses
// us outright (401, 403).
function hopeless(status: number): boolean {
  return status === 400 || status === 401 || status === 403 || status === 404;
}

// The server's own words, if it sent any, quoted and at most 200 characters.
function serverMessage(body: unknown): string {
  const row = isObject(body) && Array.isArray(body.errors) ? body.errors[0] : undefined;
  const msg = isObject(row) ? row.msg : undefined;
  if (typeof msg !== "string" || msg === "") return "";
  return msg.length + 2 <= 200 ? ` "${msg}"` : ` "${msg.slice(0, 197)}…"`;
}

function readBuiltInConditions(rows: unknown[]): BuiltInCondition[] {
  const conditions: BuiltInCondition[] = [];
  for (const row of rows) {
    if (
      !isObject(row) ||
      typeof row.metric !== "string" ||
      typeof row.op !== "string" ||
      typeof row.error !== "string"
    ) {
      throw new Error("a quality gate condition has no metric, comparison or limit");
    }
    conditions.push({ metric: row.metric, op: row.op, error: row.error });
  }
  return conditions;
}

// The verdict once the commit is confirmed ours, whatever the server said.
function finalResult(
  read: { status: string; conditions: GateCondition[] },
  commit: string,
  key: string,
  checkedAt: number,
): GateResult {
  const state = read.status === "OK" ? "passed" : read.status === "ERROR" ? "refused" : "unclear";
  const result: GateResult = {
    commit,
    pullRequest: key,
    status: read.status,
    state,
    conditions: read.conditions,
    words: [],
    checkedAt: new Date(checkedAt).toISOString(),
  };
  if (state === "unclear") {
    result.reason = `the server said status "${read.status}", which is neither OK nor ERROR`;
  }
  return result;
}

export function createSonar(options: SonarOptions): Sonar {
  const project = options.project;
  if (typeof project !== "string" || project === "") {
    throw new Error("createSonar: a project is required");
  }
  const organization = options.organization;
  if (typeof organization !== "string" || organization === "") {
    throw new Error("createSonar: an organization is required");
  }
  const api = options.api ?? "https://sonarcloud.io/api";
  const headers: Record<string, string> =
    options.token === undefined ? {} : { authorization: `Bearer ${options.token}` };
  const clock = options.clock ?? ((): number => Date.now());
  const defaultPollMs = options.pollMs ?? POLL_MS;
  const defaultWaitMs = options.waitMs ?? LIMITS.GATE_WAIT;
  const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

  async function get(path: string, query: Record<string, string>): Promise<JsonResponse> {
    const url = `${api}/${path}?${new URLSearchParams(query)}`;
    return requestJson(url, {
      headers,
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    });
  }

  // A gate answer must never become an exception: a lost connection, a server
  // that stops mid-answer or one that answers nonsense is "unclear".
  async function readJson(
    path: string,
    query: Record<string, string>,
  ): Promise<{ response: JsonResponse } | { failed: string }> {
    try {
      return { response: await get(path, query) };
    } catch (error) {
      return { failed: error instanceof Error ? error.message : String(error) };
    }
  }

  // Asks for the pull request list until the analysed commit is exactly ours.
  // A pass for another commit is never accepted here, whatever the list says
  // about its quality gate.
  async function waitForOurCommit(
    key: string,
    commit: string,
    deadline: number,
    pollMs: number,
  ): Promise<{ problem: string | null }> {
    let lastSha: string | null = null;
    let lastProblem: string | null = null;
    for (;;) {
      const answer = await readJson("project_pull_requests/list", { project });
      if ("failed" in answer) {
        // A night is long: a lost or broken answer is kept, and we ask again
        // until the wait is over.
        lastProblem = answer.failed;
      } else if (answer.response.status !== 200) {
        const why = `the server answered ${answer.response.status} for the pull request list${serverMessage(answer.response.body)}`;
        if (hopeless(answer.response.status)) return { problem: why };
        lastProblem = why;
      } else {
        const entry = readEntry(answer.response.body, key);
        if (entry.problem !== null) {
          lastProblem = entry.problem;
        } else {
          lastProblem = null;
          if (entry.found && entry.sha !== null) lastSha = entry.sha;
          if (entry.found && entry.sha === commit) return { problem: null };
        }
      }
      if (clock() + pollMs > deadline) {
        if (lastProblem !== null) {
          return { problem: `after waiting, the last problem was: ${lastProblem}` };
        }
        const problem =
          lastSha === null
            ? "after waiting, the pull request never appeared in the list"
            : `after waiting, the pull request's last analysed commit was ${lastSha}, never ours (${commit})`;
        return { problem };
      }
      await sleep(Math.min(pollMs, deadline - clock()));
    }
  }

  function statusUnclear(status: string | null, problem: string, commit: string, key: string): GateResult {
    return {
      commit,
      pullRequest: key,
      status,
      state: "unclear",
      reason: problem,
      conditions: [],
      words: [],
      checkedAt: new Date(clock()).toISOString(),
    };
  }

  async function gateFor(
    input: GateInput,
    overrides: { waitMs?: number; pollMs?: number } = {},
  ): Promise<GateResult> {
    const commit = fullCommit(input.commit);
    const key = String(input.pullRequest);
    if (key === "") throw new Error("gateFor: a pull request is required");
    const pollMs = overrides.pollMs ?? defaultPollMs;
    const waitMs = overrides.waitMs ?? defaultWaitMs;
    const deadline = clock() + waitMs;
    let lastProblem: string | null = null;
    for (;;) {
      const waited = await waitForOurCommit(key, commit, deadline, pollMs);
      if (waited.problem !== null) {
        return statusUnclear(null, waited.problem, commit, key);
      }
      const answer = await readJson("qualitygates/project_status", {
        projectKey: project,
        pullRequest: key,
      });
      let read: { status: string; conditions: GateCondition[] } | null = null;
      if ("failed" in answer) {
        lastProblem = answer.failed;
      } else if (answer.response.status !== 200) {
        const why = `the server answered ${answer.response.status} for the gate of pull request ${key}${serverMessage(answer.response.body)}`;
        if (hopeless(answer.response.status)) return statusUnclear(null, why, commit, key);
        lastProblem = why;
      } else {
        const status = readProjectStatus(answer.response.body);
        if ("problem" in status) {
          return statusUnclear(null, status.problem, commit, key);
        }
        // An OK without a single condition checked nothing: that is not a pass.
        if (status.status === "OK" && status.conditions.length === 0) {
          return statusUnclear(status.status, "the server said OK but checked no conditions", commit, key);
        }
        read = status;
      }
      // The commit must still be ours after the status was read: an analysis
      // of a newer push may have landed in between.
      if (read !== null) {
        const again = await readJson("project_pull_requests/list", { project });
        let settled: GateResult | null = null;
        if ("failed" in again) {
          lastProblem = again.failed;
        } else if (again.response.status !== 200) {
          const why = `the server answered ${again.response.status} for the pull request list${serverMessage(again.response.body)}`;
          if (hopeless(again.response.status)) return statusUnclear(read.status, why, commit, key);
          lastProblem = why;
        } else {
          const entry = readEntry(again.response.body, key);
          if (entry.problem !== null) {
            return statusUnclear(read.status, entry.problem, commit, key);
          }
          if (entry.found && entry.sha === commit) settled = finalResult(read, commit, key, clock());
        }
        if (settled !== null) return settled;
      }
      // A failed request is not the end of a night: keep asking until the
      // wait is over. A changed commit sends us back to waiting above.
      if (clock() >= deadline) {
        return statusUnclear(read?.status ?? null, lastProblem ?? "the gate was never read", commit, key);
      }
      await sleep(Math.min(pollMs, deadline - clock()));
    }
  }

  // The quality gate this project is held to: get_by_project names it, show
  // carries its conditions.
  async function conditions(): Promise<BuiltInCondition[]> {
    const answer = await get("qualitygates/get_by_project", { project, organization });
    if (answer.status !== 200) {
      throw new Error(
        `the server answered ${answer.status} for the quality gate of ${project}${serverMessage(answer.body)}`,
      );
    }
    const gate = isObject(answer.body) ? answer.body.qualityGate : undefined;
    if (!isObject(gate) || (typeof gate.id !== "string" && typeof gate.id !== "number")) {
      throw new Error("the answer names no quality gate for the project");
    }
    const shown = await get("qualitygates/show", { id: String(gate.id), organization });
    if (shown.status !== 200) {
      throw new Error(
        `the server answered ${shown.status} for the quality gate ${String(gate.id)}${serverMessage(shown.body)}`,
      );
    }
    if (!isObject(shown.body) || !Array.isArray(shown.body.conditions)) {
      throw new Error("the quality gate has no conditions");
    }
    return readBuiltInConditions(shown.body.conditions);
  }

  // Every issue SonarQube has on the pull request, all pages.
  async function issues(pullRequest: string | number): Promise<SonarIssue[]> {
    const key = String(pullRequest);
    const issues: SonarIssue[] = [];
    for (let page = 1; ; page++) {
      const answer = await get("issues/search", {
        pullRequest: key,
        componentKeys: project,
        resolved: "false",
        ps: "500",
        p: String(page),
      });
      if (answer.status !== 200) {
        throw new Error(
          `the server answered ${answer.status} for the issues of pull request ${key}${serverMessage(answer.body)}`,
        );
      }
      if (!isObject(answer.body) || !Array.isArray(answer.body.issues)) {
        throw new Error("the issues answer has no issues");
      }
      for (const row of answer.body.issues) {
        if (!isObject(row) || typeof row.component !== "string" || typeof row.message !== "string") {
          throw new Error("an issue has no file or message");
        }
        // An issue about a whole file has no line at all.
        const line = row.line === undefined ? null : row.line;
        if (line !== null && typeof line !== "number") {
          throw new Error("an issue has a line that is not a line");
        }
        issues.push({
          key: typeof row.key === "string" ? row.key : "",
          rule: typeof row.rule === "string" ? row.rule : "",
          component: row.component,
          line,
          message: row.message,
          type: typeof row.type === "string" ? row.type : "",
        });
      }
      const paging = isObject(answer.body.paging) ? answer.body.paging : {};
      const total = typeof paging.total === "number" ? paging.total : null;
      if (total === null || issues.length >= total) break;
      if (answer.body.issues.length === 0) {
        throw new Error(`the server promised ${total} issues but sent an empty page`);
      }
      if (page >= ISSUE_PAGES_MAX) {
        throw new Error(`more than ${ISSUE_PAGES_MAX} pages of issues`);
      }
    }
    return issues;
  }

  // The duplication blocks SonarQube found in one file, with the file each
  // block's partner lives in.
  async function duplicatedBlocks(pullRequest: string | number, path: string): Promise<DuplicationGroup[]> {
    const answer = await get("duplications/show", {
      key: `${project}:${path}`,
      pullRequest: String(pullRequest),
    });
    if (answer.status !== 200) {
      throw new Error(
        `the server answered ${answer.status} for the duplications of ${path}${serverMessage(answer.body)}`,
      );
    }
    if (!isObject(answer.body) || !Array.isArray(answer.body.duplications) || !isObject(answer.body.files)) {
      throw new Error("the duplications answer has no duplications or no files");
    }
    const files = answer.body.files as Record<string, unknown>;
    return answer.body.duplications.map((group) => {
      if (!isObject(group) || !Array.isArray(group.blocks)) {
        throw new Error("a duplication has no blocks");
      }
      return {
        blocks: group.blocks.map((block) => {
          if (
            !isObject(block) ||
            typeof block.from !== "number" ||
            typeof block.size !== "number" ||
            typeof block._ref !== "string"
          ) {
            throw new Error("a duplication block has no place or file");
          }
          const known = isObject(files[block._ref])
            ? (files[block._ref] as Record<string, unknown>)
            : undefined;
          const name =
            typeof known?.name === "string"
              ? known.name
              : typeof known?.key === "string"
                ? known.key
                : block._ref;
          return { from: block.from, size: block.size, file: name };
        }),
      };
    });
  }

  return { gateFor, conditions, issues, duplicatedBlocks };
}
