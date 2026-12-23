// Part 5.5a: the gate never passes on a fault. The real SonarQube client
// (src/gate/sonar.ts) asks a local server that answers 401, 404, 500, a body
// that is not JSON, or a quality gate that passed an older commit: the gate
// comes back "unclear" or "refused" every time, and the referee's receipt
// for it is never a pass either. One control proves the harness still sees a
// real pass when the server gives one.
import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createSonar, type Sonar } from "../../src/gate/sonar.ts";
import { checkFromGate } from "../../src/night/real/gate.ts";

const OURS = "b222222222222222222222222222222222222222";
const OLDER = "b111111111111111111111111111111111111111";
const LIST = "/api/project_pull_requests/list";
const STATUS = "/api/qualitygates/project_status";
const TOKEN = "n0ctule-test-token";

type Answer = { status?: number; body: string };
type Site = { origin: string; close(): Promise<void> };

const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

async function startSite(routes: Record<string, Answer | "garbage">): Promise<Site> {
  const server = createServer((request, response) => {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    const route = routes[path];
    if (route === undefined) {
      response.writeHead(404, { "content-type": "application/json" });
      response.end("{}");
      return;
    }
    if (route === "garbage") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end("not json at all");
      return;
    }
    response.writeHead(route.status ?? 200, { "content-type": "application/json" });
    response.end(route.body);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const close = (): Promise<void> => new Promise((resolve) => server.close(() => resolve()));
  closers.push(close);
  const port = (server.address() as { port: number }).port;
  return { origin: `http://127.0.0.1:${port}`, close };
}

// The gate waits are test seams: it asks every millisecond and gives up
// after a fifth of a second, so a fault costs a fraction of a second.
function client(site: Site): Sonar {
  return createSonar({
    project: "noctule-test",
    organization: "noctule-org",
    token: TOKEN,
    api: `${site.origin}/api`,
    pollMs: 1,
    waitMs: 200,
    timeoutMs: 50,
  });
}

const listBody = (sha: string): string => JSON.stringify({ pullRequests: [{ key: "1", commit: { sha } }] });
const okStatus = JSON.stringify({
  projectStatus: { status: "OK", conditions: [{ metricKey: "new_coverage", status: "OK" }] },
});

const CASES: { name: string; routes: Record<string, Answer | "garbage">; problem?: string }[] = [
  {
    name: "a 401",
    routes: { [LIST]: { status: 401, body: '{"errors":[{"msg":"bad token"}]}' } },
    problem: "401",
  },
  {
    name: "a 404",
    routes: { [LIST]: { status: 404, body: '{"errors":[{"msg":"no such project"}]}' } },
    problem: "404",
  },
  {
    name: "a 500",
    routes: { [LIST]: { status: 500, body: '{"errors":[{"msg":"broken"}]}' } },
    problem: "500",
  },
  { name: "a body that is not JSON", routes: { [LIST]: "garbage" } },
  {
    name: "a pass for an older commit",
    routes: { [LIST]: { body: listBody(OLDER) }, [STATUS]: { body: okStatus } },
    problem: "never ours",
  },
];

describe("part 5.5a: the gate with a fault", () => {
  it.each(CASES)("$name: the gate never passes", async ({ routes, problem }) => {
    const site = await startSite(routes);
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OURS });
    expect(gate.state).not.toBe("passed");
    expect(gate.reason ?? "").toBeTruthy();
    if (problem !== undefined) expect(gate.reason).toContain(problem);
    // The receipt the referee would keep from it is never a pass either.
    expect(checkFromGate(gate, OURS, "gates/answer.json").state).not.toBe("passed");
  });

  it("control: the gate passes a real OK for our commit", async () => {
    const site = await startSite({ [LIST]: { body: listBody(OURS) }, [STATUS]: { body: okStatus } });
    const gate = await client(site).gateFor({ pullRequest: 1, commit: OURS });
    expect(gate.state).toBe("passed");
    expect(checkFromGate(gate, OURS, "gates/answer.json").state).toBe("passed");
  });
});
