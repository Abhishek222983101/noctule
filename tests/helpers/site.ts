// A tiny http server for test pages. Each key of routes is a request path; the
// value is the page body, or a function that gets the count of requests to
// that path (1 is the first) and returns the body, or null to drop the
// connection. A dropped connection is what the bench must retry, not the app.
import { createServer } from "node:http";

export type Route = string | ((n: number) => string | null);

export type Site = {
  origin: string;
  port: number;
  close(): Promise<void>;
};

export async function startSite(routes: Record<string, Route>): Promise<Site> {
  const counts = new Map<string, number>();
  const server = createServer((request, response) => {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    const route = routes[path];
    if (route === undefined) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("no such page");
      return;
    }
    const n = (counts.get(path) ?? 0) + 1;
    counts.set(path, n);
    const body = typeof route === "function" ? route(n) : route;
    if (body === null) {
      request.socket.destroy();
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(body);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = address !== null && typeof address === "object" ? address.port : 0;
  return {
    origin: `http://127.0.0.1:${port}`,
    port,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
