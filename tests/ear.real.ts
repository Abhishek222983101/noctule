// The Ear on the real bench. Run by hand, never by the test suite:
//   node tests/ear.real.ts <url> <ready> <card.json> <tree|orca>
// Provider settings come from the environment: NOCTULE_BASE_URL,
// NOCTULE_MODEL and NOCTULE_KEY. Prints the keys pressed, the phrases heard
// and the EarResult, then where the record file is.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { earProvider } from "../src/brain/provider.ts";
import { nightId, sessionName } from "../src/canon.ts";
import { parseCard } from "../src/jobs/card.ts";
import { listen } from "../src/senses/ear/ear.ts";
import { openOrca } from "../src/senses/ear/orca.ts";
import { openTree } from "../src/senses/ear/tree.ts";

const [url, ready, cardFile, driver] = process.argv.slice(2);
if (
  url === undefined ||
  ready === undefined ||
  cardFile === undefined ||
  (driver !== "tree" && driver !== "orca")
) {
  process.stdout.write("usage: node tests/ear.real.ts <url> <ready> <card.json> <tree|orca>\n");
  process.exit(2);
}
const baseUrl = process.env.NOCTULE_BASE_URL;
const model = process.env.NOCTULE_MODEL;
if (baseUrl === undefined || model === undefined || process.env.NOCTULE_KEY === undefined) {
  process.stdout.write(
    "NOCTULE_BASE_URL, NOCTULE_MODEL and NOCTULE_KEY must name the Chat Completions endpoint, its model and its key\n",
  );
  process.exit(2);
}

const card = parseCard(JSON.parse(readFileSync(cardFile, "utf8")), cardFile);
const provider = earProvider(
  { id: "noctule:ear", baseUrl, model, keyEnv: "NOCTULE_KEY" },
  sessionName(nightId(new Date(), "manual"), card.id, 1),
);
const record = join(mkdtempSync(join(tmpdir(), "noctule-ear-real-")), "ear.jsonl");
const listener =
  driver === "tree"
    ? await openTree({ url, ready, prepare: card.prepare ?? [], card, record })
    : await openOrca({ url, ready, prepare: card.prepare ?? [], card, record });
try {
  const result = await listen({
    card,
    listener,
    provider,
    shortcuts: [],
    finished: async () => (await listener.finished()).ok,
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`record: ${record}\n`);
} finally {
  await listener.close();
}
