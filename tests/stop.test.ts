// Tests for src/hands/hooks/stop.ts: the helpers on plain folders, then the
// whole decision (decideStop) in this process, against the demo till, and the
// fence's verdict on one shared turn.json. Two cases still start the hook as
// its own real process, so the stdin/stderr contract is tested too. Every
// test gets its own demo server and state folder, and cleans both up.

import { spawn } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import { LIMITS } from "../src/canon.ts";
import { decide } from "../src/hands/hooks/fence.ts";
import { decideStop, letGo, paragraph, readTurn, record, saveRefusal } from "../src/hands/hooks/stop.ts";
import type { JobCard } from "../src/jobs/card.ts";
import type { SweepResult } from "../src/senses/job.ts";
import { startSite } from "./helpers/site.ts";

const DEMO = fileURLToPath(new URL("../demo-app", import.meta.url));
const JOBS = join(DEMO, "jobs");
const HOOK = fileURLToPath(new URL("../src/hands/hooks/stop.ts", import.meta.url));

function demoCard(id: string): JobCard {
  return JSON.parse(readFileSync(join(JOBS, `${id}.json`), "utf8")) as JobCard;
}

// The Stop data the hook receives and does not need to answer the sweep.
const STOP_INPUT = JSON.stringify({
  hook_event_name: "Stop",
  session_id: "test-session",
  cwd: DEMO,
  stop_hook_active: false,
  last_assistant_message: "The job is done.",
});

const roots: string[] = [];

function fresh(name: string): string {
  const made = mkdtempSync(join(tmpdir(), `${name}-`));
  roots.push(made);
  return made;
}

afterAll(() => {
  for (const made of roots) rmSync(made, { recursive: true, force: true });
});

// One turn.json as the caller writes it: "app" is the fence's work folder,
// "settings" the folder of app.json, and "allowed" the fence's list.
function writeTurn(state: string, file: Record<string, unknown>): void {
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "turn.json"), JSON.stringify(file));
}

function turnFile(card: unknown, url: string, work: string, refusals = 0): Record<string, unknown> {
  return { app: work, settings: DEMO, card, url, allowed: [work], refusals };
}

// The Write call the fence judges, inside the work folder.
function editCall(work: string): { tool_name: string; tool_input: Record<string, unknown>; cwd: string } {
  return { tool_name: "Write", tool_input: { file_path: join(work, "src", "ok.ts") }, cwd: work };
}

// Runs the hook as a real process: one JSON object on stdin, the state folder
// in the environment.
function runStop(state: string): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [HOOK], { env: { ...process.env, NOCTULE_STATE: state } });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("exit", (code) => resolve({ code, stderr }));
    child.on("error", () => resolve({ code: -1, stderr }));
    child.stdin.end(STOP_INPUT);
  });
}

function stopJson(state: string): unknown {
  return JSON.parse(readFileSync(join(state, "stop.json"), "utf8"));
}

type LogLine = { time: string; job: string; result: string; sentence: string; ok?: boolean };

function logged(state: string, name: string): LogLine[] {
  return readFileSync(join(state, name), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as LogLine);
}

function turnOf(state: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(state, "turn.json"), "utf8")) as Record<string, unknown>;
}

describe("readTurn", () => {
  it("reads settings, card, url and the refusals so far", () => {
    const state = fresh("stop-turn");
    const work = fresh("stop-work");
    const file = turnFile({ id: "x" }, "http://bench", work, 2);
    writeTurn(state, file);
    expect(readTurn(state)).toEqual({
      file,
      settings: DEMO,
      card: { id: "x" },
      url: "http://bench",
      refusals: 2,
    });
  });

  it("defaults refusals to 0", () => {
    const state = fresh("stop-turn");
    const work = fresh("stop-work");
    writeTurn(state, turnFile({}, "http://bench", work));
    expect(readTurn(state)?.refusals).toBe(0);
  });

  it("returns null when there is nothing to read", () => {
    expect(readTurn(null)).toBeNull();
    const empty = fresh("stop-turn");
    expect(readTurn(empty)).toBeNull();
  });

  it("returns null for JSON that is not a turn", () => {
    const state = fresh("stop-turn");
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, "turn.json"), "[1,2]");
    expect(readTurn(state)).toBeNull();
    writeFileSync(join(state, "turn.json"), JSON.stringify({ url: "http://bench", card: {} }));
    expect(readTurn(state)).toBeNull();
    writeFileSync(join(state, "turn.json"), JSON.stringify({ settings: DEMO, card: {} }));
    expect(readTurn(state)).toBeNull();
  });

  it("counts only a whole number of refusals", () => {
    const state = fresh("stop-turn");
    const work = fresh("stop-work");
    writeTurn(state, turnFile({}, "http://bench", work, -1));
    expect(readTurn(state)?.refusals).toBe(0);
    writeTurn(state, { ...turnFile({}, "http://bench", work), refusals: "2" });
    expect(readTurn(state)?.refusals).toBe(0);
  });
});

describe("the send-back and the state helpers", () => {
  const refused: SweepResult = {
    result: "never_reached",
    sentence: "Pressed Tab 12 times, all the way round. The cross was never offered.",
    heard: [],
    tabs: 12,
    arrows: 0,
    fullRound: true,
    trap: false,
    ms: 10,
  };
  const card: JobCard = demoCard("till-remove-line");

  it("names the goal and keeps the sweep's plain words", () => {
    const text = paragraph(card, refused);
    expect(text).toContain(card.goal);
    expect(text).toContain("Pressed Tab 12 times");
    expect(text).not.toContain("never_reached");
    expect(text).not.toContain("data-testid");
  });

  it("appends one line per decision and lets an unwritable log pass", () => {
    record(null, { time: "t", job: "j", result: "works", sentence: "" });
    const state = fresh("stop-log");
    record(state, { time: "t", job: "j", result: "works", sentence: "" });
    record(state, { time: "u", job: "k", result: "refused", sentence: "why" });
    const lines = logged(state, "stop.jsonl");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatchObject({ job: "k", result: "refused", sentence: "why" });
    // A state that is a file, not a folder: the log cannot be written.
    const blocked = join(fresh("stop-log"), "taken");
    writeFileSync(blocked, "not a folder");
    expect(() => record(blocked, { time: "t", job: "j", result: "works", sentence: "" })).not.toThrow();
  });

  it("writes stop.json with the word, and nothing without a state", () => {
    const state = fresh("stop-json");
    letGo(null, "works");
    expect(existsSync(join(state, "stop.json"))).toBe(false);
    letGo(state, "limit");
    expect(stopJson(state)).toEqual({ let_go: "limit" });
    letGo(state, "unclear");
    expect(stopJson(state)).toEqual({ let_go: "unclear" });
    const blocked = join(fresh("stop-json"), "taken");
    writeFileSync(blocked, "not a folder");
    expect(() => letGo(blocked, "bench")).not.toThrow();
  });

  it("counts the refusal in turn.json and keeps every other field", () => {
    const state = fresh("stop-count");
    const work = fresh("stop-work");
    mkdirSync(join(work, "src"), { recursive: true });
    const file = turnFile({ id: "x" }, "http://bench", work, 1);
    writeTurn(state, file);
    const turn = readTurn(state);
    expect(turn).not.toBeNull();
    expect(saveRefusal(state, turn as NonNullable<typeof turn>)).toBe(true);
    expect(turnOf(state)).toEqual({ ...file, refusals: 2 });
    expect(existsSync(join(state, "turn.json.tmp"))).toBe(false);
    expect(saveRefusal(null, turn as NonNullable<typeof turn>)).toBe(false);
    const blocked = join(fresh("stop-count"), "taken");
    writeFileSync(blocked, "not a folder");
    expect(saveRefusal(blocked, turn as NonNullable<typeof turn>)).toBe(false);
  });
});

describe("the whole decision, decided in this process", () => {
  it("refuses on the demo till, counts each refusal, and names the item", async () => {
    const demo = await startDemo();
    const state = fresh("stop-decide");
    const work = fresh("stop-work");
    try {
      writeTurn(state, turnFile(demoCard("till-change-price"), new URL("/", demo.url).toString(), work));
      // An answer left over from an earlier check must not survive this one.
      writeFileSync(join(state, "stop.json"), '{"let_go":"works"}');
      const first = await decideStop(state);
      expect(first.code).toBe(2);
      expect(first.say).toContain("Oat milk");
      expect(first.say).not.toContain("never_reached");
      expect(first.say).not.toContain("data-testid");
      expect(first.say).not.toContain("Cheddar cheese");
      expect(turnOf(state).refusals).toBe(1);
      expect(turnOf(state).allowed).toEqual([work]);
      expect(existsSync(join(state, "stop.json"))).toBe(false);
      expect(logged(state, "stop.jsonl").at(-1)).toMatchObject({
        job: "till-change-price",
        result: "refused",
      });

      const second = await decideStop(state);
      expect(second.code).toBe(2);
      expect(turnOf(state).refusals).toBe(2);
    } finally {
      await demo.close();
    }
  }, 120_000);

  it("after the cap it lets the turn end without a pass", async () => {
    const demo = await startDemo();
    const state = fresh("stop-decide");
    const work = fresh("stop-work");
    try {
      writeTurn(
        state,
        turnFile(
          demoCard("till-change-price"),
          new URL("/", demo.url).toString(),
          work,
          LIMITS.STOP_HOOK_REFUSALS,
        ),
      );
      const result = await decideStop(state);
      expect(result).toEqual({ code: 0, say: "" });
      expect(stopJson(state)).toEqual({ let_go: "limit" });
      expect(turnOf(state).refusals).toBe(LIMITS.STOP_HOOK_REFUSALS);
      expect(logged(state, "stop.jsonl").at(-1)?.result).toBe("limit");
    } finally {
      await demo.close();
    }
  }, 120_000);

  it("lets go on a repaired copy of the till: the remove cross answers keys", async () => {
    const repaired = fresh("stop-repaired");
    cpSync(DEMO, repaired, { recursive: true });
    const till = readFileSync(join(repaired, "till.js"), "utf8");
    const span = `  const remove = el("span", "line-remove");
  remove.dataset.testid = "remove";
  remove.append(crossSvg());
  remove.addEventListener("click", () => removeLine(line.name));`;
    const button = `  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "line-remove";
  remove.dataset.testid = "remove";
  remove.setAttribute("aria-label", \`Remove \${line.name}\`);
  remove.append(crossSvg());
  remove.addEventListener("click", () => removeLine(line.name));`;
    expect(till).toContain(span);
    writeFileSync(join(repaired, "till.js"), till.replace(span, button));
    const { startDemo: startRepaired } = await import(pathToFileURL(join(repaired, "server.ts")).href);
    const demo = await startRepaired();
    const state = fresh("stop-decide");
    const work = fresh("stop-work");
    try {
      writeTurn(state, turnFile(demoCard("till-remove-line"), new URL("/", demo.url).toString(), work));
      const result = await decideStop(state);
      expect(result).toEqual({ code: 0, say: "" });
      expect(stopJson(state)).toEqual({ let_go: "works" });
      expect(logged(state, "stop.jsonl").at(-1)).toMatchObject({
        job: "till-remove-line",
        result: "works",
      });
    } finally {
      await demo.close();
    }
  }, 120_000);

  it("lets go as bench when the bench is down, without blaming the fix", async () => {
    const dead = await startDemo();
    const port = new URL(dead.url).port;
    await dead.close();
    const state = fresh("stop-decide");
    const work = fresh("stop-work");
    writeTurn(state, turnFile(demoCard("till-add-item"), `http://127.0.0.1:${port}`, work));
    const result = await decideStop(state);
    expect(result).toEqual({ code: 0, say: "" });
    expect(stopJson(state)).toEqual({ let_go: "bench" });
    expect(logged(state, "stop.jsonl").at(-1)?.result).toBe("bench");
  }, 120_000);

  it("lets go as unclear when the walk can neither arrive nor go round", async () => {
    // 450 stops in the tab order: the walk runs out of Tabs before it comes
    // back to the first one, so it cannot say the way is impossible.
    const stops = Array.from({ length: 450 }, () => '<span tabindex="0">step</span>').join("");
    const page = `<body><span>READY</span>${stops}<span data-testid="end">End</span></body>`;
    const card: JobCard = {
      id: "stop-unclear-walk",
      goal: "reach the end of the steps",
      start: "/page",
      ready: { text: "READY" },
      mouse: [{ click: "end" }],
      target: "end",
      mustHear: ["End"],
      finished: { screen: "/page", shows: "done" },
    };
    const site = await startSite({ "/page": page });
    const state = fresh("stop-decide");
    const work = fresh("stop-work");
    try {
      writeTurn(state, turnFile(card, `${site.origin}/page`, work));
      const result = await decideStop(state);
      expect(result).toEqual({ code: 0, say: "" });
      expect(stopJson(state)).toEqual({ let_go: "unclear" });
      expect(logged(state, "stop.jsonl").at(-1)?.result).toBe("unclear");
    } finally {
      await site.close();
    }
  }, 120_000);

  it("lets go as unclear when turn.json cannot be read", async () => {
    const state = fresh("stop-decide");
    const result = await decideStop(state);
    expect(result).toEqual({ code: 0, say: "" });
    expect(stopJson(state)).toEqual({ let_go: "unclear" });
    expect(logged(state, "stop.jsonl").at(-1)?.result).toBe("unclear");
  });

  it("lets go as bench when the count cannot be written down", async () => {
    const demo = await startDemo();
    const state = fresh("stop-decide");
    const work = fresh("stop-work");
    try {
      writeTurn(state, turnFile(demoCard("till-change-price"), new URL("/", demo.url).toString(), work));
      // A read-only state folder: the count would never rise.
      chmodSync(state, 0o500);
      const result = await decideStop(state);
      // The folder is read-only, so neither the count nor the answer can be
      // written: what is observable is that the turn still ends by itself.
      expect(result).toEqual({ code: 0, say: "" });
      expect(turnOf(state).refusals).toBe(0);
      expect(existsSync(join(state, "stop.json"))).toBe(false);
    } finally {
      chmodSync(state, 0o700);
      await demo.close();
    }
  }, 120_000);

  it("on one turn.json, a refusal keeps the fence's allowed list working", async () => {
    const demo = await startDemo();
    const state = fresh("stop-decide");
    const work = fresh("stop-work");
    mkdirSync(join(work, "src"), { recursive: true });
    try {
      writeTurn(state, turnFile(demoCard("till-change-price"), new URL("/", demo.url).toString(), work));
      // Stop refuses once and writes the count back into the shared file.
      const stop = await decideStop(state);
      expect(stop.code).toBe(2);
      expect(turnOf(state).refusals).toBe(1);
      // The fence still allows an edit inside the allowed folder.
      expect(decide(editCall(work), state)).toEqual({ ok: true });
      expect(turnOf(state).allowed).toEqual([work]);
    } finally {
      await demo.close();
    }
  }, 120_000);
});

describe("the stop hook as a real process", () => {
  it("refuses: exit 2 and the paragraph on stderr", async () => {
    const demo = await startDemo();
    const state = fresh("stop-process");
    const work = fresh("stop-work");
    try {
      writeTurn(state, turnFile(demoCard("till-change-price"), new URL("/", demo.url).toString(), work));
      const result = await runStop(state);
      expect(result.code).toBe(2);
      expect(result.stderr).toContain("Oat milk");
      expect(result.stderr).not.toContain("never_reached");
      expect(turnOf(state).refusals).toBe(1);
    } finally {
      await demo.close();
    }
  }, 120_000);

  it("lets go: exit 0 and the answer in stop.json", async () => {
    const demo = await startDemo();
    const state = fresh("stop-process");
    const work = fresh("stop-work");
    try {
      writeTurn(
        state,
        turnFile(
          demoCard("till-change-price"),
          new URL("/", demo.url).toString(),
          work,
          LIMITS.STOP_HOOK_REFUSALS,
        ),
      );
      const result = await runStop(state);
      expect(result.code).toBe(0);
      expect(result.stderr).toBe("");
      expect(stopJson(state)).toEqual({ let_go: "limit" });
    } finally {
      await demo.close();
    }
  }, 120_000);
});

// The hooks folder is named in the sheet; it must hold the hooks only.
describe("the hooks folder", () => {
  it("keeps the folder to the hooks", () => {
    const hooks = fileURLToPath(new URL("../src/hands/hooks", import.meta.url));
    expect(readdirSync(hooks).sort()).toEqual(["fence.ts", "shell.ts", "stop.ts"]);
  });
});
