// Tests for src/gate/sonar.ts. Every test gets its own real http server on
// 127.0.0.1 that answers with the real answers from tests/fixtures/sonar/ or
// a chosen failure, and counts how often it was asked. The gate waits are
// test seams: 1 ms here, not 10 s.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { LIMITS } from "../src/canon.ts";
import { createSonar, type SonarOptions, sameAsBuiltIn } from "../src/gate/sonar.ts";
import sonarDuplications from "./fixtures/sonar/duplications.json" with { type: "json" };
import passedGate from "./fixtures/sonar/gate-1c11852-passed.json" with { type: "json" };
import refusedGate from "./fixtures/sonar/gate-9e8500c-refused.json" with { type: "json" };
import builtinGate from "./fixtures/sonar/gate-built-in.json" with { type: "json" };
import gateOfProject from "./fixtures/sonar/gate-of-project.json" with { type: "json" };
import pullIssues from "./fixtures/sonar/issues-pull-11.json" with { type: "json" };
import sonarIssues from "./fixtures/sonar/issues-workflow.json" with { type: "json" };
import sonarPullRequests from "./fixtures/sonar/pull-requests.json" with { type: "json" };

const TOKEN = "n0ctule-test-token";
// The commit the real fixtures were made on.
const OUR_COMMIT = "1c118526519491d83d9e49d1612fc4c4377c90a9";
const OLD_COMMIT = "9e8500c00000000000000000000000000000000a";
const LIST = "/api/project_pull_requests/list";
const STATUS = "/api/qualitygates/project_status";
const SEARCH = "/api/issues/search";
const DUPLICATIONS = "/api/duplications/show";

type Answer = { status?: number; headers?: Record<string, string>; body: string };
type Route = (n: number, request: IncomingMessage) => Answer | "half";

type Site = { origin: string; close(): Promise<void>; requests(path: string): number };

const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
  const closing = closers.splice(0);
  for (const close of closing) await close();
});

async function startSite(routes: Record<string, Route>): Promise<Site> {
  const counts = new Map<string, number>();
  const server = createServer((request, response) => {
    void handle(request, response);
  });
  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    counts.set(path, (counts.get(path) ?? 0) + 1);
    const strict = ENDPOINT_PARAMS[path];
    if (strict !== undefined) {
      const problem = checkParams(request, strict);
      if (problem !== null) {
        response.writeHead(problem.status ?? 400, { "content-type": "application/json; charset=utf-8" });
        response.end(problem.body);
        return;
      }
    }
    const route = routes[path];
    if (route === undefined) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("no such path");
      return;
    }
    const answer = await route(counts.get(path) ?? 1, request);
    if (answer === "half") {
      // Headers go out, the body never finishes.
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.write('{"start');
      return;
    }
    response.writeHead(answer.status ?? 200, {
      "content-type": "application/json; charset=utf-8",
      ...answer.headers,
    });
    response.end(answer.body);
  }
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  closers.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  const address = server.address();
  const port = address !== null && typeof address === "object" ? address.port : 0;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
    requests: (path) => counts.get(path) ?? 0,
  };
}

// A gate client against the site, with waits of 1 ms instead of the night's.
function client(site: Site, extra: Partial<SonarOptions> = {}) {
  return createSonar({
    project: "noctule-test",
    organization: "noctule-org",
    api: `${site.origin}/api`,
    pollMs: 1,
    waitMs: 100,
    timeoutMs: 100,
    ...extra,
  });
}

// A pull request list with one pull request on one commit.
function listWith(sha: string, qualityGateStatus = "OK"): Answer {
  return {
    body: JSON.stringify({
      pullRequests: [{ key: "1", status: { qualityGateStatus }, commit: { sha } }],
    }),
  };
}

// The real server answers 400 when the parameters differ from what the
// endpoint wants: nothing missing, nothing extra. So does the fake one.
const PROJECT = "noctule-test";
const ORGANIZATION = "noctule-org";
const ENDPOINT_PARAMS: Record<string, Record<string, string | true>> = {
  [LIST]: { project: PROJECT },
  [STATUS]: { projectKey: PROJECT, pullRequest: "1" },
  "/api/qualitygates/get_by_project": { project: PROJECT, organization: ORGANIZATION },
  "/api/qualitygates/show": { id: "9", organization: ORGANIZATION },
  [SEARCH]: { componentKeys: PROJECT, pullRequest: "1", resolved: "false", ps: "500", p: true },
  [DUPLICATIONS]: { key: `${PROJECT}:a.tsx`, pullRequest: "1" },
};

function checkParams(request: IncomingMessage, expected: Record<string, string | true>): Answer | null {
  const query = [...new URLSearchParams((request.url ?? "").split("?")[1] ?? "").entries()];
  const wanted = Object.entries(expected);
  const bad: Answer = {
    status: 400,
    body: JSON.stringify({ errors: [{ msg: "wrong parameters for this endpoint" }] }),
  };
  if (query.length !== wanted.length) return bad;
  for (const [name, value] of wanted) {
    const found = query.find(([key]) => key === name);
    if (found === undefined || (value !== true && found[1] !== value)) return bad;
  }
  return null;
}

describe("gate sonar", () => {
  it("the real refusal is refused, with the failing conditions", async () => {
    const site = await startSite({
      [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({ body: JSON.stringify(refusedGate) }),
    });
    const gate = await client(site, { token: TOKEN }).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("refused");
    expect(gate.status).toBe("ERROR");
    expect(gate.commit).toBe(OUR_COMMIT);
    expect(gate.pullRequest).toBe("1");
    expect(gate.words).toEqual([]);
    expect(gate.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    expect(gate.conditions).toHaveLength(5);
    expect(gate.conditions.find((condition) => condition.metric === "new_duplicated_lines_density")).toEqual({
      metric: "new_duplicated_lines_density",
      status: "ERROR",
      comparator: "GT",
      actual: "17.1",
      limit: "3",
    });
    expect(gate.conditions.find((condition) => condition.metric === "new_reliability_rating")?.status).toBe(
      "OK",
    );
  });

  it("the real pass is passed", async () => {
    const site = await startSite({
      [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({ body: JSON.stringify(passedGate) }),
    });
    const gate = await client(site).gateFor({ pullRequest: "1", commit: OUR_COMMIT });
    expect(gate.state).toBe("passed");
    expect(gate.status).toBe("OK");
    expect(gate.reason).toBeUndefined();
    expect(gate.conditions).toHaveLength(5);
    expect(gate.conditions.find((condition) => condition.metric === "new_duplicated_lines_density")).toEqual({
      metric: "new_duplicated_lines_density",
      status: "OK",
      comparator: "GT",
      actual: "1.2",
      limit: "3",
    });
  });

  it("an older commit's pass is never a pass; when ours is analysed, it is", async () => {
    const site = await startSite({
      // Twice the pull request is on the old commit with the list saying OK,
      // then the new analysis lands.
      [LIST]: (n) => (n <= 2 ? listWith(OLD_COMMIT) : { body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({ body: JSON.stringify(passedGate) }),
    });
    const gate = await client(site, { clock: () => Date.now() }).gateFor({
      pullRequest: 1,
      commit: OUR_COMMIT,
    });
    expect(gate.state).toBe("passed");
    expect(site.requests(LIST)).toBe(4);
    expect(site.requests(STATUS)).toBe(1);
  });

  it("never ours: unclear after the wait, whatever the list says", async () => {
    const site = await startSite({
      [LIST]: () => listWith(OLD_COMMIT),
      [STATUS]: () => ({ body: JSON.stringify(passedGate) }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT }, { waitMs: 4, pollMs: 1 });
    expect(gate.state).toBe("unclear");
    expect(gate.status).toBeNull();
    expect(gate.reason).toContain(OLD_COMMIT);
    expect(gate.reason).toContain("never");
    expect(site.requests(STATUS)).toBe(0);
  });

  it("a pull request that never appears in the list is unclear", async () => {
    const site = await startSite({ [LIST]: () => ({ body: '{"pullRequests":[]}' }) });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("never appeared");
  });

  it("status NONE is unclear", async () => {
    const site = await startSite({
      [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({ body: '{"projectStatus":{"status":"NONE"}}' }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("NONE");
  });

  it("an unknown status text is unclear", async () => {
    const site = await startSite({
      [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({ body: '{"projectStatus":{"status":"MOSTLY_OK"}}' }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("MOSTLY_OK");
  });

  it("a half answer is unclear, never a pass", async () => {
    const site = await startSite({ [LIST]: () => "half" });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("timed out");
  });

  it("a 500 on the list is unclear after the wait, and it kept asking", async () => {
    const site = await startSite({ [LIST]: () => ({ status: 500, body: '{"error":"x"}' }) });
    const gate = await client(site).gateFor(
      { pullRequest: 1, commit: OUR_COMMIT },
      { waitMs: 30, pollMs: 1 },
    );
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("500");
    expect(site.requests(LIST)).toBeGreaterThan(2);
  });

  it("a 401 on the list is unclear at once: waiting does not help", async () => {
    const site = await startSite({ [LIST]: () => ({ status: 401, body: '{"error":"x"}' }) });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("401");
    expect(site.requests(LIST)).toBe(1);
  });

  it("a 403 on the gate status is unclear at once", async () => {
    const site = await startSite({
      [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({ status: 403, body: '{"error":"x"}' }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("403");
    expect(site.requests(STATUS)).toBe(1);
  });

  it("a 400 is unclear at once, with the server's own words", async () => {
    const site = await startSite({
      [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({
        status: 400,
        body: JSON.stringify({ errors: [{ msg: "missing parameter 'projectKey'" }] }),
      }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("400");
    expect(gate.reason).toContain("\"missing parameter 'projectKey'\"");
    expect(site.requests(STATUS)).toBe(1);
  });

  it("a 404 is unclear at once, too", async () => {
    const site = await startSite({
      [LIST]: () => ({
        status: 404,
        body: JSON.stringify({ errors: [{ msg: "pull request not found" }] }),
      }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("404");
    expect(gate.reason).toContain('"pull request not found"');
    expect(site.requests(LIST)).toBe(1);
  });

  it("the server's own words are quoted, at most 200 characters", async () => {
    const site = await startSite({
      [LIST]: () => ({
        status: 400,
        body: JSON.stringify({ errors: [{ msg: "x".repeat(300) }] }),
      }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("x".repeat(197));
    expect(gate.reason).not.toContain("x".repeat(198));
  });

  it("a 500 on the gate status is unclear after the wait, and it kept asking", async () => {
    const site = await startSite({
      [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({ status: 500, body: '{"error":"x"}' }),
    });
    const gate = await client(site).gateFor(
      { pullRequest: 1, commit: OUR_COMMIT },
      { waitMs: 30, pollMs: 1 },
    );
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("500");
    expect(site.requests(STATUS)).toBeGreaterThan(2);
  });

  it("the commit changing while the gate is read starts again", async () => {
    const site = await startSite({
      // The first re-check finds a newer analysis in between; the wait after
      // that finds ours again.
      [LIST]: (n) => (n === 2 ? listWith(OLD_COMMIT) : { body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({ body: JSON.stringify(passedGate) }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("passed");
    expect(site.requests(LIST)).toBe(4);
    expect(site.requests(STATUS)).toBe(2);
  });

  it("a lost answer while the commit is re-checked is unclear after the wait", async () => {
    const site = await startSite({
      [LIST]: (n) => (n === 1 ? { body: JSON.stringify(sonarPullRequests) } : { status: 500, body: "{}" }),
      [STATUS]: () => ({ body: JSON.stringify(passedGate) }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("500");
    expect(site.requests(LIST)).toBeGreaterThan(2);
  });

  it("a pull request without a commit id is unclear", async () => {
    const site = await startSite({ [LIST]: () => ({ body: '{"pullRequests":[{"key":"1"}]}' }) });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("commit");
  });

  it("a list without pullRequests is unclear", async () => {
    const site = await startSite({ [LIST]: () => ({ body: "{}" }) });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("pullRequests");
  });

  it("a malformed condition, and an OK without conditions, are unclear", async () => {
    const bodies = [
      '{"projectStatus":{"status":"OK","conditions":"no"}}',
      '{"projectStatus":{"status":"ERROR","conditions":[{}]}}',
      '{"projectStatus":{"status":"ERROR","conditions":[{"metricKey":"m"}]}}',
      '{"projectStatus":{"status":"OK"}}',
    ];
    for (const body of bodies) {
      const site = await startSite({
        [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
        [STATUS]: () => ({ body }),
      });
      const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
      expect(gate.state).toBe("unclear");
      expect(gate.reason).toContain("condition");
      await site.close();
    }
  });

  it("an unknown failing condition is kept, never silently dropped", async () => {
    const conditions = [
      ...refusedGate.projectStatus.conditions,
      {
        status: "ERROR",
        metricKey: "new_unknown_metric",
        comparator: "GT",
        actualValue: "7",
        errorThreshold: "5",
      },
    ];
    const site = await startSite({
      [LIST]: () => ({ body: JSON.stringify(sonarPullRequests) }),
      [STATUS]: () => ({
        body: JSON.stringify({ projectStatus: { status: "ERROR", conditions } }),
      }),
    });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(gate.state).toBe("refused");
    const unknown = gate.conditions.find((condition) => condition.metric === "new_unknown_metric");
    expect(unknown).toEqual({
      metric: "new_unknown_metric",
      status: "ERROR",
      comparator: "GT",
      actual: "7",
      limit: "5",
    });
  });

  it("the token is sent as a bearer header and never lands in an error", async () => {
    let seen: string | undefined;
    const site = await startSite({
      [LIST]: (_n, request) => {
        seen = request.headers.authorization;
        return {
          headers: { "content-type": "text/plain; charset=utf-8" },
          body: `the server echoes what was sent: ${seen}`,
        };
      },
    });
    const gate = await client(site, { token: TOKEN }).gateFor({ pullRequest: 1, commit: OUR_COMMIT });
    expect(seen).toBe(`Bearer ${TOKEN}`);
    expect(gate.state).toBe("unclear");
    expect(gate.reason).toContain("[removed]");
    expect(gate.reason).not.toContain(TOKEN);
  });

  it("a short commit id is refused at once", async () => {
    const site = await startSite({});
    await expect(client(site).gateFor({ pullRequest: 1, commit: "9e8500c" })).rejects.toThrow(/40-character/);
  });

  it("a pull request is required", async () => {
    const site = await startSite({});
    await expect(client(site).gateFor({ pullRequest: "", commit: OUR_COMMIT })).rejects.toThrow(
      /pull request is required/,
    );
  });

  it("a project and an organization are required", () => {
    expect(() => createSonar({ project: "", organization: "o" })).toThrow(/project/);
    expect(() => createSonar({ project: "p", organization: "" })).toThrow(/organization/);
  });

  it("the gate's conditions come from the server, organization included", async () => {
    const site = await startSite({
      "/api/qualitygates/get_by_project": () => ({ body: JSON.stringify(gateOfProject) }),
      "/api/qualitygates/show": () => ({ body: JSON.stringify(builtinGate) }),
    });
    const conditions = await client(site).conditions();
    expect(conditions).toEqual(
      builtinGate.conditions.map((condition) => ({
        metric: condition.metric,
        op: condition.op,
        error: condition.error,
      })),
    );
  });

  it("conditions throw when the server refuses", async () => {
    const site = await startSite({
      "/api/qualitygates/get_by_project": () => ({ status: 404, body: '{"errors":[]}' }),
    });
    await expect(client(site).conditions()).rejects.toThrow(/404/);
  });

  it("conditions throw when no gate is named for the project", async () => {
    const site = await startSite({
      "/api/qualitygates/get_by_project": () => ({ body: "{}" }),
    });
    await expect(client(site).conditions()).rejects.toThrow(/no quality gate/);
  });

  it("conditions throw when the shown gate has none", async () => {
    const site = await startSite({
      "/api/qualitygates/get_by_project": () => ({ body: JSON.stringify(gateOfProject) }),
      "/api/qualitygates/show": () => ({ body: '{"id":9,"name":"Sonar way"}' }),
    });
    await expect(client(site).conditions()).rejects.toThrow(/no conditions/);
  });

  it("conditions throw when show refuses", async () => {
    const site = await startSite({
      "/api/qualitygates/get_by_project": () => ({ body: JSON.stringify(gateOfProject) }),
      "/api/qualitygates/show": () => ({ status: 500, body: "{}" }),
    });
    await expect(client(site).conditions()).rejects.toThrow(/500/);
  });

  it("sameAsBuiltIn knows the built-in gate and a weakened one", () => {
    const conditions = builtinGate.conditions.map((condition) => ({
      metric: condition.metric,
      op: condition.op,
      error: condition.error,
    }));
    expect(sameAsBuiltIn(conditions)).toBe(true);
    // Coverage weakened from 80 to 50.
    const weakened = conditions.map((condition) =>
      condition.metric === "new_coverage" ? { ...condition, error: "50" } : condition,
    );
    expect(sameAsBuiltIn(weakened)).toBe(false);
    expect(sameAsBuiltIn(conditions.filter((c) => c.metric !== "new_coverage"))).toBe(false);
    expect(sameAsBuiltIn([...conditions, { metric: "new_extra_metric", op: "GT", error: "1" }])).toBe(false);
    expect(sameAsBuiltIn([])).toBe(false);
  });

  it("issues asks for the project's components and reads the real answer", async () => {
    const site = await startSite({
      [SEARCH]: () => ({ body: JSON.stringify(pullIssues) }),
    });
    const issues = await client(site).issues(1);
    expect(issues).toEqual([
      {
        key: "AaKga_IjR6xQaeylxqUw",
        rule: "typescript:S7773",
        component: "Abhishek222983101_noctule:src/referee/diff.ts",
        line: 43,
        message: "Prefer `Number.parseInt` over `parseInt`.",
        type: "CODE_SMELL",
      },
      {
        key: "AaKga_HxR6xQaeylxqUv",
        rule: "typescript:S7773",
        component: "Abhishek222983101_noctule:src/referee/dodges.ts",
        line: 73,
        message: "Prefer `Number.NaN` over `NaN`.",
        type: "CODE_SMELL",
      },
    ]);
    expect(site.requests(SEARCH)).toBe(1);
  });

  it("an issue about a whole file has no line, and that is null", async () => {
    const site = await startSite({
      [SEARCH]: () => ({
        body: JSON.stringify({
          paging: { total: 1 },
          issues: [{ key: "k", rule: "r", component: "c", message: "whole file" }],
        }),
      }),
    });
    expect(await client(site).issues(1)).toEqual([
      { key: "k", rule: "r", component: "c", line: null, message: "whole file", type: "" },
    ]);
  });

  it("issues returns the empty list the fixture carries", async () => {
    const site = await startSite({ "/api/issues/search": () => ({ body: JSON.stringify(sonarIssues) }) });
    expect(await client(site).issues(1)).toEqual([]);
    expect(site.requests("/api/issues/search")).toBe(1);
  });

  it("issues reads every page", async () => {
    const issue = (key: string) => ({
      key,
      rule: "typescript:S123",
      component: "src/a.tsx",
      line: 7,
      message: `bad ${key}`,
      type: "CODE_SMELL",
    });
    const site = await startSite({
      "/api/issues/search": (n) => ({
        body: JSON.stringify({
          paging: { pageIndex: n, pageSize: 2, total: 3 },
          issues: n === 1 ? [issue("a"), issue("b")] : [issue("c")],
        }),
      }),
    });
    const issues = await client(site).issues("1");
    expect(issues).toHaveLength(3);
    expect(issues[2]).toEqual({
      key: "c",
      rule: "typescript:S123",
      component: "src/a.tsx",
      line: 7,
      message: "bad c",
      type: "CODE_SMELL",
    });
    expect(site.requests("/api/issues/search")).toBe(2);
  });

  it("issues stop when the answer names no total", async () => {
    const site = await startSite({
      "/api/issues/search": () => ({
        body: JSON.stringify({ issues: [{ key: "a", component: "f", line: 1, message: "m" }] }),
      }),
    });
    expect(await client(site).issues(1)).toHaveLength(1);
    expect(site.requests("/api/issues/search")).toBe(1);
  });

  it("issues throw on a malformed answer", async () => {
    const bodies = [
      '{"noIssues":true}',
      '{"issues":[{"component":"f","line":1}]}',
      '{"issues":[{"component":"f","line":true,"message":"m"}]}',
    ];
    for (const body of bodies) {
      const site = await startSite({ "/api/issues/search": () => ({ body }) });
      await expect(client(site).issues(1)).rejects.toThrow(Error);
      await site.close();
    }
  });

  it("issues throw on a 500 and on a page that never arrives", async () => {
    const missing = await startSite({
      "/api/issues/search": () => ({ body: JSON.stringify({ paging: { total: 3 }, issues: [] }) }),
    });
    await expect(client(missing).issues(1)).rejects.toThrow(/promised/);
    const broken = await startSite({
      "/api/issues/search": () => ({ status: 500, body: "{}" }),
    });
    await expect(client(broken).issues(1)).rejects.toThrow(/500/);
  });

  it("issues stop after a hundred pages", async () => {
    const site = await startSite({
      "/api/issues/search": (n) => ({
        body: JSON.stringify({
          paging: { total: 100_000 },
          issues: [{ key: String(n), component: "f", line: 1, message: "m" }],
        }),
      }),
    });
    await expect(client(site).issues(1)).rejects.toThrow(/100 pages/);
  });

  it("duplicatedBlocks asks for the project's file and names each block's file", async () => {
    const site = await startSite({
      [DUPLICATIONS]: () => ({ body: JSON.stringify(sonarDuplications) }),
    });
    const groups = await client(site).duplicatedBlocks(1, "a.tsx");
    expect(groups).toHaveLength(6);
    expect(groups[0]?.blocks[0]).toEqual({
      from: 64,
      size: 25,
      file: "packages/desktop-client/src/components/budget/envelope/EnvelopeBudgetComponents.tsx",
    });
    expect(groups[0]?.blocks[1]?.file).toContain("tracking/TrackingBudgetComponents.tsx");
  });

  it("duplicatedBlocks fall back to the key and then the reference", async () => {
    const site = await startSite({
      "/api/duplications/show": () => ({
        body: JSON.stringify({
          duplications: [
            {
              blocks: [
                { from: 1, size: 5, _ref: "1" },
                { from: 9, size: 5, _ref: "2" },
              ],
            },
          ],
          files: { "1": { key: "a.tsx" } },
        }),
      }),
    });
    const groups = await client(site).duplicatedBlocks(1, "a.tsx");
    expect(groups[0]?.blocks[0]?.file).toBe("a.tsx");
    expect(groups[0]?.blocks[1]?.file).toBe("2");
  });

  it("duplicatedBlocks throw on a malformed answer", async () => {
    const bodies = [
      '{"files":{}}',
      '{"duplications":[{"blocks":{}}],"files":{}}',
      '{"duplications":[{"blocks":[{"from":1,"size":5}]}],"files":{}}',
      '{"duplications":[{"blocks":[{"size":5,"_ref":"1"}]}],"files":{}}',
    ];
    for (const body of bodies) {
      const site = await startSite({ "/api/duplications/show": () => ({ body }) });
      await expect(client(site).duplicatedBlocks(1, "a.tsx")).rejects.toThrow(Error);
      await site.close();
    }
  });

  it("duplicatedBlocks throw on a 500", async () => {
    const site = await startSite({
      "/api/duplications/show": () => ({ status: 500, body: "{}" }),
    });
    await expect(client(site).duplicatedBlocks(1, "a.tsx")).rejects.toThrow(/500/);
  });

  it("the night's defaults are the canon's", () => {
    expect(LIMITS.GATE_WAIT).toBe(10 * 60_000);
    expect(OLD_COMMIT).toMatch(/^[0-9a-f]{40}$/);
  });
});
