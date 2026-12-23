import { expect, it } from "vitest";
import { describeWait } from "../src/gate-proof.ts";

it.each([
  [-1, "in the past"],
  [0, "now"],
  [59, "in 59 min"],
  [120, "in 2 h"],
  [90, "in 1 h 30 min"],
  [1501, "in more than a day"],
])("says %i minutes as %s", (minutes, words) => {
  expect(describeWait(minutes)).toBe(words);
});
