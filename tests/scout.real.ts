// The code leads of a real app folder. Run by hand, never by the test suite:
//   node tests/scout.real.ts <folder> <root> [<root>...]
// Prints the lead groups of the folder, biggest first, then every lead.
// Read-only: the folder is only read.
import { codeLeads } from "../src/leads/code.ts";

const [folder, ...roots] = process.argv.slice(2);
if (folder === undefined || roots.length === 0) {
  process.stdout.write("usage: node tests/scout.real.ts <folder> <root> [<root>...]\n");
  process.exit(2);
}

const found = await codeLeads({ folder, roots });
process.stdout.write(
  found.groups
    .map((group) => `${group.component}: ${group.count} lead${group.count === 1 ? "" : "s"}`)
    .concat("")
    .join("\n"),
);
process.stdout.write(`${JSON.stringify(found.leads, null, 2)}\n`);
