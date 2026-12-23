import { expect, it } from "vitest";
import { escapePageText } from "../src/gate/github.ts";

it.each([
  "http://evil.example",
  "https://10.0.0.1/a",
  "www.evil.example",
  "www.1a.example",
  "mailto:a@b.example",
])("%s from a page never becomes a link", (text) => {
  expect(escapePageText(`go to ${text} now`)).not.toMatch(/:\/\/|www\.|mailto:|\w\.[a-z]/i);
});

it("leaves a sentence and an amount readable", () => {
  expect(escapePageText("Price: £2.10. button")).toBe("Price: £2.10. button");
});

it("makes no html, no mention and no table cell", () => {
  expect(escapePageText("<b>@me|#1`")).toBe("&lt;b&gt;@\u200bme&#124;#\u200b1&#96;");
});
