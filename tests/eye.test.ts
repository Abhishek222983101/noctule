// Tests for src/senses/eye.ts: the four demo jobs finished by mouse,
// pictures that repeat, and the pixel comparison.
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import { type App, loadApp } from "../src/jobs/app.ts";
import type { JobCard } from "../src/jobs/card.ts";
import { type Box, comparePictures, look, shoot } from "../src/senses/eye.ts";
import { startSite } from "./helpers/site.ts";

const JOBS = fileURLToPath(new URL("../demo-app/jobs", import.meta.url));
const DEMO = fileURLToPath(new URL("../demo-app", import.meta.url));

const CARD_IDS = ["till-add-item", "till-change-price", "till-open-sales", "till-remove-line"];

function demoCard(id: string): JobCard {
  return JSON.parse(readFileSync(`${JOBS}/${id}.json`, "utf8")) as JobCard;
}

function demoApp(): App {
  return loadApp(DEMO);
}

// A card that no mouse can do: the row is not on the page.
function badCard(): JobCard {
  return { ...demoCard("till-change-price"), mouse: [{ click: "row(No such) > price" }] };
}

// Writes a small PNG whose colour is decided per pixel.
function writePng(
  file: string,
  width: number,
  height: number,
  paint: (x: number, y: number) => [number, number, number],
): void {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (width * y + x) * 4;
      const [red, green, blue] = paint(x, y);
      png.data[at] = red;
      png.data[at + 1] = green;
      png.data[at + 2] = blue;
      png.data[at + 3] = 255;
    }
  }
  writeFileSync(file, PNG.sync.write(png));
}

const BLACK = (): [number, number, number] => [0, 0, 0];

function whiteAt(spot: { x: number; y: number }): (x: number, y: number) => [number, number, number] {
  return (x, y) => (x === spot.x && y === spot.y ? [255, 255, 255] : [0, 0, 0]);
}

describe("comparePictures", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function picture(
    name: string,
    width: number,
    height: number,
    paint: (x: number, y: number) => [number, number, number],
  ): string {
    const file = join(root, name);
    writePng(file, width, height, paint);
    return file;
  }

  it("two identical pictures differ nowhere", () => {
    const a = picture("a.png", 8, 8, BLACK);
    const b = picture("b.png", 8, 8, BLACK);
    expect(comparePictures(a, b)).toEqual({ different: 0, share: 0, boxes: [] });
  });

  it("one moved pixel is found and located", () => {
    const a = picture("a.png", 8, 8, BLACK);
    const b = picture("b.png", 8, 8, whiteAt({ x: 2, y: 1 }));
    const result = comparePictures(a, b);
    expect(result.different).toBe(1);
    expect(result.share).toBe(1 / 64);
    expect(result.boxes).toEqual([{ x: 2, y: 1, width: 1, height: 1 }]);
  });

  it("pixels a few apart are one group; far apart pixels are two", () => {
    const both = (x: number, y: number): [number, number, number] =>
      (x === 1 && y === 0) || (x === 5 && y === 2) ? [255, 255, 255] : [0, 0, 0];
    const near = comparePictures(picture("near-a.png", 12, 12, BLACK), picture("near-b.png", 12, 12, both));
    expect(near.boxes).toEqual([{ x: 1, y: 0, width: 5, height: 3 }]);
    // A cell apart on the 8 px grid: (1,1) sits in cell (0,0), (20,20) in
    // cell (2,2), with no touching cell between them.
    const far = (x: number, y: number): [number, number, number] =>
      (x === 1 && y === 1) || (x === 20 && y === 20) ? [255, 255, 255] : [0, 0, 0];
    const apart = comparePictures(picture("far-a.png", 24, 24, BLACK), picture("far-b.png", 24, 24, far));
    expect(apart.boxes).toEqual([
      { x: 1, y: 1, width: 1, height: 1 },
      { x: 20, y: 20, width: 1, height: 1 },
    ]);
  });

  it("a change inside an ignored box is not counted, one next to it is", () => {
    const paint = (x: number, y: number): [number, number, number] =>
      (x === 2 && y === 2) || (x === 6 && y === 2) ? [255, 255, 255] : [0, 0, 0];
    const a = picture("a.png", 8, 8, BLACK);
    const b = picture("b.png", 8, 8, paint);
    const ignore: Box[] = [{ x: 0, y: 0, width: 4, height: 4 }];
    const result = comparePictures(a, b, { ignore });
    expect(result.different).toBe(1);
    expect(result.boxes).toEqual([{ x: 6, y: 2, width: 1, height: 1 }]);
  });

  it("a page that changed everywhere is grouped in under 2 seconds", () => {
    const a = picture("all-a.png", 300, 300, BLACK);
    const b = picture("all-b.png", 300, 300, () => [255, 255, 255]);
    const started = performance.now();
    const result = comparePictures(a, b);
    const taken = performance.now() - started;
    expect(result.different).toBe(90_000);
    expect(result.boxes).toEqual([{ x: 0, y: 0, width: 300, height: 300 }]);
    expect(taken).toBeLessThan(2_000);
  });

  it("pictures of a different size differ everywhere", () => {
    const a = picture("a.png", 8, 8, BLACK);
    const b = picture("b.png", 4, 4, BLACK);
    const result = comparePictures(a, b);
    expect(result.share).toBe(1);
    expect(result.boxes).toEqual([]);
  });
});

describe("look on the demo till", () => {
  let url: string;
  let close: () => Promise<void>;
  let app: App;

  beforeEach(async () => {
    const demo = await startDemo();
    url = `${demo.url}/`;
    close = demo.close;
    app = demoApp();
  });

  afterEach(async () => {
    await close();
  });

  it("finishes all four demo jobs by mouse", { timeout: 120_000 }, async () => {
    for (const id of CARD_IDS) {
      const shots = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
      try {
        const outcome = await look(demoCard(id), app, { shots, url });
        expect(outcome.result, id).toBe("finished");
        expect(outcome.shots).toEqual([join(shots, "before.png"), join(shots, "after.png")]);
        for (const shot of outcome.shots) {
          expect(statSync(shot).size, shot).toBeGreaterThan(0);
        }
      } finally {
        rmSync(shots, { recursive: true, force: true });
      }
    }
  });

  it("the pictures of two separate runs repeat exactly", { timeout: 120_000 }, async () => {
    const first = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
    const second = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
    try {
      const one = await look(demoCard("till-change-price"), app, { shots: first, url });
      const two = await look(demoCard("till-change-price"), app, { shots: second, url });
      expect(one.result).toBe("finished");
      expect(two.result).toBe("finished");
      const before = comparePictures(one.shots[0] ?? "", two.shots[0] ?? "");
      const after = comparePictures(one.shots[1] ?? "", two.shots[1] ?? "");
      expect(before.share).toBe(0);
      expect(after.share).toBe(0);
      // A viewport picture, not an empty file.
      const size = PNG.sync.read(readFileSync(one.shots[0] ?? ""));
      expect(size.width).toBe(1440);
      expect(size.height).toBe(900);
    } finally {
      rmSync(first, { recursive: true, force: true });
      rmSync(second, { recursive: true, force: true });
    }
  });

  it("a job whose value comes out wrong is unclear, with the pictures kept", {
    timeout: 60_000,
  }, async () => {
    const shots = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
    const card = demoCard("till-change-price");
    const wrong = { ...card, finished: { ...card.finished, equals: "£9.99" } };
    try {
      const outcome = await look(wrong, app, { shots, url, waits: { okMs: 300 } });
      expect(outcome.result).toBe("unclear");
      expect(outcome.sentence).toContain("£9.99");
      expect(existsSync(join(shots, "before.png"))).toBe(true);
      expect(existsSync(join(shots, "after.png"))).toBe(true);
    } finally {
      rmSync(shots, { recursive: true, force: true });
    }
  });

  it("a job already done before anybody starts proves nothing", { timeout: 60_000 }, async () => {
    // The price is already £2.10 when the page opens, so the card has no
    // work left, whatever its mouse steps would type.
    const site = await startSite({
      "/priced": '<body><span data-testid="price">£2.10</span></body>',
    });
    const shots = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
    const card: JobCard = {
      id: "night-test-already",
      goal: "Set the price to 2.10",
      start: "/",
      ready: { text: "£2.10" },
      mouse: [{ click: "price" }, { type: "5.00" }, { press: "Enter" }],
      target: "price",
      mustHear: ["price"],
      finished: { read: "price", equals: "£2.10", after: "reload" },
    };
    try {
      const outcome = await look(card, app, { shots, url: `${site.origin}/priced` });
      expect(outcome.result).toBe("unclear");
      expect(outcome.sentence).toContain("already finished before anyone started");
      expect(existsSync(join(shots, "before.png"))).toBe(false);
    } finally {
      rmSync(shots, { recursive: true, force: true });
      await site.close();
    }
  });

  it("a gone card whose prepare step is missing is already done", { timeout: 60_000 }, async () => {
    const shots = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
    const card = demoCard("till-remove-line");
    const withoutPrepare: JobCard = { ...card };
    delete withoutPrepare.prepare;
    try {
      const outcome = await look(withoutPrepare, app, { shots, url });
      expect(outcome.result).toBe("unclear");
      expect(outcome.sentence).toContain("already finished before anyone started");
    } finally {
      rmSync(shots, { recursive: true, force: true });
    }
  });

  it("a card no mouse can do is unclear, with a plain sentence", { timeout: 60_000 }, async () => {
    const shots = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
    try {
      const outcome = await look(badCard(), app, { shots, url });
      expect(outcome.result).toBe("unclear");
      expect(outcome.sentence).toContain("row(No such)");
      expect(outcome.found).toBe("");
      expect(existsSync(join(shots, "before.png"))).toBe(true);
    } finally {
      rmSync(shots, { recursive: true, force: true });
    }
  });
});

describe("shoot leaves an open menu alone", () => {
  it("nothing is blurred inside a menu, dialog or list box", async () => {
    const site = await startSite({
      "/menu":
        '<body><button id="trigger" aria-expanded="true">Menu</button>' +
        '<div role="menu" id="menu"><button id="item" role="menuitem">One</button></div>' +
        '<script>document.getElementById("item").focus();' +
        'document.addEventListener("focusout", (event) => {' +
        '  if (!document.getElementById("menu").contains(event.relatedTarget)) {' +
        '    document.getElementById("menu").hidden = true;' +
        "  }" +
        "});</script></body>",
    });
    const shots = mkdtempSync(join(tmpdir(), "noctule-eye-test-"));
    const browser = await openBrowser();
    try {
      await openPage(browser.page, `${site.origin}/menu`, { text: "One" });
      await shoot(browser.page, join(shots, "menu.png"));
      const open = await browser.page.evaluate(() => !document.getElementById("menu")?.hidden);
      expect(open).toBe(true);
      // A focused control elsewhere is still parked, as before.
      await browser.page.evaluate(() => document.getElementById("trigger")?.focus());
      await shoot(browser.page, join(shots, "blurred.png"));
      const focused = await browser.page.evaluate(() => document.activeElement?.tagName);
      expect(focused).toBe("BODY");
    } finally {
      await browser.close();
      await site.close();
      rmSync(shots, { recursive: true, force: true });
    }
  });
});
