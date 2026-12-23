// Whether Node started this file itself. The started script and the module
// file are compared after symlinks are resolved, so a path with a space, an
// accent or a link does not hide the hook. launch.ts and stop.ts use it too.
// If the started script cannot be resolved, the error is let through: Node
// then ends with 1, which blocks, instead of a false "allowed".

import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function isMain(metaUrl: string): boolean {
  return realpathSync(process.argv[1] ?? "") === fileURLToPath(metaUrl);
}
