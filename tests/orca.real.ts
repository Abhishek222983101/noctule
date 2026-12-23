// Our proof with real Orca. Run by hand, never by the test suite:
//   node tests/orca.real.ts <url> <ready> <card.json> <keys>
// The keys are comma-separated Playwright key names, e.g. "Tab,Tab,Enter".
// Prints every phrase it hears, then the answer of finished(), and where the
// record file is.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseCard } from "../src/jobs/card.ts";
import { openOrca } from "../src/senses/ear/orca.ts";

const [url, ready, cardFile, keys] = process.argv.slice(2);
if (url === undefined || ready === undefined || cardFile === undefined) {
  process.stdout.write("usage: node tests/orca.real.ts <url> <ready> <card.json> <keys>\n");
  process.exit(2);
}

const card = parseCard(JSON.parse(readFileSync(cardFile, "utf8")), cardFile);
const record = join(mkdtempSync(join(tmpdir(), "noctule-orca-real-")), "record.jsonl");
const listener = await openOrca({ url, ready, prepare: card.prepare ?? [], card, record });
try {
  for (const key of (keys ?? "").split(",")) {
    if (key === "") continue;
    const heard = await listener.press(key);
    process.stdout.write(
      `${heard.i} ${heard.key}: "${heard.said}"${heard.outside === true ? " (outside)" : ""}\n`,
    );
  }
  const done = await listener.finished();
  process.stdout.write(`finished: ${done.ok ? "yes" : "no"} ("${done.found}")\n`);
} finally {
  await listener.close();
  process.stdout.write(`record: ${record}\n`);
}
