// The listen MCP server: two tools over stdio, hand-written JSON-RPC, no new
// dependency. "listen" hears a page the way a screen reader would (simulated);
// "check_job" replays one job card with the night's sweep. Every answer goes
// out as JSON, so whatever a page says comes back as data, quoted, never
// followed. Nothing but JSON-RPC ever touches stdout: the command line hands
// this stream over as it is.

import { LIMITS } from "../canon.ts";
import type { MouseStep } from "../jobs/card.ts";
import { checkJob, hear, type JobReport, type ListenReport } from "./hear.ts";

export const SERVER_NAME = "noctule-listen";
export const SERVER_VERSION = "0.1.0";

type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
    additionalProperties: false;
  };
};

export const TOOLS: ToolDefinition[] = [
  {
    name: "listen",
    description:
      "Hear a page as a screen reader would: every stop of the Tab key with the name and role it would get, marked simulated, and which things that react to a click were never reached.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "The address of the page to hear." },
        tabs: {
          type: "integer",
          description: `At most this many Tab presses. Default ${LIMITS.SWEEP_TABS}.`,
        },
        prepare: {
          type: "array",
          items: { type: "object" },
          description:
            "Mouse steps in the app's own address language, to get the page into a state first, as a job card's prepare does.",
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
  },
  {
    name: "check_job",
    description:
      "Replay one job card of this project with the sweep, and answer finished or the plain reason it is not.",
    inputSchema: {
      type: "object",
      properties: {
        job: { type: "object", description: "One job card, as JSON." },
        url: {
          type: "string",
          description: "The address of the app; the card's start is resolved against it.",
        },
      },
      required: ["job", "url"],
      additionalProperties: false,
    },
  },
];

// One line in, one line out. A request without an id is a notification: no
// answer. Anything unreadable gets an error with a null id, so the client can
// tell the line was lost, not the answer.
export async function answer(line: string): Promise<string | null> {
  let request: unknown;
  try {
    request = JSON.parse(line);
  } catch {
    return fault(null, -32700, "Parse error");
  }
  if (request === null || typeof request !== "object" || Array.isArray(request)) {
    return fault(null, -32600, "Invalid Request");
  }
  const req = request as Record<string, unknown>;
  const id = typeof req.id === "string" || typeof req.id === "number" ? req.id : null;
  if (req.id === undefined) return null;
  switch (req.method) {
    case "initialize":
      return reply(id, {
        protocolVersion: readProtocol(req.params) ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      });
    case "tools/list":
      return reply(id, { tools: TOOLS });
    case "tools/call":
      return reply(id, await callTool(req.params));
    default:
      return fault(id, -32601, "Method not found");
  }
}

function readProtocol(params: unknown): string | null {
  if (params === null || typeof params !== "object" || Array.isArray(params)) return null;
  const version = (params as Record<string, unknown>).protocolVersion;
  return typeof version === "string" ? version : null;
}

function reply(id: string | number | null, result: unknown): string {
  return JSON.stringify({ jsonrpc: "2.0", id, result });
}

function fault(id: string | number | null, code: number, message: string): string {
  return JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } });
}

type ToolAnswer = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function dataReply(data: ListenReport | JobReport): ToolAnswer {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function errorReply(message: string): ToolAnswer {
  return { content: [{ type: "text", text: message }], isError: true };
}

// The arguments arrive as JSON: anything else than the shape a tool declares
// is an error the caller can read, never a partial answer.
async function callTool(params: unknown): Promise<ToolAnswer> {
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    return errorReply("tools/call needs a name and arguments");
  }
  const req = params as Record<string, unknown>;
  const args = req.arguments;
  try {
    if (req.name === "listen") {
      const options = listenArguments(args);
      if (options === null) return errorReply("listen needs a url, and tabs as a whole number of 1 or more");
      return dataReply(await hear(options));
    }
    if (req.name === "check_job") {
      const options = checkJobArguments(args);
      if (options === null) return errorReply("check_job needs a job card and a url");
      return dataReply(await checkJob(options));
    }
    return errorReply(`unknown tool ${String(req.name)}`);
  } catch (error) {
    return errorReply(error instanceof Error ? error.message : String(error));
  }
}

function listenArguments(args: unknown): { url: string; tabs?: number; prepare?: MouseStep[] } | null {
  if (args === null || typeof args !== "object" || Array.isArray(args)) return null;
  const req = args as Record<string, unknown>;
  if (typeof req.url !== "string" || req.url === "") return null;
  if (
    req.tabs !== undefined &&
    (typeof req.tabs !== "number" || !Number.isInteger(req.tabs) || req.tabs < 1)
  ) {
    return null;
  }
  if (req.prepare === undefined) {
    return req.tabs === undefined ? { url: req.url } : { url: req.url, tabs: req.tabs };
  }
  if (!Array.isArray(req.prepare)) return null;
  const prepare: MouseStep[] = [];
  for (const step of req.prepare) {
    if (step === null || typeof step !== "object" || Array.isArray(step)) return null;
    prepare.push(step as MouseStep);
  }
  return req.tabs === undefined ? { url: req.url, prepare } : { url: req.url, tabs: req.tabs, prepare };
}

function checkJobArguments(args: unknown): { job: unknown; url: string } | null {
  if (args === null || typeof args !== "object" || Array.isArray(args)) return null;
  const req = args as Record<string, unknown>;
  if (typeof req.url !== "string" || req.url === "") return null;
  if (req.job === null || typeof req.job !== "object" || Array.isArray(req.job)) return null;
  return { job: req.job, url: req.url };
}

// The whole session: stdin until it ends, one JSON-RPC answer per request
// line. Only the answers go out; anything else is a fault to the caller, and
// stdout stays the protocol.
export async function runMcp(
  input: AsyncIterable<unknown> = process.stdin,
  send: (line: string) => void = (line) => void process.stdout.write(line),
): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of input) {
    buffer += decoder.decode(chunk as Buffer, { stream: true });
    let at = buffer.indexOf("\n");
    while (at !== -1) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      const out = await answer(line);
      if (out !== null) send(`${out}\n`);
      at = buffer.indexOf("\n");
    }
  }
}
