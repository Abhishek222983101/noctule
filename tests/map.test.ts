// Tests for src/map with real headless Chromium: the demo till counted by
// hand, then small pages for one behaviour at a time, then the dark picture.
// Every test gets its own site or demo server, and the map opens and closes
// its own browsers. The caps are parameters, so the small pages stay quick.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { startDemo } from "../demo-app/server.ts";
import { type App, loadApp } from "../src/jobs/app.ts";
import { drawMap } from "../src/map/draw.ts";
import { checkTour, type MapLimits, mapScreen, type Screen, type ScreenMap } from "../src/map/map.ts";
import type { Box } from "../src/senses/eye.ts";
import { type Route, startSite } from "./helpers/site.ts";

const DEMO = fileURLToPath(new URL("../demo-app", import.meta.url));
const APP = loadApp(DEMO);

const TILL: Screen = { path: "/", ready: { text: "Oat milk" }, prepare: [{ click: "row(Oat milk) > add" }] };
const LIMITS: MapLimits = { clicks: 8, tabs: 40, arrows: 4 };

// A running site stands in for an app: the map reads only the url of it.
function appAt(url: string): App {
  return { id: "map-test", name: "Map test", url, shortcuts: [], edit: [], checks: [] };
}

async function inMap<T>(routes: Record<string, Route>, run: (origin: string) => Promise<T>): Promise<T> {
  const site = await startSite(routes);
  try {
    return await run(site.origin);
  } finally {
    await site.close();
  }
}

describe("the map on the demo till", () => {
  it("counts what a mouse can press, and the dark groups are price and remove", async () => {
    const demo = await startDemo();
    try {
      // The app record reads 4173; the test's own demo server gets a free
      // port, so the map is pointed at the server this test started.
      const map = await mapScreen({ ...APP, url: demo.url }, TILL, LIMITS);
      // Hand count, one line in the basket: the reset button, 8 price cells,
      // 8 add buttons, the line's decrease and increase, the line's remove
      // cross, take payment and one open-sales control per day.
      expect(map.parts).toHaveLength(23);
      const byTestid = (testid: string) => map.parts.filter((part) => part.group.endsWith(`|${testid}`));
      expect(byTestid("price")).toHaveLength(8);
      expect(byTestid("add")).toHaveLength(8);
      expect(byTestid("remove")).toHaveLength(1);
      expect(byTestid("open-sales")).toHaveLength(2);
      const byName = (name: string) => map.parts.filter((part) => part.name === name);
      expect(byName("Reset demo data")).toHaveLength(1);
      expect(byName("Take payment")).toHaveLength(1);
      expect(byName("Decrease Oat milk quantity")).toHaveLength(1);
      expect(byName("Increase Oat milk quantity")).toHaveLength(1);
      // One example of every group was really clicked and did something, so
      // nothing is left untried.
      for (const part of map.parts) expect(part.does).toBe("yes");
      // The tour: plain Tab reaches reset, the 8 adds, the line's two
      // quantity buttons, take payment and both open-sales controls; the
      // price cells and the remove cross have no way for keys and stay dark.
      expect(map.parts.filter((part) => part.lit)).toHaveLength(14);
      expect(map.lit).toBe(14);
      expect(map.dark).toBe(9);
      const dark = map.groups.filter((row) => row.dark > 0);
      expect(dark).toHaveLength(2);
      expect(dark[0]?.count).toBe(8);
      expect(dark[1]?.count).toBe(1);
      // Open sales: Tab reaches each day's control and its click works, so
      // they are listed lit, never dark.
      const openSales = byTestid("open-sales")[0];
      expect(openSales?.lit).toBe(true);
      expect(map.groups.find((row) => row.group.endsWith("|open-sales"))?.dark).toBe(0);
      expect(map.fullRound).toBe(true);
      // Nothing on the till is lost to a re-render.
      expect(map.unknown).toBe(0);
    } finally {
      await demo.close();
    }
  }, 240_000);
});

describe("the map on small pages", () => {
  it("a listener that does nothing is never dark", async () => {
    await inMap(
      {
        "/page": `<body><span>READY</span><div id="dead" style="width:60px;height:24px">dead</div>
<script>document.getElementById("dead").addEventListener("click", () => {});</script></body>`,
      },
      async (origin) => {
        const map = await mapScreen(appAt(origin), { path: "/page", ready: { text: "READY" } }, LIMITS);
        expect(map.parts).toHaveLength(1);
        expect(map.parts[0]?.does).toBe("no");
        expect(map.parts[0]?.lit).toBe(false);
        expect(map.dark).toBe(0);
        expect(map.groups[0]?.dark).toBe(0);
      },
    );
  }, 60_000);

  it("a link that leads away from our origin is blocked, and never dark", async () => {
    await inMap(
      {
        "/page": `<body><span>READY</span><a id="away" href="https://away.example/leaves">leaves</a></body>`,
      },
      async (origin) => {
        const map = await mapScreen(appAt(origin), { path: "/page", ready: { text: "READY" } }, LIMITS);
        expect(map.parts).toHaveLength(1);
        expect(map.parts[0]?.does).toBe("not_tried");
        expect(map.dark).toBe(0);
      },
    );
  }, 60_000);

  it("a React page gives component and file, and its root container is no part", async () => {
    await inMap(
      {
        "/page": `<body><span>READY</span>
<button id="made" style="width:60px;height:24px">Press</button>
<div id="root" style="width:60px;height:24px"><a id="inside" href="/next">next</a></div>
<script>
  function Row() {}
  const made = document.getElementById("made");
  made.__reactProps$x = { onClick: () => {} };
  made.__reactFiber$x = { _debugOwner: { type: Row }, _debugStack: "Error\\n    at Row (http://127.0.0.1:9/src/pages/Row.tsx:10:1)" };
  const root = document.getElementById("root");
  root.addEventListener("click", () => {});
  root.__reactContainer$y = {};
</script></body>`,
        "/next": "<body><span>READY</span></body>",
      },
      async (origin) => {
        const map = await mapScreen(appAt(origin), { path: "/page", ready: { text: "READY" } }, LIMITS);
        // The React root container holds only React's delegation, so the
        // native link inside it is the part and the container is not.
        expect(map.parts).toHaveLength(2);
        const made = map.parts.find((part) => part.component !== undefined);
        expect(made?.component).toBe("Row");
        expect(made?.file).toBe("src/pages/Row.tsx");
        expect(made?.group.startsWith("Row|src/pages/Row.tsx|")).toBe(true);
        // The React button's handler does nothing and focus stays on the
        // button itself; the link's click changes the address.
        expect(made?.does).toBe("no");
        expect(map.parts[1]?.does).toBe("yes");
      },
    );
  }, 60_000);

  it("a parent and child that do the same thing are one part, the outer one with the listener", async () => {
    await inMap(
      {
        "/page": `<body><span>READY</span>
<div id="outer" style="width:80px;height:40px"><button id="inner" style="width:40px;height:20px">go</button></div>
<script>document.getElementById("outer").addEventListener("click", () => { document.title = "pressed"; });</script></body>`,
      },
      async (origin) => {
        const map = await mapScreen(appAt(origin), { path: "/page", ready: { text: "READY" } }, LIMITS);
        // The innermost button has no listener of its own, so the outer div
        // with the listener is the one part, and its click does something.
        expect(map.parts).toHaveLength(1);
        expect(map.parts[0]?.example).toBe("#outer");
        expect(map.parts[0]?.does).toBe("yes");
        // Tab lands on the button inside the part, and focus inside a part
        // lights it.
        expect(map.parts[0]?.lit).toBe(true);
        expect(map.dark).toBe(0);
      },
    );
  }, 60_000);
});

describe("drawMap", () => {
  it("lights the lit parts and dims the rest, with the dark parts outlined", () => {
    const png = new PNG({ width: 40, height: 20 });
    for (let i = 0; i < png.data.length; i += 4) {
      png.data[i] = 255;
      png.data[i + 1] = 255;
      png.data[i + 2] = 255;
      png.data[i + 3] = 255;
    }
    const dir = mkdtempSync(join(tmpdir(), "noctule-map-"));
    try {
      const picture = join(dir, "page.png");
      const out = join(dir, "map.png");
      writeFileSync(picture, PNG.sync.write(png));
      const map: ScreenMap = {
        screen: { path: "/", ready: { text: "x" } },
        at: "now",
        parts: [
          {
            id: "p1",
            box: { x: 5, y: 5, width: 10, height: 10 },
            name: "",
            role: "",
            group: "g",
            example: "",
            lit: true,
            does: "no",
          },
          {
            id: "p2",
            box: { x: 25, y: 5, width: 10, height: 10 },
            name: "",
            role: "",
            group: "h",
            example: "",
            lit: false,
            does: "yes",
          },
        ],
        groups: [],
        lit: 1,
        dark: 1,
        unknown: 0,
        tabs: 0,
        arrows: 0,
        fullRound: false,
      };
      drawMap(picture, map, out);
      const drawn = PNG.sync.read(readFileSync(out));
      const at = (x: number, y: number): number[] => {
        const i = (y * 40 + x) * 4;
        return [drawn.data[i] as number, drawn.data[i + 1] as number, drawn.data[i + 2] as number];
      };
      expect(at(10, 10)).toEqual([255, 255, 255]);
      expect(at(35, 18)).toEqual([46, 46, 46]);
      expect(at(25, 5)).toEqual([0xa3, 0x52, 0x1b]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// A page like the real one: a table of rows, each with a name div with onclick,
// a notes button, an amount div with onclick and a balance button, and rows
// that re-render on focus. Exactly the buttons are lit, exactly the divs dark,
// checked by name; the collapsed holder stays dark; row 6 re-renders shifted,
// so its parts are not known, counted separately and never dark.
const TABLE_PAGE = `<body><span>READY</span>
<div id="holder" style="width:80px;height:24px"><button disabled style="width:16px;height:16px">off</button></div>
<table><tbody id="rows"></tbody></table>
<script>
  const rows = document.getElementById("rows");
  let lastRendered = null;
  function attach() {
    for (const div of rows.querySelectorAll("[data-testid=name], [data-testid=spent]")) {
      div.onclick = function () { div.setAttribute("data-pressed", "yes"); };
    }
  }
  let html = "";
  for (let i = 1; i <= 6; i += 1) html += rowCellsSource(i);
  rows.innerHTML = html;
  attach();
  document.getElementById("holder").onclick = function () {
    this.setAttribute("data-pressed", "yes");
  };
  rows.addEventListener("focusin", (event) => {
    const tr = event.target.closest("tr");
    if (tr === null || tr === lastRendered) return;
    const was = event.target.getAttribute("data-testid");
    const i = Number(tr.querySelector("[data-testid=name]").textContent);
    if (Number.isNaN(i)) return;
    lastRendered = tr;
    tr.outerHTML = rowCellsSource(i, i === 6);
    attach();
    const fresh = rows.querySelectorAll("tr")[i - 1];
    const again = fresh && fresh.querySelector('[data-testid="' + was + '"]');
    if (again) again.focus();
  });
  function rowCellsSource(i, shift) {
    const pad = shift ? ' style="padding-top:10px"' : "";
    return '<tr data-testid="row">' +
      '<td' + pad + '><div data-testid="name" aria-label="Name ' + i + '">' + i + '</div></td>' +
      '<td' + pad + '><button data-testid="notes" aria-label="Notes ' + i + '">View notes</button></td>' +
      '<td' + pad + '><div data-testid="spent" aria-label="Spent ' + i + '">$' + i + '.00</div></td>' +
      '<td' + pad + '><button data-testid="balance" aria-label="Balance ' + i + '">$' + i + '.00</button></td>' +
      '</tr>';
  }
</script></body>`;

describe("the map on a page like the real one", () => {
  it("exactly the buttons are lit, exactly the divs dark, checked by name", async () => {
    await inMap({ "/page": TABLE_PAGE }, async (origin) => {
      const map = await mapScreen(appAt(origin), { path: "/page", ready: { text: "READY" } }, LIMITS);
      expect(map.parts).toHaveLength(25);
      const byName = (name: string) => map.parts.filter((part) => part.name === name);
      for (let i = 1; i <= 5; i += 1) {
        expect(byName(`Notes ${i}`)[0]?.lit).toBe(true);
        expect(byName(`Balance ${i}`)[0]?.lit).toBe(true);
        expect(byName(`Name ${i}`)[0]?.lit).toBe(false);
        expect(byName(`Spent ${i}`)[0]?.lit).toBe(false);
      }
      expect(map.parts.filter((part) => part.lit)).toHaveLength(10);
      // Ten name and spent divs plus the holder: row 6 is not known, never
      // dark.
      expect(map.dark).toBe(11);
      // Row 6 re-rendered and moved: not known, counted separately, never
      // dark.
      expect(map.unknown).toBe(4);
      for (const label of ["Name 6", "Notes 6", "Spent 6", "Balance 6"]) {
        const part = byName(label)[0];
        expect(part?.known).toBe(false);
        expect(part?.lit).toBe(false);
      }
      // The holder kept its listener; its disabled button is no part at all.
      const holder = map.parts.find((part) => part.example === "#holder");
      expect(holder?.does).toBe("yes");
      expect(holder?.lit).toBe(false);
    });
  }, 60_000);

  it("a button over a cell it is not in, and a button that moves on focus", async () => {
    await inMap(
      {
        "/page": `<body><span>READY</span>
<div style="position:relative;width:200px;height:80px">
  <div id="cell" style="width:120px;height:40px">cell</div>
  <button id="floater" style="position:absolute;left:0;top:8px;width:40px;height:24px">float</button>
</div>
<button id="mover" style="width:80px;height:24px">move</button>
<script>
  document.getElementById("cell").onclick = function () { this.setAttribute("data-pressed", "yes"); };
  const mover = document.getElementById("mover");
  mover.addEventListener("focus", function () { this.style.marginLeft = "10px"; });
</script></body>`,
      },
      async (origin) => {
        const map = await mapScreen(appAt(origin), { path: "/page", ready: { text: "READY" } }, LIMITS);
        expect(map.parts).toHaveLength(3);
        const byExample = (id: string) => map.parts.find((part) => part.example === id);
        // The floater lies over the cell by position but is not inside it in
        // the page, so only the floater is lit at that stop.
        expect(byExample("#floater")?.lit).toBe(true);
        expect(byExample("#cell")?.lit).toBe(false);
        // The mover shifts ten px when it takes focus; its box measured at
        // the stop still overlaps what holds focus, so it is lit.
        expect(byExample("#mover")?.lit).toBe(true);
        expect(map.unknown).toBe(0);
        // Only the cell is a dead end: never reached, click does something.
        expect(map.dark).toBe(1);
      },
    );
  }, 60_000);
});

describe("checkTour", () => {
  const box = (x: number): Box => ({ x, y: 0, width: 10, height: 10 });

  it("throws when the numbers slip by one", () => {
    const honest = [{ parts: [0], boxes: [box(0)], stop: box(0) }];
    expect(() => checkTour([true, false], honest)).not.toThrow();
    // Both parts lit, but the note carries part 1 instead of part 0, so part 0
    // was never noted at a stop.
    expect(() => checkTour([true, true], [{ parts: [1], boxes: [box(0)], stop: box(0) }])).toThrow(
      "the map doesn't agree with its own tour",
    );
    // A lit part without any stop at all.
    expect(() => checkTour([true, true], [])).toThrow("the map doesn't agree with its own tour");
    // A noted part whose measured box does not overlap what held focus.
    expect(() => checkTour([true], [{ parts: [0], boxes: [box(100)], stop: box(0) }])).toThrow(
      "the map doesn't agree with its own tour",
    );
  });
});
