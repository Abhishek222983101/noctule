// Tests for src/jobs/finished.ts: every rule kind, decided against real
// pages — the demo till and small test sites. The browser is closed even
// when an assertion fails.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import { parseAddress, resolve } from "../src/jobs/address.ts";
import type { Finished, JobCard } from "../src/jobs/card.ts";
import { parseCard } from "../src/jobs/card.ts";
import { alreadyDone, finished, textMatches } from "../src/jobs/finished.ts";
import { variationCard } from "../src/jobs/views.ts";
import { startSite } from "./helpers/site.ts";

const JOBS = fileURLToPath(new URL("../demo-app/jobs", import.meta.url));

function demoCard(id: string): JobCard {
  return JSON.parse(readFileSync(`${JOBS}/${id}.json`, "utf8")) as JobCard;
}

// A card with only what finished() reads: the finished rule and the ready text.
function card(finishedRule: Finished, readyText = "Budget"): JobCard {
  return {
    id: "night-test-read",
    goal: "Read the amount",
    start: "/",
    ready: { text: readyText },
    mouse: [{ click: "row(Budget) > amount" }],
    target: "row(Budget) > amount",
    mustHear: ["Budget"],
    finished: finishedRule,
  };
}

// A page with one row named Budget and one amount. The text stands in for
// what the app would show after a reload.
function amountPage(text: string): string {
  return (
    `<body><ul><li data-testid="row"><span data-testid="item-name">Budget</span>` +
    `<span data-testid="amount">${text}</span></li></ul></body>`
  );
}

async function withBrowser(run: (page: Page) => Promise<void>): Promise<void> {
  const browser = await openBrowser();
  try {
    await run(browser.page);
  } finally {
    await browser.close();
  }
}

const READY = { text: "Budget" };

describe("finished with a read rule", () => {
  it("the values that hold the expected one, over one browser", async () => {
    const cases: Array<[string, string, string]> = [
      ["100.00 is held by a value that is equal to it", "100.00", "100.00"],
      ["100.00 is held by a value it ends with after a space", "Budgeted 100.00", "100.00"],
      ["100.00 is held by a value with white space to collapse", "Budgeted\n  100.00", "100.00"],
      ["2.10 is held by a value it ends with after a currency sign", "£2.10", "2.10"],
      ["£2.10 is held by a value that is equal to it", "£2.10", "£2.10"],
    ];
    const site = await startSite(
      Object.fromEntries(cases.map(([, text], index) => [`/p${index}`, amountPage(text)])),
    );
    try {
      await withBrowser(async (page) => {
        for (const [index, [name, text, expected]] of cases.entries()) {
          await openPage(page, `${site.origin}/p${index}`, READY);
          const result = await finished(
            page,
            card({ read: "row(Budget) > amount", equals: expected, after: "reload" }),
            `${site.origin}/p${index}`,
          );
          expect(result.ok, name).toBe(true);
          expect(result.found, name).toBe(text.replace(/\s+/g, " ").trim());
        }
      });
    } finally {
      await site.close();
    }
  });

  it("the values that do not hold the expected one, over one browser", async () => {
    const cases: Array<[string, string, string]> = [
      ["1100.00 does not hold 100.00: the text before it is a digit, not a space", "1100.00", "100.00"],
      ["1100.00 does not hold £2.10", "1100.00", "£2.10"],
      ["a different value does not hold the expected one", "£1.85", "£2.10"],
    ];
    const site = await startSite(
      Object.fromEntries(cases.map(([, text], index) => [`/p${index}`, amountPage(text)])),
    );
    try {
      await withBrowser(async (page) => {
        for (const [index, [name, text, expected]] of cases.entries()) {
          await openPage(page, `${site.origin}/p${index}`, READY);
          const result = await finished(
            page,
            card({ read: "row(Budget) > amount", equals: expected, after: "reload" }),
            `${site.origin}/p${index}`,
            { okMs: 300 },
          );
          expect(result.ok, name).toBe(false);
          expect(result.found, name).toBe(text);
          expect(result.sentence, name).toContain(expected);
        }
      });
    } finally {
      await site.close();
    }
  });

  it("an entry's value, a missing amount and two matches, over one browser", async () => {
    const site = await startSite({
      "/form":
        '<body><div data-testid="row"><span data-testid="item-name">Budget</span>' +
        '<input data-testid="amount" value="100.00"></div></body>',
      "/none": "<body><span>Budget</span></body>",
      "/two": '<body><span data-testid="amount">100.00</span><span data-testid="amount">100.00</span></body>',
    });
    try {
      await withBrowser(async (page) => {
        await openPage(page, `${site.origin}/form`, READY);
        const entry = await finished(
          page,
          card({ read: "row(Budget) > amount", equals: "100.00", after: "reload" }),
          `${site.origin}/form`,
        );
        expect(entry.ok).toBe(true);
        expect(entry.found).toBe("100.00");

        await openPage(page, `${site.origin}/none`, { text: "Budget" });
        const none = await finished(
          page,
          card({ read: "amount", equals: "100.00", after: "reload" }, "Budget"),
          `${site.origin}/none`,
          { okMs: 300 },
        );
        expect(none.ok).toBe(false);
        expect(none.found).toBe("");
        expect(none.sentence).toContain("is not on the page after the reload");

        await openPage(page, `${site.origin}/two`, { text: "100.00" });
        const attempt = finished(
          page,
          card({ read: "amount", equals: "100.00", after: "reload" }, "100.00"),
          `${site.origin}/two`,
        );
        await expect(attempt).rejects.toThrow(/2 visible matches/);
      });
    } finally {
      await site.close();
    }
  });

  it("the ready text that never comes back is never a pass, not even for gone", async () => {
    // First visit shows READY; after the reload the page is empty of it.
    const site = await startSite({
      "/flaky": (n: number) =>
        n === 1
          ? '<body><span>READY</span><span data-testid="amount">100.00</span></body>'
          : "<body><span>gone</span></body>",
    });
    try {
      await withBrowser(async (page) => {
        await openPage(page, `${site.origin}/flaky`, { text: "READY" });
        const result = await finished(
          page,
          card({ gone: "amount", after: "reload" }, "READY"),
          `${site.origin}/flaky`,
          { readyMs: 1_000 },
        );
        expect(result.ok).toBe(false);
        expect(result.found).toBe("");
        expect(result.sentence).toContain("never came back");
      });
    } finally {
      await site.close();
    }
  });
});

describe("finished on the demo till", () => {
  let url: string;
  let close: () => Promise<void>;

  beforeEach(async () => {
    const demo = await startDemo();
    url = `${demo.url}/`;
    close = demo.close;
  });

  afterEach(async () => {
    await close();
  });

  it("a fresh till is not finished, a changed price is", async () => {
    await withBrowser(async (page) => {
      await openPage(page, url, { text: "Oat milk" });
      const fresh = await finished(page, demoCard("till-change-price"), url, { okMs: 300 });
      expect(fresh.ok).toBe(false);
      expect(fresh.found).toBe("£1.85");
      await resolve(page, parseAddress("row(Oat milk) > price")).click();
      await page.keyboard.type("2.10");
      await page.keyboard.press("Enter");
      const changed = await finished(page, demoCard("till-change-price"), url);
      expect(changed.ok).toBe(true);
      expect(changed.found).toBe("£2.10");
    });
  });

  it("there, then gone, for a basket line", async () => {
    await withBrowser(async (page) => {
      await openPage(page, url, { text: "Oat milk" });
      const basket = { there: "line(Oat milk)", after: "reload" } as Finished;
      const never = await finished(page, card(basket, "Oat milk"), url);
      expect(never.ok).toBe(false);
      expect(never.found).toBe("no match");
      await resolve(page, parseAddress("row(Oat milk) > add")).click();
      const added = await finished(page, card(basket, "Oat milk"), url);
      expect(added.ok).toBe(true);
      expect(added.found).toBe("1 match");

      const still = await finished(page, demoCard("till-remove-line"), url);
      expect(still.ok).toBe(false);

      await resolve(page, parseAddress("line(Oat milk) > remove")).click();
      const removed = await finished(page, demoCard("till-remove-line"), url);
      expect(removed.ok).toBe(true);
      expect(removed.found).toBe("no match");
    });
  });

  it("a screen rule wants the path and the thing visible, and refuses the wrong path", async () => {
    await withBrowser(async (page) => {
      await openPage(page, url, { text: "Oat milk" });
      const before = await finished(page, demoCard("till-open-sales"), url, { okMs: 300 });
      expect(before.ok).toBe(false);
      expect(before.found).toBe("/");
      expect(before.sentence).toContain("not visible");

      await resolve(page, parseAddress("open-sales")).first().click();
      const after = await finished(page, demoCard("till-open-sales"), url);
      expect(after.ok).toBe(true);
      expect(after.found).toBe("/");

      const wrong = card({ screen: "/sales", shows: "sales-list" }, "Oat milk");
      const refused = await finished(page, wrong, url, { okMs: 300 });
      expect(refused.ok).toBe(false);
      expect(refused.found).toBe("/");
      expect(refused.sentence).toContain('not "/sales"');
    });
  });
});

describe("finished with a screen rule that says what the thing must read", () => {
  it("the sales heading that says the right thing is finished; the wrong text is not", async () => {
    const demo = await startDemo();
    const url = `${demo.url}/`;
    try {
      await withBrowser(async (page) => {
        await openPage(page, url, { text: "Oat milk" });
        await resolve(page, parseAddress("open-sales")).first().click();
        const right = await finished(
          page,
          card({ screen: "/", shows: "sales-list", equals: "Today's sales" }, "Oat milk"),
          url,
        );
        expect(right.ok).toBe(true);
        const wrong = await finished(
          page,
          card({ screen: "/", shows: "sales-list", equals: "Today's costs" }, "Oat milk"),
          url,
          { okMs: 300 },
        );
        expect(wrong.ok).toBe(false);
        expect(wrong.found).toBe("Today's sales");
      });
    } finally {
      await demo.close();
    }
  });

  it("the path of a screen rule: a beginning, an exact path, or no match at all", async () => {
    const cases: Array<[string, string, boolean]> = [
      ["a path ending with / matches as a beginning", "/accounts/", true],
      ["a path without a trailing / must be exact", "/accounts/ally-savings", false],
      ["a different beginning does not match", "/accounts/other/", false],
    ];
    const site = await startSite({
      "/accounts/ally-savings/": '<body><span data-testid="account-name">Ally Savings</span></body>',
    });
    try {
      await withBrowser(async (page) => {
        for (const [name, screen, ok] of cases) {
          await openPage(page, `${site.origin}/accounts/ally-savings/`, { text: "Ally Savings" });
          const result = await finished(
            page,
            card({ screen, shows: "account-name", equals: "Ally Savings" }, "Ally Savings"),
            `${site.origin}/accounts/ally-savings/`,
            { okMs: 300 },
          );
          expect(result.ok, name).toBe(ok);
        }
      });
    } finally {
      await site.close();
    }
  });
});

describe("finished with a value that needs a moment", () => {
  it("a value that appears late is waited for; one that never comes is a no", async () => {
    const site = await startSite({
      "/late":
        '<body><span>Budget</span><span data-testid="amount" id="amount">nothing yet</span>' +
        '<script>setTimeout(() => { document.getElementById("amount").textContent = "100.00"; }, 400);</script></body>',
      "/never": '<body><span>Budget</span><span data-testid="amount">nothing yet</span></body>',
    });
    try {
      await withBrowser(async (page) => {
        await openPage(page, `${site.origin}/late`, { text: "Budget" });
        const late = await finished(
          page,
          card({ read: "amount", equals: "100.00", after: "reload" }, "Budget"),
          `${site.origin}/late`,
        );
        expect(late.ok).toBe(true);
        expect(late.found).toBe("100.00");

        await openPage(page, `${site.origin}/never`, { text: "Budget" });
        const never = await finished(
          page,
          card({ read: "amount", equals: "100.00", after: "reload" }, "Budget"),
          `${site.origin}/never`,
          { okMs: 300 },
        );
        expect(never.ok).toBe(false);
        expect(never.found).toBe("nothing yet");
      });
    } finally {
      await site.close();
    }
  });

  it("gone must stay gone: a list drawn later is not a success", async () => {
    // The amount is hidden when the ready text shows, then drawn at 700 ms,
    // after gone's 500 ms of staying gone has begun.
    const site = await startSite({
      "/late-list":
        "<body><style>.hidden { display: none; }</style><span>Budget</span>" +
        '<span data-testid="amount" class="hidden">100.00</span>' +
        '<script>setTimeout(() => { document.querySelector("[data-testid=amount]").classList.remove("hidden"); }, 700);</script></body>',
    });
    try {
      await withBrowser(async (page) => {
        await openPage(page, `${site.origin}/late-list`, { text: "Budget" });
        const result = await finished(
          page,
          card({ gone: "amount", after: "reload" }, "Budget"),
          `${site.origin}/late-list`,
        );
        expect(result.ok).toBe(false);
        expect(result.sentence).toContain("came back");
      });
    } finally {
      await site.close();
    }
  });
});

describe("the comparison and the no-match answer", () => {
  it.each([
    ["a digit before the gap makes it a thousands sign", "1 100.00", "100.00", false],
    ["a no-break space with a digit before it is one too", "1\\u00a0100.00", "100.00", false],
    ["two thousands signs are still a thousands sign", "1 000 100.00", "100.00", false],
    ["a word before the space still holds the value", "Budgeted 100.00", "100.00", true],
    ["a currency sign before the value still holds it", "\u00a32.10", "2.10", true],
    ["a digit touching the value does not hold it", "1100.00", "100.00", false],
  ])("textMatches: %s", (_name, seen, expected, ok) => {
    expect(textMatches(seen, expected)).toBe(ok);
  });

  // The no-match and two-match answers are covered over one browser in the
  // read-rule describe above.
});

describe("finished reads only what a person sees", () => {
  // The label a good fix would add for screen readers alone.
  const SR_ONLY =
    ".sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; " +
    "clip: rect(0, 0, 0, 0); clip-path: inset(50%); }";

  function seenPage(amount: string): string {
    return (
      `<body><style>${SR_ONLY}</style><ul><li data-testid="row">` +
      `<span data-testid="item-name">Budget</span>` +
      `<span data-testid="amount">${amount}</span></li></ul></body>`
    );
  }

  it("an sr-only label beside the value does not change what is read, over one browser", async () => {
    const site = await startSite({
      "/labelled": seenPage(
        '<span class="sr-only">Edit budgeted amount for </span>100.00<span class="sr-only"> in Gift</span>',
      ),
    });
    try {
      await withBrowser(async (page) => {
        await openPage(page, `${site.origin}/labelled`, READY);
        const result = await finished(
          page,
          card({ read: "row(Budget) > amount", equals: "100.00", after: "reload" }),
          `${site.origin}/labelled`,
        );
        expect(result.ok).toBe(true);
        expect(result.found).toBe("100.00");
      });
    } finally {
      await site.close();
    }
  });

  it("a value that stands only in hidden text is not a pass, over one browser", async () => {
    const cases: Array<[string, string]> = [
      ["the sr-only label alone holds it", '<span class="sr-only">100.00</span><span>75.00</span>'],
      ["a parent with opacity 0 holds it", '<span style="opacity: 0">100.00</span><span>75.00</span>'],
      ["an sr-only parent holds it", '<span class="sr-only"><b>100.00</b></span><span>75.00</span>'],
    ];
    const site = await startSite(
      Object.fromEntries(cases.map(([_name, amount], index) => [`/h${index}`, seenPage(amount)])),
    );
    try {
      await withBrowser(async (page) => {
        for (const [index, [name, amount]] of cases.entries()) {
          await openPage(page, `${site.origin}/h${index}`, READY);
          const result = await finished(
            page,
            card({ read: "row(Budget) > amount", equals: "100.00", after: "reload" }),
            `${site.origin}/h${index}`,
            { okMs: 300 },
          );
          expect(result.ok, name).toBe(false);
          expect(result.found, name).toBe("75.00");
          expect(amount, name).toContain("100.00");
        }
      });
    } finally {
      await site.close();
    }
  });

  it("a screen rule with equals reads what a person sees too, over one browser", async () => {
    const site = await startSite({
      "/seen": seenPage('<span class="sr-only">Edit budgeted amount for </span>100.00'),
      "/masked": seenPage('<span class="sr-only">100.00</span><span>75.00</span>'),
    });
    try {
      await withBrowser(async (page) => {
        await openPage(page, `${site.origin}/seen`, READY);
        const seen = await finished(
          page,
          card({ screen: "/seen", shows: "row(Budget) > amount", equals: "100.00" }),
          `${site.origin}/seen`,
        );
        expect(seen.ok).toBe(true);

        await openPage(page, `${site.origin}/masked`, READY);
        const masked = await finished(
          page,
          card({ screen: "/masked", shows: "row(Budget) > amount", equals: "100.00" }),
          `${site.origin}/masked`,
          { okMs: 300 },
        );
        expect(masked.ok).toBe(false);
        expect(masked.found).toBe("75.00");
      });
    } finally {
      await site.close();
    }
  });
});

describe("a screen rule with equals in the card formats", () => {
  const cardValue = {
    id: "till-open-sales",
    goal: "Open the sales list",
    start: "/",
    ready: { text: "Oat milk" },
    mouse: [{ click: "open-sales" }],
    target: "open-sales",
    mustHear: ["sales"],
    finished: { screen: "/", shows: "sales-list", equals: "Today's sales" },
    variation: { equals: "Today's costs" },
  };

  it("parseCard takes equals with screen", () => {
    expect(parseCard(cardValue, "x.json").finished).toEqual({
      screen: "/",
      shows: "sales-list",
      equals: "Today's sales",
    });
  });

  it("parseCard still refuses equals beside there", () => {
    expect(() =>
      parseCard({ ...cardValue, finished: { there: "sales-list", equals: "x", after: "reload" } }, "x.json"),
    ).toThrow(/not allowed/);
  });

  it("variationCard swaps equals of a screen rule too", () => {
    const varied = variationCard(parseCard(cardValue, "x.json"));
    expect(varied.finished).toEqual({
      screen: "/",
      shows: "sales-list",
      equals: "Today's costs",
    });
  });
});

describe("finished with the default waits, proved by the clock", () => {
  it("a no with the defaults costs about 5 seconds", async () => {
    const site = await startSite({
      "/clock": '<body><span>Budget</span><span data-testid="amount">nothing yet</span></body>',
    });
    try {
      await withBrowser(async (page) => {
        await openPage(page, `${site.origin}/clock`, { text: "Budget" });
        const started = Date.now();
        const result = await finished(
          page,
          card({ read: "amount", equals: "100.00", after: "reload" }, "Budget"),
          `${site.origin}/clock`,
        );
        const taken = Date.now() - started;
        expect(result.ok).toBe(false);
        expect(taken).toBeGreaterThanOrEqual(5_000);
        expect(taken).toBeLessThan(6_000);
      });
    } finally {
      await site.close();
    }
  });
});

describe("alreadyDone", () => {
  it("reads the page as it stands now, over one browser", async () => {
    const demo = await startDemo();
    const url = `${demo.url}/`;
    try {
      await withBrowser(async (page) => {
        await openPage(page, url, { text: "Oat milk" });
        expect(await alreadyDone(page, demoCard("till-change-price"))).toBe(false);
        // The basket is empty, so the line is gone before anyone started.
        const card = demoCard("till-remove-line");
        const withoutPrepare: JobCard = { ...card };
        delete withoutPrepare.prepare;
        expect(await alreadyDone(page, withoutPrepare)).toBe(true);
        expect(await alreadyDone(page, demoCard("till-add-item"))).toBe(false);
        await resolve(page, parseAddress("row(Oat milk) > price")).click();
        await page.keyboard.type("2.10");
        await page.keyboard.press("Enter");
        expect(await alreadyDone(page, demoCard("till-change-price"))).toBe(true);
      });
    } finally {
      await demo.close();
    }
  });
});
