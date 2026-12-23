import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HOST = "127.0.0.1";

const FILES: Record<string, { name: string; type: string }> = {
  "/": { name: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { name: "index.html", type: "text/html; charset=utf-8" },
  "/till.css": { name: "till.css", type: "text/css; charset=utf-8" },
  "/till.js": { name: "till.js", type: "text/javascript; charset=utf-8" },
};

function notFound(res: ServerResponse): void {
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
  res.end("Not found");
}

async function serve(req: IncomingMessage, res: ServerResponse, folder: string): Promise<void> {
  const entry = FILES[req.url?.split("?")[0] ?? ""];
  if (!entry) {
    notFound(res);
    return;
  }
  try {
    const body = await readFile(join(folder, entry.name));
    res.writeHead(200, { "content-type": entry.type, "cache-control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end("Server error");
  }
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, HOST, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}

export async function startDemo(port = 0): Promise<{ url: string; close: () => Promise<void> }> {
  const folder = dirname(fileURLToPath(import.meta.url));
  const server = createServer((req, res) => {
    void serve(req, res, folder);
  });
  await listen(server, port);
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("demo server did not report a port");
  }
  return {
    url: `http://${HOST}:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error === undefined ? resolve() : reject(error)));
      }),
  };
}

const entry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);

if (entry) {
  const rawPort = process.argv[2];
  const port = rawPort === undefined ? 4173 : Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    process.exitCode = 2;
    process.stderr.write("Usage: node demo-app/server.ts [port]\n");
  } else {
    const demo = await startDemo(port);
    process.stdout.write(`Corner Till demo at ${demo.url}\n`);
  }
}
