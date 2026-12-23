import { describe, expect, it } from "vitest";
import type { JobCard } from "../src/jobs/card.ts";
import { variationCard } from "../src/jobs/views.ts";

// A card whose whole mouse plan is one click on the target, so the variation
// shows up in target and mouse alike.
function card(target: string, row: string): JobCard {
  return {
    id: "test-card",
    goal: "Do the thing on the page",
    start: "/budget",
    ready: { text: "Gift" },
    mouse: [{ click: target }],
    target,
    mustHear: ["Gift"],
    finished: { there: target, after: "reload" },
    variation: { row },
  };
}

describe("variationCard swaps addresses", () => {
  it("swaps the row and a later text with the same name", () => {
    const changed = variationCard(card("row(Kroger) > text(Kroger)", "Aldi"));
    expect(changed.target).toBe("row(Aldi) > text(Aldi)");
    expect(changed.mouse).toEqual([{ click: "row(Aldi) > text(Aldi)" }]);
  });

  it("swaps a later button with the same name as the row", () => {
    const changed = variationCard(card("row(#splurge) > button(#splurge)", "Corner"));
    expect(changed.target).toBe("row(Corner) > button(Corner)");
  });

  it("leaves a later name that is not the row name alone", () => {
    const changed = variationCard(card("row(Kroger) > text(Milk)", "Aldi"));
    expect(changed.target).toBe("row(Aldi) > text(Milk)");
  });

  it("leaves a later title alone even with the row name", () => {
    const changed = variationCard(card("row(Gift) > title(Gift)", "Aldi"));
    expect(changed.target).toBe("row(Aldi) > title(Gift)");
  });

  it("carries child and nth steps over untouched", () => {
    const changed = variationCard(card("row(Gift) > child(3)", "Aldi"));
    expect(changed.target).toBe("row(Aldi) > child(3)");
    expect(changed.mouse).toEqual([{ click: "row(Aldi) > child(3)" }]);
    expect(changed.finished).toEqual({ there: "row(Aldi) > child(3)", after: "reload" });
  });

  it("swaps a row name split over text nodes the same way", () => {
    const changed = variationCard(card("row(# clothing) > text(clothing)", "Corner"));
    expect(changed.target).toBe("row(Corner) > text(clothing)");
  });
});
