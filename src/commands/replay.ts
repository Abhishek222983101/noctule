// noctule replay <night>: the second night (SYSTEM-ARCHITECTURE §15). Every
// route a night opened is pressed again on the app as it is now, key by key.
// No model is asked and no key is needed: this file and everything it loads
// can't reach one, and a test holds it to that.
// When the old keys don't finish the job, the page may only have grown a new
// button on the way. So the page is walked again before anyone is alarmed.
// Exit 0 every job can still be finished, 1 one can't or could not be tried,
// 2 asked wrongly.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type BrowserOptions, openBrowser, openPage } from "../bench/browser.ts";
import { runGit } from "../bench/git.ts";
import { type App, loadApp } from "../jobs/app.ts";
import type { JobCard } from "../jobs/card.ts";
import { type KnownRoute, knownRoutes } from "../night/routes.ts";
import { type SweepResult, sweep } from "../senses/job.ts";
import { expandKeys, replay } from "../senses/replay.ts";
import { SWEEP_LIMITS } from "../senses/sweep.ts";
import { resolveApp } from "./apps.ts";
import { readOptions } from "./options.ts";

type Out = (line: string) => void;
type State = "works" | "moved" | "locked_out" | "unclear";
type Answer = {
  job: string;
  goal: string;
  state: State;
  sentence: string;
  lastGood: string;
  route: string[];
  ms: number;
};

export type ReplayDeps = {
  press?: (route: KnownRoute, app: App) => Promise<{ ok: boolean; sentence: string }>;
  walk?: (card: JobCard, app: App) => Promise<Pick<SweepResult, "result" | "sentence" | "route">>;
};

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// A browser of its own on untouched data, for each look.
async function fresh<T>(
  app: App,
  card: JobCard,
  look: (page: Parameters<typeof replay>[0]) => Promise<T>,
): Promise<T> {
  const options: BrowserOptions = {
    ...(app.profile === undefined ? {} : { profile: app.profile }),
    ...(app.channel === undefined ? {} : { channel: app.channel }),
  };
  const browser = await openBrowser(options);
  try {
    await openPage(browser.page, new URL(card.start, app.url).toString(), card.ready);
    return await look(browser.page);
  } finally {
    await browser.close();
  }
}

const press = (route: KnownRoute, app: App): Promise<{ ok: boolean; sentence: string }> =>
  fresh(app, route.card, (page) => replay(page, route.card, route.keys));
const walk = (card: JobCard, app: App): Promise<SweepResult> =>
  fresh(app, card, (page) => sweep(page, card, app.shortcuts, SWEEP_LIMITS));

const FROM_WALK: Record<string, State> = { finished: "moved", unclear: "unclear" };

async function again(route: KnownRoute, app: App, deps: ReplayDeps): Promise<Answer> {
  const began = Date.now();
  const answer = (state: State, sentence: string, keys = route.keys): Answer => ({
    job: route.job,
    goal: route.card.goal,
    state,
    sentence,
    lastGood: route.commit,
    route: keys,
    ms: Date.now() - began,
  });
  try {
    const pressed = await (deps.press ?? press)(route, app);
    if (pressed.ok) return answer("works", pressed.sentence);
    const walked = await (deps.walk ?? walk)(route.card, app);
    return answer(FROM_WALK[walked.result] ?? "locked_out", walked.sentence, walked.route ?? route.keys);
  } catch (error) {
    return answer("unclear", `it could not be tried: ${words(error)}`);
  }
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

function lineOf(answer: Answer): string {
  const keys = expandKeys(answer.route).length;
  const said: Record<State, string> = {
    works: `still works, the same ${keys} keys`,
    moved: `still works, by a new way: ${keys} keys now`,
    locked_out: `LOCKED OUT AGAIN. ${answer.sentence} Last seen working at commit ${answer.lastGood.slice(0, 7) || "unknown"}.`,
    unclear: `unclear. ${answer.sentence}`,
  };
  return `${answer.job}: ${said[answer.state]} (${seconds(answer.ms)})`;
}

// Which code is being served, when the app's folder is here to ask.
async function commitOf(folder: string | undefined): Promise<string | null> {
  if (folder === undefined) return null;
  try {
    return (await runGit(folder, ["rev-parse", "HEAD"])).trim();
  } catch {
    return null;
  }
}

type Asked = { night: string; app: App; routes: KnownRoute[] };

function askedOf(argv: string[]): Asked | { problem: string } {
  const asked = readOptions(argv, {
    command: "replay",
    values: ["--app", "--url"],
    words: { max: 1, name: "night folder" },
  });
  if ("problem" in asked) return asked;
  const night = asked.words[0];
  const name = asked.values.get("--app");
  if (night === undefined || name === undefined) {
    return {
      problem: "noctule replay needs a night and its app: noctule replay runs/<night> --app <app>.",
    };
  }
  if (!existsSync(night)) return { problem: `noctule replay: there is no folder ${night}.` };
  const found = resolveApp(name);
  if ("problem" in found) return { problem: `noctule replay: ${found.problem}` };
  try {
    const app = loadApp(found.folder);
    const url = asked.values.get("--url");
    return {
      night: resolve(night),
      app: url === undefined ? app : { ...app, url },
      routes: knownRoutes(night),
    };
  } catch (error) {
    return { problem: `noctule replay: ${words(error)}` };
  }
}

export async function run(argv: string[], out: Out, deps: ReplayDeps = {}): Promise<number> {
  const asked = askedOf(argv);
  if ("problem" in asked) {
    out(asked.problem);
    return 2;
  }
  const { night, app, routes } = asked;
  if (routes.length === 0) {
    out("noctule replay: that night opened no route, so there is nothing to press again.");
    return 2;
  }
  const began = new Date();
  const answers: Answer[] = [];
  for (const route of routes) {
    const answer = await again(route, app, deps);
    answers.push(answer);
    out(lineOf(answer));
  }
  const ms = Date.now() - began.getTime();
  const fine = answers.filter((one) => one.state === "works" || one.state === "moved").length;
  out(
    `${fine} of ${answers.length} jobs can still be finished without a mouse. ${seconds(ms)}, no model, $0.00.`,
  );
  const folder = join(night, "replays");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${began.toISOString().replace(/[:.]/g, "-")}.json`);
  const page = {
    began: began.toISOString(),
    ms,
    url: app.url,
    commit: await commitOf(app.bench?.folder),
    modelCalls: 0,
    costUsd: 0,
    answers,
  };
  writeFileSync(file, `${JSON.stringify(page, null, 2)}\n`);
  out(`Written to ${file}`);
  return fine === answers.length ? 0 : 1;
}
