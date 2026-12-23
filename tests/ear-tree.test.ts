// Tests for the Ear's tree driver (src/senses/ear/tree.ts) with real
// headless Chromium. Every test gets its own page, its own record file in a
// fresh temporary folder, and cleans both up.
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import { BenchFault } from "../src/bench/browser.ts";
import { type Finished, type JobCard, type MouseStep, parseCard } from "../src/jobs/card.ts";
import { ALLOWED_KEYS, type Listener } from "../src/senses/ear/listener.ts";
import { openTree } from "../src/senses/ear/tree.ts";
import { startSite } from "./helpers/site.ts";

const READY = "READY";

// A card that is not already done on the small page: the price read never
// equals 99.99, so alreadyDone() says no and the listener may start.
function smallCard(rule: Finished, extra: Partial<JobCard> = {}): JobCard {
  return parseCard(
    {
      id: "ear-tree-test",
      goal: "hear the stops of the page",
      start: "/page",
      ready: { text: READY },
      mouse: [{ click: "text(READY)" }],
      target: "text(READY)",
      mustHear: ["button"],
      finished: rule,
      ...extra,
    },
    "test",
  );
}

// Six stops in tab order: three buttons, two entries, one check box. The
// first button changes the page where it stands; focus stays with it.
const EAR_PAGE = `<!doctype html>
<html>
<head><title>ear tree</title></head>
<body>
  <span>${READY}</span>
  <main>
    <button id="rename">Rename budget</button>
    <button id="plain"></button>
    <button id="amount">75.00</button>
    <label for="gift">Gift</label><input id="gift" value="75.00">
    <input id="mystery" value="12.00">
    <input id="done" type="checkbox">
    <p id="echo"></p>
  </main>
  <script>
    document.getElementById("rename").addEventListener("click", () => {
      document.getElementById("echo").textContent = "the page changed";
    });
  </script>
</body>
</html>`;

// One stop that removes itself: focus falls back to the body, and a listener
// hears nothing there.
const VANISH_PAGE = `<!doctype html>
<html>
<head><title>vanish</title></head>
<body>
  <span>${READY}</span>
  <button id="vanish">Vanish</button>
  <script>
    document.getElementById("vanish").addEventListener("click", (event) => {
      event.currentTarget.remove();
    });
  </script>
</body>
</html>`;

type WithEarOptions = {
  prepare?: MouseStep[];
  card: JobCard;
  body?: (n: number) => string;
};

// Opens the tree listener on the test page, hands it to the test, and cleans
// the listener, the site and the temporary folder up whatever happens.
async function withEar<T>(
  options: WithEarOptions,
  run: (listener: Listener, files: { record: string }) => Promise<T>,
): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), "noctule-ear-tree-"));
  const record = join(folder, "record.jsonl");
  const site = await startSite({ "/page": options.body ?? (() => EAR_PAGE) });
  let listener: Listener | undefined;
  try {
    listener = await openTree({
      url: `${site.origin}/page`,
      ready: READY,
      prepare: options.prepare ?? [],
      card: options.card,
      record,
    });
    return await run(listener, { record });
  } finally {
    if (listener !== undefined) await listener.close();
    await site.close();
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("the Ear's tree listener", () => {
  const CARD = smallCard({ read: "text(75.00)", equals: "99.99", after: "reload" });

  it("hears each stop in Orca's order and knows when it is back at the start", async () => {
    await withEar({ card: CARD }, async (listener) => {
      expect(await listener.atStart()).toBe(false); // no Tab has been pressed
      expect((await listener.press("Tab")).said).toBe("Rename budget. button");
      expect(await listener.atStart()).toBe(true); // on the first stop
      expect((await listener.press("Tab")).said).toBe("button");
      expect(await listener.atStart()).toBe(false);
      expect((await listener.press("Tab")).said).toBe("75.00. button");
      expect((await listener.press("Tab")).said).toBe("Gift. entry. 75.00");
      expect((await listener.press("Tab")).said).toBe("12.00. entry");
      expect((await listener.press("Tab")).said).toBe("check box");
      const left = await listener.press("Tab");
      expect(left.said).toBe(""); // out of the page
      expect(left.outside).toBe(true);
      expect((await listener.press("Tab")).said).toBe("Rename budget. button"); // in again
      expect(await listener.atStart()).toBe(true);
    });
  });

  it("hears typing as the entry it changed", async () => {
    await withEar({ card: CARD, prepare: [{ click: "text(Gift)" }, { type: "7" }] }, async (listener) => {
      const heard = await listener.type("8");
      expect(heard.said).toBe("Gift. entry. 7875.00");
      expect(heard.key).toBe("8");
      expect(heard.driver).toBe("tree");
      expect(heard.ms).toBeGreaterThanOrEqual(0);
    });
  });

  it("hears silence when the page changes but focus does not", async () => {
    await withEar({ card: CARD }, async (listener) => {
      expect((await listener.press("Tab")).said).toBe("Rename budget. button");
      expect((await listener.press("Enter")).said).toBe("");
      expect((await listener.press("Escape")).said).toBe("");
      expect((await listener.press("ArrowDown")).said).toBe("");
    });
  });

  it("hears silence when the focused element is gone", async () => {
    await withEar({ card: CARD, body: () => VANISH_PAGE }, async (listener) => {
      expect((await listener.press("Tab")).said).toBe("Vanish. button");
      expect((await listener.press("Enter")).said).toBe("");
      expect(await listener.atStart()).toBe(false);
    });
  });

  it("hears a state change on the focused element", async () => {
    await withEar({ card: CARD, prepare: [{ press: "Tab" }] }, async (listener) => {
      for (let stop = 0; stop < 5; stop += 1) await listener.press("Tab");
      expect((await listener.press("Space")).said).toBe("check box. checked");
    });
  });

  it("refuses a key outside ALLOWED_KEYS before anything is pressed", async () => {
    await withEar({ card: CARD }, async (listener) => {
      await expect(listener.press("F1")).rejects.toThrow("not a key the Ear may press");
      await expect(listener.press("Control+Alt+Delete")).rejects.toThrow("not a key the Ear may press");
    });
  });

  it("allows exactly the keys a listener may ever press", () => {
    const keys = [
      "Tab",
      "Shift+Tab",
      "Enter",
      "Space",
      "Escape",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "Home",
      "End",
      "PageUp",
      "PageDown",
      "Control+a",
      "Backspace",
      "Delete",
      "a",
      "Z",
      "7",
    ];
    for (const key of keys) expect(ALLOWED_KEYS).toContain(key);
    expect(ALLOWED_KEYS).not.toContain("F1");
    expect(ALLOWED_KEYS).not.toContain("Shift");
  });

  it("writes one record line per key and per typing, in order", async () => {
    await withEar({ card: CARD }, async (listener, files) => {
      await listener.press("Tab");
      await listener.type("a");
      const heard = await listener.press("Backspace");
      expect(heard.i).toBe(2);
      const lines = (await readFile(files.record, "utf8")).trim().split("\n");
      expect(lines).toHaveLength(3);
      const parsed = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(parsed.map((heard) => heard.key)).toEqual(["Tab", "a", "Backspace"]);
      expect(parsed.map((heard) => heard.i)).toEqual([0, 1, 2]);
      expect(parsed.every((heard) => heard.driver === "tree")).toBe(true);
    });
  });

  it("refuses a key after finished() has run", async () => {
    await withEar({ card: CARD }, async (listener) => {
      expect(await listener.finished()).toEqual({ ok: false, found: "75.00" });
      await expect(listener.press("Tab")).rejects.toThrow("after finished()");
    });
  });

  it("refuses to start when the job is already done", async () => {
    const folder = mkdtempSync(join(tmpdir(), "noctule-ear-tree-"));
    const site = await startSite({ "/page": () => EAR_PAGE });
    try {
      await expect(
        openTree({
          url: `${site.origin}/page`,
          ready: READY,
          prepare: [],
          card: smallCard({ there: "text(READY)", after: "reload" }),
          record: join(folder, "record.jsonl"),
        }),
      ).rejects.toThrow("already finished before anyone started");
    } finally {
      await site.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("answers finished only after the reload the rule asks for", async () => {
    let hits = 0;
    const body = (n: number) => {
      hits = n;
      return n === 1 ? EAR_PAGE : `${EAR_PAGE}<b>after reload</b>`;
    };
    await withEar(
      { card: smallCard({ there: "text(after reload)", after: "reload" }), body },
      async (listener) => {
        expect(await listener.finished()).toEqual({ ok: true, found: "1 match" });
        expect(hits).toBeGreaterThan(1); // the rule made it reload
      },
    );
  });

  it("answers a screen rule without reloading", async () => {
    let hits = 0;
    const body = (n: number) => {
      hits = n;
      return EAR_PAGE;
    };
    await withEar(
      { card: smallCard({ screen: "/elsewhere/", shows: "text(READY)" }), body },
      async (listener) => {
        expect(await listener.finished()).toEqual({ ok: false, found: "/page" });
        expect(hits).toBe(1); // a screen rule reads without reloading
      },
    );
  });

  // A port of this machine that nothing listens on, so connecting to it is
  // refused at once.
  async function aClosedPort(): Promise<number> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    return port;
  }

  it("leaves nothing running when the page cannot be opened", async () => {
    const folder = mkdtempSync(join(tmpdir(), "noctule-ear-tree-"));
    const port = await aClosedPort();
    try {
      await expect(
        openTree({
          url: `http://127.0.0.1:${port}/page`,
          ready: READY,
          prepare: [],
          card: CARD,
          record: join(folder, "record.jsonl"),
        }),
      ).rejects.toThrow(BenchFault);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("on the demo till: the payment job by keys is finished, the price job is not", async () => {
    const server = await startDemo();
    const folder = mkdtempSync(join(tmpdir(), "noctule-ear-tree-"));
    const record = join(folder, "record.jsonl");
    const jobs = (id: string): JobCard => parseCard(JSON.parse(readDemoCard(id)), `demo-app/jobs/${id}.json`);
    const payment = parseCard(
      {
        id: "till-take-payment",
        goal: "Take payment for the basket",
        start: "/",
        ready: { text: "Oat milk" },
        mouse: [{ click: "text(Take payment)" }],
        target: "text(Take payment)",
        mustHear: ["payment"],
        prepare: [{ click: "row(Oat milk) > add" }],
        finished: { gone: "line(Oat milk)", after: "reload" },
      },
      "test",
    );
    let listener: Listener | undefined;
    try {
      listener = await openTree({
        url: `${server.url}/`,
        ready: "Oat milk",
        prepare: payment.prepare ?? [],
        card: payment,
        record,
      });
      // Tab to "Take payment", then press it.
      let reached = false;
      for (let tab = 0; tab < 20 && !reached; tab += 1) {
        if ((await listener.press("Tab")).said.includes("Take payment")) reached = true;
      }
      expect(reached).toBe(true);
      await listener.press("Enter");
      expect(await listener.finished()).toEqual({ ok: true, found: "no match" });
      await listener.close();
      listener = undefined;

      // The price job is a dead end for keys: it is not finished.
      listener = await openTree({
        url: `${server.url}/`,
        ready: "Oat milk",
        prepare: [],
        card: jobs("till-change-price"),
        record,
      });
      for (let tab = 0; tab < 3; tab += 1) await listener.press("Tab");
      expect((await listener.finished()).ok).toBe(false);
      await listener.close();
      listener = undefined;
    } finally {
      if (listener !== undefined) await listener.close();
      await server.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

// The four cards of the demo till, read the way the tests do.
import { readFileSync } from "node:fs";

function readDemoCard(id: string): string {
  return readFileSync(new URL(`../demo-app/jobs/${id}.json`, import.meta.url), "utf8");
}
