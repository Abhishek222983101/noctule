// Tests for src/leads/scout.ts. The tool rules are tested by calling the
// tools of a Scout toolset over a fresh temporary app folder; the run is
// tested with a scripted provider, as the Ear's tests do. Every answer that
// is not a clean acceptance is a refusal in words, never silence.

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  JsonObject,
  Message,
  ModelProvider,
  ModelToolSchema,
  ToolCall,
  ToolExecutionContext,
} from "@future-agi/omega-core";
import { afterEach, describe, expect, it } from "vitest";
import type { SonarIssue } from "../src/gate/sonar.ts";
import type { App } from "../src/jobs/app.ts";
import type { JobCard } from "../src/jobs/card.ts";
import type { Lead } from "../src/leads/code.ts";
import type { ScoutToolSet, TryVerdict } from "../src/leads/scout.ts";
import { scout, scoutPrompt, scoutTools } from "../src/leads/scout.ts";
import type { ScreenMap } from "../src/map/map.ts";

const dirs: string[] = [];

afterEach(() => {
  const held = dirs.splice(0);
  for (const dir of held) rmSync(dir, { recursive: true, force: true });
});

function appFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), "noctule-scout-"));
  dirs.push(dir);
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "screen.tsx"), "export const Page = () => <div onClick={go} />;\n");
  return dir;
}

function app(folder: string): App {
  return {
    id: "demo",
    name: "Demo",
    url: "http://localhost:3000",
    shortcuts: [],
    edit: ["src"],
    checks: [],
    bench: {
      folder,
      start: ["yarn", "start"],
      serves: "vite",
      root: folder,
      ready: "Ready",
      proof: "src/screen.tsx",
    },
  };
}

const SCREEN_MAP: ScreenMap = {
  screen: { path: "/budget", ready: { text: "Gift" } },
  at: "2026-12-23T18:42:10Z",
  parts: [],
  groups: [],
  lit: 0,
  dark: 0,
  unknown: 0,
  tabs: 0,
  arrows: 0,
  fullRound: true,
};

const LEAD: Lead = {
  file: "src/screen.tsx",
  line: 1,
  component: "Page",
  handler: "onClick",
  why: "a click handler with no role, no tabIndex and no key handler",
};

const ISSUE: SonarIssue = {
  key: "aaaa",
  rule: "typescript:S1111",
  component: "demo:src/screen.tsx",
  line: 1,
  message: "the click goes nowhere the keyboard can reach",
  type: "CODE_SMELL",
};

const CARD: JobCard = {
  id: "budget-set-amount",
  goal: "Change the budgeted amount for Gift to 100",
  start: "/budget",
  ready: { text: "Gift" },
  mouse: [{ click: "row(Gift) > budget" }, { type: "100" }, { press: "Enter" }],
  target: "row(Gift) > budget",
  mustHear: ["Gift"],
  finished: { read: "row(Gift) > budget", equals: "100.00", after: "reload" },
};

const EYE_DONE: TryVerdict = { finished: true };
const EYE_STUCK: TryVerdict = { finished: false, why: "the amount for Gift is never offered" };

type Args = {
  folder: string;
  limits?: { cards: number };
  eye?: TryVerdict | "throws";
  known?: readonly JobCard[];
};

function toolset(setup: Args = { folder: appFolder() }): ScoutToolSet {
  // The "throws" eye is wired as its own function; the rest answer as told.
  const eye = setup.eye === "throws" ? undefined : setup.eye;
  return scoutTools({
    app: app(setup.folder),
    map: [SCREEN_MAP],
    leads: [LEAD],
    issues: [ISSUE],
    known: setup.known ?? [],
    provider: { id: "fake:scout" } as unknown as ModelProvider,
    tryCard: setup.eye === "throws" ? throwsEye : async () => eye ?? EYE_DONE,
    limits: setup.limits ?? { cards: 3 },
  });
}

const throwsEye = async (): Promise<TryVerdict> => {
  throw new Error("the bench is down");
};

const NO_CONTEXT = {} as ToolExecutionContext;

function byName(set: ScoutToolSet, name: string) {
  const found = set.tools.find((one) => one.name === name);
  if (found === undefined) throw new Error(`the Scout has no tool ${name}`);
  return found;
}

async function call(set: ScoutToolSet, name: string, input: JsonObject): Promise<JsonObject> {
  const answer = (await byName(set, name).execute(input, NO_CONTEXT)) as JsonObject;
  return answer;
}

const refused = (answer: JsonObject): string => {
  const why = answer.refused;
  if (typeof why !== "string") throw new Error(`not a refusal: ${JSON.stringify(answer)}`);
  return why;
};

// One scripted reply per model call: a tool call, the answer, or an error
// the provider itself raises.
type Reply = { content?: string; toolCalls?: ToolCall[]; error?: string };
type Capture = { messages: readonly Message[]; tools: readonly ModelToolSchema[] };

function scriptedProvider(replies: readonly Reply[], capture: Capture[]): ModelProvider {
  let at = 0;
  return {
    id: "fake:scout",
    requestModel: "fake-model",
    supports: ["text"],
    billing: "paid",
    billingSource: "caller",
    honorsMaxOutputTokens: true,
    hardBudget: { estimateInputTokens: () => 10 },
    generate: async (request: { messages: readonly Message[]; tools: readonly ModelToolSchema[] }) => {
      capture.push({ messages: request.messages, tools: request.tools });
      // Past the end the last reply repeats, so a run that keeps calling
      // tools really does run into its turn limit.
      const reply = replies[at] ?? replies[replies.length - 1] ?? { content: "I cannot go on." };
      at += 1;
      if (reply.error !== undefined) throw new Error(reply.error);
      return {
        content: reply.content ?? "",
        toolCalls: reply.toolCalls ?? [],
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      };
    },
  } as unknown as ModelProvider;
}

const callTool = (name: string, args: JsonObject): ToolCall => ({
  id: `c-${name}`,
  name,
  arguments: args,
});

function argsFor(): Args {
  return { folder: appFolder(), eye: EYE_DONE };
}

describe("the Scout's tools", () => {
  it("show one screen's map, and refuse a screen that was not mapped", async () => {
    const set = toolset();
    const answer = await call(set, "read_map", { screen: "/budget" });
    expect(answer.refused).toBeUndefined();
    expect((answer.map as ScreenMap).screen.path).toBe("/budget");
    const missing = refused(await call(set, "read_map", { screen: "/nope" }));
    expect(missing).toContain("/budget");
  });

  it("read a file of the app's own code, at most 200 lines", async () => {
    const folder = appFolder();
    const long = Array.from({ length: 250 }, (_, at) => `// line ${at + 1}`).join("\n");
    writeFileSync(join(folder, "src", "long.ts"), `${long}\n`);
    const set = toolset({ folder });
    const answer = await call(set, "read_file", { path: "src/screen.tsx", from: 1, to: 1 });
    expect(answer.lines).toEqual(["export const Page = () => <div onClick={go} />;"]);
    const capped = await call(set, "read_file", { path: "src/long.ts", from: 1, to: 250 });
    expect(refused(capped)).toContain("at most 200 lines");
    const end = refused(await call(set, "read_file", { path: "src/long.ts", from: 251, to: 260 }));
    expect(end).toContain("past the end");
  });

  it("refuse to read outside the app's own folders, or by a path trick", async () => {
    const set = toolset();
    const outside = refused(await call(set, "read_file", { path: "package.json", from: 1, to: 1 }));
    expect(outside).toContain("src");
    const trick = refused(await call(set, "read_file", { path: "src/../app.json", from: 1, to: 1 }));
    expect(trick).toContain("src");
  });

  it("refuse to read through a symbolic link out of the app's own folders", async () => {
    const folder = appFolder();
    writeFileSync(join(folder, "secret.txt"), "outside\n");
    symlinkSync("../secret.txt", join(folder, "src", "link.ts"));
    const set = toolset({ folder });
    const why = refused(await call(set, "read_file", { path: "src/link.ts", from: 1, to: 1 }));
    expect(why).toContain("src");
    // The file the link names is not readable either, by any spelling of it.
    const direct = refused(await call(set, "read_file", { path: "secret.txt", from: 1, to: 1 }));
    expect(direct).toContain("src");
  });

  it("read a file with no from and to as the first 200 lines", async () => {
    const folder = appFolder();
    writeFileSync(join(folder, "src", "small.ts"), "one\ntwo\n");
    const set = toolset({ folder });
    const answer = await call(set, "read_file", { path: "src/small.ts" });
    expect(answer.lines).toEqual(["one", "two"]);
  });

  it("search the app's own code and say where the text is", async () => {
    const set = toolset();
    const answer = await call(set, "search_code", { text: "onClick" });
    const matches = answer.matches as { file: string; line: number }[];
    expect(matches).toEqual([{ file: "src/screen.tsx", line: 1, text: expect.stringContaining("onClick") }]);
    expect(answer.more).toBe(false);
    const empty = refused(await call(set, "search_code", { text: "  " }));
    expect(empty).toContain("needs text");
  });

  it("list the known issues of one file", async () => {
    const set = toolset();
    const answer = await call(set, "sonar_issues", { file: "src/screen.tsx" });
    expect(answer.issues).toEqual([ISSUE]);
    const other = await call(set, "sonar_issues", { file: "src/other.tsx" });
    expect(other.issues).toEqual([]);
  });

  it("refuse a card that is not a card, in words", async () => {
    const set = toolset();
    const why = refused(await call(set, "propose_job", { card: { id: "nope" } }));
    expect(why).toContain("not a job card");
    expect(why).toContain("goal is missing");
  });

  it("accept a card only once the Eye finished the job, and stamp it scout", async () => {
    const set = toolset({ folder: appFolder(), eye: EYE_DONE });
    const answer = await call(set, "propose_job", { card: CARD as unknown as JsonObject });
    expect(answer.accepted).toBe(true);
    expect(set.accepted()).toHaveLength(1);
    expect(set.accepted()[0]?.by).toBe("scout");
    expect((answer.card as unknown as JobCard).by).toBe("scout");
  });

  it("refuse a card the Eye could not finish, with the Eye's reason", async () => {
    const set = toolset({ folder: appFolder(), eye: EYE_STUCK });
    const why = refused(await call(set, "propose_job", { card: CARD as unknown as JsonObject }));
    expect(why).toContain("the Eye could not finish the job by mouse once");
    expect(why).toContain("the amount for Gift is never offered");
    expect(set.accepted()).toEqual([]);
  });

  it("refuse a card the Eye failed on, with the Eye's failure in words", async () => {
    const set = toolset({ folder: appFolder(), eye: "throws" });
    const why = refused(await call(set, "propose_job", { card: CARD as unknown as JsonObject }));
    expect(why).toContain("the Eye failed");
    expect(why).toContain("the bench is down");
  });

  it("refuse the id or the target of a card the app has already", async () => {
    const set = toolset({ folder: appFolder(), eye: EYE_DONE, known: [CARD] });
    const sameId = refused(await call(set, "propose_job", { card: CARD as unknown as JsonObject }));
    expect(sameId).toContain('"budget-set-amount" is known already');
    const twin: JobCard = { ...CARD, id: "budget-set-gift-amount" };
    const sameTarget = refused(await call(set, "propose_job", { card: twin as unknown as JsonObject }));
    expect(sameTarget).toContain('"row(Gift) > budget" is known already');
    expect(set.accepted()).toEqual([]);
  });

  it("refuse an id or a target that is known already", async () => {
    const set = toolset({ folder: appFolder(), eye: EYE_DONE });
    await call(set, "propose_job", { card: CARD as unknown as JsonObject });
    const sameId = refused(await call(set, "propose_job", { card: CARD as unknown as JsonObject }));
    expect(sameId).toContain('"budget-set-amount" is known already');
    const twin: JobCard = { ...CARD, id: "budget-set-gift-amount" };
    const sameTarget = refused(await call(set, "propose_job", { card: twin as unknown as JsonObject }));
    expect(sameTarget).toContain('"row(Gift) > budget" is known already');
  });

  it("refuse a card when the cards are used up", async () => {
    const set = toolset({ folder: appFolder(), eye: EYE_DONE, limits: { cards: 1 } });
    await call(set, "propose_job", { card: CARD as unknown as JsonObject });
    const more: JobCard = { ...CARD, id: "budget-set-other-amount", target: "row(Other) > budget" };
    const why = refused(await call(set, "propose_job", { card: more as unknown as JsonObject }));
    expect(why).toContain("the cards are used up");
  });
});

describe("the Scout's run", () => {
  it("turns a lead into a card when the Eye finishes the job", async () => {
    const setup = argsFor();
    const capture: Capture[] = [];
    const provider = scriptedProvider(
      [
        { toolCalls: [callTool("propose_job", { card: CARD as unknown as JsonObject })] },
        { content: "I proposed one card." },
      ],
      capture,
    );
    const result = await scout({
      app: app(setup.folder),
      map: [SCREEN_MAP],
      leads: [LEAD],
      issues: [ISSUE],
      known: [],
      provider,
      tryCard: async () => EYE_DONE,
      limits: { cards: 3 },
    });
    expect(result.why).toBe("");
    expect(result.cards).toHaveLength(1);
    expect(result.cards[0]?.by).toBe("scout");
    expect(result.cards[0]?.id).toBe("budget-set-amount");
    // The prompt carried the app's data fenced, never as instructions.
    const prompt = capture[0]?.messages[0];
    expect(prompt).toBeDefined();
  });

  it("keeps the cards the Eye finished when the provider fails after one", async () => {
    const setup = argsFor();
    const provider = scriptedProvider(
      [
        { toolCalls: [callTool("propose_job", { card: CARD as unknown as JsonObject })] },
        { error: "the provider is down" },
      ],
      [],
    );
    const result = await scout({
      app: app(setup.folder),
      map: [SCREEN_MAP],
      leads: [LEAD],
      issues: [ISSUE],
      known: [],
      provider,
      tryCard: async () => EYE_DONE,
      limits: { cards: 3 },
    });
    expect(result.cards).toHaveLength(1);
    expect(result.cards[0]?.by).toBe("scout");
    expect(result.why).toContain("the provider is down");
  });

  it("answers cards: [] and a plain why when the turns run out", async () => {
    const setup = argsFor();
    const provider = scriptedProvider([{ toolCalls: [callTool("search_code", { text: "onClick" })] }], []);
    const result = await scout({
      app: app(setup.folder),
      map: [SCREEN_MAP],
      leads: [LEAD],
      issues: [ISSUE],
      known: [],
      provider,
      tryCard: async () => EYE_DONE,
      limits: { cards: 3 },
    });
    expect(result.cards).toEqual([]);
    expect(result.why).toContain("turns");
  });

  it("answers cards: [] and the provider's own words when it fails", async () => {
    const setup = argsFor();
    const provider = scriptedProvider([{ error: "the provider is down" }], []);
    const result = await scout({
      app: app(setup.folder),
      map: [SCREEN_MAP],
      leads: [LEAD],
      issues: [ISSUE],
      known: [],
      provider,
      tryCard: async () => EYE_DONE,
      limits: { cards: 3 },
    });
    expect(result.cards).toEqual([]);
    expect(result.why).toContain("the provider is down");
  });

  it("fences the app's data in the prompt", () => {
    const setup = argsFor();
    const prompt = scoutPrompt({
      app: app(setup.folder),
      map: [SCREEN_MAP],
      leads: [LEAD],
      issues: [ISSUE],
      known: [CARD],
      provider: { id: "fake:scout" } as unknown as ModelProvider,
      tryCard: async () => EYE_DONE,
      limits: { cards: 2 },
    });
    expect(prompt).toContain("```json");
    expect(prompt).toContain('"Page"');
    expect(prompt).toContain("/budget");
    expect(prompt).toContain("at most 2 cards");
    // The cards the app has already are named with their id and their goal.
    expect(prompt).toContain("budget-set-amount");
    expect(prompt).toContain("Change the budgeted amount for Gift to 100");
  });
});
