import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type JobCard, loadCards, parseCard } from "../src/jobs/card.ts";
import { blindCard, handsCard, variationCard } from "../src/jobs/views.ts";

const JOBS = fileURLToPath(new URL("../demo-app/jobs", import.meta.url));

const CARD_IDS = ["till-add-item", "till-change-price", "till-open-sales", "till-remove-line"];

function demoCard(id: string): JobCard {
  return parseCard(JSON.parse(readFileSync(join(JOBS, `${id}.json`), "utf8")), `demo-app/jobs/${id}.json`);
}

// The message parseCard throws for a value, or a marker when it wrongly passes.
function problems(value: unknown): string {
  try {
    parseCard(value, "jobs/x.json");
    return "no problem found";
  } catch (error) {
    return (error as Error).message;
  }
}

// A valid card to bend in one field at a time.
function goodCard(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "till-change-price",
    goal: "Change the price of Oat milk to 2.10",
    start: "/",
    ready: { text: "Oat milk" },
    mouse: [{ click: "row(Oat milk) > price" }, { type: "2.10" }, { press: "Enter" }],
    target: "row(Oat milk) > price",
    mustHear: ["Oat milk"],
    finished: { read: "row(Oat milk) > price", equals: "£2.10", after: "reload" },
    ...over,
  };
}

describe("parseCard on the demo cards", () => {
  it("reads all four demo cards and round trips them", () => {
    for (const id of CARD_IDS) {
      const card = demoCard(id);
      expect(parseCard(JSON.parse(JSON.stringify(card)), "again")).toEqual(card);
      expect(card.id).toBe(id);
    }
  });

  it("reads the demo card with every field", () => {
    const card = demoCard("till-change-price");
    expect(card.goal).toBe("Change the price of Oat milk to 2.10");
    expect(card.mouse).toEqual([{ click: "row(Oat milk) > price" }, { type: "2.10" }, { press: "Enter" }]);
    expect(card.finished).toEqual({ read: "row(Oat milk) > price", equals: "£2.10", after: "reload" });
    expect(card.variation).toEqual({ row: "Cheddar cheese", value: "5.25", equals: "£5.25" });
  });
});

describe("parseCard rejects", () => {
  it("an empty card with every problem at once", () => {
    const message = problems({});
    for (const field of ["id", "goal", "start", "ready", "mouse", "target", "mustHear", "finished"]) {
      expect(message).toContain(field);
    }
  });

  it("a card that is not an object", () => {
    expect(problems("nope")).toMatch(/is an object, not "nope"/);
    expect(problems([1])).toMatch(/is an object, not \[1\]/);
  });

  const bad: [string, Record<string, unknown>, RegExp][] = [
    ["unknown field", { extra: 1 }, /extra is not a field of a job card/],
    ["bad id", { id: "Bad_ID" }, /id is not a job id/],
    ["missing id", { id: undefined }, /id is not a job id/],
    ["empty goal", { goal: "   " }, /goal is missing or empty/],
    ["relative start", { start: "budget" }, /start must begin with "\/"/],
    ["extra ready field", { ready: { text: "Oat milk", more: 1 } }, /ready\.more is not a field of ready/],
    ["empty ready text", { ready: { text: "" } }, /ready\.text is missing or empty/],
    ["no ready", { ready: 7 }, /ready is missing or not an object/],
    ["mouse not a list", { mouse: "click" }, /mouse is missing or not a list/],
    ["empty step", { mouse: [{}] }, /mouse\[0\] has 0 keys; a mouse step has exactly one/],
    ["two-key step", { mouse: [{ click: "a", type: "b" }] }, /mouse\[0\] has 2 keys/],
    ["unknown step key", { mouse: [{ zoom: "a" }] }, /mouse\[0\]\.zoom is not one of click, type, press/],
    ["empty step value", { mouse: [{ click: 5 }] }, /mouse\[0\]\.click is missing or empty/],
    ["step not an object", { prepare: ["click"] }, /prepare\[0\] is not an object/],
    ["bad target", { target: "row(Gift" }, /target .* is not an address/],
    ["target not text", { target: 5 }, /target is missing or empty/],
    ["mustHear not a list", { mustHear: "Gift" }, /mustHear is missing or not a list/],
    ["mustHear word not text", { mustHear: [5] }, /mustHear\[0\] is missing or empty/],
    ["empty mouse", { mouse: [] }, /mouse is empty/],
    ["empty mustHear", { mustHear: [] }, /mustHear is empty/],
    ["empty finished", { finished: {} }, /exactly one of read, there, gone or screen/],
    [
      "two finished heads",
      { finished: { read: "budget", equals: "1", after: "reload", screen: "/" } },
      /finished must have exactly one of read, there, gone or screen/,
    ],
    [
      "finished field of another kind",
      { finished: { there: "line(Oat milk)", after: "reload", shows: "budget" } },
      /finished\.shows is not allowed with finished\.there/,
    ],
    ["missing shows", { finished: { screen: "/" } }, /finished\.shows is missing/],
    [
      "two finished shapes",
      { finished: { read: "budget", equals: "1", shows: "budget" } },
      /finished\.shows is not allowed with finished\.read/,
    ],
    [
      "bad finished.after",
      { finished: { read: "budget", equals: "1", after: "stay" } },
      /finished\.after must be "reload"/,
    ],
    ["finished.after missing", { finished: { read: "budget", equals: "1" } }, /finished\.after is missing/],
    [
      "finished.equals missing",
      { finished: { read: "budget", after: "reload" } },
      /finished\.equals is missing/,
    ],
    [
      "finished.equals without read",
      { finished: { gone: "line(Oat milk)", equals: "1", after: "reload" } },
      /finished\.equals is not allowed with finished\.gone/,
    ],
    [
      "finished.after with screen",
      { finished: { screen: "/", shows: "sales-list", after: "reload" } },
      /finished\.after is not allowed with finished\.screen/,
    ],
    [
      "finished.screen relative",
      { finished: { screen: "sales", shows: "sales-list" } },
      /finished\.screen must begin with "\/"/,
    ],
    [
      "finished.shows not an address",
      { finished: { screen: "/", shows: "row(Gift" } },
      /finished\.shows .* is not an address/,
    ],
    [
      "unknown finished field",
      { finished: { screen: "/", shows: "sales-list", color: "red" } },
      /finished\.color is not a field of finished/,
    ],
    [
      "unknown finished field on read",
      { finished: { read: "budget", equals: "1", after: "reload", why: "x" } },
      /finished\.why is not a field of finished/,
    ],
    [
      "unknown variation field",
      { variation: { color: "red" } },
      /variation\.color is not a field of a variation/,
    ],
    ["empty variation", { variation: {} }, /variation is empty/],
    ["variation row not text", { variation: { row: 5 } }, /variation\.row is missing or empty/],
    ["cause not text", { cause: 7 }, /cause is missing or empty/],
    ["bad by", { by: "robot" }, /by must be "hand" or "scout"/],
  ];
  for (const [name, over, pattern] of bad) {
    it(`rejects ${name}`, () => {
      const card = goodCard(over);
      expect(problems(card)).toMatch(pattern);
      expect(problems(card)).toMatch(/^jobs\/x\.json: /);
    });
  }
});

describe("the three views of a card", () => {
  it("hides the variation from the Ear and from Tirion", () => {
    const card = demoCard("till-change-price");
    const blind = JSON.stringify(blindCard(card));
    const hands = JSON.stringify(handsCard(card));
    for (const secret of ["Cheddar cheese", "5.25", "£5.25", "variation", "cause"]) {
      expect(blind).not.toContain(secret);
      expect(hands).not.toContain(secret);
    }
    expect(JSON.stringify(card)).toContain("Cheddar cheese");
    expect(Object.keys(blindCard(card))).toEqual(["id", "goal", "start"]);
    expect(Object.keys(handsCard(card))).toEqual(["id", "goal", "start", "target", "mustHear", "finished"]);
    expect(handsCard(card).finished).toEqual(card.finished);
  });

  it("shows the Ear only the goal", () => {
    expect(blindCard(demoCard("till-open-sales"))).toEqual({
      id: "till-open-sales",
      goal: "Open today's sales",
      start: "/",
    });
  });
});

describe("variationCard", () => {
  it("swaps the row and the value everywhere", () => {
    const changed = variationCard(demoCard("till-change-price"));
    expect(changed.goal).toBe("Change the price of Cheddar cheese to 5.25");
    expect(changed.target).toBe("row(Cheddar cheese) > price");
    expect(changed.mouse).toEqual([
      { click: "row(Cheddar cheese) > price" },
      { type: "5.25" },
      { press: "Enter" },
    ]);
    expect(changed.finished).toEqual({
      read: "row(Cheddar cheese) > price",
      equals: "£5.25",
      after: "reload",
    });
    expect(changed.mustHear).toEqual(["price"]);
    expect(changed.variation).toBeUndefined();
  });

  it("swaps a prepared job and a gone-finished job", () => {
    const changed = variationCard(demoCard("till-remove-line"));
    expect(changed.goal).toBe("Remove Basmati rice from the basket");
    expect(changed.prepare).toEqual([{ click: "row(Basmati rice) > add" }]);
    expect(changed.mouse).toEqual([{ click: "line(Basmati rice) > remove" }]);
    expect(changed.finished).toEqual({ gone: "line(Basmati rice)", after: "reload" });
    expect(changed.mustHear).toEqual(["remove"]);
  });

  it("swaps a there-finished job", () => {
    const changed = variationCard(demoCard("till-add-item"));
    expect(changed.goal).toBe("Add Dark chocolate to the basket");
    expect(changed.target).toBe("row(Dark chocolate) > add");
    expect(changed.finished).toEqual({ there: "line(Dark chocolate)", after: "reload" });
  });

  it("keeps a screen finished when only the row changes", () => {
    const card = demoCard("till-open-sales");
    const prepared: JobCard = {
      ...card,
      mouse: [{ click: "row(Till) > open-sales" }],
      target: "row(Till) > open-sales",
      variation: { row: "Refunds" },
    };
    const changed = variationCard(prepared);
    expect(changed.target).toBe("row(Refunds) > open-sales");
    expect(changed.finished).toEqual({ screen: "/", shows: "sales-list", equals: "Today's sales" });
  });

  it("changes a name step only when it is exactly the name", () => {
    const card = parseCard(
      goodCard({
        target: "row(Gift) > price",
        mouse: [{ click: "row(Gift) > price" }],
        finished: { read: "row(Gift cards) > budget", equals: "£2.10", after: "reload" },
        mustHear: ["Gift cards"],
        variation: { row: "Cheddar" },
      }),
      "t",
    );
    const changed = variationCard(card);
    expect(changed.target).toBe("row(Cheddar) > price");
    expect(changed.finished).toEqual({
      read: "row(Gift cards) > budget",
      equals: "£2.10",
      after: "reload",
    });
    expect(changed.mustHear).toEqual(["Gift cards"]);
  });

  it("never cuts a longer name in the goal or mustHear", () => {
    const card = parseCard(
      goodCard({
        goal: "Change the amount for Gift cards",
        target: "row(Gift) > price",
        mustHear: ["Gift cards"],
        variation: { row: "Cheddar" },
      }),
      "t",
    );
    const changed = variationCard(card);
    expect(changed.goal).toBe("Change the amount for Gift cards");
    expect(changed.mustHear).toEqual(["Gift cards"]);
  });

  it("swaps whole words in the goal and mustHear", () => {
    const card = parseCard(
      goodCard({
        goal: "Change the amount for Gift to 100",
        target: "row(Gift) > price",
        mustHear: ["Gift", "amount"],
        variation: { row: "Cheddar" },
      }),
      "t",
    );
    const changed = variationCard(card);
    expect(changed.goal).toBe("Change the amount for Cheddar to 100");
    expect(changed.mustHear).toEqual(["Cheddar", "amount"]);
  });

  it("never replaces the typed value inside a longer number", () => {
    const card = parseCard(
      goodCard({
        goal: "Change the amount for Gift to 100",
        mouse: [{ click: "row(Gift) > budget" }, { type: "1" }, { press: "Enter" }],
        finished: { read: "row(Gift) > budget", equals: "1.00", after: "reload" },
        variation: { value: "100" },
      }),
      "t",
    );
    const changed = variationCard(card);
    expect(changed.goal).toBe("Change the amount for Gift to 100");
    expect(changed.mouse).toEqual([{ click: "row(Gift) > budget" }, { type: "100" }, { press: "Enter" }]);
    expect(changed.finished).toEqual({
      read: "row(Gift) > budget",
      equals: "1.00",
      after: "reload",
    });
  });

  it("throws without a variation", () => {
    const { variation: _dropped, ...card } = demoCard("till-open-sales");
    expect(() => variationCard(card)).toThrow(/till-open-sales: the card has no variation/);
  });

  it("throws when the variation changes nothing", () => {
    const card = demoCard("till-change-price");
    expect(() => variationCard({ ...card, variation: { row: "Oat milk" } })).toThrow(
      /the variation changes nothing/,
    );
    const clicks = demoCard("till-remove-line");
    expect(() => variationCard({ ...clicks, variation: { value: "5.25" } })).toThrow(
      /the variation changes nothing/,
    );
  });
});

describe("loadCards", () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "cards-"));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  function write(name: string, text: string): void {
    writeFileSync(join(folder, name), text, "utf8");
  }

  it("loads cards sorted by id", () => {
    write("till-add-item.json", JSON.stringify(demoCard("till-add-item")));
    write("till-change-price.json", JSON.stringify(demoCard("till-change-price")));
    const cards = loadCards(folder);
    expect(cards.map((card) => card.id)).toEqual(["till-add-item", "till-change-price"]);
  });

  it("refuses a file named other than <id>.json", () => {
    write("wrong-name.json", JSON.stringify(demoCard("till-add-item")));
    expect(() => loadCards(folder)).toThrow(/the card in "wrong-name.json" has id "till-add-item"/);
  });

  it("refuses a file that is not JSON", () => {
    write("till-add-item.json", "{oops");
    expect(() => loadCards(folder)).toThrow(/is not JSON/);
  });

  it("refuses an empty folder and ignores other files", () => {
    write("notes.txt", "nothing to see");
    expect(() => loadCards(folder)).toThrow(/holds no job cards/);
  });

  it("refuses a missing folder", () => {
    expect(() => loadCards(join(folder, "nope"))).toThrow(/cannot read the job folder/);
  });
});

describe("a hidden case for a job with no table", () => {
  const card = (variation: unknown): JobCard =>
    parseCard(
      {
        id: "budget-open-month",
        goal: "Open Nov, not November 35",
        start: "/budget",
        ready: { text: "Gift" },
        mouse: [{ click: "text(Nov)" }, { type: "3" }],
        target: "text(Nov)",
        mustHear: ["Nov"],
        finished: { screen: "/budget", shows: "text(3)", equals: "Nov" },
        cause: "src/budget/Nov.tsx",
        variation,
      },
      "card",
    );

  it("changes the words everywhere, whole words only, and never the file", () => {
    const varied = variationCard(card({ words: { Nov: "Oct", "3": "2", "/budget": "/plans" } }));
    expect(varied).toEqual({
      id: "budget-open-month",
      goal: "Open Oct, not November 35",
      start: "/plans",
      ready: { text: "Gift" },
      mouse: [{ click: "text(Oct)" }, { type: "2" }],
      target: "text(Oct)",
      mustHear: ["Oct"],
      finished: { screen: "/plans", shows: "text(2)", equals: "Oct" },
      cause: "src/budget/Nov.tsx",
    });
  });

  it("may start from another place on the same page", () => {
    const varied = variationCard(card({ prepare: [{ click: "text(Feb)" }] }));
    expect(varied.prepare).toEqual([{ click: "text(Feb)" }]);
    expect(varied.target).toBe("text(Nov)");
  });

  it("refuses a word the card never says: nothing would be varied", () => {
    expect(() => variationCard(card({ words: { Nov: "Oct", Mars: "Venus" } }))).toThrow("does not say Mars");
  });

  it.each([
    [{ words: {} }, /words must name other words/],
    [{ words: { Nov: "Nov" } }, /words must name other words/],
    [{ words: { Nov: "Oct" }, row: "Gift" }, /row does not go with words/],
    [{ prepare: [] }, /variation.prepare is empty/],
  ])("refuses %j", (variation, why) => {
    expect(() => card(variation)).toThrow(why);
  });
});

it("every job of the real app has a hidden case: without one no repair of it can ever count", () => {
  const cards = loadCards(fileURLToPath(new URL("../apps/actual/jobs", import.meta.url)));
  expect(cards).toHaveLength(19);
  for (const one of cards) expect(() => variationCard(one), one.id).not.toThrow();
});
