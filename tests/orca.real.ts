// Our proof with real Orca. Run by hand, never by the test suite:
//   node tests/orca.real.ts <url> <ready> <button to press first or "-"> <keys>
// The keys are comma-separated Playwright key names, e.g. "Tab,Tab,Enter";
// the button to press first is an address, e.g. "button(Gift)". Prints every
// phrase it hears and where the record file is.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openOrca } from "../src/senses/ear/orca.ts";

const [url, ready, first, keys] = process.argv.slice(2);
if (url === undefined || ready === undefined) {
  process.stdout.write('usage: node tests/orca.real.ts <url> <ready> <button or "-"> <keys>\n');
  process.exit(2);
}

const prepare = first === undefined || first === "-" ? [] : [{ click: first }];
const record = join(mkdtempSync(join(tmpdir(), "noctule-orca-real-")), "record.jsonl");
const listener = await openOrca({ url, ready, prepare, record });
try {
  for (const key of (keys ?? "").split(",")) {
    if (key === "") continue;
    const heard = await listener.press(key);
    process.stdout.write(
      `${heard.i} ${heard.key}: "${heard.said}"${heard.outside === true ? " (outside)" : ""}\n`,
    );
  }
} finally {
  await listener.close();
  process.stdout.write(`record: ${record}\n`);
}
