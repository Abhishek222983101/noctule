// The look half of the night, with every outside call replaced, and one test
// against the demo till in a real browser with the ear replaced.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ModelProvider } from "@future-agi/omega-core";
import type { Page } from "playwright";
import { afterEach, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import type { Bench } from "../src/bench/bench.ts";
import { type BenchBrowser, BenchFault, type BrowserOptions } from "../src/bench/browser.ts";
import { type JobCard, loadCards, parseCard } from "../src/jobs/card.ts";
import type { Place } from "../src/night/place.ts";
import { type LookTools, lookParts, screensOf } from "../src/night/real/look.ts";
import type { EarResult } from "../src/senses/ear/ear.ts";
import type { Listener, OpenOptions } from "../src/senses/ear/listener.ts";
import type { SweepResult } from "../src/senses/job.ts";
import { type Stop, SWEEP_LIMITS } from "../src/senses/sweep.ts";

const DEMO = fileURLToPath(new URL("../demo-app", import.meta.url));
const JOBS = join(DEMO, "jobs");
const NO_KEY = "NOCTULE_LOOK_TEST_KEY";

const folders: string[] = [];

function tempFolder(): string {
  const made = mkdtempSync(join(tmpdir(), "noctule-look-"));
  folders.push(made);
  return made;
}

function demoCard(id: string): JobCard {
  return parseCard(JSON.parse(readFileSync(join(JOBS, `${id}.json`), "utf8")), `demo-app/jobs/${id}.json`);
}

function makePlace(over: Partial<Place> = {}): Place {
  const model = { model: "test-model", baseUrl: "http://127.0.0.1:1", keyEnv: NO_KEY };
  return {
    app: { id: "till", name: "Corner Till", url: "http://127.0.0.1:9", shortcuts: [], edit: [], checks: [] },
    appFolder: DEMO,
    work: tempFolder(),
    night: tempFolder(),
    config: {
      repo: "owner/app",
      base: "main",
      sonar: { project: "p", organization: "o" },
      models: { hands: model, handsStrong: model, ear: model },
    },
    env: {},
    ...over,
  };
}

// A page that satisfies openPage: goto, the ready text, and a quiet page.
function fakePage(): Page {
  return {
    goto: async () => null,
    getByText: () => ({ first: () => ({ waitFor: async () => undefined }) }),
    evaluate: async () => true,
  } as unknown as Page;
}

function fakeBrowserTool(): {
  browser: (options?: BrowserOptions) => Promise<BenchBrowser>;
  closed: () => boolean;
  opened: () => number;
} {
  const state = { closed: false, opened: 0 };
  return {
    browser: async (): Promise<BenchBrowser> => {
      state.opened += 1;
      return {
        page: fakePage(),
        dialogs: [],
        close: async () => {
          state.closed = true;
        },
      };
    },
    closed: () => state.closed,
    opened: () => state.opened,
  };
}

function fakeListener(record?: string): Listener {
  let closed = false;
  if (record !== undefined) {
    appendFileSync(
      record,
      `${JSON.stringify({ i: 0, key: "Tab", said: "old phrase", ms: 1, driver: "orca" })}\n`,
    );
  }
  return {
    driver: "orca",
    press: async () => {
      throw new Error("not used");
    },
    type: async () => {
      throw new Error("not used");
    },
    atStart: async () => true,
    finished: async () => ({ ok: true, found: "" }),
    close: async () => {
      closed = true;
    },
    get closedNow(): boolean {
      return closed;
    },
  } as Listener & { closedNow: boolean };
}

function earSaid(over: Partial<EarResult> = {}): EarResult {
  return {
    result: "finished",
    claim: "DONE, the item is in the basket",
    agreed: true,
    why: "",
    keys: 1,
    phrases: ["Oat milk, button"],
    turns: 1,
    tokens: 1,
    ms: 1,
    driver: "orca",
    ...over,
  };
}

const stops = (count: number): Stop[] =>
  Array.from({ length: count }, (_, i) => ({ i, key: "Tab", name: `n${i}`, role: "button" }));

const bench = { current: async () => ({ commit: "aaa111", branch: null }) } as unknown as Bench;
const provider = (): ModelProvider => ({}) as ModelProvider;

afterEach(() => {
  for (const made of folders.splice(0)) rmSync(made, { recursive: true, force: true });
});

describe("the eye part", () => {
  it("keeps the finished picture as eye.png and drops the rest", async () => {
    const place = makePlace();
    const parts = lookParts(place, bench, {
      look: async (_card, _app, options) => {
        mkdirSync(options.shots, { recursive: true });
        writeFileSync(join(options.shots, "before.png"), "before");
        writeFileSync(join(options.shots, "after.png"), "after");
        return { result: "finished", sentence: "the price held", found: "£2.10", shots: [], ms: 1 };
      },
    });
    const seen = await parts.eye(demoCard("till-add-item"));
    const folder = join(place.night, "jobs", "till-add-item", "before");
    expect(seen.ok).toBe(true);
    expect(seen.sentence).toBe("the price held");
    expect(readFileSync(join(folder, "eye.png"), "utf8")).toBe("after");
    expect(existsSync(join(folder, "before.png"))).toBe(false);
    expect(seen.evidence).toEqual(["jobs/till-add-item/before/eye.png"]);
  });

  it("says no when the mouse could not finish", async () => {
    const place = makePlace();
    const parts = lookParts(place, bench, {
      look: async () => ({
        result: "unclear",
        sentence: "the job did not finish",
        found: "",
        shots: [],
        ms: 1,
      }),
    });
    const seen = await parts.eye(demoCard("till-add-item"));
    expect(seen.ok).toBe(false);
    expect(seen.evidence).toEqual([]);
  });
});

describe("the sweep part", () => {
  it("says silent for reached_but_silent, keeps the route and writes sweep.json", async () => {
    const place = makePlace();
    place.app.shortcuts = [{ key: "F2", does: "open the drawer" }];
    const browserTool = fakeBrowserTool();
    const parts = lookParts(place, bench, {
      ...browserTool,
      sweep: async (_page, _card, shortcuts, limits) => {
        expect(shortcuts).toEqual([{ key: "F2", does: "open the drawer" }]);
        expect(limits).toBe(SWEEP_LIMITS);
        return {
          result: "reached_but_silent",
          sentence: "silent",
          heard: stops(12),
          tabs: 1,
          arrows: 0,
          fullRound: true,
          trap: false,
          ms: 1,
          route: ["Tab", "Enter"],
        };
      },
    });
    const card = demoCard("till-add-item");
    const swept = await parts.sweep(card);
    expect(swept.result).toBe("silent");
    expect(swept.route).toEqual(["Tab", "Enter"]);
    expect(swept.heard).toEqual(
      stops(12)
        .slice(-10)
        .map((stop) => `${stop.name}, ${stop.role}`),
    );
    expect(swept.evidence).toEqual(["jobs/till-add-item/before/sweep.json"]);
    expect(browserTool.closed()).toBe(true);
    const file = JSON.parse(readFileSync(join(place.night, "jobs", card.id, "before", "sweep.json"), "utf8"));
    expect(file.result).toBe("reached_but_silent");
  });

  it("gives an empty route when the sweep never finished the job", async () => {
    const place = makePlace();
    const parts = lookParts(place, bench, {
      ...fakeBrowserTool(),
      sweep: async () => ({
        result: "never_reached",
        sentence: "never offered",
        heard: stops(2),
        tabs: 400,
        arrows: 0,
        fullRound: true,
        trap: false,
        ms: 1,
      }),
    });
    const swept = await parts.sweep(demoCard("till-add-item"));
    expect(swept.result).toBe("never_reached");
    expect(swept.route).toEqual([]);
  });

  it("tries a bench fault again and throws after three", async () => {
    const place = makePlace();
    const browserTool = fakeBrowserTool();
    let calls = 0;
    const fault = async (): Promise<SweepResult> => {
      calls += 1;
      if (calls < 3) throw new BenchFault("net::ERR_NETWORK_CHANGED");
      return {
        result: "finished",
        sentence: "done",
        heard: [],
        tabs: 0,
        arrows: 0,
        fullRound: true,
        trap: false,
        ms: 1,
        route: ["Enter"],
      };
    };
    const parts = lookParts(place, bench, { ...browserTool, sweep: fault });
    const swept = await parts.sweep(demoCard("till-add-item"));
    expect(swept.result).toBe("finished");
    expect(calls).toBe(3);
    // A job the untouched app finished by keys leaves its route for the app's
    // own checks, and the card to replay it with, without the variation.
    const routeFile = JSON.parse(
      readFileSync(join(place.night, "jobs", "till-add-item", "route.json"), "utf8"),
    );
    expect(routeFile.keys).toEqual(["Enter"]);
    expect(routeFile.commit).toBe("aaa111");
    const cardFile = JSON.parse(
      readFileSync(join(place.night, "jobs", "till-add-item", "card.json"), "utf8"),
    );
    expect(cardFile.id).toBe("till-add-item");
    expect(cardFile.variation).toBeUndefined();
    await expect(
      lookParts(place, bench, {
        ...browserTool,
        sweep: async () => {
          throw new BenchFault("net::ERR_NETWORK_CHANGED");
        },
      }).sweep(demoCard("till-add-item")),
    ).rejects.toThrow(BenchFault);
    calls = 0;
    await expect(
      lookParts(place, bench, {
        ...browserTool,
        sweep: async () => {
          calls += 1;
          throw new Error("the target is not on the page");
        },
      }).sweep(demoCard("till-add-item")),
    ).rejects.toThrow("the target is not on the page");
    expect(calls).toBe(1);
  });
});

describe("the ear part", () => {
  function earPlace(): { place: Place; opened: OpenOptions[]; listeners: Listener[] } {
    const place = makePlace();
    const opened: OpenOptions[] = [];
    const listeners: Listener[] = [];
    return { place, opened, listeners };
  }

  function earTools(
    state: { opened: OpenOptions[]; listeners: Listener[] },
    listen: (attempt: number) => EarResult | Promise<EarResult>,
    open: (options: OpenOptions) => Promise<Listener> = async (options) => {
      state.opened.push(options);
      appendFileSync(
        options.record,
        `${JSON.stringify({ i: 0, key: "Tab", said: "Oat milk, button", ms: 1, driver: "orca" })}\n`,
      );
      const listener = fakeListener();
      state.listeners.push(listener);
      return listener;
    },
  ): LookTools {
    let attempt = 0;
    return {
      openListener: open,
      provider,
      listen: async () => {
        attempt += 1;
        return listen(attempt);
      },
    };
  }

  it("passes a finished listening on, and closes the box", async () => {
    const { place, opened, listeners } = earPlace();
    const parts = lookParts(
      place,
      bench,
      earTools({ opened, listeners }, () => earSaid()),
    );
    const card = demoCard("till-add-item");
    const heard = await parts.ear(card);
    expect(heard.result).toBe("finished");
    expect(heard.says).toBe("DONE, the item is in the basket");
    expect(heard.heard).toEqual(["Oat milk, button"]);
    expect(heard.evidence).toEqual(["jobs/till-add-item/before/ear.jsonl"]);
    expect(opened).toHaveLength(1);
    expect(opened[0]?.url).toBe("http://127.0.0.1:9/");
    expect(opened[0]?.record).toBe(join(place.night, "jobs", card.id, "before", "ear.part.jsonl"));
    expect((listeners[0] as Listener & { closedNow: boolean }).closedNow).toBe(true);
  });

  it("does not pass on a claim that did not hold, and does not open a new box for it", async () => {
    const { place, opened } = earPlace();
    const parts = lookParts(
      place,
      bench,
      earTools({ opened, listeners: [] }, () => earSaid({ agreed: false })),
    );
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("unclear");
    expect(heard.says).toContain("DONE, the item is in the basket");
    expect(opened).toHaveLength(1);
  });

  it("tells the second listener that the first one was wrong about DONE", async () => {
    const { place, opened } = earPlace();
    const told: (boolean | undefined)[] = [];
    const parts = lookParts(place, bench, {
      ...earTools({ opened, listeners: [] }, () => earSaid()),
      listen: async (args) => {
        told.push(args.doneBefore);
        return told.length === 1
          ? earSaid({ result: "unclear", agreed: false, wrongDone: true, why: "it was not done" })
          : earSaid();
      },
    });
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("finished");
    expect(told).toEqual([false, true]);
    expect(opened).toHaveLength(2);
  });

  it("is stuck when two listeners in a row believed it was done and it was not", async () => {
    const wrong = (heardAll: boolean) => {
      const { place, opened } = earPlace();
      return lookParts(
        place,
        bench,
        earTools({ opened, listeners: [] }, () =>
          earSaid({ result: "unclear", agreed: false, wrongDone: true, heardAll, why: "it was not done" }),
        ),
      ).ear(demoCard("till-add-item"));
    };
    const heard = await wrong(true);
    expect(heard.result).toBe("stuck");
    expect(heard.says).toContain("nothing had changed");
    // With part of the page unheard it stays unclear.
    expect((await wrong(false)).result).toBe("unclear");
  });

  it("gives a dead box one new box, and keeps the listening", async () => {
    const { place, opened } = earPlace();
    const parts = lookParts(
      place,
      bench,
      earTools({ opened, listeners: [] }, (attempt) =>
        attempt === 1
          ? earSaid({ result: "unclear", agreed: false, why: "the box stopped talking" })
          : earSaid(),
      ),
    );
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("finished");
    expect(opened).toHaveLength(2);
  });

  it("does not count one fault as a listening", async () => {
    const { place, opened } = earPlace();
    const parts = lookParts(
      place,
      bench,
      earTools({ opened, listeners: [] }, (attempt) => {
        if (attempt === 1) return earSaid({ result: "unclear", agreed: false, why: "no answer" });
        if (attempt === 2) {
          return earSaid({ result: "unclear", agreed: false, why: "fetch failed", broken: true });
        }
        return earSaid();
      }),
    );
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("finished");
    expect(opened).toHaveLength(3);
  });

  it("stops after a box that never opens, with the reason", async () => {
    const { place, opened } = earPlace();
    const parts = lookParts(place, bench, {
      ...earTools({ opened, listeners: [] }, () => earSaid()),
      openListener: async (options) => {
        opened.push(options);
        throw new Error("fetch failed");
      },
    });
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("unclear");
    expect(heard.says).toBe("fetch failed");
    expect(opened).toHaveLength(3);
  });

  it("comes back unclear with the reason after two dead boxes", async () => {
    const { place, opened } = earPlace();
    const parts = lookParts(
      place,
      bench,
      earTools({ opened, listeners: [] }, () =>
        earSaid({ result: "unclear", agreed: false, why: "the box stopped talking" }),
      ),
    );
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("unclear");
    expect(heard.says).toBe("the box stopped talking");
    expect(opened).toHaveLength(2);
    expect(heard.evidence).toEqual(["jobs/till-add-item/before/ear.jsonl"]);
  });

  it("comes back unclear without a reason when none was given", async () => {
    const { place, opened } = earPlace();
    const parts = lookParts(
      place,
      bench,
      earTools({ opened, listeners: [] }, () => earSaid({ result: "unclear", agreed: false, why: "" })),
    );
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("unclear");
    expect(heard.says).toBe("the listening came back unclear");
  });

  it("keeps a finished recording: a look after it writes after/", async () => {
    const { place, opened } = earPlace();
    const cutOff = join(place.night, "jobs", "till-add-item", "before", "ear.jsonl");
    mkdirSync(join(place.night, "jobs", "till-add-item", "before"), { recursive: true });
    writeFileSync(
      cutOff,
      `${JSON.stringify({ i: 0, key: "Tab", said: "cut-off phrase", ms: 1, driver: "orca" })}\n`,
    );
    const parts = lookParts(place, bench, {
      ...earTools({ opened, listeners: [] }, () => earSaid({ phrases: [] })),
      openListener: async (options) => {
        opened.push(options);
        appendFileSync(
          options.record,
          `${JSON.stringify({ i: 1, key: "Tab", said: "new phrase", ms: 1, driver: "orca" })}\n`,
        );
        return fakeListener();
      },
    });
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("finished");
    expect(heard.heard).toEqual(["new phrase"]);
    expect(readFileSync(cutOff, "utf8")).toContain("cut-off phrase");
    const now = readFileSync(join(place.night, "jobs", "till-add-item", "after", "ear.jsonl"), "utf8");
    expect(now).toContain("new phrase");
    expect(now).not.toContain("cut-off phrase");
    expect(heard.evidence).toEqual(["jobs/till-add-item/after/ear.jsonl"]);
  });

  it("listens again after a cut: the half recording is put aside, and the whole one is still what was heard before", async () => {
    const { place, opened } = earPlace();
    const cutOff = join(place.night, "jobs", "till-add-item", "before", "ear.part.jsonl");
    mkdirSync(join(place.night, "jobs", "till-add-item", "before"), { recursive: true });
    writeFileSync(
      cutOff,
      `${JSON.stringify({ i: 0, key: "Tab", said: "cut-off phrase", ms: 1, driver: "orca" })}\n`,
    );
    const parts = lookParts(place, bench, {
      ...earTools({ opened, listeners: [] }, () => earSaid({ phrases: [] })),
      openListener: async (options) => {
        opened.push(options);
        appendFileSync(
          options.record,
          `${JSON.stringify({ i: 1, key: "Tab", said: "new phrase", ms: 1, driver: "orca" })}\n`,
        );
        return fakeListener();
      },
    });
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("finished");
    expect(heard.heard).toEqual(["new phrase"]);
    const aside = join(dirname(cutOff), "ear.cut-1.jsonl");
    expect(existsSync(cutOff)).toBe(false);
    expect(readFileSync(aside, "utf8")).toContain("cut-off phrase");
    const now = readFileSync(join(place.night, "jobs", "till-add-item", "before", "ear.jsonl"), "utf8");
    expect(now).toContain("new phrase");
    expect(now).not.toContain("cut-off phrase");
    expect(heard.evidence).toEqual(["jobs/till-add-item/before/ear.jsonl"]);
  });

  it("moves each attempt's record aside before listening again, and tries gave_up once more", async () => {
    const { place, opened } = earPlace();
    let attempt = 0;
    const parts = lookParts(place, bench, {
      openListener: async (options) => {
        opened.push(options);
        appendFileSync(
          options.record,
          `${JSON.stringify({ i: opened.length, key: "Tab", said: `phrase ${opened.length}`, ms: 1, driver: "orca" })}\n`,
        );
        return fakeListener();
      },
      provider,
      listen: async () => {
        attempt += 1;
        return attempt === 1
          ? earSaid({ result: "gave_up", agreed: false, why: "the box gave up", phrases: [] })
          : earSaid({ phrases: ["second phrase"] });
      },
    });
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("finished");
    const folder = join(place.night, "jobs", "till-add-item", "before");
    expect(readFileSync(join(folder, "ear.cut-1.jsonl"), "utf8")).toContain("phrase 1");
    const now = readFileSync(join(folder, "ear.jsonl"), "utf8");
    expect(now).toContain("phrase 2");
    expect(now).not.toContain("phrase 1");
    expect(heard.heard).toEqual(["second phrase"]);
  });

  it("gives the listener fresh starting data, never the Chromium profile", async () => {
    const { place, opened } = earPlace();
    place.app.profile = "saved-profile";
    place.app.fresh = { start: "/", ready: { text: "Corner Till" }, prepare: [] };
    const parts = lookParts(
      place,
      bench,
      earTools({ opened, listeners: [] }, () => earSaid()),
    );
    await parts.ear(demoCard("till-add-item"));
    expect(opened[0]?.fresh).toEqual({ start: "/", ready: { text: "Corner Till" }, prepare: [] });
    expect(opened[0]?.profile).toBeUndefined();
  });

  it("reads the phrases of a failed run back from the record", async () => {
    const { place, opened } = earPlace();
    const parts = lookParts(
      place,
      bench,
      earTools(
        { opened, listeners: [] },
        () => {
          throw new Error("the box would not start");
        },
        async (options) => {
          opened.push(options);
          if (opened.length === 1) {
            appendFileSync(
              options.record,
              `not json\n${JSON.stringify({ i: 1, key: "Tab", said: "kept phrase", ms: 1, driver: "orca" })}\n`,
            );
          }
          return fakeListener();
        },
      ),
    );
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("unclear");
    expect(heard.says).toBe("the box would not start");
    expect(heard.heard).toEqual(["kept phrase"]);
    expect(heard.evidence).toEqual(["jobs/till-add-item/before/ear.cut-1.jsonl"]);
  });

  it("says which environment variable is missing when the ear has no key", async () => {
    const { place, opened } = earPlace();
    const parts = lookParts(place, bench, {
      openListener: async (options) => {
        opened.push(options);
        return fakeListener();
      },
      listen: async () => earSaid(),
    });
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("unclear");
    expect(heard.says).toContain(NO_KEY);
    // Two attempts, and the one fault that is forgiven.
    expect(opened).toHaveLength(3);
  });

  it("builds the provider from the place's own environment, then cleans it up", async () => {
    const opened: OpenOptions[] = [];
    const parts = lookParts(makePlace({ env: { [NO_KEY]: "test-key" } }), bench, {
      openListener: async (options) => {
        opened.push(options);
        return fakeListener();
      },
      listen: async () => earSaid(),
    });
    const heard = await parts.ear(demoCard("till-add-item"));
    expect(heard.result).toBe("finished");
    expect(process.env[NO_KEY]).toBeUndefined();
  });
});

describe("the map part", () => {
  it("maps the distinct start pages and sums lit and dark", async () => {
    const place = makePlace();
    const asked: string[] = [];
    const parts = lookParts(place, bench, {
      map: async (_app, screen) => {
        asked.push(screen.path);
        return {
          screen,
          at: "x",
          parts: [],
          groups: [],
          lit: screen.path === "/" ? 3 : 1,
          dark: 1,
          unknown: 0,
          tabs: 0,
          arrows: 0,
          fullRound: true,
        };
      },
    });
    const before = await parts.map("before");
    expect(asked).toEqual(["/", "/"]);
    expect(before).toEqual({ lit: 6, dark: 2, evidence: ["map/root-before.json", "map/root-2-before.json"] });
    const file = JSON.parse(readFileSync(join(place.night, "map", "root-before.json"), "utf8"));
    expect(file.screen.path).toBe("/");
    const after = await parts.map("after");
    expect(after.evidence).toEqual(["map/root-after.json", "map/root-2-after.json"]);
  });

  it("maps one screen per start page and prepare pair, first card standing for the page", () => {
    const cards = loadCards(JOBS);
    const screens = screensOf(cards);
    expect(screens).toHaveLength(2);
    expect(screens.map((screen) => screen.path)).toEqual(["/", "/"]);
  });
});

describe("the replay part", () => {
  it("presses the route on a fresh page and closes the browser", async () => {
    const place = makePlace();
    const browserTool = fakeBrowserTool();
    const asked: string[][] = [];
    const parts = lookParts(place, bench, {
      ...browserTool,
      replay: async (_page, _card, route) => {
        asked.push(route);
        return { ok: true, found: "£2.10", sentence: "the price held" };
      },
    });
    const seen = await parts.replay(demoCard("till-add-item"), ["Tab", "Enter"]);
    expect(asked).toEqual([["Tab", "Enter"]]);
    expect(seen).toEqual({ ok: true, sentence: "the price held", evidence: [] });
    expect(browserTool.closed()).toBe(true);
  });
});

describe("the demo till, for real", () => {
  it("looks at a job with a real browser, the ear replaced", { timeout: 55_000 }, async () => {
    const demo = await startDemo();
    try {
      const place = makePlace({
        app: { id: "till", name: "Corner Till", url: demo.url, shortcuts: [], edit: [], checks: [] },
      });
      const opened: OpenOptions[] = [];
      const parts = lookParts(place, bench, {
        openListener: async (options) => {
          opened.push(options);
          mkdirSync(join(options.record, ".."), { recursive: true });
          appendFileSync(
            options.record,
            `${JSON.stringify({ i: 0, key: "Tab", said: "Oat milk, button", ms: 1, driver: "orca" })}\n`,
          );
          return fakeListener();
        },
        provider,
        listen: async () => earSaid({ claim: "DONE, Oat milk is in the basket" }),
      });
      const card = demoCard("till-add-item");
      const seen = await parts.eye(card);
      expect(seen.ok).toBe(true);
      expect(existsSync(join(place.night, "jobs", card.id, "before", "eye.png"))).toBe(true);
      const swept = await parts.sweep(card);
      expect(swept.result).toBe("finished");
      expect((swept.route ?? []).length).toBeGreaterThan(0);
      const replayed = await parts.replay(card, swept.route);
      expect(replayed.ok).toBe(true);
      const mapped = await parts.map("before");
      expect(mapped.lit).toBeGreaterThan(0);
      expect(existsSync(join(place.night, "map", "root-before.json"))).toBe(true);
      const heard = await parts.ear(card);
      expect(heard.result).toBe("finished");
      expect(heard.evidence).toEqual(["jobs/till-add-item/before/ear.jsonl"]);
      expect(opened[0]?.url).toBe(`${demo.url}/`);
    } finally {
      await demo.close();
    }
  });
});
