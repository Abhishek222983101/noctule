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
