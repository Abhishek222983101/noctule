// noctule map: the lights-off map of one page of the app. The page path comes
// from the command line, the app from --app: its app.json names the url and
// the fresh start's ready text, without which no page can be waited for. The
// map itself is src/map: a fresh browser, the parts a mouse can press, one
// example of each group clicked, the tour with Tab and the arrows.
import { LIMITS } from "../canon.ts";
import { type App, loadApp } from "../jobs/app.ts";
import { type MapLimits, mapScreen, type Screen, type ScreenMap } from "../map/map.ts";
import { unknownOption } from "./args.ts";

type Out = (line: string) => void;

export type MapDeps = {
  map?: typeof mapScreen;
};

// The caps for one command run: a few example clicks, the tour as far as the
// sweep walks.
const MAP_LIMITS: MapLimits = { clicks: 20, tabs: LIMITS.SWEEP_TABS, arrows: LIMITS.SWEEP_TABS };

// A whole URL counts too: only its path is mapped, the app's url names the site.
function pagePath(given: string): string {
  try {
    return new URL(given).pathname;
  } catch {
    return given;
  }
}

function doesWords(does: ScreenMap["groups"][number]["does"]): string {
  if (does === "yes") return "works by keyboard";
  if (does === "no") return "does not work by keyboard";
  return "not tried";
}

export async function run(argv: string[], out: Out, deps: MapDeps = {}): Promise<number> {
  let page: string | undefined;
  let appFolder: string | undefined;
  const known = ["--app"];
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] as string;
    if (argument === "--app") {
      const folder = argv[index + 1];
      if (folder === undefined) {
        out("noctule map: --app needs a folder: noctule map <path> --app <folder>.");
        return 2;
      }
      appFolder = folder;
      index += 1;
      continue;
    }
    if (argument.startsWith("--")) {
      out(unknownOption(argument, known, "map"));
      return 2;
    }
    if (page !== undefined) {
      out("noctule map: one page at a time: noctule map <path> --app <folder>.");
      return 2;
    }
    page = argument;
  }
  if (page === undefined) {
    out("noctule map needs a page: noctule map <path> --app <folder>.");
    return 2;
  }
  if (appFolder === undefined) {
    out("noctule map needs an app: noctule map <path> --app <folder>.");
    return 2;
  }
  let app: App;
  try {
    app = loadApp(appFolder);
  } catch (error) {
    out(`noctule map: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  if (app.fresh === undefined) {
    out(
      `noctule map: app.json in "${appFolder}" has no fresh start, so the ready text of the page is unknown; add "fresh" with a ready text to app.json.`,
    );
    return 2;
  }
  const screen: Screen = {
    path: pagePath(page),
    ready: app.fresh.ready,
    ...(app.fresh.prepare === undefined ? {} : { prepare: app.fresh.prepare }),
  };
  let map: ScreenMap;
  try {
    map = await (deps.map ?? mapScreen)(app, screen, MAP_LIMITS);
  } catch (error) {
    out(
      `noctule map: the map of ${screen.path} failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 1;
  }
  const where = new URL(screen.path, app.url).toString();
  out(
    `map of ${where}: ${map.lit} lit, ${map.dark} dark, ${map.unknown} unknown, ${map.tabs} tabs, ${map.arrows} arrows`,
  );
  for (const group of map.groups) {
    out(
      `${group.group}: ${group.count} part(s), ${group.dark} dark, ${doesWords(group.does)}; example: ${group.example}`,
    );
  }
  return 0;
}
