// Tests for src/leads/sonar.ts. A real-shaped paging answer from a local
// http server, exactly as api/issues/search sends it, and the failures that
// must never look like a clean project.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { requestJson } from "../src/gate/http.ts";
import { openIssues } from "../src/leads/sonar.ts";

type Answer = { status?: number; body: string };

const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
  const closing = closers.splice(0);
  for (const close of closing) await close();
});

async function startIssueSite(
  routes: Record<string, (p: string, seen: Seen) => Answer>,
): Promise<{ origin: string; close(): Promise<void>; seen: Seen }> {
  const seen: Seen = { authorization: undefined, pages: [] };
  const server = createServer((request, response) => {
    void handle(request, response);
  });
  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = request.url ?? "/";
    const path = url.split("?")[0] ?? "/";
    const p = new URLSearchParams(url.split("?")[1] ?? "").get("p") ?? "1";
    const route = routes[path];
    const answer = route === undefined ? { status: 404, body: "no such path" } : route(p, seen);
    seen.pages.push(p);
    response.writeHead(answer.status ?? 200, { "content-type": "application/json; charset=utf-8" });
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
  return { origin: `http://127.0.0.1:${port}`, close: () => Promise.resolve(), seen };
}

type Seen = { authorization: string | undefined; pages: string[] };

function row(parts: {
  key: string;
  rule: string;
  severity: string;
  type?: string;
  quality?: string;
  component: string;
  line?: number;
}): unknown {
  return {
    key: parts.key,
    rule: parts.rule,
    severity: parts.severity,
    component: parts.component,
    message: `the message of ${parts.key}`,
    line: parts.line ?? null,
    status: "OPEN",
    ...(parts.type === undefined ? {} : { type: parts.type }),
    ...(parts.quality === undefined ? {} : { quality: parts.quality }),
  };
}

function search(options: { origin: string; p?: string | undefined }): string {
  const url = new URL("/api/issues/search", options.origin);
  if (options.p !== undefined) url.searchParams.set("p", options.p);
  return url.toString();
}

// The seam points the lead at the local server instead of sonarcloud.io.
function localHttp(origin: string) {
  return (url: string, init?: Parameters<typeof requestJson>[1]) =>
    requestJson(search({ origin, p: new URL(url).searchParams.get("p") ?? undefined }), init);
}

describe("sonar lead", () => {
  it("pages through a real-shaped answer, keeps folder files only, bugs first", async () => {
    const site = await startIssueSite({
      "/api/issues/search": (p) => {
        if (p === "1") {
          return {
            body: JSON.stringify({
              total: 3,
              ps: 1,
              issues: [
                row({
                  key: "smell-1",
                  rule: "typescript:S1234",
                  severity: "MINOR",
                  type: "CODE_SMELL",
                  component: "org_till:src/jobs/a.ts",
                  line: 12,
                }),
                row({
                  key: "outside-1",
                  rule: "typescript:S0000",
                  severity: "BLOCKER",
                  type: "CODE_SMELL",
                  component: "org_till:src/other/b.ts",
                }),
              ],
            }),
          };
        }
        return {
          body: JSON.stringify({
            total: 3,
            ps: 1,
            issues: [
              row({
                key: "bug-1",
                rule: "typescript:S5678",
                severity: "MAJOR",
                quality: "BUG",
                component: "org_till:src/jobs/b.ts",
                line: 3,
              }),
            ],
          }),
        };
      },
    });
    const issues = await openIssues({
      project: "org_till",
      organization: "noctule-org",
      folders: ["src/jobs"],
      http: localHttp(site.origin),
    });
    expect(site.seen.authorization).toBeUndefined();
    expect(issues).toEqual([
      {
        key: "bug-1",
        rule: "typescript:S5678",
        message: "the message of bug-1",
        severity: "MAJOR",
        type: "BUG",
        file: "src/jobs/b.ts",
        line: 3,
        url: `https://sonarcloud.io/project/issues?id=org_till&issues=bug-1&open=bug-1`,
      },
      {
        key: "smell-1",
        rule: "typescript:S1234",
        message: "the message of smell-1",
        severity: "MINOR",
        type: "CODE_SMELL",
        file: "src/jobs/a.ts",
        line: 12,
        url: `https://sonarcloud.io/project/issues?id=org_till&issues=smell-1&open=smell-1`,
      },
    ]);
  });

  it("orders by severity and by file inside one kind", async () => {
    const site = await startIssueSite({
      "/api/issues/search": () => ({
        body: JSON.stringify({
          total: 3,
          issues: [
            row({ key: "c", rule: "r3", severity: "CRITICAL", type: "CODE_SMELL", component: "p:src/z.ts" }),
            row({ key: "b", rule: "r2", severity: "CRITICAL", type: "CODE_SMELL", component: "p:src/a.ts" }),
            row({ key: "a", rule: "r1", severity: "BLOCKER", type: "CODE_SMELL", component: "p:src/m.ts" }),
          ],
        }),
      }),
    });
    const issues = await openIssues({
      project: "p",
      organization: "o",
      folders: ["src"],
      http: localHttp(site.origin),
    });
    expect(issues.map((issue) => issue.key)).toEqual(["a", "b", "c"]);
  });

  it("more issues than SonarQube's cap is an error", async () => {
    const site = await startIssueSite({
      "/api/issues/search": () => ({
        body: JSON.stringify({
          total: 10_001,
          issues: [row({ key: "k", rule: "r", severity: "INFO", type: "CODE_SMELL", component: "p:a.ts" })],
        }),
      }),
    });
    await expect(
      openIssues({ project: "p", organization: "o", folders: ["src"], http: localHttp(site.origin) }),
    ).rejects.toThrow(/more than SonarQube's cap/);
  });

  it("a server error status is an error, never an empty list", async () => {
    const site = await startIssueSite({
      "/api/issues/search": () => ({ status: 500, body: '{"errors":[{"msg":"broken"}]}' }),
    });
    await expect(
      openIssues({ project: "p", organization: "o", folders: ["src"], http: localHttp(site.origin) }),
    ).rejects.toThrow(/answered 500/);
  });

  it("an unreadable answer or issue is an error", async () => {
    const noTotal = await startIssueSite({
      "/api/issues/search": () => ({ body: '{"issues":[]}' }),
    });
    await expect(
      openIssues({ project: "p", organization: "o", folders: ["src"], http: localHttp(noTotal.origin) }),
    ).rejects.toThrow(/no total/);
    const badIssue = await startIssueSite({
      "/api/issues/search": () => ({ body: '{"total":1,"issues":[{"rule":"r"}]}' }),
    });
    await expect(
      openIssues({ project: "p", organization: "o", folders: ["src"], http: localHttp(badIssue.origin) }),
    ).rejects.toThrow(/has no key/);
    const noType = await startIssueSite({
      "/api/issues/search": () => ({
        body: '{"total":1,"issues":[{"key":"k","rule":"r","severity":"INFO","component":"p:a.ts","message":"m"}]}',
      }),
    });
    await expect(
      openIssues({ project: "p", organization: "o", folders: ["src"], http: localHttp(noType.origin) }),
    ).rejects.toThrow(/no type, no quality/);
  });
});
