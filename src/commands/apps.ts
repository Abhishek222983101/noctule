// Where the repository is, and which app a name means. On its own, so that a
// command that needs only this loads nothing else.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The repository's own root: this file sits in src/commands.
export const REPO_ROOT = join(fileURLToPath(import.meta.url), "..", "..", "..");

// --app takes a name from the apps folder at the root, or a folder when the
// value holds a slash. An unknown name is a problem sentence that every app
// check hangs on.
export function resolveApp(
  given: string,
  root: string = REPO_ROOT,
): { folder: string } | { problem: string } {
  if (given.includes("/")) return { folder: given };
  let names: string[];
  try {
    names = readdirSync(join(root, "apps"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      // Code-unit order, the same on every machine.
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  } catch {
    return { problem: `no app named "${given}"; there is no apps folder at the root` };
  }
  if (names.includes(given)) return { folder: join(root, "apps", given) };
  return {
    problem:
      names.length === 0
        ? `no app named "${given}"; there are no apps yet`
        : `no app named "${given}"; the apps are ${names.join(", ")}`,
  };
}
