import { describe, expect, it } from "vitest";
import { parseDiff } from "../src/referee/diff.ts";

describe("parseDiff", () => {
  it("splits a hunk into added, removed and context lines with their line numbers", () => {
    const parsed = parseDiff(
      [
        "diff --git a/src/app.ts b/src/app.ts",
        "--- a/src/app.ts",
        "+++ b/src/app.ts",
        "@@ -2,4 +2,5 @@",
        " const one = 1;",
        "-const two = 2;",
        "+const two = twenty;",
        "+const three = 3;",
        " const four = 4;",
      ].join("\n"),
    );
    expect(parsed.files).toHaveLength(1);
    const file = parsed.files[0];
    expect(file?.path).toBe("src/app.ts");
    expect(file?.hunks).toHaveLength(1);
    const lines = file?.hunks[0]?.lines ?? [];
    expect(lines.map((line) => [line.kind, line.text, line.number])).toEqual([
      ["context", "const one = 1;", 2],
      ["removed", "const two = 2;", 3],
      ["added", "const two = twenty;", 3],
      ["added", "const three = 3;", 4],
      ["context", "const four = 4;", 5],
    ]);
  });

  it("keeps line numbers across two hunks and ignores the hunk heading", () => {
    const parsed = parseDiff(
      [
        "diff --git a/app.ts b/app.ts",
        "--- a/app.ts",
        "+++ b/app.ts",
        "@@ -1,2 +1,2 @@ heading here",
        " first",
        "+ second",
        "@@ -10,1 +11,2 @@",
        "- tenth",
        "+ eleventh",
      ].join("\n"),
    );
    const lines = parsed.files[0]?.hunks.flatMap((hunk) => hunk.lines) ?? [];
    expect(lines.map((line) => [line.kind, line.number])).toEqual([
      ["context", 1],
      ["added", 2],
      ["removed", 10],
      ["added", 11],
    ]);
  });

  it("reads several files and strips the trailing carriage return", () => {
    const parsed = parseDiff(
      [
        "diff --git a/one.ts b/one.ts",
        "+++ b/one.ts",
        "@@ -1,1 +1,1 @@",
        "+kept",
        "diff --git a/two.ts b/two.ts",
        "+++ b/two.ts",
        "@@ -1,1 +1,1 @@",
        "+kept too",
      ].join("\r\n"),
    );
    expect(parsed.files.map((file) => file.path)).toEqual(["one.ts", "two.ts"]);
    expect(parsed.files[0]?.hunks[0]?.lines[0]?.text).toBe("kept");
  });

  it("keeps a pure rename with its new path and no hunks", () => {
    const parsed = parseDiff(
      [
        "diff --git a/old-name.ts b/new-name.ts",
        "similarity index 100%",
        "rename from old-name.ts",
        "rename to new-name.ts",
      ].join("\n"),
    );
    const file = parsed.files[0];
    expect(file?.path).toBe("new-name.ts");
    expect(file?.oldPath).toBe("old-name.ts");
    expect(file?.renamed).toBe(true);
    expect(file?.hunks).toHaveLength(0);
  });

  it("reads a rename that also edits content", () => {
    const parsed = parseDiff(
      [
        "diff --git a/old.ts b/new.ts",
        "similarity index 80%",
        "rename from old.ts",
        "rename to new.ts",
        "--- a/old.ts",
        "+++ b/new.ts",
        "@@ -1,1 +1,1 @@",
        "+fresh line",
      ].join("\n"),
    );
    const file = parsed.files[0];
    expect(file?.path).toBe("new.ts");
    expect(file?.renamed).toBe(true);
    expect(file?.hunks[0]?.lines[0]?.text).toBe("fresh line");
  });

  it("marks a deleted file and keeps its old path", () => {
    const parsed = parseDiff(
      [
        "diff --git a/gone.ts b/gone.ts",
        "deleted file mode 100644",
        "--- a/gone.ts",
        "+++ /dev/null",
        "@@ -1,1 +0,0 @@",
        "-last line",
      ].join("\n"),
    );
    const file = parsed.files[0];
    expect(file?.deleted).toBe(true);
    expect(file?.path).toBe("gone.ts");
    expect(file?.hunks[0]?.lines[0]).toMatchObject({ kind: "removed", number: 1 });
  });

  it("marks a binary file and reads no lines from it", () => {
    const parsed = parseDiff(
      [
        "diff --git a/picture.png b/picture.png",
        "index 111..222 100644",
        "Binary files a/picture.png and b/picture.png differ",
      ].join("\n"),
    );
    expect(parsed.files[0]?.binary).toBe(true);
    expect(parsed.files[0]?.hunks).toHaveLength(0);
  });

  it("handles a git binary patch header", () => {
    const parsed = parseDiff(
      ["diff --git a/blob b/blob", "index 111..222 100644", "GIT binary patch"].join("\n"),
    );
    expect(parsed.files[0]?.binary).toBe(true);
  });

  it("reads quoted paths and paths with spaces", () => {
    const parsed = parseDiff(
      [
        'diff --git "a/with space.ts" "b/with space.ts"',
        '"--- a/with space.ts"',
        '"+++ b/with space.ts"',
        "@@ -1,1 +1,1 @@",
        "+ok",
      ].join("\n"),
    );
    expect(parsed.files[0]?.path).toBe("with space.ts");
    expect(parsed.files[0]?.hunks[0]?.lines[0]?.text).toBe("ok");
  });

  it("ignores a no-newline marker and still counts the line before it", () => {
    const parsed = parseDiff(
      [
        "diff --git a/app.ts b/app.ts",
        "+++ b/app.ts",
        "@@ -1,1 +1,1 @@",
        "-old end",
        "\\ No newline at end of file",
        "+new end",
        "\\ No newline at end of file",
      ].join("\n"),
    );
    const lines = parsed.files[0]?.hunks[0]?.lines ?? [];
    expect(lines.map((line) => [line.kind, line.text, line.number])).toEqual([
      ["removed", "old end", 1],
      ["added", "new end", 1],
    ]);
  });

  it("accepts a plain unified diff without git headers", () => {
    const parsed = parseDiff(["--- plain.ts", "+++ plain.ts", "@@ -1,1 +1,1 @@", "+only"].join("\n"));
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0]?.path).toBe("plain.ts");
    expect(parsed.files[0]?.hunks[0]?.lines[0]).toMatchObject({ kind: "added", text: "only" });
  });

  it("returns no files for text with no diff in it", () => {
    expect(parseDiff("just some notes").files).toHaveLength(0);
  });
});
