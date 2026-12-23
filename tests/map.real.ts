// Run by hand against a running app:
//   node tests/map.real.ts <url> <path> <ready> <out.png> [profile folder]
// Maps one screen, draws the dark picture, and prints the groups table, dark
// count first. Not a vitest test: it needs a real app the bench can open.
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openBrowser, openPage } from "../src/bench/browser.ts";
import type { App } from "../src/jobs/app.ts";
import { drawMap } from "../src/map/draw.ts";
import { type MapLimits, mapScreen, type Screen } from "../src/map/map.ts";
import { shoot } from "../src/senses/eye.ts";

const [url, path, ready, out, profile] = process.argv.slice(2);

if (url === undefined || path === undefined || ready === undefined || out === undefined) {
  process.stderr.write("Usage: node tests/map.real.ts <url> <path> <ready> <out.png> [profile folder]\n");
  process.exitCode = 2;
} else {
  const app: App = {
    id: "map-real",
    name: "Map real",
    url,
    ...(profile === undefined ? {} : { profile }),
    shortcuts: [],
    edit: [],
    checks: [],
  };
  const screen: Screen = { path, ready: { text: ready } };
  const limits: MapLimits = { clicks: 12, tabs: 400, arrows: 40 };
  const map = await mapScreen(app, screen, limits);
  // The picture is taken from a fresh copy of the same page: the map's own
  // browser is closed, and with no prepare steps both copies start the same.
  const picture = join(tmpdir(), `noctule-map-real-${process.pid}.png`);
  try {
    const opened = await openBrowser({
      ...(profile === undefined ? {} : { profile }),
    });
    try {
      await openPage(opened.page, new URL(path, url).toString(), { text: ready });
      await shoot(opened.page, picture);
    } finally {
      await opened.close();
    }
    drawMap(picture, map, out);
    process.stdout.write("count dark does      group\n");
    for (const row of map.groups) {
      process.stdout.write(
        `${String(row.count).padStart(5)} ${String(row.dark).padStart(4)} ${row.does.padEnd(9)} ${row.group}\n`,
      );
    }
    process.stdout.write(
      `parts ${map.parts.length}, lit ${map.lit}, dark ${map.dark}, tabs ${map.tabs}, arrows ${map.arrows}, fullRound ${String(map.fullRound)}\n`,
    );
    process.stdout.write(`picture ${out}\n`);
  } finally {
    rmSync(picture, { force: true });
  }
}
