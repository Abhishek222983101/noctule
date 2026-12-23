// Tests for src/gate/http.ts. Every test gets its own real http server on
// 127.0.0.1 and closes it afterwards. A route answers JSON, a chosen status,
// or drops the connection, and sees how often it was called.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { requestJson } from "../src/gate/http.ts";

const TOKEN = "n0ctule-test-token";

type Answer = { status?: number; headers?: Record<string, string>; body: string };
type Route = (
  n: number,
  request: IncomingMessage,
) => Answer | "drop" | "half" | Promise<Answer | "drop" | "half">;

type GateSite = { origin: string; close(): Promise<void>; requests(path: string): number };

const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
  const closing = closers.splice(0);
  for (const close of closing) await close();
});

async function startGateSite(routes: Record<string, Route>): Promise<GateSite> {
  const counts = new Map<string, number>();
  const server = createServer((request, response) => {
    void handle(request, response);
  });
  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    counts.set(path, (counts.get(path) ?? 0) + 1);
    const route = routes[path];
    if (route === undefined) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("no such path");
      return;
    }
    const answer = await route(counts.get(path) ?? 1, request);
    if (answer === "drop") {
      request.socket.destroy();
      return;
    }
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

describe("gate http", () => {
  it("answers the parsed JSON and the status", async () => {
    const site = await startGateSite({ "/ok": () => ({ body: JSON.stringify({ hello: "world" }) }) });
    const answer = await requestJson(`${site.origin}/ok`);
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({ hello: "world" });
  });

  it("sends the method, the headers and the body", async () => {
    let seen: unknown;
    const site = await startGateSite({
      "/echo": async (_n, request) => {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        seen = {
          method: request.method,
          authorization: request.headers.authorization,
          body: Buffer.concat(chunks).toString("utf8"),
        };
        return { body: '{"done":true}' };
      },
    });
    const answer = await requestJson(`${site.origin}/echo`, {
      method: "POST",
      headers: { authorization: `token ${TOKEN}` },
      body: JSON.stringify({ title: "t" }),
    });
    expect(answer.body).toEqual({ done: true });
    expect(seen).toEqual({ method: "POST", authorization: `token ${TOKEN}`, body: '{"title":"t"}' });
  });

  it("an answer that is not JSON is an Error", async () => {
    const site = await startGateSite({
      "/html": () => ({ headers: { "content-type": "text/html" }, body: "<html>no</html>" }),
    });
    await expect(requestJson(`${site.origin}/html`, { tries: 1 })).rejects.toThrow(/not JSON/);
  });

  it("a read is tried again on 502 and 429, honouring Retry-After", async () => {
    const site = await startGateSite({
      "/flaky": (n) => {
        if (n === 1) return { status: 502, headers: { "content-type": "text/plain" }, body: "bad gateway" };
        if (n === 2) return { status: 429, headers: { "retry-after": "1" }, body: "{}" };
        return { body: '{"third":true}' };
      },
    });
    const started = Date.now();
    const answer = await requestJson(`${site.origin}/flaky`);
    expect(answer.body).toEqual({ third: true });
    expect(site.requests("/flaky")).toBe(3);
    expect(Date.now() - started).toBeGreaterThanOrEqual(900);
  });

  it("a 429 without Retry-After waits the short default", async () => {
    const site = await startGateSite({
      "/slow": (n) => (n === 1 ? { status: 429, body: "{}" } : { body: '{"second":true}' }),
    });
    const started = Date.now();
    const answer = await requestJson(`${site.origin}/slow`);
    expect(answer.body).toEqual({ second: true });
    expect(site.requests("/slow")).toBe(2);
    expect(Date.now() - started).toBeLessThan(900);
  });

  it("an answer the caller may not repeat stops after one try", async () => {
    const site = await startGateSite({ "/merge": () => ({ status: 503, body: "{}" }) });
    await expect(requestJson(`${site.origin}/merge`, { method: "POST", body: "{}" })).rejects.toThrow(/503/);
    expect(site.requests("/merge")).toBe(1);
  });

  it("a write with safeToRepeat is tried again on 503", async () => {
    const site = await startGateSite({
      "/merge": (n) => (n === 1 ? { status: 503, body: "{}" } : { body: '{"merged":true}' }),
    });
    const answer = await requestJson(`${site.origin}/merge`, {
      method: "PUT",
      body: "{}",
      safeToRepeat: true,
    });
    expect(answer.body).toEqual({ merged: true });
    expect(site.requests("/merge")).toBe(2);
  });

  it("a read that never answers ends in a time-out error", async () => {
    const site = await startGateSite({
      "/hang": async () => {
        await new Promise(() => {});
        return { body: "{}" };
      },
    });
    await expect(requestJson(`${site.origin}/hang`, { timeoutMs: 150, tries: 1 })).rejects.toThrow(
      /timed out/,
    );
  });

  it("a dropped connection is a network error and a read is tried again", async () => {
    const site = await startGateSite({
      "/drop": (n) => (n === 1 ? "drop" : { body: '{"ok":true}' }),
    });
    const answer = await requestJson(`${site.origin}/drop`);
    expect(answer.body).toEqual({ ok: true });
    expect(site.requests("/drop")).toBe(2);
  });

  it("no error message ever carries the token", async () => {
    const filler = "x".repeat(250);
    const site = await startGateSite({
      "/leak": (n) =>
        n === 1
          ? "drop"
          : {
              status: 401,
              headers: { "content-type": "text/html" },
              body: `<p>bad token ${TOKEN} ${filler}</p>`,
            },
    });
    const error = await requestJson(`${site.origin}/leak`, {
      headers: { authorization: `token ${TOKEN}` },
      tries: 2,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain(TOKEN);
    expect(String(error)).toContain("[removed]");
  });

  it("a redirect to another host is refused", async () => {
    const site = await startGateSite({
      "/away": () => ({ status: 302, headers: { location: "http://127.0.0.1:1/elsewhere" }, body: "" }),
    });
    const error = await requestJson(`${site.origin}/away`, {
      headers: { authorization: `token ${TOKEN}` },
    }).catch((caught: unknown) => caught);
    expect(String(error)).toMatch(/another host/);
    expect(String(error)).not.toContain(TOKEN);
    expect(site.requests("/away")).toBe(1);
  });

  it("a redirect inside the same host is followed", async () => {
    const site = await startGateSite({
      "/hop": () => ({ status: 302, headers: { location: "/landing" }, body: "" }),
      "/landing": () => ({ body: '{"landed":true}' }),
    });
    const answer = await requestJson(`${site.origin}/hop`, {
      headers: { authorization: `token ${TOKEN}` },
    });
    expect(answer.body).toEqual({ landed: true });
    expect(site.requests("/landing")).toBe(1);
  });

  it("the time limit covers the body too", async () => {
    const site = await startGateSite({ "/half": () => "half" });
    await expect(requestJson(`${site.origin}/half`, { timeoutMs: 200, tries: 1 })).rejects.toThrow(
      /timed out/,
    );
  });

  it("a bare token in an answer is removed from the error", async () => {
    const site = await startGateSite({
      "/bare": () => ({
        status: 401,
        headers: { "content-type": "text/plain" },
        body: `bad credentials: ${TOKEN}`,
      }),
    });
    const error = await requestJson(`${site.origin}/bare`, {
      headers: { authorization: `Bearer ${TOKEN}` },
      tries: 1,
    }).catch((caught: unknown) => caught);
    expect(String(error)).not.toContain(TOKEN);
    expect(String(error)).toContain("[removed]");
  });

  it("the decoded side of a Basic header is removed from the error", async () => {
    const site = await startGateSite({
      "/decoded": () => ({
        status: 401,
        headers: { "content-type": "text/plain" },
        body: `bad credentials: ${TOKEN}`,
      }),
    });
    const basic = Buffer.from(`x-access-token:${TOKEN}`).toString("base64");
    const error = await requestJson(`${site.origin}/decoded`, {
      headers: { authorization: `Basic ${basic}` },
      tries: 1,
    }).catch((caught: unknown) => caught);
    expect(String(error)).not.toContain(TOKEN);
    expect(String(error)).toContain("[removed]");
  });

  it("a redirect of a write is refused, also inside the same host", async () => {
    const site = await startGateSite({
      "/moved": () => ({ status: 302, headers: { location: "/landing" }, body: "" }),
      "/landing": () => ({ body: '{"landed":true}' }),
    });
    const error = await requestJson(`${site.origin}/moved`, {
      method: "POST",
      body: "{}",
      safeToRepeat: true,
    }).catch((caught: unknown) => caught);
    expect(String(error)).toMatch(/redirect of a POST/);
    expect(site.requests("/landing")).toBe(0);
  });
});
