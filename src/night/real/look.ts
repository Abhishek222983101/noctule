// Part 5.3b, the look half: the parts of the night that only look at the app.
// One job is eyed, swept and listened to on the untouched app, the map of the
// screens is drawn, and a found route is replayed. Every run starts from fresh
// starting data (the profile copy that openBrowser makes, or the app's fresh
// start for the listener), every result is plain JSON, and every evidence path
// is relative to the night folder. Files as SYSTEM-ARCHITECTURE section 17:
// jobs/<job>/before/{eye.png,sweep.json,ear.jsonl} and map/<screen>-<when>.json.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import type { ModelProvider } from "@future-agi/omega-core";
import type { Bench } from "../../bench/bench.ts";
import {
  type BenchBrowser,
  type BrowserOptions,
  isBenchFault,
  openBrowser,
  openPage,
} from "../../bench/browser.ts";
import { earProvider } from "../../brain/provider.ts";
import { sessionName } from "../../canon.ts";
import type { App } from "../../jobs/app.ts";
import { type JobCard, loadCards } from "../../jobs/card.ts";
import { type MapLimits, mapScreen, type Screen } from "../../map/map.ts";
import { type EarResult, listen } from "../../senses/ear/ear.ts";
import type { OpenListener, OpenOptions } from "../../senses/ear/listener.ts";
import { openOrca } from "../../senses/ear/orca.ts";
import { look } from "../../senses/eye.ts";
import { type SweepResult, sweep } from "../../senses/job.ts";
import { replay } from "../../senses/replay.ts";
import { type Stop, SWEEP_LIMITS } from "../../senses/sweep.ts";
import type { Listened, NightParts, Seen, Swept } from "../parts.ts";
import type { Place } from "../place.ts";
import { writeRoute } from "./checks.ts";

// A fault of the bench itself is tried again; anything else is the app's doing
// and is thrown at once. At most three attempts in all.
const BENCH_TRIES = 3;
// One listening, and once more when the box died or the listening came back
// unclear. After that the result is unclear with the reason.
const EAR_ATTEMPTS = 2;
// A fault of the box, Orca or the model is no listening. One is forgiven.
const EAR_FAULTS = 1;
// How far the map tours a screen: the values tests/map.real.ts measured the
// real map with (160 parts).
const MAP_LIMITS: MapLimits = { clicks: 12, tabs: 400, arrows: 40 };

function plain(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function retryBench<T>(run: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < BENCH_TRIES; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (!isBenchFault(error)) throw error;
      last = error;
    }
  }
  throw last;
}

// Writes a JSON file atomically, so a run cut in the middle never leaves a
// half-written one behind.
export function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temp, file);
}

// Evidence paths are relative to the night folder, never absolute.
export function rel(night: string, file: string): string {
  return relative(night, file).split("\\").join("/");
}

// The browser options that start every run from the same data: a fresh copy of
// the saved profile when there is one.
export function profileOf(app: App): BrowserOptions {
  return {
    ...(app.profile === undefined ? {} : { profile: app.profile }),
    ...(app.channel === undefined ? {} : { channel: app.channel }),
  };
}

// The last ten phrases: the night quotes what was heard, not the whole walk.
function lastTen(phrases: string[]): string[] {
  return phrases.slice(-10);
}

// One stop's phrase, the way a listener would say it: name, then role.
function phraseOf(stop: Stop): string {
  return [stop.name, stop.role].filter((word) => word !== "").join(", ");
}

function recordPhrases(record: string): string[] {
  if (!existsSync(record)) return [];
  return readFileSync(record, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      try {
        return (JSON.parse(line) as { said?: string }).said ?? "";
      } catch {
        return "";
      }
    })
    .filter((said) => said !== "");
}

// A record file left over from a cut-off run is moved aside, never mixed with
// this run's listening: ear.cut-1.jsonl, ear.cut-2.jsonl, and so on.
function moveAside(record: string, finished: string): void {
  if (!existsSync(record)) return;
  for (let cut = 1; ; cut += 1) {
    const aside = finished.replace(/\.jsonl$/, `.cut-${cut}.jsonl`);
    if (!existsSync(aside)) {
      renameSync(record, aside);
      return;
    }
  }
}

// before/ is what was there before a line changed. A second look at the
// same job, after a fix, writes after/, and further looks write
// after/sweep-2.json and the like, so an earlier answer is never overwritten.
function evidenceFile(place: Place, card: JobCard, name: string): string {
  const first = join(place.night, "jobs", card.id, "before", name);
  if (!existsSync(first)) return first;
  const after = join(place.night, "jobs", card.id, "after", name);
  if (!existsSync(after)) return after;
  for (let n = 2; ; n += 1) {
    const again = after.replace(/(\.[a-z]+)$/, `-${n}$1`);
    if (!existsSync(again)) return again;
  }
}

// The provider the Ear thinks with. The key comes from the place's own
// environment first, so a night can run with keys the process never had.
function earModel(place: Place, card: JobCard): ModelProvider {
  const choice = place.config.models.ear;
  const key = place.env[choice.keyEnv] ?? process.env[choice.keyEnv];
  if (key === undefined) {
    throw new Error(`environment variable ${choice.keyEnv} is not set, so the Ear has no key`);
  }
  const had = process.env[choice.keyEnv];
  process.env[choice.keyEnv] = key;
  try {
    return earProvider(
      { id: "noctule:ear", baseUrl: choice.baseUrl, model: choice.model, keyEnv: choice.keyEnv },
      sessionName(basename(place.night), card.id, 1),
    );
  } finally {
    if (had === undefined) delete process.env[choice.keyEnv];
    else process.env[choice.keyEnv] = had;
  }
}

// The calls look makes outside itself. Tests replace them; the night runs the
// defaults.
export type LookTools = {
  browser?: (options?: BrowserOptions) => Promise<BenchBrowser>;
  look?: typeof look;
  sweep?: typeof sweep;
  listen?: typeof listen;
  openListener?: OpenListener;
  provider?: (card: JobCard) => ModelProvider;
  map?: typeof mapScreen;
  replay?: typeof replay;
};

export type LookParts = Pick<NightParts, "eye" | "sweep" | "ear" | "map" | "replay">;

// The Eye: can a person who only clicks finish the job? The senses' look()
// runs the whole mouse flow; the night keeps the finished picture as
// before/eye.png, as section 17 names it.
async function eyePart(place: Place, tools: Required<LookTools>, card: JobCard): Promise<Seen> {
  return retryBench(async () => {
    const folder = join(place.night, "jobs", card.id, "before");
    const taken = await tools.look(card, place.app, { shots: folder });
    const finished = join(folder, "after.png");
    const picture = evidenceFile(place, card, "eye.png");
    if (existsSync(finished)) renameSync(finished, picture);
    rmSync(join(folder, "before.png"), { force: true });
    return {
      ok: taken.result === "finished",
      sentence: taken.sentence,
      evidence: existsSync(picture) ? [rel(place.night, picture)] : [],
    };
  });
}

// The sweep: can any key reach the control and finish the job? A fresh page,
// the senses' sweep, and the whole answer written to before/sweep.json.
// reached_but_silent is said as "silent"; the route is the sweep's own, and
// empty when it never finished the job.
async function sweepPart(
  place: Place,
  bench: Bench,
  tools: Required<LookTools>,
  card: JobCard,
): Promise<Swept> {
  return retryBench(async () => {
    const url = new URL(card.start, place.app.url).toString();
    const browser = await tools.browser(profileOf(place.app));
    let walked: SweepResult;
    try {
      await openPage(browser.page, url, card.ready);
      walked = await tools.sweep(browser.page, card, place.app.shortcuts, SWEEP_LIMITS);
    } finally {
      await browser.close();
    }
    const file = evidenceFile(place, card, "sweep.json");
    writeJson(file, walked);
    // The first sweep of a job, on the untouched app, writes the card the
    // earlier routes replay with (without the variation), and, when the job
    // was finished by keys, the route the app's own checks replay later.
    const untouched = file === join(place.night, "jobs", card.id, "before", "sweep.json");
    if (untouched) {
      const { variation: _leftOut, ...withoutVariation } = card;
      writeJson(join(place.night, "jobs", card.id, "card.json"), withoutVariation);
    }
    if (untouched && walked.result === "finished") {
      writeRoute(place, card.id, walked.route ?? [], (await bench.current()).commit);
    }
    return {
      result: walked.result === "reached_but_silent" ? "silent" : walked.result,
      sentence: walked.sentence,
      heard: lastTen(walked.heard.map(phraseOf).filter((phrase) => phrase !== "")),
      route: walked.route ?? [],
      evidence: [rel(place.night, file)],
    };
  });
}

// What was heard: the listening's own phrases, or this run's record when the
// listening passed none on. The cut-off record was moved aside, so it never
// mixes in.
const heardFrom = (said: EarResult, record: string): string[] =>
  lastTen(said.phrases.length > 0 ? said.phrases : recordPhrases(record));

// The evidence of a listening: the record itself, or, when the last attempt
// never wrote one, the newest record this run moved aside.
function recordEvidence(place: Place, record: string): string[] {
  if (existsSync(record)) return [rel(place.night, record)];
  let newest: string | undefined;
  for (let cut = 1; ; cut += 1) {
    const aside = record.replace(/\.jsonl$/, `.cut-${cut}.jsonl`);
    if (!existsSync(aside)) break;
    newest = aside;
  }
  return newest === undefined ? [] : [rel(place.night, newest)];
}

// The Ear: one Orca box, one listening. finished and stuck go on only when the
// listener's claim agreed with what happened; a dead box is given one new box,
// and anything still unclear comes back unclear with the reason.
async function earPart(place: Place, tools: Required<LookTools>, card: JobCard): Promise<Listened> {
  // Written under another name until the listening is over: a night cut off in
  // the middle must find no finished recording here, or its next one would be
  // filed as what was heard after a fix.
  const finished = evidenceFile(place, card, "ear.jsonl");
  const record = finished.replace(/\.jsonl$/, ".part.jsonl");
  const evidence = (): string[] => {
    if (existsSync(record)) renameSync(record, finished);
    return recordEvidence(place, finished);
  };
  mkdirSync(dirname(record), { recursive: true });
  const options: OpenOptions = {
    url: new URL(card.start, place.app.url).toString(),
    ready: card.ready.text,
    prepare: card.prepare ?? [],
    card,
    // The listener runs Firefox in its own box and cannot use a Chromium
    // profile: with a fresh start it gets fresh, never the profile.
    ...(place.app.fresh !== undefined
      ? { fresh: place.app.fresh }
      : place.app.profile === undefined
        ? {}
        : { profile: place.app.profile }),
    record,
  };
  let reason = "";
  // What this run heard, attempt by attempt; each attempt's record was
  // moved aside before the next, so none of it mixes in.
  const phrases: string[] = [];
  let doneBefore = false;
  let wrongTwice = false;
  let faults = 0;
  // One fault gives its attempt back; the next one is counted like any other.
  const forgiven = (): number => {
    faults += 1;
    return faults <= EAR_FAULTS ? 1 : 0;
  };
  for (let attempt = 0; attempt < EAR_ATTEMPTS; attempt += 1) {
    try {
      // Every attempt has its own record file: what an earlier listening
      // left behind is moved aside, never mixed with this one.
      moveAside(record, finished);
      const listener = await tools.openListener(options);
      let said: EarResult;
      try {
        said = await tools.listen({
          card,
          listener,
          provider: tools.provider(card),
          shortcuts: place.app.shortcuts.map((shortcut) => shortcut.key),
          finished: async () => (await listener.finished()).ok,
          doneBefore,
        });
        wrongTwice = doneBefore && said.wrongDone === true && said.heardAll === true;
        doneBefore = said.wrongDone === true;
      } finally {
        await listener.close();
      }
      phrases.push(...heardFrom(said, record));
      // unclear and gave_up are listened to once more; only a finished or
      // stuck listening whose claim held ends the part at once.
      if (said.result === "unclear" || said.result === "gave_up") {
        reason = said.why === "" ? "the listening came back unclear" : said.why;
        if (said.broken === true) attempt -= forgiven();
        continue;
      }
      // finished and stuck go on only when the claim agreed with what
      // happened; anything else is unclear.
      if (said.result === "finished" && said.agreed) {
        return {
          result: "finished",
          says: said.claim,
          heard: heardFrom(said, record),
          evidence: evidence(),
        };
      }
      if (said.result === "stuck" && said.agreed) {
        return {
          result: "stuck",
          says: said.claim,
          heard: heardFrom(said, record),
          evidence: evidence(),
        };
      }
      return {
        result: "unclear",
        says:
          said.claim === ""
            ? "the listener said nothing that held"
            : `the listener said "${said.claim}", and that did not hold`,
        heard: heardFrom(said, record),
        evidence: evidence(),
      };
    } catch (error) {
      reason = plain(error);
      phrases.push(...recordPhrases(record));
      attempt -= forgiven();
    }
  }
  // Two listeners, each from a fresh page, believed they had done it, and after
  // a reload it was not done. Nothing on the page told them so.
  if (wrongTwice) {
    return {
      result: "stuck",
      says: "Two listeners said it was done, one after the other. After a reload nothing had changed, and the page never said so.",
      heard: lastTen(phrases),
      evidence: evidence(),
    };
  }
  return {
    result: "unclear",
    says: reason === "" ? "the listening came back unclear" : reason,
    heard: lastTen(phrases),
    evidence: evidence(),
  };
}

// The screens of the app's cards: one per distinct start page, the first
// card's ready text and prepare steps standing for the page.
export function screensOf(cards: JobCard[]): Screen[] {
  const screens = new Map<string, Screen>();
  for (const card of cards) {
    // Two cards that start on the same page but need different prepare
    // steps are two screens: the map brings each up its own way.
    const key = `${card.start}\n${JSON.stringify(card.prepare ?? [])}`;
    if (screens.has(key)) continue;
    screens.set(key, {
      path: card.start,
      ready: card.ready,
      ...(card.prepare === undefined ? {} : { prepare: card.prepare }),
    });
  }
  return [...screens.values()];
}

// A screen's file name: the start path with slashes turned to hyphens.
function screenName(path: string): string {
  const name = path
    .split("/")
    .filter((part) => part !== "")
    .join("-")
    .toLowerCase();
  const clean = name.replace(/[^a-z0-9-]/g, "-");
  return clean === "" ? "root" : clean;
}

// The map: every screen of the app's cards, lit and dark summed over them,
// each screen's own answer written to map/<screen>-<when>.json.
async function mapPart(
  place: Place,
  tools: Required<LookTools>,
  when: "before" | "after",
): Promise<{ lit: number; dark: number; evidence: string[] }> {
  const cards = loadCards(join(place.appFolder, "jobs"));
  let lit = 0;
  let dark = 0;
  const evidence: string[] = [];
  const used = new Map<string, number>();
  for (const screen of screensOf(cards)) {
    // Two screens can share a start page with different prepare steps: the
    // second one's file is named root-2, the third root-3, and so on.
    const base = screenName(screen.path);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    const mapped = await retryBench(() => tools.map(place.app, screen, MAP_LIMITS));
    const file = join(place.night, "map", `${n === 1 ? base : `${base}-${n}`}-${when}.json`);
    writeJson(file, mapped);
    lit += mapped.lit;
    dark += mapped.dark;
    evidence.push(rel(place.night, file));
  }
  return { lit, dark, evidence };
}

// The replay: the route's keys, as the sweep wrote them out, pressed on a
// fresh page, then the finished() rule.
async function replayPart(
  place: Place,
  tools: Required<LookTools>,
  card: JobCard,
  route: string[],
): Promise<Seen> {
  return retryBench(async () => {
    const url = new URL(card.start, place.app.url).toString();
    const browser = await tools.browser(profileOf(place.app));
    try {
      await openPage(browser.page, url, card.ready);
      const outcome = await tools.replay(browser.page, card, route);
      return { ok: outcome.ok, sentence: outcome.sentence, evidence: [] };
    } finally {
      await browser.close();
    }
  });
}

// The parts that only look. `bench` is accepted so every part of the night is
// made the same way; looking runs on the app's own address, never on a
// checked-out commit.
export function lookParts(place: Place, bench: Bench, tools: LookTools = {}): LookParts {
  const all: Required<LookTools> = {
    browser: tools.browser ?? openBrowser,
    look: tools.look ?? look,
    sweep: tools.sweep ?? sweep,
    listen: tools.listen ?? listen,
    openListener: tools.openListener ?? openOrca,
    provider: tools.provider ?? ((card: JobCard) => earModel(place, card)),
    map: tools.map ?? mapScreen,
    replay: tools.replay ?? replay,
  };
  return {
    eye: (card: JobCard) => eyePart(place, all, card),
    sweep: (card: JobCard) => sweepPart(place, bench, all, card),
    ear: (card: JobCard) => earPart(place, all, card),
    map: (when: "before" | "after") => mapPart(place, all, when),
    replay: (card: JobCard, route: string[]) => replayPart(place, all, card, route),
  };
}
