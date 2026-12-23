// Tests for the Ear's model provider (src/brain/provider.ts) against a small
// local server that counts its calls: a refused answer is retried, a wrong
// key is thrown at once, and the retry budget ends the call with its error.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { ModelRequest } from "@future-agi/omega-core";
import { afterEach, describe, expect, it } from "vitest";
import { type EarRetryOptions, earProvider } from "../src/brain/provider.ts";

const KEY_ENV = "NOCTULE_PROVIDER_TEST_KEY";
const KEY = "sk-provider-test";

const COMPLETION = JSON.stringify({
  id: "x",
  object: "chat.completion",
  created: 1,
  model: "ear-model",
  choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
});

const SETTINGS = {
  id: "ear:test",
  model: "ear-model",
  keyEnv: KEY_ENV,
};

const request = {
  agent: { name: "Ear", instructions: "listen" },
  messages: [{ role: "user", content: "hi" }],
  tools: [],
  modalities: ["text"],
} as unknown as ModelRequest;

let servers: Server[] = [];

afterEach(() => {
  for (const server of servers) server.closeAllConnections();
  for (const server of servers) server.close();
  servers = [];
  delete process.env[KEY_ENV];
});

// One server per test on a port the system picks; every chat completions
// call is counted and answered by the test's own plan.
async function listen(
  answer: (call: number) => { status: number; body: string },
): Promise<{ base: string; calls: () => number }> {
  let count = 0;
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if ((req.url ?? "").endsWith("/chat/completions")) {
      count += 1;
      const planned = answer(count);
      res.statusCode = planned.status;
      res.setHeader("content-type", "application/json");
      res.end(planned.body);
      return;
    }
    res.statusCode = 404;
    res.end("{}");
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return {
    base: `http://127.0.0.1:${address.port}/v1`,
    calls: () => count,
  };
}

function withKey(): void {
  process.env[KEY_ENV] = KEY;
}

// Fast retry settings: the waits are what a test can afford.
const FAST: EarRetryOptions = { baseDelayMs: 1, maxDelayMs: 2, jitter: "none" };

describe("the Ear's model provider", () => {
  it("sends a refused answer again and finishes when the service comes back", async () => {
    withKey();
    let call = 0;
    const server = await listen(() => {
      call += 1;
      return call <= 2
        ? { status: 429, body: JSON.stringify({ error: { message: "slow down" } }) }
        : { status: 200, body: COMPLETION };
    });
    const provider = earProvider({ ...SETTINGS, baseUrl: server.base }, "s1", FAST);
    const answer = await provider.generate(request);
    expect(server.calls()).toBe(3);
    expect(answer.content).toContain("ok");
  });

  it("throws a wrong key at once, one call only", async () => {
    withKey();
    const server = await listen(() => ({
      status: 401,
      body: JSON.stringify({ error: { message: "denied" } }),
    }));
    const provider = earProvider({ ...SETTINGS, baseUrl: server.base }, "s2", FAST);
    await expect(provider.generate(request)).rejects.toThrow(/denied/);
    expect(server.calls()).toBe(1);
  });

  it("throws when the retry budget is spent, not waiting past it", async () => {
    withKey();
    const server = await listen(() => ({
      status: 429,
      body: JSON.stringify({ error: { message: "still busy" } }),
    }));
    const provider = earProvider(
      { ...SETTINGS, baseUrl: server.base },
      "s3",
      // A budget of 50 ms with waits of 20 ms and then 40 ms: the second
      // wait is past the remainder, so the call ends with its error.
      { jitter: "none", maxRetries: 50, totalRetryBudgetMs: 50, baseDelayMs: 20, maxDelayMs: 40 },
    );
    await expect(provider.generate(request)).rejects.toThrow(/still busy/);
    expect(server.calls()).toBe(2);
  });
});
