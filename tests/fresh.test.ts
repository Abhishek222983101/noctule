// Freshness: a plain server compared by body, a vite-like server compared by
// the inline source map's sourcesContent[0], and the files that cannot be
// checked left out as unchecked.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { BenchFault } from "../src/bench/browser.ts";
import { fileIsFresh, servesFiles, urlPathOf, viteSource } from "../src/bench/fresh.ts";

let folders: string[] = [];
let servers: Server[] = [];

afterEach(() => {
  for (const server of servers) server.close();
  servers = [];
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  folders = [];
});

function newFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "noctule-fresh-test-"));
  folders.push(folder);
  return folder;
}

// One server per test, on a port the system picks; the handler answers every
// request, so the test decides what the server shows.
async function listen(handler: (path: string) => { status: number; body: string }): Promise<string> {
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const path = request.url ?? "/";
    const answer = handler(decodeURIComponent(path));
    response.statusCode = answer.status;
    response.setHeader("content-type", "text/plain");
    response.end(answer.body);
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return `http://127.0.0.1:${address.port}`;
}

function plainHandler(root: string, override: Record<string, string> = {}) {
  return (path: string): { status: number; body: string } => {
    const overridden = override[path];
    if (overridden !== undefined) return { status: 200, body: overridden };
    if (!path.startsWith("/")) return { status: 404, body: "" };
    try {
      return { status: 200, body: readFrom(root, path) };
    } catch {
      return { status: 404, body: "" };
    }
  };
}

function readFrom(root: string, path: string): string {
  return readFileSync(join(root, path), "utf8");
}

// A vite-like server: TS modules come back transformed with an inline source
// map whose sourcesContent[0] is whatever the test put in `shown`.
function viteHandler(shown: Record<string, string>) {
  return (path: string): { status: number; body: string } => {
    const name = path.slice(1);
    if (!(name in shown)) return { status: 404, body: "" };
    const map = { sourcesContent: [shown[name]], sources: [name] };
    const encoded = Buffer.from(JSON.stringify(map)).toString("base64");
    const body = `// transformed ${name}\n//# sourceMappingURL=data:application/json;base64,${encoded}\n`;
    return { status: 200, body };
  };
}

it("a plain server that serves the disk text is fresh", async () => {
  const root = newFolder();
  const file = join(root, "app.ts");
  writeFileSync(file, "export const a = 1;\n");
  const base = await listen(plainHandler(root));
  await expect(fileIsFresh(root, "plain", base, file)).resolves.toBe("fresh");
});

it("a plain server with old text is stale", async () => {
  const root = newFolder();
  const file = join(root, "app.ts");
  writeFileSync(file, "export const a = 2;\n");
  const base = await listen(plainHandler(root, { "/app.ts": "export const a = 1;\n" }));
  await expect(fileIsFresh(root, "plain", base, file)).resolves.toBe("stale");
});

it("a vite server is judged by sourcesContent[0], not by the body", async () => {
  const root = newFolder();
  const file = join(root, "app.ts");
  writeFileSync(file, "export const a = 1;\n");
  const base = await listen(viteHandler({ "app.ts": "export const a = 1;\n" }));
  await expect(fileIsFresh(root, "vite", base, file)).resolves.toBe("fresh");
});

it("a vite server whose source map holds the old text is stale even though the body differs", async () => {
  const root = newFolder();
  const file = join(root, "app.ts");
  writeFileSync(file, "export const a = 2;\n");
  const base = await listen(viteHandler({ "app.ts": "export const a = 1;\n" }));
  await expect(fileIsFresh(root, "vite", base, file)).resolves.toBe("stale");
});

it("a vite module without an inline source map cannot be checked", async () => {
  const root = newFolder();
  const file = join(root, "app.ts");
  writeFileSync(file, "export const a = 1;\n");
  const base = await listen(() => ({ status: 200, body: "// transformed, no map\n" }));
  await expect(fileIsFresh(root, "vite", base, file)).resolves.toBe("unchecked");
});

it("a deleted file and a refused one are left out, and never make it stale", async () => {
  const root = newFolder();
  const gone = join(root, "gone.ts");
  const base = await listen(plainHandler(root));
  await expect(fileIsFresh(root, "plain", base, gone)).resolves.toBe("unchecked");
  const outside = join(newFolder(), "outside.ts");
  writeFileSync(outside, "text\n");
  await expect(fileIsFresh(root, "plain", base, outside)).resolves.toBe("unchecked");
});

it("servesFiles separates stale from unchecked and is fresh only when nothing is stale", async () => {
  const root = newFolder();
  const fresh = join(root, "fresh.ts");
  const staleFile = join(root, "stale.ts");
  const gone = join(root, "gone.ts");
  writeFileSync(fresh, "a\n");
  writeFileSync(staleFile, "new\n");
  const base = await listen(plainHandler(root, { "/fresh.ts": "a\n", "/stale.ts": "old\n" }));
  const result = await servesFiles(root, "plain", base, [fresh, staleFile, gone]);
  expect(result.fresh).toBe(false);
  expect(result.stale).toEqual([staleFile]);
  expect(result.unchecked).toEqual([gone]);
  const allClear = await servesFiles(root, "plain", base, [fresh]);
  expect(allClear.fresh).toBe(true);
  expect(allClear.stale).toEqual([]);
});

it("a server that does not answer is a bench fault, not an unchecked file", async () => {
  const root = newFolder();
  const file = join(root, "app.ts");
  writeFileSync(file, "text\n");
  // Take the port for a moment: a connection to it is refused at once.
  const holder = createServer();
  await new Promise<void>((resolve) => holder.listen(0, "127.0.0.1", () => resolve()));
  const address = holder.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  const base = `http://127.0.0.1:${address.port}`;
  const verdict = fileIsFresh(root, "plain", base, file);
  holder.close();
  await expect(verdict).rejects.toBeInstanceOf(BenchFault);
});

it("viteSource reads the first source of the last inline map", () => {
  const encoded = Buffer.from(JSON.stringify({ sourcesContent: ["first", "second"] })).toString("base64");
  const served = `one\n//# sourceMappingURL=data:application/json;base64,${encoded}\n`;
  expect(viteSource(served)).toBe("first");
  expect(viteSource("no map here")).toBeNull();
  expect(viteSource("//# sourceMappingURL=data:application/json;base64,!!!")).toBeNull();
});

it("a nested file is served at its path under the root", async () => {
  const root = newFolder();
  mkdirSync(join(root, "src"));
  const file = join(root, join("src", "deep.ts"));
  writeFileSync(file, "deep\n");
  const base = await listen(plainHandler(root, { "/src/deep.ts": "deep\n" }));
  await expect(fileIsFresh(root, "plain", base, file)).resolves.toBe("fresh");
});

it("a file name with a space or an accent still reaches its own url", async () => {
  const root = newFolder();
  const file = join(root, "a b-é.ts");
  writeFileSync(file, "named\n");
  const base = await listen(plainHandler(root, { "/a%20b-é.ts": "named\n" }));
  await expect(fileIsFresh(root, "plain", base, file)).resolves.toBe("fresh");
});

it("a file under the root answers its url, one outside it cannot be checked", () => {
  const root = newFolder();
  const inner = join(root, "src", "app.ts");
  expect(urlPathOf(root, inner)).toBe("src/app.ts");
  expect(urlPathOf(root, join(root, "a b.ts"))).toBe("a%20b.ts");
  expect(urlPathOf(root, join(tmpdir(), "elsewhere.ts"))).toBe("");
});
