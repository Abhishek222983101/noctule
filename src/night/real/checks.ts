// Part 5.3b: the checks that prove a fix. The diff is scanned for dodges
// first: one dodge is a failure with its own reason, and no other check runs.
// Otherwise the first four checks, the picture check and the app's own checks
// all run on the fix's commit. The bench is not switched here: red_without and
// looks_same call bench.at(before) themselves, and one return file cannot hold
// two places — so the working copy must already stand on the commit, and the
// bench must prove it serves the changed files. The commit before the fix is
// the merge base of the fix and the configured base; the try number comes from
// the commit's own "Noctule-Try: <job>/<try>.<round>" trailer, try-1 without
// one. Every answer lands in try-<n>/checks.json with the commit and the
// route, and the send-back names what failed in the checks' own plain words,
// never the variation's row or value: the variation check's own sentence is
// the only thing copied.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import type { Bench } from "../../bench/bench.ts";
import {
  type BenchBrowser,
  type BrowserOptions,
  isBenchFault,
  openBrowser,
  openPage,
} from "../../bench/browser.ts";
import { git } from "../../bench/git.ts";
import { CHECKS } from "../../canon.ts";
import { parseAddress } from "../../jobs/address.ts";
import { type JobCard, loadCards, parseCard } from "../../jobs/card.ts";
import { variationCard } from "../../jobs/views.ts";
import { type Dodge, dodges } from "../../referee/dodges.ts";
import { type FirstFour, type FirstFourInput, runFirstFour } from "../../referee/first.ts";
import { type LooksSameInput, looksSame } from "../../referee/looksSame.ts";
import { type OwnTestsInput, ownTests } from "../../referee/ownTests.ts";
import type { CheckId, CheckResult } from "../../referee/result.ts";
import type { OpenListener } from "../../senses/ear/listener.ts";
import { openOrca } from "../../senses/ear/orca.ts";
import { expandKeys, replay } from "../../senses/replay.ts";
import type { Checked } from "../parts.ts";
import { type Place, tryFolder } from "../place.ts";
import { profileOf, rel, writeJson } from "./look.ts";

function plain(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The calls checks make outside themselves. Tests replace them; the night
// runs the defaults.
export type CheckTools = {
  git?: (args: string[]) => Promise<string>;
  browser?: (options?: BrowserOptions) => Promise<BenchBrowser>;
  openListener?: OpenListener;
  dodges?: (diff: string) => Dodge[];
  firstFour?: (input: FirstFourInput) => Promise<FirstFour>;
  looksSame?: (input: LooksSameInput) => Promise<CheckResult>;
  ownTests?: (input: OwnTestsInput) => Promise<CheckResult>;
  replayRoute?: (route: string) => Promise<{ ok: boolean; sentence: string }>;
};

// The checks' plain words, for the person reading the send-back.
const PLAIN = new Map<string, string>(CHECKS.map((check) => [check.id, check.question]));
const plainWord = (id: string): string => PLAIN.get(id) ?? id;

// One paragraph, in words, for Tirion: what failed, each check in its own
// plain words, and what never ran. Only the results' own sentences come
// through, so the variation's row and value never do.
function reasonFor(results: CheckResult[], notRun: CheckId[]): string {
  const parts = results
    .filter((result) => result.state !== "passed")
    .map((result) => `${plainWord(result.check)} ${result.sentence}`);
  if (notRun.length > 0) {
    parts.push(`these were not run: ${notRun.map((id) => plainWord(id)).join("; ")}`);
  }
  return parts.length === 0 ? "every check passed" : parts.join(" ");
}

// A check answer must name a canon check, a state the canon knows, and the
// files its proof lives in; anything else is an answer of nothing.
function isValidResult(value: unknown): value is CheckResult {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Partial<CheckResult>;
  return (
    CHECKS.some((one) => one.id === row.check) &&
    (row.state === "passed" || row.state === "failed" || row.state === "unclear") &&
    Array.isArray(row.evidence)
  );
}

function dodgeReason(found: Dodge[]): string {
  const list = found.map((dodge) => `${dodge.sentence} (${dodge.file}:${dodge.line})`);
  return `the diff dodges the checks: ${list.join("; ")}.`;
}

// The try number from the fix commit's own message: its trailer says
// "Noctule-Try: <job>/<try>.<round>". Without the trailer, this is try 1.
function tryOf(message: string): number {
  const line = message.split("\n").find((line) => line.startsWith("Noctule-Try:"));
  const found = line?.match(/Noctule-Try:\s*\S+\/(\d+)\.\d+/) ?? null;
  return found === null ? 1 : Number(found[1]);
}

// Writes try-<n>/checks.json with the commit and the route, and answers with
// evidence paths relative to the night folder.
async function settled(
  place: Place,
  folder: string,
  commit: string,
  route: string[],
  results: CheckResult[],
  verdict: Checked["verdict"],
  reason: string,
): Promise<Checked> {
  const checked: Checked = {
    results: results.map((result) => ({
      ...result,
      // An answer of nothing has no evidence list to make relative.
      evidence: (Array.isArray(result.evidence) ? result.evidence : []).map((file) => rel(place.night, file)),
    })),
    verdict,
    reason,
  };
  writeJson(join(folder, "checks.json"), {
    commit,
    route,
    results: checked.results,
    verdict,
    reason,
  });
  return checked;
}

// One fresh page on untouched starting data, ready text waited for. The
// card's prepare is not run here: replay() opens the page again and runs the
// prepare steps itself.
async function freshPage(
  place: Place,
  tools: Required<CheckTools>,
  card: JobCard,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const browser = await tools.browser(profileOf(place.app));
  try {
    await openPage(browser.page, new URL(card.start, place.app.url).toString(), card.ready);
    return { page: browser.page, close: browser.close };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

// The routes opened earlier tonight, read from the night folder at each
// check: a list in memory is gone after a restart. Every jobs/<job>/route.json
// counts, in the format of DATA-MODEL section 4. A route goes out as JSON
// text, so entries with spaces ("Tab x 3", a typed word) survive the trip.
export function readRoutes(place: Place): { job: string; route: string; commit: string }[] {
  const jobsFolder = join(place.night, "jobs");
  if (!existsSync(jobsFolder)) return [];
  const routes: { job: string; route: string; commit: string }[] = [];
  for (const job of readdirSync(jobsFolder)) {
    const file = join(jobsFolder, job, "route.json");
    if (!existsSync(file)) continue;
    // A route.json that cannot be read is never passed over in silence: the
    // check comes back unclear with the file named.
    let saved: { job?: unknown; keys?: unknown; commit?: unknown };
    try {
      saved = JSON.parse(readFileSync(file, "utf8")) as typeof saved;
    } catch (error) {
      throw new Error(`the route file ${file} cannot be read: ${plain(error)}`);
    }
    if (!Array.isArray(saved.keys)) {
      throw new Error(`the route file ${file} has no keys in it`);
    }
    const name = typeof saved.job === "string" ? saved.job : job;
    // The route text names the job it belongs to, so two jobs with the same
    // keys never get mixed up on the way back.
    routes.push({
      job: name,
      route: JSON.stringify({ job: name, keys: saved.keys }),
      commit: typeof saved.commit === "string" ? saved.commit : "",
    });
  }
  return routes;
}

// One route opened earlier tonight, for the wiring at a merge and for the
// sweep part when an untouched app's job was finished by keys. DATA-MODEL
// section 4's arrives is not known here and is left out.
export function writeRoute(place: Place, job: string, route: string[], commit: string): void {
  writeJson(join(place.night, "jobs", job, "route.json"), {
    job,
    keys: route,
    commit,
    made: new Date().toISOString(),
  });
}

// The card of an earlier job: the sweep part writes jobs/<job>/card.json at
// its first call, without the variation; when it is not there, the app's
// folder has the card. The clean-up lane's coverage replay uses it too.
export function cardFor(place: Place, job: string): JobCard | undefined {
  const file = join(place.night, "jobs", job, "card.json");
  if (existsSync(file)) {
    return parseCard(JSON.parse(readFileSync(file, "utf8")), `jobs/${job}/card.json`);
  }
  return loadCards(join(place.appFolder, "jobs")).find((card) => card.id === job);
}

// The route replayer the app's own checks use: the route goes in as the JSON
// text readRoutes produced, which names the job it belongs to, so two jobs
// with the same keys never mix; the job's own card decides the finished()
// rule.
function routeReplayer(place: Place, browser: CheckTools["browser"]): NonNullable<CheckTools["replayRoute"]> {
  return async (route: string) => {
    let named: { job?: unknown; keys?: unknown };
    try {
      named = JSON.parse(route) as typeof named;
    } catch (error) {
      return { ok: false, sentence: `the route is not a route: ${plain(error)}` };
    }
    if (typeof named.job !== "string") {
      return { ok: false, sentence: "the route does not say which job it belongs to" };
    }
    if (!Array.isArray(named.keys)) {
      return { ok: false, sentence: `the route of ${named.job} has no keys in it` };
    }
    const card = cardFor(place, named.job);
    if (card === undefined) {
      return { ok: false, sentence: `no card is known for ${named.job}` };
    }
    const opened = await (browser ?? openBrowser)(profileOf(place.app));
    try {
      await openPage(opened.page, new URL(card.start, place.app.url).toString(), card.ready);
      return await replay(opened.page, card, expandKeys(named.keys));
    } finally {
      await opened.close();
    }
  };
}

// The card of the hidden case, which may start on another page. Without one the
// check itself says that there is none.
const elsewhere = (card: JobCard): JobCard => (card.variation === undefined ? card : variationCard(card));

export function checkParts(
  place: Place,
  bench: Bench,
  tools: CheckTools = {},
): { check: (card: JobCard, commit: string, swept: { route: string[] }) => Promise<Checked> } {
  let earlier: { job: string; route: string }[] = [];
  const all: Required<CheckTools> = {
    git: tools.git ?? ((args: string[]) => git(place.work, args)),
    browser: tools.browser ?? openBrowser,
    openListener: tools.openListener ?? openOrca,
    dodges: tools.dodges ?? dodges,
    firstFour: tools.firstFour ?? runFirstFour,
    looksSame: tools.looksSame ?? looksSame,
    ownTests: tools.ownTests ?? ownTests,
    replayRoute: tools.replayRoute ?? routeReplayer(place, tools.browser),
  };

  // Checks one try of one job on one commit. No bench.at here: the working
  // copy already stands on the commit, and red_without and looks_same switch
  // to the commit before the fix themselves — one return file cannot hold two
  // places. The route comes from the fix's own sweep on this commit.
  const check = async (card: JobCard, commit: string, swept: { route: string[] }): Promise<Checked> => {
    const standing = await bench.current();
    if (standing.commit !== commit) {
      throw new Error(`the bench stands on ${standing.commit}, not on the commit to check, ${commit}`);
    }
    let folder = tryFolder(place, card.id, 1);
    try {
      const tryNumber = tryOf(await all.git(["log", "-1", "--format=%B", commit]));
      folder = tryFolder(place, card.id, tryNumber);
      const before = (await all.git(["merge-base", place.config.base, commit])).trim();
      const changed = (await all.git(["diff", "--name-only", `${before}..${commit}`]))
        .split("\n")
        .filter((file) => file.trim() !== "");
      const served = await bench.serves(changed);
      if (!served.fresh) {
        throw new Error(
          `the bench does not serve the changed files: ${
            served.stale.length === 0 ? "nothing answers" : served.stale.join(", ")
          }`,
        );
      }
      const diff = await all.git(["diff", `${before}..${commit}`]);
      const found = all.dodges(diff);
      if (found.length > 0) {
        return await settled(place, folder, commit, swept.route, [], "failed", dodgeReason(found));
      }
      // The job under check itself is not replayed as an earlier one.
      earlier = readRoutes(place).filter((entry) => entry.job !== card.id);
      const shots = join(folder, "shots");
      const url = new URL(card.start, place.app.url).toString();
      const shortcuts = place.app.shortcuts;
      const open = (): Promise<{ page: Page; close: () => Promise<void> }> => freshPage(place, all, card);
      const first = await all.firstFour({
        ...(swept.route.length > 0 ? { saved: { card, route: swept.route, open, shots } } : {}),
        heard: {
          card,
          url,
          shortcuts,
          open,
          listener: all.openListener,
          listenerOptions: {
            // The listener cannot use a Chromium profile: with a fresh start
            // it gets fresh, never the profile.
            ...(place.app.fresh !== undefined
              ? { fresh: place.app.fresh }
              : place.app.profile === undefined
                ? {}
                : { profile: place.app.profile }),
            record: join(folder, "heard-ear.jsonl"),
          },
          shots,
        },
        variation: { card, shortcuts, open: () => freshPage(place, all, elsewhere(card)), shots },
        redWithout: { card, open, bench, before, shortcuts, shots },
      });
      if (first.verdict !== "passed") {
        return await settled(
          place,
          folder,
          commit,
          swept.route,
          first.results,
          first.verdict,
          reasonFor(first.results, first.notRun),
        );
      }
      // An answer that claims a pass must hold the whole first four: a check
      // that is neither answered nor named as left out did not run, and
      // anything left out is never counted as passed either.
      const answered = new Set(first.results.map((one) => one.check));
      const expected: CheckId[] =
        swept.route.length > 0
          ? ["saved", "heard", "variation", "red_without"]
          : ["heard", "variation", "red_without"];
      const missing = expected.filter((one) => !answered.has(one) && !first.notRun.includes(one));
      if (first.notRun.length > 0 || missing.length > 0) {
        return await settled(
          place,
          folder,
          commit,
          swept.route,
          first.results,
          "unclear",
          `the first four answered a pass, but these did not run: ${[...missing, ...first.notRun].join(", ")}.`,
        );
      }
      const looks = await all.looksSame({
        url,
        ready: card.ready,
        ...(card.prepare === undefined ? {} : { prepare: card.prepare }),
        control: parseAddress(card.target),
        ...(place.app.profile === undefined ? {} : { profile: place.app.profile }),
        bench,
        before,
        fix: commit,
        shots,
      });
      if (!isValidResult(looks)) {
        return await settled(
          place,
          folder,
          commit,
          swept.route,
          first.results,
          "unclear",
          "looks_same answered nothing.",
        );
      }
      const own = await all.ownTests({
        app: { dir: place.work, checks: place.app.checks },
        diff,
        routes: earlier.map(({ job, route }) => ({ job, route })),
        replay: all.replayRoute,
        shots,
      });
      if (!isValidResult(own)) {
        return await settled(
          place,
          folder,
          commit,
          swept.route,
          [...first.results, looks],
          "unclear",
          "own_tests answered nothing.",
        );
      }
      const everything = [...first.results, looks, own];
      const failed = everything.some((result) => result.state === "failed");
      const unclear = everything.some((result) => result.state === "unclear");
      return await settled(
        place,
        folder,
        commit,
        swept.route,
        everything,
        failed ? "failed" : unclear ? "unclear" : "passed",
        reasonFor(everything, []),
      );
    } catch (error) {
      if (isBenchFault(error)) throw error;
      return settled(
        place,
        folder,
        commit,
        swept.route,
        [],
        "unclear",
        `the checks could not run: ${plain(error)}.`,
      );
    }
  };
  return { check };
}
