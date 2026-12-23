import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Address, addressText, find, parseAddress, resolve } from "../src/jobs/address.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/address.html", import.meta.url));

function named(role: "row" | "line" | "button" | "text" | "title", name: string): Address {
  return [{ kind: "name", role, name }];
}

describe("parseAddress", () => {
  it("reads every kind of address", () => {
    const good: [string, Address][] = [
      ["row(Gift) > budget", [...named("row", "Gift"), { kind: "part", part: "budget" }]],
      ["budget", [{ kind: "part", part: "budget" }]],
      ["row(Gift)", named("row", "Gift")],
      ["line(Oat milk) > remove", [...named("line", "Oat milk"), { kind: "part", part: "remove" }]],
      ["button(Take payment)", named("button", "Take payment")],
      ["text(Food)", named("text", "Food")],
      [
        "row(Bills (Flexible)) > budget",
        [...named("row", "Bills (Flexible)"), { kind: "part", part: "budget" }],
      ],
      ["line(Bread & butter-2)", named("line", "Bread & butter-2")],
      [
        "row(Gift) > price > edit",
        [...named("row", "Gift"), { kind: "part", part: "price" }, { kind: "part", part: "edit" }],
      ],
      ["title(notes)", named("title", "notes")],
      ["row(Gift) > title(notes)", [...named("row", "Gift"), ...named("title", "notes")]],
      ["row(Kroger) > text(Kroger)", [...named("row", "Kroger"), ...named("text", "Kroger")]],
      ["row(12/18/2026) > button(#splurge)", [...named("row", "12/18/2026"), ...named("button", "#splurge")]],
      ["row(Gift) > child(3)", [...named("row", "Gift"), { kind: "child", number: 3 }]],
      [
        "budget > nth(2) > text(0.00)",
        [{ kind: "part", part: "budget" }, { kind: "nth", number: 2 }, ...named("text", "0.00")],
      ],
    ];
    for (const [text, address] of good) {
      expect(parseAddress(text)).toEqual(address);
      expect(addressText(parseAddress(text))).toBe(addressText(address));
    }
    expect(addressText(parseAddress("  row( Gift )   >   budget  "))).toBe("row(Gift) > budget");
  });

  it("reads names with any character but a line break", () => {
    expect(parseAddress("row(Olive Garden's)")).toEqual(named("row", "Olive Garden's"));
    expect(parseAddress("row(Café £2/day)")).toEqual(named("row", "Café £2/day"));
    expect(parseAddress("row(Bills (Flexible))")).toEqual(named("row", "Bills (Flexible)"));
    expect(parseAddress("row(Oat milk & Co-2)")).toEqual(named("row", "Oat milk & Co-2"));
  });

  it("says where the mistake is", () => {
    const bad: [string, RegExp][] = [
      ["", /empty/],
      ["   ", /empty/],
      ["row(Gift", /not closed.*position 8/],
      ["row(Oat\nmilk)", /line break is not allowed in a name.*position 7/],
      ["row()", /name in brackets is empty.*position 4/],
      ["row(   )", /name in brackets is empty/],
      ["row())", /name in brackets is empty.*position 4/],
      ["row(Gift))", /expected ">" or the end.*position 9/],
      ["table(Gift)", /not a kind of thing to name.*position 0/],
      ["row (Gift)", /expected ">" or the end.*position 4/],
      ["row(Gift) add", /expected ">" or the end.*position 10/],
      ["row(Gift) >", /the address is empty or ends with a part missing.*position 11/],
      ["row(Gift) > > add", /expected a part.*position 12/],
      ["row(Gift) > Gift", /expected a part.*position 12/],
      ["Budget", /expected a part.*position 0/],
      ["> budget", /expected a part.*position 0/],
      ["line(Oat milk", /not closed.*position 13/],
      ["child(0)", /not a whole number from 1 to 99.*position 6/],
      ["child(100)", /not a whole number from 1 to 99.*position 6/],
      ["child()", /not a whole number from 1 to 99.*position 6/],
      ["child(x)", /not a whole number from 1 to 99.*position 6/],
      ["child(1a)", /not a whole number from 1 to 99.*position 7/],
      ["nth(0)", /not a whole number from 1 to 99.*position 4/],
      ["child(3", /not closed.*position 7/],
    ];
    for (const [text, pattern] of bad) {
      expect(() => parseAddress(text)).toThrow(pattern);
    }
  });
});

describe("resolve and find", () => {
  let browser: Awaited<ReturnType<typeof chromium.launch>>;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch();
    page = await browser.newPage();
    await page.goto(`file://${FIXTURE}`);
  });

  afterAll(async () => {
    await browser.close();
  });

  it("tells Gift from Gift cards", async () => {
    const gift = resolve(page, parseAddress("row(Gift) > budget"));
    const cards = resolve(page, parseAddress("row(Gift cards) > budget"));
    expect(await gift.count()).toBe(1);
    expect(await cards.count()).toBe(1);
    expect(await gift.innerText()).toBe("Gift");
    expect(await cards.innerText()).toBe("Gift cards");
  });

  it("finds a line by its first text node and a button by its name", async () => {
    expect(await (await find(page, parseAddress("line(Oat milk) > remove"))).count()).toBe(1);
    expect(await (await find(page, parseAddress("line(Butter) > remove"))).count()).toBe(1);
    expect(await (await find(page, parseAddress("button(Take payment)"))).innerText()).toBe("Take payment");
  });

  it("resolves a bare part across the whole page", async () => {
    await expect(find(page, parseAddress("remove"))).rejects.toThrow(/2 visible matches/);
    expect(await resolve(page, parseAddress("row(Butter) > remove")).count()).toBe(0);
  });

  it("ignores a hidden duplicate", async () => {
    expect(await (await find(page, parseAddress("row(Salt) > budget"))).count()).toBe(1);
  });

  it("says when nothing matches", async () => {
    await expect(find(page, parseAddress("row(Nothing)"))).rejects.toThrow(/no visible matches/);
    await expect(find(page, parseAddress("missing-part"))).rejects.toThrow(/no visible matches/);
  });

  it("says how many matches there are", async () => {
    await expect(find(page, parseAddress("row(Pepper)"))).rejects.toThrow(/2 visible matches/);
    await expect(find(page, parseAddress("budget"))).rejects.toThrow(/5 visible matches/);
  });

  it("keeps the page untouched", async () => {
    const before = await page.content();
    await find(page, parseAddress("row(Gift) > budget"));
    expect(await page.content()).toBe(before);
  });

  it("finds a title by its attribute, first or inside a row", async () => {
    expect(await (await find(page, parseAddress("title(notes)"))).count()).toBe(1);
    expect(await (await find(page, parseAddress("row(Gift) > title(notes)"))).count()).toBe(1);
  });

  it("reads a label that is split over text nodes in one text-only button", async () => {
    expect(await resolve(page, parseAddress("row(# clothing)")).count()).toBe(1);
  });

  it("looks inside what was found for text, a button, a child and a match", async () => {
    const text = await find(page, parseAddress("row(Kroger) > text(Kroger)"));
    expect(await text.count()).toBe(1);
    expect(await text.innerText()).toBe("Kroger");
    const button = await find(page, parseAddress("row(12/18/2026) > button(#splurge)"));
    expect(await button.innerText()).toBe("#splurge");
    const first = await find(page, parseAddress("line(Oat milk) > child(1)"));
    expect(await first.innerText()).toBe("Oat milk");
    const second = await find(page, parseAddress("line(Oat milk) > child(2)"));
    expect(await second.innerText()).toBe("remove");
    const match = await find(page, parseAddress("budget > nth(2)"));
    expect(await match.innerText()).toBe("Gift cards");
    expect(await (await find(page, parseAddress("budget > nth(1)"))).innerText()).toBe("Gift");
  });

  it("says when a child step lands outside what was found", async () => {
    await expect(find(page, parseAddress("line(Oat milk) > child(3)"))).rejects.toThrow(/no visible matches/);
  });

  it("refuses child and nth as the first step", () => {
    expect(() => resolve(page, parseAddress("child(3)"))).toThrow(/must come after a step/);
    expect(() => resolve(page, parseAddress("nth(2)"))).toThrow(/must come after a step/);
  });

  it("refuses an address that names a row after the first step", () => {
    const address: Address = [...named("row", "Gift"), ...named("row", "Salt")];
    expect(() => resolve(page, address)).toThrow(/must come first/);
  });

  it("refuses an empty address", () => {
    expect(() => resolve(page, [])).toThrow(/empty/);
  });

  it("registers its selector engine twice without throwing", async () => {
    // The ?query makes a second module instance in the same process.
    const specifier = "../src/jobs/address.ts?again";
    const again = await import(specifier);
    expect(again.parseAddress("row(Gift)")).toEqual(parseAddress("row(Gift)"));
  });
});
