// The night's real parts, joined: the senses, the checks, Hands, the Gate,
// the crew and the clean-up lane come from their own files. This one adds what
// only the whole night needs: a start on the base branch, room to work, and an
// end that closes everything and never throws.
import { existsSync, statfsSync } from "node:fs";
import { freemem } from "node:os";
import { join } from "node:path";
import type { Bench } from "../bench/bench.ts";
import { branchOf, isClean, safeRef, switchTo } from "../bench/git.ts";
import { LIMITS } from "../canon.ts";
import { createGitHub } from "../gate/github.ts";
import { createSonar } from "../gate/sonar.ts";
import { type NightLog, openLog } from "../log/log.ts";
import { type Crew, type OpenCrewInput, openCrew } from "./crew.ts";
import { openDurable } from "./durable.ts";
import type { NightParts } from "./parts.ts";
import type { Place } from "./place.ts";
import { type CheckTools, checkParts } from "./real/checks.ts";
import { type CleanTools, cleanUp } from "./real/clean.ts";
import { type GateTools, GITHUB_TOKEN, gateParts, SONAR_TOKEN } from "./real/gate.ts";
import { type HandsTools, handsParts } from "./real/hands.ts";
import { type LookTools, lookParts } from "./real/look.ts";
import type { Durable } from "./types.ts";

export type RealTools = CleanTools & {
  // The night command opens one log and one step store and hands them in, so
  // the whole night writes one log. Alone, this file opens its own.
  log?: NightLog;
  durable?: Durable;
  now?: () => Date;
  look?: LookTools;
  checks?: CheckTools;
  hands?: HandsTools;
  gate?: GateTools;
  crew?: Pick<OpenCrewInput, "crashAfter" | "hidden">;
  diskFree?: (path: string) => number;
  memoryFree?: () => number;
};

// On the base branch with nothing unsaved. A cut may have left the working
// copy on a job's own branch: the next step owns that, so it stays as it is.
async function begin(place: Place, bench: Bench): Promise<void> {
  const base = safeRef("begin", place.config.base);
  const branch = await branchOf(place.work);
  if (!branch?.startsWith("noctule/")) {
    if (!(await isClean(place.work))) {
      throw new Error(`begin: ${place.work} is not clean, and unsaved work is never lost`);
    }
    if (branch !== base) await switchTo(place.work, base);
  }
  await bench.serves([]);
}

function freeDisk(path: string): number {
  if (!existsSync(path)) return 0;
  const stats = statfsSync(path);
  return Number(stats.bavail) * Number(stats.bsize);
}

const gb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

function room(place: Place, tools: RealTools): { ok: boolean; sentence: string } {
  const has = [
    { what: "disk", free: (tools.diskFree ?? freeDisk)(place.work), needs: LIMITS.DISK_MIN },
    { what: "memory", free: (tools.memoryFree ?? freemem)(), needs: LIMITS.RAM_MIN },
  ];
  const short = has.filter((one) => one.free < one.needs);
  if (short.length === 0) {
    return {
      ok: true,
      sentence: `room to run: ${has.map((one) => `${gb(one.free)} of ${one.what}`).join(", ")}.`,
    };
  }
  const said = short.map(
    (one) => `free ${one.what} ${gb(one.free)}, less than the ${gb(one.needs)} a night needs`,
  );
  return { ok: false, sentence: `${said.join("; ")}.` };
}

// The crew is opened on its first handoff: a night that ends before its first
// job never needs it.
function lazyCrew(open: () => Promise<Crew>): { get: () => Promise<Crew>; close: () => Promise<void> } {
  let opening: Promise<Crew> | undefined;
  return {
    get: () => {
      opening ??= open();
      return opening;
    },
    close: async () => {
      const crew = await opening?.catch(() => undefined);
      await crew?.close();
    },
  };
}

export function realParts(place: Place, bench: Bench, tools: RealTools = {}): NightParts {
  const now = tools.now ?? (() => new Date());
  const log = tools.log ?? openLog(join(place.night, "night.jsonl"), now);
  const durable = tools.durable ?? openDurable({ stateDir: join(place.night, "state"), log, now });
  const { repo, sonar: project } = place.config;
  const sonarToken = place.env[SONAR_TOKEN];
  const github =
    tools.gate?.github ?? createGitHub({ repo, token: place.env[GITHUB_TOKEN] ?? "", allowed: [repo] });
  const sonar =
    tools.gate?.sonar ??
    createSonar({ ...project, ...(sonarToken === undefined ? {} : { token: sonarToken }) });
  const look = lookParts(place, bench, tools.look);
  const hands = handsParts(place, tools.hands);
  const crew = lazyCrew(() => openCrew({ folder: place.night, ...tools.crew }));

  return {
    begin: () => begin(place, bench),
    room: () => room(place, tools),
    end: async () => {
      const closing = [crew.close, () => bench.close()];
      // A log that was handed in belongs to its caller, who may still write.
      if (tools.log === undefined) closing.push(async () => log.close());
      for (const close of closing) await close().catch(() => undefined);
    },
    eye: look.eye,
    sweep: look.sweep,
    ear: look.ear,
    map: look.map,
    replay: look.replay,
    fix: hands.fix,
    commit: hands.commit,
    giveUp: hands.giveUp,
    check: checkParts(place, bench, tools.checks).check,
    ...gateParts(place, { github, sonar }),
    handoff: async (note) => {
      (await crew.get()).handoff(note);
    },
    finished: async (job, says) => {
      (await crew.get()).finish(job, says);
    },
    clean: (routes, until) =>
      cleanUp({ place, github, sonar, hands, durable, log, now, tools }, routes, until),
  };
}
