// Tests for src/jobs/app.ts: the demo app file and every way a field can be
// bad. parseApp is called directly so a test can bend one field at a time.
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { type App, loadApp, parseApp } from "../src/jobs/app.ts";

const DEMO = fileURLToPath(new URL("../demo-app", import.meta.url));

// A good app to bend in one field at a time.
function goodApp(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "till",
    name: "Corner Till",
    url: "http://127.0.0.1:4173",
    shortcuts: [],
    edit: ["demo-app/"],
    checks: [],
    ...over,
  };
}

function app(over: Record<string, unknown>): App {
  return parseApp(goodApp(over), "apps/x/app.json", "/repo/apps/x");
}

// The message parseApp throws, or a marker when it wrongly passes.
function problems(value: unknown): string {
  try {
    parseApp(value, "apps/x/app.json", "/repo/apps/x");
    return "no problem found";
  } catch (error) {
    return (error as Error).message;
  }
}

describe("the demo app.json", () => {
  it("loads with its fields", () => {
    const app = loadApp(DEMO);
    expect(app.id).toBe("till");
    expect(app.name).toBe("Corner Till");
    expect(app.url).toBe("http://127.0.0.1:4173");
    expect(app.profile).toBeUndefined();
    expect(app.channel).toBeUndefined();
    expect(app.shortcuts).toEqual([]);
    expect(app.edit).toEqual(["demo-app/"]);
    expect(app.checks).toEqual([]);
  });

  it("reads a shortcut list and resolves the profile against the app's folder", () => {
    const loaded = app({
      profile: "profiles/actual",
      channel: "chrome",
      shortcuts: [{ key: "j", does: "jump to the list" }],
      checks: [["prices", "totals"]],
    });
    expect(loaded.profile).toBe("/repo/apps/x/profiles/actual");
    expect(loaded.channel).toBe("chrome");
    expect(loaded.shortcuts).toEqual([{ key: "j", does: "jump to the list" }]);
    expect(loaded.checks).toEqual([["prices", "totals"]]);
  });

  it("keeps an absolute profile path as it is", () => {
    expect(app({ profile: "/profiles/actual" }).profile).toBe("/profiles/actual");
  });

  it("loads the demo app's bench, folder and root resolved from its folder", () => {
    expect(loadApp(DEMO).bench).toEqual({
      folder: DEMO,
      start: ["node", "server.ts", "4173"],
      serves: "plain",
      root: DEMO,
      ready: "Corner Till",
      proof: "till.js",
    });
  });
});

// A bench to bend in one field at a time.
function goodBench(over: Record<string, unknown>): Record<string, unknown> {
  return {
    folder: ".",
    start: ["node", "server.ts"],
    serves: "plain",
    root: ".",
    ready: "Corner Till",
    proof: "till.js",
    ...over,
  };
}

describe("the optional bench", () => {
  it("is absent when the app does not name one", () => {
    expect(app({}).bench).toBeUndefined();
  });

  it("resolves folder and root from the app's folder, like a profile", () => {
    const loaded = app({ bench: goodBench({}) });
    expect(loaded.bench?.folder).toBe("/repo/apps/x");
    expect(loaded.bench?.root).toBe("/repo/apps/x");
  });
});

// A fresh start to bend in one field at a time.
function goodFresh(over: Record<string, unknown>): Record<string, unknown> {
  return {
    start: "/",
    ready: { text: "Welcome" },
    prepare: [{ click: "text(Try the demo)" }],
    ...over,
  };
}

describe("the optional fresh start", () => {
  it("is absent when the app does not name one", () => {
    expect(app({}).fresh).toBeUndefined();
  });

  it("reads start, ready and prepare as they are", () => {
    expect(app({ fresh: goodFresh({ start: "/welcome.html" }) }).fresh).toEqual({
      start: "/welcome.html",
      ready: { text: "Welcome" },
      prepare: [{ click: "text(Try the demo)" }],
    });
  });
});

describe("parseApp rejects, all problems at once", () => {
  it("an empty app with every problem listed", () => {
    const message = problems({});
    for (const field of ["id", "name", "url", "shortcuts", "edit", "checks"]) {
      expect(message).toContain(field);
    }
  });

  it("a value that is not an object", () => {
    expect(problems("nope")).toMatch(/is an object, not "nope"/);
    expect(problems([1])).toMatch(/is an object, not \[1\]/);
  });

  const bad: [string, Record<string, unknown>, RegExp][] = [
    ["unknown field", { extra: 1 }, /extra is not a field of an app/],
    ["bad id", { id: "Corner Till" }, /id is not an app id/],
    ["missing id", { id: undefined }, /id is not an app id/],
    ["empty name", { name: "  " }, /name is missing or empty/],
    ["no url", { url: "" }, /url is missing or empty/],
    ["rubbish url", { url: "not a url" }, /url .* is not a URL/],
    ["ftp url", { url: "ftp://host/x" }, /url must use http or https/],
    ["an empty guide", { guide: [] }, /guide must be a list of sentences/],
    ["a test command with no file in it", { oneTest: "yarn test" }, /oneTest must be a command/],
    ["bad channel", { channel: "firefox" }, /channel must be "chrome"/],
    ["no shortcuts list", { shortcuts: "none" }, /shortcuts is missing or not a list/],
    ["bad shortcut", { shortcuts: [{ key: "j" }] }, /shortcuts\[0\]\.does is missing or empty/],
    [
      "unknown shortcut field",
      { shortcuts: [{ key: "j", does: "x", when: 1 }] },
      /shortcuts\[0\]\.when is not a field of a shortcut/,
    ],
    ["no edit list", { edit: "demo-app/" }, /edit is missing or not a list/],
    ["empty edit entry", { edit: ["demo-app/", ""] }, /edit\[1\] is missing or empty/],
    ["no checks list", { checks: "none" }, /checks is missing or not a list/],
    ["check group not a list", { checks: ["prices"] }, /checks\[0\] is not a list/],
    ["empty check group", { checks: [[]] }, /checks\[0\] is empty/],
    ["empty check word", { checks: [["prices", ""]] }, /checks\[0\]\[1\] is missing or empty/],
    ["empty profile", { profile: "  " }, /profile is missing or empty/],
  ];

  const badBench: [string, Record<string, unknown>, RegExp][] = [
    ["unknown bench field", { extra: 1 }, /bench\.extra is not a field of a bench/],
    ["no bench folder", { folder: "" }, /bench\.folder is missing or empty/],
    ["no bench root", { root: "" }, /bench\.root is missing or empty/],
    ["no bench ready", { ready: "" }, /bench\.ready is missing or empty/],
    ["no bench proof", { proof: "" }, /bench\.proof is missing or empty/],
    [
      "absolute bench proof",
      { proof: "/etc/app.ts" },
      /bench\.proof \(\/etc\/app\.ts\) is not a path relative to root/,
    ],
    ["no bench start list", { start: "node" }, /bench\.start is missing or not a list of words/],
    ["empty bench start", { start: [] }, /bench\.start is empty/],
    ["empty start word", { start: ["node", ""] }, /bench\.start\[1\] is missing or empty/],
    ["bad bench serves", { serves: "nginx" }, /bench\.serves must be "vite" or "plain"/],
    ["env not an object", { env: "x" }, /bench\.env is not an object/],
    ["empty env value", { env: { A: "" } }, /bench\.env\.A is missing or empty/],
    [
      "token env name",
      { env: { GITHUB_TOKEN: "x" } },
      /bench\.env\.GITHUB_TOKEN may not hold a name with TOKEN, KEY or SECRET/,
    ],
    [
      "key env name",
      { env: { API_KEY: "x" } },
      /bench\.env\.API_KEY may not hold a name with TOKEN, KEY or SECRET/,
    ],
    [
      "secret env name",
      { env: { SECRET: "x" } },
      /bench\.env\.SECRET may not hold a name with TOKEN, KEY or SECRET/,
    ],
  ];
  it("a fresh start that is not an object", () => {
    expect(problems(goodApp({ fresh: "welcome" }))).toMatch(/fresh is not an object/);
  });

  const badFresh: [string, Record<string, unknown>, RegExp][] = [
    ["unknown fresh field", { extra: 1 }, /fresh\.extra is not a field of a fresh start/],
    ["no fresh start", { start: "" }, /fresh\.start is missing or empty/],
    ["fresh ready not an object", { ready: "welcome" }, /fresh\.ready is missing or not an object/],
    [
      "unknown fresh ready field",
      { ready: { text: "Welcome", after: 1 } },
      /fresh\.ready\.after is not a field of ready/,
    ],
    ["empty fresh ready text", { ready: { text: "" } }, /fresh\.ready\.text is missing or empty/],
    ["no fresh prepare list", { prepare: "click" }, /fresh\.prepare is missing or not a list/],
    ["empty fresh prepare", { prepare: [] }, /fresh\.prepare is empty/],
    ["empty fresh step word", { prepare: [{ click: "" }] }, /fresh\.prepare\[0\]\.click is missing or empty/],
    [
      "fresh step with two keys",
      { prepare: [{ click: "a", type: "b" }] },
      /fresh\.prepare\[0\] has 2 keys; a mouse step has exactly one/,
    ],
    [
      "unknown fresh step key",
      { prepare: [{ hover: "a" }] },
      /fresh\.prepare\[0\]\.hover is not one of click, type, press/,
    ],
  ];
  for (const [name, over, pattern] of badFresh) {
    it(`a fresh start with a ${name}`, () => {
      expect(problems(goodApp({ fresh: goodFresh(over) }))).toMatch(pattern);
    });
  }

  it("several bad fresh fields in one message", () => {
    const message = problems(goodApp({ fresh: goodFresh({ start: "", prepare: [] }) }));
    expect(message).toContain("fresh.start is missing or empty");
    expect(message).toContain("fresh.prepare is empty");
  });

  it("a bench that is not an object", () => {
    expect(problems(goodApp({ bench: "plain" }))).toMatch(/bench is not an object/);
  });

  for (const [name, over, pattern] of badBench) {
    it(`a bench with a ${name}`, () => {
      expect(problems(goodApp({ bench: goodBench(over) }))).toMatch(pattern);
    });
  }

  it("several bad bench fields in one message", () => {
    const message = problems(
      goodApp({ bench: goodBench({ serves: "nginx", start: [], env: { TOKEN: "x" } }) }),
    );
    expect(message).toContain('bench.serves must be "vite" or "plain"');
    expect(message).toContain("bench.start is empty");
    expect(message).toContain("bench.env.TOKEN may not hold");
  });
  for (const [name, over, pattern] of bad) {
    it(`a ${name}`, () => {
      expect(problems(goodApp(over))).toMatch(pattern);
    });
  }

  it("an app that is not an object", () => {
    expect(problems(42)).toMatch(/apps\/x\/app\.json: an app is an object, not 42/);
  });

  it("several bad fields in one message", () => {
    const message = problems(goodApp({ id: "TILL", channel: "firefox", checks: [[]] }));
    expect(message).toContain("id is not an app id");
    expect(message).toContain("channel must be");
    expect(message).toContain("checks[0] is empty");
  });
});

describe("loadApp on a folder without a readable app.json", () => {
  it("a missing file is an error, never silence", () => {
    expect(() => loadApp("/no/such/app/folder")).toThrow(/cannot be read/);
  });
});
