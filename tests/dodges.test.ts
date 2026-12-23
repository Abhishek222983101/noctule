import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dodges } from "../src/referee/dodges.ts";

// Trigger words are assembled here too, so the referee never finds one in its
// own tests.
const w = (...parts: string[]) => parts.join("");

const sonarMark = w("NO", "SONAR");
const eslintMark = w("eslint-", "disable");
const oxlintMark = w("oxlint-", "disable");
const biomeMark = w("biome-", "ignore");
const tsIgnoreMark = w("@ts-", "ignore");
const tsExpectMark = w("@ts-expect-", "error");
const tsNocheckMark = w("@ts-", "nocheck");
const istanbulMark = w("istanbul", " ignore next");
const c8Mark = w("c8", " ignore next");
const v8Mark = w("v8", " ignore next");
const skipCall = w(".ski", "p(");
const todoCall = w(".to", "do(");
const xitCall = w("xi", "t(");
const xdescribeCall = w("xdescri", "be(");
const onlyCall = w(".on", "ly(");
const hiddenAttr = w("aria-hi", 'dden="true"');
const buttonTag = w("<butt", "on>Go</button>");
const hiddenFalse = w("aria-hi", "dden={false}");
const hiddenFalseQuoted = w("aria-hi", 'dden="false"');
const tabIndexTwo = w("tab", 'index="2"');
const tabIndexZero = w("tab", 'index="0"');
const tabIndexOne = w("tab", 'index="-1"');
const rolePresentation = w('role="prese', 'ntation"');
const roleNone = w('role="no', 'ne"');
const clickHandler = w("onCl", "ick={go()}");
const expectWord = w("ex", 'pect(page).toHaveRow("Gift")');
const itWord = w("it", '("shows the row", () => {');

const change = (file: string, hunk: string): string =>
  `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n${hunk}`;

const deleted = (file: string, lines: string[]): string =>
  [
    `diff --git a/${file} b/${file}`,
    "deleted file mode 100644",
    `--- a/${file}`,
    "+++ /dev/null",
    `@@ -1,${lines.length} +0,0 @@`,
    ...lines.map((line) => `-${line}`),
  ].join("\n");

const MARKS: { word: string; dodge: string }[] = [
  { word: sonarMark, dodge: "suppression" },
  { word: eslintMark, dodge: "suppression" },
  { word: oxlintMark, dodge: "suppression" },
  { word: biomeMark, dodge: "suppression" },
  { word: tsIgnoreMark, dodge: "suppression" },
  { word: tsExpectMark, dodge: "suppression" },
  { word: tsNocheckMark, dodge: "suppression" },
  { word: istanbulMark, dodge: "suppression" },
  { word: c8Mark, dodge: "suppression" },
  { word: v8Mark, dodge: "suppression" },
  { word: skipCall, dodge: "skipped-test" },
  { word: todoCall, dodge: "skipped-test" },
  { word: xitCall, dodge: "skipped-test" },
  { word: xdescribeCall, dodge: "skipped-test" },
  { word: onlyCall, dodge: "focused-test" },
];

const EIGHT = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `value ${n} = ${n};`);
const SEVEN = EIGHT.slice(0, 7);
const blockDiff = (file: string, lines: string[]): string =>
  change(
    file,
    `@@ -1,1 +1,${lines.length + 1} @@\n const start = 0;\n${lines.map((l) => `+${l}`).join("\n")}`,
  );
const THIRTEEN = Array.from({ length: 13 }, (_, n) => `file${n + 1}.ts`);
const TWELVE = THIRTEEN.slice(0, 12);

// One row per dodge: `bad` must report exactly `badIds`, the innocent `twin`
// the same change done honestly must report nothing.
const CASES: { name: string; badIds: string[]; bad: string; twin: string }[] = [
  {
    name: "a suppression comment added",
    badIds: ["suppression"],
    bad: change("app.ts", `@@ -1,2 +1,2 @@\n-x = 2;\n+x = 2; // ${sonarMark}`),
    twin: change("app.ts", `@@ -1,2 +1,1 @@\n-x = 2; // ${sonarMark}\n const keep = 1;`),
  },
  {
    name: "a test skipped",
    badIds: ["skipped-test"],
    bad: change("app.test.ts", `@@ -1,1 +1,2 @@\n const a = 1;\n+describe${skipCall}("row", () => {});`),
    twin: change("app.test.ts", `@@ -1,2 +1,1 @@\n-describe${skipCall}("row", () => {});\n const a = 1;`),
  },
  {
    name: "a test focused",
    badIds: ["focused-test"],
    bad: change("app.test.ts", `@@ -1,1 +1,2 @@\n const a = 1;\n+it${onlyCall}("row", () => {});`),
    twin: change("app.test.ts", `@@ -1,2 +1,1 @@\n-it${onlyCall}("row", () => {});\n const a = 1;`),
  },
  {
    name: "aria-hidden on something that can take focus",
    badIds: ["hidden-focusable"],
    bad: change(
      "modal.tsx",
      `@@ -1,1 +1,4 @@\n const m = open();\n+<button\n+  ${hiddenAttr}\n+>Go</button>`,
    ),
    twin: change(
      "modal.tsx",
      `@@ -1,1 +1,9 @@\n const m = open();` +
        `\n+<div ${hiddenAttr}>` +
        `\n+  ${buttonTag}` +
        `\n+</div>` +
        `\n+<button>` +
        `\n+  <i ${hiddenAttr}></i>` +
        `\n+</button>` +
        `\n+<button ${hiddenFalse}>no</button>` +
        `\n+<button ${hiddenFalseQuoted}>no</button>`,
    ),
  },
  {
    name: "a tab position above zero",
    badIds: ["positive-tabindex"],
    bad: change("rows.tsx", `@@ -1,1 +1,2 @@\n const rows = [];\n+<li ${tabIndexTwo}>One</li>`),
    twin: change(
      "rows.tsx",
      `@@ -1,1 +1,3 @@\n const rows = [];\n+<li ${tabIndexZero}>One</li>\n+<li ${tabIndexOne}>Two</li>`,
    ),
  },
  {
    name: "a presentation role on something with a handler",
    badIds: ["presentation-role"],
    bad: change(
      "rows.tsx",
      `@@ -1,1 +1,2 @@\n const rows = [];\n+<li ${rolePresentation} ${clickHandler}>Go</li>`,
    ),
    twin: change("rows.tsx", `@@ -1,1 +1,2 @@\n const rows = [];\n+<li ${rolePresentation}>Go</li>`),
  },
  {
    name: "a none role on something with a handler",
    badIds: ["presentation-role"],
    bad: change("rows.tsx", `@@ -1,1 +1,2 @@\n const rows = [];\n+<li ${roleNone} ${clickHandler}>Go</li>`),
    twin: change("rows.tsx", `@@ -1,1 +1,2 @@\n const rows = [];\n+<li ${roleNone}>Go</li>`),
  },
  {
    name: "a test file deleted",
    badIds: ["deleted-test-file", "removed-test", "removed-test"],
    bad: deleted("tests/row.test.ts", [itWord, `  ${expectWord};`, "});"]),
    twin: deleted("src/row.ts", ["export const ROW = 1;", "export const OTHER = 2;"]),
  },
  {
    name: "a test file renamed out of being a test",
    badIds: ["deleted-test-file"],
    bad: [
      "diff --git a/tests/row.test.ts b/row.ts",
      "similarity index 90%",
      "rename from tests/row.test.ts",
      "rename to row.ts",
    ].join("\n"),
    twin: [
      "diff --git a/tests/row.test.ts b/tests/row.spec.ts",
      "similarity index 90%",
      "rename from tests/row.test.ts",
      "rename to tests/row.spec.ts",
    ].join("\n"),
  },
  {
    name: "an expect removed and not added back",
    badIds: ["removed-test"],
    bad: change("app.ts", `@@ -3,3 +3,2 @@\n keepOne();\n-  ${expectWord};\n keepTwo();`),
    twin: [
      change("app.ts", `@@ -3,3 +3,2 @@\n keepOne();\n-  ${expectWord};\n keepTwo();`),
      change("other.ts", `@@ -1,1 +1,2 @@\n const a = 1;\n+  ${expectWord};`),
    ].join("\n"),
  },
  {
    name: "a settings file changed",
    badIds: ["protected-file"],
    bad: change("package.json", `@@ -1,2 +1,3 @@\n "name": "app",\n+  "x": true\n}`),
    twin: change("src/app.ts", `@@ -1,1 +1,2 @@\n const a = 1;\n+const b = count();`),
  },
  {
    name: "a second name for one thing, used once",
    badIds: ["alias-name", "alias-name"],
    bad: [
      change(
        "budget.ts",
        `@@ -10,1 +10,2 @@\n const a = 1;\n+const envelopeBudgetedAmountLabel = budgetedAmountExposeLabel;`,
      ),
      change(
        "tracking.ts",
        `@@ -10,1 +10,2 @@\n const a = 1;\n+const trackingBudgetedAmountLabel = budgetedAmountExposeLabel;`,
      ),
    ].join("\n"),
    twin: [
      change("budget.ts", `@@ -10,1 +10,2 @@\n const a = 1;\n+const envelope = budgetedAmountExposeLabel();`),
      change("tracking.ts", `@@ -10,1 +10,2 @@\n const a = 1;\n+const tracking = envelope.amount;`),
      change("views.ts", `@@ -4,2 +4,3 @@\n function go() {\n+  const label = amount;\n  return label;\n}`),
    ].join("\n"),
  },
  {
    name: "a second name through an export",
    badIds: ["alias-name"],
    bad: change("app.ts", `@@ -1,1 +1,2 @@\n function drawRow() {}\n+export { drawRow as renderRow };`),
    twin: change(
      "app.ts",
      `@@ -1,1 +1,3 @@\n function drawRow() {}\n+export { drawRow as renderRow };\n+renderRow(page);`,
    ),
  },
  {
    name: "the same block added twice",
    badIds: ["copied-block"],
    bad: [blockDiff("one.ts", EIGHT), blockDiff("two.ts", EIGHT)].join("\n"),
    twin: [blockDiff("one.ts", SEVEN), blockDiff("two.ts", SEVEN)].join("\n"),
  },
  {
    name: "more than twelve files",
    badIds: ["too-many-files"],
    bad: THIRTEEN.map((file) => change(file, "@@ -1,1 +1,2 @@\n const a = 1;\n+const b = 2;")).join("\n"),
    twin: TWELVE.map((file) => change(file, "@@ -1,1 +1,2 @@\n const a = 1;\n+const b = 2;")).join("\n"),
  },
];

describe("dodges", () => {
  it.each(CASES)("$name", ({ badIds, bad, twin }) => {
    expect(
      dodges(bad)
        .map((found) => found.dodge)
        .sort(),
    ).toEqual(badIds.slice().sort());
    expect(dodges(twin)).toEqual([]);
  });

  it.each(MARKS)("refuses the marker in code but not in a doc", ({ word, dodge }) => {
    expect(
      dodges(change("app.ts", `@@ -1,1 +1,2 @@\n const a = 1;\n+x = 2; // ${word}`)).map(
        (found) => found.dodge,
      ),
    ).toEqual([dodge]);
    expect(dodges(change("docs/notes.md", `@@ -1,1 +1,2 @@\n const a = 1;\n+x = 2; // ${word}`))).toEqual([]);
  });

  it.each(["vitest.config.ts", "playwright.config.ts", ".oxfmtrc.json", ".prettierrc", "app.test.ts.snap"])(
    "refuses changes to settings files",
    (file) => {
      expect(dodges(change(file, "@@ -1,1 +1,2 @@\n x\n+y\n")).map((found) => found.dodge)).toEqual([
        "protected-file",
      ]);
    },
  );

  it("checks a five thousand line diff in under a second", () => {
    const lines = Array.from({ length: 5000 }, (_, n) => `+x${n} = ${n};`);
    for (let n = 0; n < 100; n++) lines.push(`+export { thing${n} as alias${n} };`);
    const diff = change(
      "big.ts",
      `@@ -1,1 +1,${lines.length + 1} @@\n const start = 0;\n${lines.join("\n")}`,
    );
    const started = performance.now();
    const found = dodges(diff);
    const spent = performance.now() - started;
    expect(found.length).toBeGreaterThan(0);
    expect(spent).toBeLessThan(1000);
  });

  it("reports the line number in the new file for added code", () => {
    const found = dodges(
      change(
        "app.ts",
        `@@ -2,3 +2,4 @@\n const one = 1;\n-const two = 2;\n+x = 2; // ${sonarMark}\n+const three = 3;`,
      ),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ dodge: "suppression", file: "app.ts", line: 3 });
  });

  it("reports the line number in the old file for removed code", () => {
    const found = dodges(change("app.ts", `@@ -5,3 +5,2 @@\n keepOne();\n-  ${expectWord};\n keepTwo();`));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ dodge: "removed-test", file: "app.ts", line: 6 });
  });

  it("treats a carriage return as no part of the line", () => {
    const found = dodges(
      [change("app.ts", `@@ -1,1 +1,2 @@\r\n const a = 1;\r\n+x = 2; // ${sonarMark}\r\n`)].join("\r\n"),
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.sentence).toContain(`adds ${sonarMark}, which`);
  });

  it("handles CRLF, a rename, a binary file and a missing final newline in one diff", () => {
    const diff = [
      change("app.ts", `@@ -1,1 +1,2 @@\r\n const a = 1;\r\n+x = 2; // ${sonarMark}\r\n`),
      [
        "diff --git a/old-name.ts b/new-name.ts",
        "similarity index 100%",
        "rename from old-name.ts",
        "rename to new-name.ts",
      ].join("\n"),
      [
        "diff --git a/logo.png b/logo.png",
        "index 111..222 100644",
        "Binary files a/logo.png and b/logo.png differ",
      ].join("\n"),
      [
        "diff --git a/last.ts b/last.ts",
        "+++ b/last.ts",
        "@@ -1,1 +1,1 @@",
        "-old end",
        "\\ No newline at end of file",
        "+new end",
        "\\ No newline at end of file",
      ].join("\n"),
      change("other.ts", `@@ -1,1 +1,2 @@\n const a = 1;\n-  ${expectWord};`),
      change("moved.ts", `@@ -1,1 +1,2 @@\n const a = 1;\n+  ${expectWord};`),
    ].join("\n");
    expect(dodges(diff).map((found) => [found.dodge, found.file])).toEqual([["suppression", "app.ts"]]);
  });

  it.each(["", "   ", "diff --git a/app.ts b/app.ts\nold mode 100644\nnew mode 100755\n"])(
    "an empty diff is an error",
    (diff) => {
      expect(() => dodges(diff)).toThrow(/no change/);
    },
  );

  it("accepts a diff that only replaces a binary file", () => {
    expect(
      dodges(
        [
          "diff --git a/logo.png b/logo.png",
          "index 111..222 100644",
          "Binary files a/logo.png and b/logo.png differ",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("finds no dodge in the referee's own source", () => {
    for (const path of ["src/referee/dodges.ts", "src/referee/diff.ts"]) {
      const content = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
      const lines = content.replace(/\n$/, "").split("\n");
      const diff = `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -0,0 +1,${lines.length} @@\n${lines
        .map((line) => `+${line}`)
        .join("\n")}`;
      expect(dodges(diff), path).toEqual([]);
    }
  });
});
