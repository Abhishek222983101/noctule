// Tests for src/leads/coverage.ts with real headless Chromium: a small site
// with two plain script files, one of which the route never runs, and one
// script that carries an inline source map. Every test owns its site and
// browser and closes both.
import { afterEach, describe, expect, it } from "vitest";
import { openBrowser } from "../src/bench/browser.ts";
import { filesOfRoute } from "../src/leads/coverage.ts";
import { startSite } from "./helpers/site.ts";

const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
  const closing = closers.splice(0);
  for (const close of closing) await close();
});

// The generated text of mapped.js. Load-time code on generated line 1, the
// route's function on generated lines 2-3. The map puts the function on
// original lines 4-5 (1-based) of orig.ts, far from where the load code maps.
const MAPPED_JS = `console.log("mapped loaded");\nfunction go() {\n  document.body.dataset.mapped = "yes";\n}\n`;
const MAPPINGS = "AAAA;AAGA;AACA";
const mappedScript = (): string => {
  const map = { version: 3, sources: ["orig.ts"], names: [], mappings: MAPPINGS };
  const encoded = Buffer.from(JSON.stringify(map)).toString("base64");
  return `${MAPPED_JS}//# sourceMappingURL=data:application/json;base64,${encoded}\n`;
};

const PAGE = `<body>
  <button id="go" onclick="go();press()">go</button>
  <script src="/never.js"></script>
  <script src="/plain.js"></script>
  <script src="/mapped.js"></script>
</body>`;

describe("coverage lead", () => {
  it("leaves a file out when its served text cannot be read again", async () => {
    const site = await startSite({
      "/": `<body><button id="go" onclick="go()">go</button><script src="/plain.js"></script></body>`,
      // The load reads it; the coverage lead's second read is dropped.
      "/plain.js": (n) => (n === 1 ? "function go() {\n}\n" : null),
    });
    const browser = await openBrowser({ viewport: { width: 800, height: 600 } });
    try {
      const page = browser.page;
      await page.goto(`${site.origin}/`, { waitUntil: "load" });
      const files = await filesOfRoute(
        page,
        async (seen) => {
          await seen.click("#go");
        },
        `${site.origin}/`,
      );
      expect(files).toEqual([]);
    } finally {
      await browser.close();
    }
  });

  it("answers the files the route ran through, and only those", async () => {
    const site = await startSite({
      "/": PAGE,
      "/never.js": `console.log("never loaded");\n`,
      "/plain.js": `console.log("plain loaded");\nfunction press() {\n  document.body.dataset.plain = "yes";\n}\n`,
      "/mapped.js": mappedScript(),
    });
    const browser = await openBrowser({ viewport: { width: 800, height: 600 } });
    try {
      const page = browser.page;
      await page.goto(`${site.origin}/`, { waitUntil: "load" });
      const files = await filesOfRoute(
        page,
        async (seen) => {
          await seen.click("#go");
        },
        `${site.origin}/`,
      );
      expect(files).toEqual([
        { file: "orig.ts", lines: [4, 5] },
        { file: "plain.js", lines: null },
      ]);
    } finally {
      await browser.close();
    }
  });

  it("an answer with no mapped function keeps the served file with no lines", async () => {
    const site = await startSite({
      "/": `<body><button id="go" onclick="go()">go</button><script src="/mapped.js"></script></body>`,
      "/mapped.js": mappedScript(),
    });
    const browser = await openBrowser({ viewport: { width: 800, height: 600 } });
    try {
      const page = browser.page;
      await page.goto(`${site.origin}/`, { waitUntil: "load" });
      const files = await filesOfRoute(
        page,
        async (seen) => {
          await seen.evaluate(() => window.postMessage("no-op", "*"));
        },
        `${site.origin}/`,
      );
      expect(files).toEqual([]);
    } finally {
      await browser.close();
    }
  });
});
