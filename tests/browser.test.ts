// Tests for src/bench/browser.ts with real headless Chromium. Every test gets
// its own site and its own temporary folder, and cleans both up.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { chromium } from "playwright";
import { describe, expect, it } from "vitest";
import {
  type BenchBrowser,
  BenchFault,
  type BrowserOptions,
  isBenchFault,
  NotReady,
  openBrowser,
  openPage,
  PROFILE_COPY_PREFIX,
  sweepOldCopies,
} from "../src/bench/browser.ts";
import { startSite } from "./helpers/site.ts";

const READY = "<body><span>READY</span></body>";

async function inBrowser<T>(options: BrowserOptions, run: (browser: BenchBrowser) => Promise<T>): Promise<T> {
  const browser = await openBrowser(options);
  try {
    return await run(browser);
  } finally {
    await browser.close();
  }
}

// Copies of profiles of processes still alive, this one included.
function ownCopyNames(): string[] {
  return readdirSync(tmpdir()).filter((name) => name.startsWith(`${PROFILE_COPY_PREFIX}${process.pid}-`));
}

// Fills a profile folder on disk with one localStorage value, the way the
// bench's saved starting point would be made.
async function seedProfile(profileDir: string, url: string): Promise<void> {
  const context = await chromium.launchPersistentContext(profileDir, { headless: true });
  const page = context.pages()[0] ?? (await context.newPage());
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => localStorage.setItem("token", "same every run"));
  } finally {
    await context.close();
  }
}

function caught(promise: Promise<void>): Promise<unknown> {
  return promise.then(
    () => null,
    (error: unknown) => error,
  );
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// The quiet watch must be gone from the page once openPage is done.
function watchGone(page: Page): Promise<unknown> {
  return page.evaluate("window.__noctuleQuiet === undefined && window.__noctuleQuietObserver === undefined");
}

describe("bench browser", () => {
  it("two runs from one saved profile see the same value and the original keeps it", async () => {
    const site = await startSite({
      "/write":
        '<body><span>written</span><script>localStorage.setItem("token", "same every run");</script></body>',
      "/store": `<body><span id="value"></span><script>
          const token = localStorage.getItem("token") ?? "none";
          localStorage.setItem("last", token + "-written");
          document.getElementById("value").textContent = token;
        </script></body>`,
      "/keys": `<body><span id="keys"></span><script>
          document.getElementById("keys").textContent = Object.keys(localStorage).sort().join(",");
        </script></body>`,
    });
    const root = mkdtempSync(join(tmpdir(), "noctule-browser-test-"));
    try {
      const profile = join(root, "profile");
      await seedProfile(profile, `${site.origin}/write`);
      const shown: Array<string | null> = [];
      for (let run = 0; run < 2; run += 1) {
        await inBrowser({ profile }, async (browser) => {
          await openPage(browser.page, `${site.origin}/store`, { text: "same every run" });
          shown.push(await browser.page.locator("#value").textContent());
        });
      }
      expect(shown).toEqual(["same every run", "same every run"]);
      // Each run wrote the key "last" into its own copy; the original on disk
      // must still hold only the key it was saved with.
      await inBrowser({ profile }, async (browser) => {
        await openPage(browser.page, `${site.origin}/keys`, { text: "token" });
        expect(await browser.page.locator("#keys").textContent()).toBe("token");
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
      await site.close();
    }
  });

  it("a profile folder that is a symbolic link is copied and opened", async () => {
    const site = await startSite({ "/": READY });
    const root = mkdtempSync(join(tmpdir(), "noctule-browser-test-"));
    const profile = join(root, "profile");
    try {
      await seedProfile(profile, `${site.origin}/`);
      const link = join(root, "linked");
      symlinkSync(profile, link);
      await inBrowser({ profile: link }, async (browser) => {
        await openPage(browser.page, `${site.origin}/`, { text: "READY" });
        expect(await browser.page.locator("span").textContent()).toBe("READY");
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
      await site.close();
    }
  });

  it("the copy is gone after close, after a failed launch, and swept when its process is dead", async () => {
    const site = await startSite({ "/": READY });
    const root = mkdtempSync(join(tmpdir(), "noctule-browser-test-"));
    const profile = join(root, "profile");
    mkdirSync(profile);
    try {
      const before = ownCopyNames().length;
      const browser = await openBrowser({ profile });
      try {
        expect(ownCopyNames().length).toBe(before + 1);
        const deadPid = 4194304; // above the usual pid_max, so no process holds it
        expect(() => process.kill(deadPid, 0)).toThrow(/ESRCH/);
        const deadCopy = join(tmpdir(), `${PROFILE_COPY_PREFIX}${deadPid}-1`);
        mkdirSync(deadCopy);
        sweepOldCopies();
        expect(existsSync(deadCopy)).toBe(false);
        expect(ownCopyNames().length).toBe(before + 1); // a living process keeps its copy
      } finally {
        await browser.close();
      }
      expect(ownCopyNames().length).toBe(before);
      await expect(openBrowser({ profile: join(root, "missing") })).rejects.toThrow();
      expect(ownCopyNames().length).toBe(before);
    } finally {
      rmSync(root, { recursive: true, force: true });
      await site.close();
    }
  });

  it("sweepOldCopies leaves a folder alone when its name carries no process id and start time", () => {
    const strange = join(tmpdir(), `${PROFILE_COPY_PREFIX}not-a-copy`);
    const noTicks = join(tmpdir(), `${PROFILE_COPY_PREFIX}123-no-start-time`);
    mkdirSync(strange);
    mkdirSync(noTicks);
    try {
      sweepOldCopies();
      expect(existsSync(strange)).toBe(true);
      expect(existsSync(noTicks)).toBe(true);
    } finally {
      rmSync(strange, { recursive: true, force: true });
      rmSync(noTicks, { recursive: true, force: true });
    }
  });

  it("openBrowser applies the options it is given", async () => {
    const site = await startSite({ "/": READY });
    try {
      await inBrowser({ viewport: { width: 800, height: 600 } }, async (browser) => {
        expect(browser.page.viewportSize()).toEqual({ width: 800, height: 600 });
        const applied = await browser.page.evaluate(() => ({
          devicePixelRatio: devicePixelRatio,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          language: navigator.language,
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          dark: matchMedia("(prefers-color-scheme: dark)").matches,
        }));
        expect(applied).toEqual({
          devicePixelRatio: 1,
          timeZone: "Europe/London",
          language: "en-GB",
          reducedMotion: true,
          dark: false,
        });
      });
    } finally {
      await site.close();
    }
  });

  it("close() may be called twice", async () => {
    const site = await startSite({ "/": READY });
    try {
      const browser = await openBrowser({});
      await browser.close();
      await expect(browser.close()).resolves.toBeUndefined();
    } finally {
      await site.close();
    }
  });

  it("a dropped connection is retried and the page then opens", async () => {
    let calls = 0;
    const site = await startSite({
      "/": (n) => {
        calls = n;
        return n <= 2 ? null : READY;
      },
    });
    try {
      await inBrowser({}, async (browser) => {
        await openPage(browser.page, `${site.origin}/`, { text: "READY" });
      });
      expect(calls).toBeGreaterThanOrEqual(3);
    } finally {
      await site.close();
    }
  });

  it("a page that always drops the connection gives BenchFault after three tries", async () => {
    let calls = 0;
    const site = await startSite({
      "/": (n) => {
        calls = n;
        return null;
      },
    });
    try {
      await inBrowser({}, async (browser) => {
        const error = await caught(openPage(browser.page, `${site.origin}/`, { text: "READY" }));
        expect(error).toBeInstanceOf(BenchFault);
        expect(calls).toBeGreaterThanOrEqual(3);
      });
    } finally {
      await site.close();
    }
  });

  it("a page without the ready text gives NotReady, after one more load", async () => {
    let calls = 0;
    const site = await startSite({
      "/": (n) => {
        calls = n;
        return "<body><span>nothing useful</span></body>";
      },
    });
    try {
      await inBrowser({}, async (browser) => {
        const error = await caught(openPage(browser.page, `${site.origin}/`, { text: "NEVER THERE" }, 400));
        expect(error).toBeInstanceOf(NotReady);
        if (error instanceof NotReady) {
          expect(error.message).toContain("NEVER THERE");
          expect(error.message).toContain(site.origin);
        }
        expect(calls).toBe(2);
      });
    } finally {
      await site.close();
    }
  });

  it("a page that came up half once is loaded once more", async () => {
    let calls = 0;
    const site = await startSite({
      "/": (n) => {
        calls = n;
        return n === 1 ? "<body><span>half a page</span></body>" : READY;
      },
    });
    try {
      await inBrowser({}, async (browser) => {
        await openPage(browser.page, `${site.origin}/`, { text: "READY" }, 400);
      });
      expect(calls).toBe(2);
    } finally {
      await site.close();
    }
  });

  it("a ready text that shows up late is still waited for", async () => {
    const site = await startSite({
      "/": `<body><span id="late"></span><script>
          setTimeout(() => { document.getElementById("late").textContent = "LATE TEXT"; }, 500);
        </script></body>`,
    });
    try {
      await inBrowser({}, async (browser) => {
        await openPage(browser.page, `${site.origin}/`, { text: "LATE TEXT" });
        expect(await browser.page.locator("#late").textContent()).toBe("LATE TEXT");
      });
    } finally {
      await site.close();
    }
  });

  it("openPage waits for the page to go quiet", async () => {
    const site = await startSite({
      "/": `<body><span>QUIET SOON</span><span id="ticker"></span><script>
          const ticker = document.getElementById("ticker");
          const end = Date.now() + 1000;
          const timer = setInterval(() => {
            ticker.textContent = "t " + Date.now();
            if (Date.now() >= end) clearInterval(timer);
          }, 100);
        </script></body>`,
    });
    try {
      await inBrowser({}, async (browser) => {
        const started = Date.now();
        await openPage(browser.page, `${site.origin}/`, { text: "QUIET SOON" });
        // Changes until 1000 ms after the page's script starts, then 300 ms of
        // quiet: openPage cannot return before that.
        expect(Date.now() - started).toBeGreaterThanOrEqual(1300);
        expect(await watchGone(browser.page)).toBe(true);
      });
    } finally {
      await site.close();
    }
  });

  it("a page that never goes quiet is gone on with after the quiet limit", async () => {
    const site = await startSite({
      "/": `<body><span>NEVER QUIET</span><span id="ticker"></span><script>
          setInterval(() => {
            document.getElementById("ticker").textContent = "t " + Date.now();
          }, 50);
        </script></body>`,
    });
    try {
      await inBrowser({}, async (browser) => {
        const started = Date.now();
        await openPage(browser.page, `${site.origin}/`, { text: "NEVER QUIET" });
        const took = Date.now() - started;
        expect(took).toBeGreaterThanOrEqual(5000);
        expect(took).toBeLessThan(9500);
        expect(await watchGone(browser.page)).toBe(true);
      });
    } finally {
      await site.close();
    }
  });

  it("a page that navigates by itself does not fail the open", async () => {
    const site = await startSite({
      "/": `<body><span>REDIRECT PAGE</span><script>
          setTimeout(() => { location.href = "/budget"; }, 150);
        </script></body>`,
      "/budget": "<body><span>REDIRECT PAGE</span></body>",
    });
    try {
      await inBrowser({}, async (browser) => {
        await openPage(browser.page, `${site.origin}/`, { text: "REDIRECT PAGE" });
        expect(browser.page.url()).toContain("/budget");
        expect(await watchGone(browser.page)).toBe(true);
      });
    } finally {
      await site.close();
    }
  });

  it("the ready text must match exactly", async () => {
    let cards = 0;
    let gift = 0;
    const site = await startSite({
      "/cards": (n) => {
        cards = n;
        return "<body><span>Gift cards</span></body>";
      },
      "/gift": (n) => {
        gift = n;
        return "<body><span>Gift</span></body>";
      },
    });
    try {
      await inBrowser({}, async (browser) => {
        const error = await caught(openPage(browser.page, `${site.origin}/cards`, { text: "Gift" }, 400));
        expect(error).toBeInstanceOf(NotReady);
        expect(cards).toBe(2);
        await openPage(browser.page, `${site.origin}/gift`, { text: "Gift" });
        expect(gift).toBe(1);
      });
    } finally {
      await site.close();
    }
  });

  it("a browser closed under a run gives BenchFault, not an app fault", async () => {
    const site = await startSite({
      "/": `<body><span>ALWAYS MOVING</span><span id="ticker"></span><script>
          setInterval(() => {
            document.getElementById("ticker").textContent = "t " + Date.now();
          }, 50);
        </script></body>`,
    });
    try {
      const browser = await openBrowser({});
      const opening = openPage(browser.page, `${site.origin}/`, { text: "ALWAYS MOVING" }, 500).then(
        () => null,
        (error: unknown) => error,
      );
      await sleep(300); // let the run reach the quiet wait
      await browser.close();
      const error = await opening;
      expect(error).toBeInstanceOf(BenchFault);
    } finally {
      await site.close();
    }
  });

  it("dialogs are dismissed and their messages are kept", async () => {
    const site = await startSite({
      "/": '<body><span>DIALOG PAGE</span><script>alert("stop the run?");confirm("are you sure?");</script></body>',
    });
    try {
      await inBrowser({}, async (browser) => {
        await openPage(browser.page, `${site.origin}/`, { text: "DIALOG PAGE" });
        expect(browser.dialogs).toEqual(["stop the run?", "are you sure?"]);
      });
    } finally {
      await site.close();
    }
  });

  it("isBenchFault sorts bench faults from app faults", () => {
    const table: Array<[unknown, boolean]> = [
      [new Error("page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:1/"), true],
      [new Error("net::ERR_NETWORK_CHANGED"), true],
      [new Error("net::ERR_CONNECTION_RESET"), true],
      [new Error("net::ERR_EMPTY_RESPONSE"), true],
      [new Error("net::ERR_INTERNET_DISCONNECTED"), true],
      [new Error("net::ERR_NETWORK_IO_SUSPENDED"), true],
      [new Error("Target page, context or browser has been closed"), true],
      [new Error("Browser closed"), true],
      [
        new Error(
          `page.goto: Navigation to "http://127.0.0.1:1/?a=2" is interrupted by another navigation to "http://127.0.0.1:1/?a=1"`,
        ),
        true,
      ],
      [new BenchFault("opening failed", { cause: new Error("Browser closed") }), true],
      [new Error("wrapped", { cause: new Error("net::ERR_CONNECTION_RESET") }), true],
      [new Error("Timeout 500ms exceeded waiting for a locator"), false],
      [
        new NotReady('the ready text "X" never showed on http://127.0.0.1:1/', {
          cause: new Error("Timeout 500ms exceeded"),
        }),
        false,
      ],
      [new Error("some bug in the app"), false],
      ["net::ERR_CONNECTION_REFUSED", false],
      [undefined, false],
    ];
    for (const [error, expected] of table) {
      expect(isBenchFault(error)).toBe(expected);
    }
  });
});
