// Part 5.3b: the checks that prove a fix. The diff is scanned for dodges
// first: one dodge is a failure with its own reason, and no other check runs.
// Otherwise the first four checks, the picture check and the app's own checks
// all run on the fix's commit, through the bench, with the routes opened
// earlier tonight replayed. The commit before the fix is the merge base of the
// fix and the configured base. Every answer lands in try-<n>/checks.json, and
// the send-back names what failed in words, never the variation's row or
// value: the variation check's own sentence is the only thing copied.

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
import { parseAddress } from "../../jobs/address.ts";
import { type JobCard, loadCards } from "../../jobs/card.ts";
import { runMouse } from "../../jobs/steps.ts";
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

// One paragraph, in words, for Tirion: what failed, and what never ran. Only
// the results' own sentences come through, so the variation's row and value
// never do.
function reasonFor(results: CheckResult[], notRun: CheckId[]): string {
  const parts = results
    .filter((result) => result.state !== "passed")
    .map((result) => `${result.check}: ${result.sentence}`);
  if (notRun.length > 0) parts.push(`not run: ${notRun.join(", ")}`);
  return parts.length === 0 ? "every check passed" : `${parts.join(". ")}.`;
}

function dodgeReason(found: Dodge[]): string {
  const list = found.map((dodge) => `${dodge.sentence} (${dodge.file}:${dodge.line})`);
  return `the diff dodges the checks: ${list.join("; ")}.`;
}

// Writes try-<n>/checks.json with the commit, and answers with evidence paths
// relative to the night folder.
async function settled(
  place: Place,
  folder: string,
  commit: string,
  results: CheckResult[],
  verdict: Checked["verdict"],
  reason: string,
): Promise<Checked> {
  const checked: Checked = {
    results: results.map((result) => ({
      ...result,
      evidence: result.evidence.map((file) => rel(place.night, file)),
    })),
    verdict,
    reason,
  };
  writeJson(join(folder, "checks.json"), { commit, results: checked.results });
  return checked;
}

// One fresh page on untouched starting data, ready text waited for. With
// prepare, the card's prepare steps run here, once per try; without, the
// sweep itself runs them.
async function freshPage(
  place: Place,
  tools: Required<CheckTools>,
  card: JobCard,
  withPrepare: boolean,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const browser = await tools.browser(profileOf(place.app));
  try {
    await openPage(browser.page, new URL(card.start, place.app.url).toString(), card.ready);
    if (withPrepare) await runMouse(browser.page, card.prepare ?? []);
    return { page: browser.page, close: browser.close };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

// The route replayer the app's own checks use: the route goes in as one
// compact string, the job's own finished() rule decides.
function routeReplayer(
  place: Place,
  routes: { job: string; route: string }[],
): (route: string) => Promise<{ ok: boolean; sentence: string }> {
  const byRoute = new Map(routes.map((entry) => [entry.route, entry]));
  const cards = loadCards(join(place.appFolder, "jobs"));
  return async (route: string): Promise<{ ok: boolean; sentence: string }> => {
    const entry = byRoute.get(route);
    const card = cards.find((known) => known.id === entry?.job);
    if (card === undefined) {
      return { ok: false, sentence: `no job is known for the route "${route}"` };
    }
    const browser = await openBrowser(profileOf(place.app));
    try {
      await openPage(browser.page, new URL(card.start, place.app.url).toString(), card.ready);
      return await replay(browser.page, card, expandKeys(route.split(/\s+/)));
    } finally {
      await browser.close();
    }
  };
}

export function checkParts(
  place: Place,
  bench: Bench,
  routes: { job: string; route: string }[],
  tools: CheckTools = {},
): {
  check: (card: JobCard, commit: string, swept: { route: string[] }, tryNumber?: number) => Promise<Checked>;
} {
  const all: Required<CheckTools> = {
    git: tools.git ?? ((args: string[]) => git(place.work, args)),
    browser: tools.browser ?? openBrowser,
    openListener: tools.openListener ?? openOrca,
    dodges: tools.dodges ?? dodges,
    firstFour: tools.firstFour ?? runFirstFour,
    looksSame: tools.looksSame ?? looksSame,
    ownTests: tools.ownTests ?? ownTests,
    replayRoute: tools.replayRoute ?? routeReplayer(place, routes),
  };

  // Checks one try of one job on one commit. The route comes from the fix's
  // own sweep on this commit.
  const check = async (
    card: JobCard,
    commit: string,
    swept: { route: string[] },
    tryNumber = 1,
  ): Promise<Checked> => {
    const folder = tryFolder(place, card.id, tryNumber);
    try {
      const before = (await all.git(["merge-base", place.config.base, commit])).trim();
      const diff = await all.git(["diff", `${before}..${commit}`]);
      const found = all.dodges(diff);
      if (found.length > 0) {
        return await settled(place, folder, commit, [], "failed", dodgeReason(found));
      }
      return await bench.at(commit, async () => {
        const shots = join(folder, "shots");
        const url = new URL(card.start, place.app.url).toString();
        const shortcuts = place.app.shortcuts;
        const open = (): Promise<{ page: Page; close: () => Promise<void> }> =>
          freshPage(place, all, card, false);
        // The listener cannot use a Chromium profile: with a fresh start it
        // gets fresh, never the profile.
        const first = await all.firstFour({
          ...(swept.route.length > 0
            ? { saved: { card, route: swept.route, open: () => freshPage(place, all, card, true), shots } }
            : {}),
          heard: {
            card,
            url,
            shortcuts,
            open,
            listener: all.openListener,
            listenerOptions: {
              ...(place.app.fresh !== undefined
                ? { fresh: place.app.fresh }
                : place.app.profile === undefined
                  ? {}
                  : { profile: place.app.profile }),
              record: join(folder, "heard-ear.jsonl"),
            },
            shots,
          },
          variation: { card, shortcuts, open, shots },
          redWithout: { card, open, bench, before, shortcuts, shots },
        });
        if (first.verdict !== "passed") {
          return settled(
            place,
            folder,
            commit,
            first.results,
            first.verdict,
            reasonFor(first.results, first.notRun),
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
        const own = await all.ownTests({
          app: { dir: place.work, checks: place.app.checks },
          diff,
          routes,
          replay: all.replayRoute,
          shots,
        });
        const everything = [...first.results, looks, own];
        const failed = everything.some((result) => result.state === "failed");
        const unclear = everything.some((result) => result.state === "unclear");
        return settled(
          place,
          folder,
          commit,
          everything,
          failed ? "failed" : unclear ? "unclear" : "passed",
          reasonFor(everything, []),
        );
      });
    } catch (error) {
      if (isBenchFault(error)) throw error;
      const why = error instanceof Error ? error.message : String(error);
      return settled(place, folder, commit, [], "unclear", `the checks could not run: ${why}.`);
    }
  };
  return { check };
}
