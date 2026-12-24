import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Bench, openBench } from "../src/bench/bench.ts";
import { BenchFault } from "../src/bench/browser.ts";
import { commitAll, git, switchTo } from "../src/bench/git.ts";
import { parseAddress } from "../src/jobs/address.ts";
import { type LooksSameInput, looksSame } from "../src/referee/looksSame.ts";
import { runCheck } from "../src/referee/result.ts";

// Every page carries the same Ready marker, which the bench's server waits for.
const MARKER = `<span style="position:fixed;left:300px;top:400px">Ready</span>`;
const page = (body: string): string =>
  `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">${body}${MARKER}</body>`;

const SHIFT_BEFORE = page(`<div style="width:100px;height:100vh;background:#000"></div>`);
const SHIFT_AFTER = SHIFT_BEFORE.replace(
  'background:#000"></div>',
  'background:#000;margin-left:1px"></div>',
);

const WITH_BUTTON = page(`<style>button:focus { outline: 3px solid #f00; outline-offset: 2px; }</style>
<div style="width:100px;height:100vh;background:#000"></div>
<button data-testid="go" style="position:fixed;left:200px;top:40px;width:80px;height:30px">Go</button>`);

// The bar drifts with the wall clock while the page loads, then stops, so two
// loads of the same commit end on different widths.
const ANIMATED = page(`<div id="m" style="height:40px;background:#000;width:10px"></div>
<script>const m=document.getElementById("m");let k=0;const t=setInterval(()=>{m.style.width=Math.floor(Date.now()/20)%400+"px";k+=1;if(k>25)clearInterval(t)},80)</script>`);

const PLAIN = page("");
const WITH_SQUARE = page(
  `<div style="position:fixed;left:700px;top:300px;width:16px;height:16px;background:#000"></div>`,
);

// Focusing the control shows a banner far outside the ring, so the focus step
// must fail: the ring is allowed, a moving banner is not.
const FOCUS_MOVES =
  page(`<button data-testid="go" style="position:fixed;left:200px;top:40px;width:80px;height:30px">Go</button>
<div id="banner" hidden style="position:fixed;left:1000px;top:600px;width:120px;height:40px;background:#000"></div>
<script>document.querySelector("[data-testid=go]").addEventListener("focus", () => { document.getElementById("banner").hidden = false; })</script>`);

// The control is not there until prepare clicks Show, so only a check that
// runs the prepare steps can focus it.
const REVEAL = page(`<style>button:focus { outline: 3px solid #f00; outline-offset: 2px; }</style>
<button data-testid="show" style="position:fixed;left:500px;top:40px;width:80px;height:30px">Show</button>
<button data-testid="go" hidden style="position:fixed;left:500px;top:100px;width:80px;height:30px">Go</button>
<script>document.querySelector("[data-testid=show]").addEventListener("click", () => { document.querySelector("[data-testid=go]").hidden = false; })</script>`);

// A static server that reads from disk. With SERVE_STALE it keeps sending the
// copy of page.html it made at its first request, from a file outside the
// repository, so it stays stale even after the bench restarts it.
const SERVER = `const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = __dirname;
const stale = process.env.SERVE_STALE === "1";
const copy = process.env.STALE_COPY ?? "";
http.createServer((req, res) => {
  const base = (req.url ?? "/").split("?")[0];
  const rel = base === "/" || base === "" ? "page.html" : base.slice(1);
  let body;
  try {
    if (stale && rel === "page.html" && copy !== "") {
      if (!fs.existsSync(copy)) fs.copyFileSync(path.join(root, rel), copy);
      body = fs.readFileSync(copy);
    } else {
      body = fs.readFileSync(path.join(root, rel));
    }
  } catch {
    res.writeHead(404);
    res.end("no such page");
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(body);
}).listen(Number(process.env.PORT), "127.0.0.1");
`;

// A button that is a drawing, as in the budget app's row of small calendars.
const DRAWING = page(`<style>svg:focus { outline: 3px solid #f00; outline-offset: 2px; }</style>
<svg data-testid="go" role="button" tabindex="0" aria-label="Go" style="position:fixed;left:200px;top:40px" width="80" height="30"><rect width="80" height="30"/></svg>`);

// The address names the words in a button, or the cell around it.
const RING = "<style>[role=button]:focus { outline: 3px solid #f00; outline-offset: 2px; }</style>";
const WORDS_INSIDE = page(
  `${RING}<div role="button" tabindex="0" style="position:fixed;left:200px;top:40px;width:80px;height:30px"><span data-testid="go">Go</span></div>`,
);
const NO_CONTROL = page(`<p data-testid="go">Go</p>`);
const CELL_AROUND = page(
  `${RING}<div data-testid="go" style="position:fixed;left:200px;top:40px;padding:9px"><div role="button" tabindex="0" style="width:80px;height:30px">Go</div></div>`,
);

// A control that gives its focus away at once, so the page itself has it.
const NO_FOCUS = page(
  `<button data-testid="go" onfocus="this.blur()" style="position:fixed;left:200px;top:40px;width:80px;height:30px">Go</button>`,
);

const PAGES: Array<[string, string]> = [
  ["before-shift", SHIFT_BEFORE],
  ["after-shift", SHIFT_AFTER],
  ["button", WITH_BUTTON],
  ["animated", ANIMATED],
  ["plain", PLAIN],
  ["square", WITH_SQUARE],
  ["drawing", DRAWING],
  ["no-focus", NO_FOCUS],
  ["words-inside", WORDS_INSIDE],
  ["no-control", NO_CONTROL],
  ["cell-around", CELL_AROUND],
  ["focus-moves", FOCUS_MOVES],
  ["reveal", REVEAL],
];

describe("looksSame", () => {
  let root: string;
  // The evidence goes outside the app's folder: a check must never dirty the
  // folder the bench proves and switches.
  let evidence: string;
  let commits: Map<string, string>;

  async function freePort(): Promise<number> {
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", () => resolve()));
    const port = (probe.address() as { port: number }).port;
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    return port;
  }

  // One bench per test: it stands at the commit the test judges as the fix.
  async function openFor(
    commit: string,
    options: { stale?: boolean } = {},
  ): Promise<{ bench: Bench; url: string }> {
    await switchTo(root, commit);
    const port = await freePort();
    const url = `http://127.0.0.1:${port}/`;
    const bench = await openBench(
      {
        url,
        bench: {
          folder: root,
          start: ["node", "serve.js"],
          serves: "plain",
          root,
          ready: "Ready",
          proof: "serve.js",
          env: {
            PORT: String(port),
            SERVE_STALE: options.stale === true ? "1" : "0",
            STALE_COPY: options.stale === true ? join(tmpdir(), `stale-copy-${port}.html`) : "",
          },
        },
      },
      { readyTimeoutMs: 15_000, freshTimeoutMs: 3_000 },
    );
    return { bench, url };
  }

  let shots = 0;
  const input = (
    open: { bench: Bench; url: string },
    fix: string,
    before: string,
    extra: Partial<LooksSameInput> = {},
  ): LooksSameInput => {
    shots += 1;
    return {
      url: open.url,
      ready: { text: "Ready" },
      control: parseAddress("go"),
      bench: open.bench,
      fix,
      before,
      shots: join(evidence, `shots-${shots}`),
      ...extra,
    };
  };

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "looks-same-"));
    evidence = mkdtempSync(join(tmpdir(), "looks-same-shots-"));
    writeFileSync(join(root, "serve.js"), SERVER);
    await git(root, ["init"]);
    await git(root, ["config", "user.email", "crew@example.invalid"]);
    await git(root, ["config", "user.name", "fixture"]);
    commits = new Map();
    for (const [name, body] of PAGES) {
      writeFileSync(join(root, "page.html"), body);
      commits.set(name, await commitAll(root, name));
    }
  }, 30_000);

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(evidence, { recursive: true, force: true });
  });

  it("a 1 px shift is caught and located", async () => {
    const open = await openFor(commits.get("after-shift") ?? "");
    try {
      const result = await looksSame(
        input(open, commits.get("after-shift") ?? "", commits.get("before-shift") ?? ""),
      );
      expect(result.check).toBe("looks_same");
      expect(result.state, result.sentence).toBe("failed");
      expect(result.sentence).toMatch(/of 1,296,000 pixels changed/);
      expect(result.sentence).toMatch(/the biggest patch at x 0, y 0, 1 x 900 px/);
      expect(result.sentence).toMatch(/The limit is 0\.05%/);
      expect(result.evidence).toHaveLength(3);
      for (const file of result.evidence) {
        expect(readFileSync(file).byteLength).toBeGreaterThan(0);
      }
    } finally {
      await open.bench.close();
    }
  });

  it("a 16 x 16 px square that appears is failed by the patch rule", async () => {
    const open = await openFor(commits.get("square") ?? "");
    try {
      const result = await looksSame(input(open, commits.get("square") ?? "", commits.get("plain") ?? ""));
      expect(result.state, result.sentence).toBe("failed");
      expect(result.sentence).toMatch(/A patch of 16 x 16 px at x 700, y 300/);
      expect(result.sentence).toMatch(/too visible/);
      expect(readFileSync(result.evidence[2] ?? "").byteLength).toBeGreaterThan(0);
    } finally {
      await open.bench.close();
    }
  });

  it("a focus ring is allowed", async () => {
    const open = await openFor(commits.get("button") ?? "");
    try {
      const result = await looksSame(input(open, commits.get("button") ?? "", commits.get("button") ?? ""));
      expect(result.state, result.sentence).toBe("passed");
      expect(result.sentence).toBe("Not one pixel changed.");
    } finally {
      await open.bench.close();
    }
  });

  it.each([
    ["drawing", "passed", "Not one pixel changed."],
    ["words-inside", "passed", "Not one pixel changed."],
    ["cell-around", "passed", "Not one pixel changed."],
    ["no-focus", "unclear", "nothing has focus"],
    ["no-control", "unclear", "nothing has focus"],
  ])("measures the ring of any element, but never of the page: %s", async (name, state, words) => {
    const commit = commits.get(name) ?? "";
    const open = await openFor(commit);
    try {
      const result = await looksSame(input(open, commit, commit));
      expect(result.state, result.sentence).toBe(state);
      expect(result.sentence).toContain(words);
    } finally {
      await open.bench.close();
    }
  });

  it("no page is open while the bench switches, there or back", async () => {
    let openPages = 0;
    const counter = createServer((req, res) => {
      if (req.url?.startsWith("/open")) openPages += 1;
      if (req.url?.startsWith("/left")) openPages -= 1;
      res.setHeader("access-control-allow-origin", "*");
      res.end();
    });
    await new Promise<void>((resolve) => counter.listen(0, "127.0.0.1", () => resolve()));
    const count = `http://127.0.0.1:${(counter.address() as { port: number }).port}`;
    const page = WITH_BUTTON.replace(
      "</body>",
      `<script>fetch("${count}/open"); addEventListener("pagehide", () => navigator.sendBeacon("${count}/left"));</script></body>`,
    );
    expect(page).toContain("/left");
    writeFileSync(join(root, "page.html"), page);
    const commit = await commitAll(root, "a page that says when it is left");
    const open = await openFor(commit);
    const seen: number[] = [];
    const look = async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      seen.push(openPages);
    };
    const watched: Bench = {
      ...open.bench,
      at: async (where, fn) => {
        await look();
        return open.bench.at(where, async (fresh) => {
          const result = await fn(fresh);
          await look();
          return result;
        });
      },
    };
    try {
      const result = await looksSame(input({ ...open, bench: watched }, commit, commit));
      expect(result.state, result.sentence).toBe("passed");
      expect(seen).toEqual([0, 0]);
    } finally {
      await open.bench.close();
      counter.close();
    }
  }, 30_000);

  it("an animated page is unclear", async () => {
    const open = await openFor(commits.get("animated") ?? "");
    try {
      const result = await looksSame(
        input(open, commits.get("animated") ?? "", commits.get("animated") ?? ""),
      );
      expect(result.state).toBe("unclear");
      expect(result.sentence).toMatch(/not steady/);
    } finally {
      await open.bench.close();
    }
  });

  it("a job with prepare steps: the control only appears after prepare", async () => {
    const open = await openFor(commits.get("reveal") ?? "");
    try {
      const result = await looksSame(
        input(open, commits.get("reveal") ?? "", commits.get("reveal") ?? "", {
          prepare: [{ click: "show" }],
        }),
      );
      expect(result.state, result.sentence).toBe("passed");
    } finally {
      await open.bench.close();
    }
  });

  it("a server that keeps sending the old file gives unclear or a fault, never passed", async () => {
    const open = await openFor(commits.get("after-shift") ?? "", { stale: true });
    try {
      const outcome = await looksSame(
        input(open, commits.get("after-shift") ?? "", commits.get("before-shift") ?? ""),
      ).then(
        (result) => result,
        (error: unknown) => ({
          state: error instanceof BenchFault ? "fault" : "other-error",
          sentence: error instanceof Error ? error.message : String(error),
        }),
      );
      expect(outcome.state).not.toBe("passed");
      expect(["unclear", "fault"]).toContain(outcome.state);
      if (outcome.state === "other-error") throw new Error(outcome.sentence);
    } finally {
      await open.bench.close();
    }
  });

  it("focusing the control must move nothing outside the ring", async () => {
    const open = await openFor(commits.get("focus-moves") ?? "");
    try {
      const result = await looksSame(
        input(open, commits.get("focus-moves") ?? "", commits.get("focus-moves") ?? ""),
      );
      expect(result.state, result.sentence).toBe("failed");
      expect(result.sentence).toMatch(/With focus on the control, .+ pixels changed outside the ring/);
      expect(result.sentence).toMatch(/the biggest patch at x \d+, y \d+, \d+ x \d+ px/);
      expect(result.evidence).toHaveLength(3);
    } finally {
      await open.bench.close();
    }
  });

  it("the bench must stand at the fix", async () => {
    const open = await openFor(commits.get("button") ?? "");
    try {
      const result = await looksSame(
        input(open, commits.get("before-shift") ?? "", commits.get("before-shift") ?? ""),
      );
      expect(result.state, result.sentence).toBe("unclear");
      expect(result.sentence).toMatch(/not at the fix/);
    } finally {
      await open.bench.close();
    }
  });
});

describe("runCheck", () => {
  it("a plain error becomes unclear with a plain sentence", async () => {
    const result = await runCheck("looks_same", () => {
      throw new Error("boom");
    });
    expect(result.check).toBe("looks_same");
    expect(result.state).toBe("unclear");
    expect(result.sentence).toContain("boom");
    expect(result.evidence).toEqual([]);
  });

  it("a bench fault goes through", async () => {
    await expect(
      runCheck("looks_same", () => {
        throw new BenchFault("net::ERR_CONNECTION_REFUSED while driving the bench");
      }),
    ).rejects.toThrow(BenchFault);
  });

  it("the receipt carries the answer and the time", async () => {
    const result = await runCheck("looks_same", () => ({
      state: "passed",
      sentence: "fine",
      evidence: ["a.png"],
    }));
    expect(result.state).toBe("passed");
    expect(result.sentence).toBe("fine");
    expect(result.evidence).toEqual(["a.png"]);
    expect(result.ms).toBeGreaterThanOrEqual(0);
  });
});
