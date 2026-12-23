// The plugin's parts called in this process, on the real demo page: what the
// tour finds, how one job is judged, when the Stop hook sends Tirion back.
// tests/plugin.test.ts runs the same things from outside, as Tirion does.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import addCard from "../demo-app/jobs/till-add-item.json" with { type: "json" };
import priceCard from "../demo-app/jobs/till-change-price.json" with { type: "json" };
import { startDemo } from "../demo-app/server.ts";
import { LIMITS } from "../src/canon.ts";
import { run } from "../src/commands/plugin.ts";
import { checkJob, hear } from "../src/plugin/hear.ts";
import { answer, runMcp } from "../src/plugin/listen.ts";
import { changedInterfaceFiles, decideStop, readCards, runStopHook } from "../src/plugin/stop.ts";

const BROWSER = 40_000;
let demo: { url: string; close: () => Promise<void> };
let root: string;

beforeAll(async () => {
  demo = await startDemo();
});
afterAll(() => demo.close());

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "noctule-plugin-parts-"));
  execFileSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(join(root, ".noctule", "jobs"), { recursive: true });
  put(".gitignore", ".noctule/\n");
  put(
    ".noctule/app.json",
    JSON.stringify({ id: "till", name: "Till", url: demo.url, shortcuts: [], edit: ["."], checks: [] }),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(path: string, text: string): void {
  writeFileSync(join(root, path), text);
}

const job = (name: string, card: unknown): void => put(`.noctule/jobs/${name}`, JSON.stringify(card));

type Reply = {
  id: unknown;
  result?: {
    isError?: boolean;
    content?: { text: string }[];
    tools?: { name: string }[];
    protocolVersion?: string;
  };
  error?: { code: number };
};

async function ask(request: unknown): Promise<Reply> {
  const line = await answer(typeof request === "string" ? request : JSON.stringify(request));
  if (line === null) throw new Error("no answer came");
  return JSON.parse(line) as Reply;
}

const call = (name: unknown, args?: unknown): Promise<Reply> =>
  ask({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });

describe("the tour", () => {
  it("hears every stop and names the eight prices no key reaches", { timeout: BROWSER }, async () => {
    const report = await hear({ url: demo.url });
    expect(report.round).toBe(true);
    expect(report.trap).toBe(false);
    expect(report.stops.length).toBeGreaterThanOrEqual(8);
    expect(report.stops.every((stop) => stop.simulated)).toBe(true);
    const prices = report.never_reached.filter((part) => part.testid === "price");
    expect(prices).toHaveLength(8);
    expect(prices.map((part) => part.row)).toContain("Oat milk");
  });

  it("a tour cut short says it did not come round", { timeout: BROWSER }, async () => {
    const report = await hear({ url: demo.url, tabs: 2, prepare: [{ click: "row(Oat milk) > add" }] });
    expect(report.round).toBe(false);
    expect(report.stops.length).toBeLessThanOrEqual(2);
  });
});

describe("one job", () => {
  it("is finished, or not with the reason", { timeout: BROWSER }, async () => {
    const [works, broken] = await Promise.all([
      checkJob({ job: addCard, url: demo.url }),
      checkJob({ job: priceCard, url: demo.url }),
    ]);
    expect(works).toEqual({ job: "till-add-item", result: "finished" });
    expect(broken.result).not.toBe("finished");
    expect(broken.reason).toBeTruthy();
  });

  it("is unclear when it cannot be read, placed or opened", { timeout: BROWSER }, async () => {
    expect(await checkJob({ job: { id: "half" }, url: demo.url })).toMatchObject({
      job: "half",
      result: "unclear",
    });
    expect(await checkJob({ job: null, url: demo.url })).toMatchObject({ job: "job", result: "unclear" });
    expect(await checkJob({ job: addCard, url: "nowhere" })).toMatchObject({
      result: "unclear",
      reason: expect.stringContaining("cannot be resolved"),
    });
    expect(await checkJob({ job: addCard, url: "http://127.0.0.1:9" })).toMatchObject({ result: "unclear" });
  });
});

describe("the protocol", () => {
  it("introduces itself and lists its two tools", async () => {
    const hello = { jsonrpc: "2.0", id: "a", method: "initialize" };
    expect((await ask({ ...hello, params: { protocolVersion: "2024-11-05" } })).result?.protocolVersion).toBe(
      "2024-11-05",
    );
    expect(await ask(hello)).toMatchObject({ id: "a", result: { protocolVersion: "2025-06-18" } });
    const listed = await ask({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect(listed.result?.tools?.map((tool) => tool.name)).toEqual(["listen", "check_job"]);
  });

  it("a notification gets no answer, a bad line gets an error", async () => {
    expect(await answer('{"jsonrpc":"2.0","method":"notifications/initialized"}')).toBeNull();
    expect((await ask("{ torn")).error?.code).toBe(-32700);
    expect((await ask("[]")).error?.code).toBe(-32600);
    expect((await ask({ id: {}, method: "resources/list" })).error?.code).toBe(-32601);
  });

  it.each([
    ["listen", undefined],
    ["listen", { url: "" }],
    ["listen", { url: "http://x", tabs: 0 }],
    ["listen", { url: "http://x", prepare: "click" }],
    ["listen", { url: "http://x", prepare: ["click"] }],
    ["check_job", undefined],
    ["check_job", { job: {}, url: "" }],
    ["check_job", { job: [], url: "http://x" }],
    ["delete_everything", {}],
  ])("%s with %j is refused in words", async (name, args) => {
    const { result } = await call(name, args);
    expect(result?.isError).toBe(true);
    expect(result?.content?.[0]?.text).toBeTruthy();
  });

  it("a call without parameters is refused, a page that is down is an error", {
    timeout: BROWSER,
  }, async () => {
    expect((await ask({ id: 3, method: "tools/call" })).result?.isError).toBe(true);
    const down = await call("listen", { url: "http://127.0.0.1:9", tabs: 3, prepare: [] });
    expect(down.result?.isError).toBe(true);
  });

  it("answers a real call with the report as data", { timeout: BROWSER }, async () => {
    const [heard, checked] = await Promise.all([
      call("listen", { url: demo.url, tabs: 1 }),
      call("check_job", { job: addCard, url: demo.url }),
    ]);
    expect(JSON.parse(heard.result?.content?.[0]?.text ?? "")).toMatchObject({
      simulated: true,
      round: false,
    });
    expect(JSON.parse(checked.result?.content?.[0]?.text ?? "")).toMatchObject({ result: "finished" });
  });
});

describe("the Stop hook's decision", () => {
  it("looks only at files a person sees", async () => {
    expect(await changedInterfaceFiles(root)).toEqual([]);
    mkdirSync(join(root, "node_modules"));
    for (const path of ["notes.md", "tool.ts", "node_modules/a.js"]) put(path, "x");
    expect(await changedInterfaceFiles(root)).toEqual([]);
    put("my page.html", "<p>");
    execFileSync("git", ["add", "my page.html"], { cwd: root });
    execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "-qm", "one"], {
      cwd: root,
    });
    execFileSync("git", ["mv", "my page.html", "a.html"], { cwd: root });
    put("b.css", "x");
    expect(await changedInterfaceFiles(root)).toEqual(["a.html", "b.css"]);
    expect(await changedInterfaceFiles(join(root, "missing"))).toBeNull();
  });

  it("lets go when nothing changed or there are no cards", async () => {
    job("a.json", priceCard);
    expect(await decideStop(root)).toEqual({ code: 0, say: "" });
    rmSync(join(root, ".noctule", "jobs"), { recursive: true });
    put("a.html", "x");
    expect(readCards(root)).toEqual([]);
    expect(await decideStop(root)).toEqual({ code: 0, say: "" });
  });

  it("sends back on a broken job until the cap, then lets go", { timeout: BROWSER }, async () => {
    put("a.html", "x");
    job("b.json", priceCard);
    put(".noctule/jobs/a.json", "{ torn");
    const first = await decideStop(root);
    expect(first.code).toBe(2);
    expect(first.say).toMatch(/^a\.json: .* 1 more job broke too\.\n$/);
    put(".noctule/plugin-stop.json", JSON.stringify({ refusals: LIMITS.STOP_HOOK_REFUSALS }));
    expect(await decideStop(root)).toEqual({ code: 0, say: "" });
  });

  it("lets go when the job still works, and starts counting again", { timeout: BROWSER }, async () => {
    put("a.html", "x");
    job("a.json", addCard);
    put(".noctule/plugin-stop.json", JSON.stringify({ refusals: 2 }));
    expect(await decideStop(root)).toEqual({ code: 0, say: "" });
    job("a.json", { ...addCard, start: "/", id: "till-add-again" });
    put(".noctule/jobs/z.json", "{ torn");
    // Counted from one again, not from three.
    expect((await decideStop(root)).code).toBe(2);
  });

  it("a check that cannot be done is said, never silent", async () => {
    put("a.html", "x");
    job("a.json", addCard);
    rmSync(join(root, ".noctule", "app.json"));
    const said = await decideStop(root);
    expect(said.code).toBe(1);
    expect(said.say).toContain("could not check the known jobs");
  });
});

describe("the two streams", () => {
  it("answers each request line, however the bytes arrive, and nothing else", async () => {
    const lines = `${JSON.stringify({ id: "ü", method: "tools/list" })}\n{"method":"notifications/x"}\nbad\n`;
    const bytes = Buffer.from(lines);
    const sent: string[] = [];
    // Cut in the middle of the two bytes of the letter.
    const cut = bytes.indexOf(0xc3) + 1;
    await runMcp(Readable.from([bytes.subarray(0, cut), bytes.subarray(cut)]), (line) => sent.push(line));
    expect(sent).toHaveLength(2);
    expect(sent.map((line) => (JSON.parse(line) as Reply).id)).toEqual(["ü", null]);
    expect(sent.every((line) => line.endsWith("\n"))).toBe(true);
  });

  it("the hook reads its payload, tells Tirion why, and answers with the code", async () => {
    put("a.html", "x");
    put(".noctule/jobs/a.json", "{ torn");
    const told: string[] = [];
    expect(await runStopHook(Readable.from(["{}"]), root, (words) => told.push(words))).toBe(2);
    expect(told.join("")).toContain("a.json");
  });
});

describe("noctule plugin", () => {
  it("explains itself, and refuses what it does not know", async () => {
    const lines: string[] = [];
    const out = (line: string): void => {
      lines.push(line);
    };
    expect(await run([], out)).toBe(0);
    expect(lines[0]).toContain("the day half");
    expect(await run(["sing"], out)).toBe(2);
    expect(lines.at(-1)).toContain('unknown command "sing"');
    expect(await run(["listen", "--now"], out)).toBe(2);
    expect(await run(["stop", "--now"], out)).toBe(2);
  });
});
