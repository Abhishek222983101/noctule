// One real turn of the Hands against the real tirion, run by hand and not
// part of npm test:
//   node tests/hands.real.ts <folder> "<prompt>"
// with NOCTULE_BASE_URL, NOCTULE_MODEL and NOCTULE_KEY in the environment.
// Home and state go to a temporary folder outside the app's folder, and the
// fence reads its turn from <state>/turn.json. Prints the HandsResult and the
// fence's log. The hooks are the real two; until src/hands/hooks/fence.ts and
// stop.ts exist, run.ts refuses to start.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTirion } from "../src/hands/run.ts";

const [folder, prompt] = process.argv.slice(2);
const baseUrl = process.env.NOCTULE_BASE_URL;
const model = process.env.NOCTULE_MODEL;
const key = process.env.NOCTULE_KEY;

if (folder === undefined || prompt === undefined || !baseUrl || !model || !key) {
  process.stderr.write(
    'usage: node tests/hands.real.ts <folder> "<prompt>" with NOCTULE_BASE_URL, NOCTULE_MODEL and NOCTULE_KEY set\n',
  );
  process.exit(2);
}

// Outside the app's folder, so no scratch of ours lands in the repository.
const work = mkdtempSync(join(tmpdir(), "noctule-hands-"));
const stateDir = join(work, "state");
mkdirSync(stateDir, { recursive: true });
writeFileSync(join(stateDir, "turn.json"), `${JSON.stringify({ app: folder, allowed: ["**"] })}\n`);
const home = join(work, "home");

process.stdout.write(`state: ${stateDir}\n`);
const done = await runTirion({
  session: `hands-real-${Date.now()}`,
  dir: folder,
  prompt,
  home,
  stateDir,
  provider: { name: "commandcode", baseUrl, model, keyEnv: "NOCTULE_KEY", key },
  tirion: "tirion",
});

process.stdout.write(`${JSON.stringify(done, null, 2)}\n`);
try {
  process.stdout.write(readFileSync(join(stateDir, "fence.jsonl"), "utf8"));
} catch {
  process.stdout.write("(no fence log)\n");
}
