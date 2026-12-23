// Run by hand, never by npm test: opens the bench on a real app, puts it on a
// commit and back, and prints the times and where the bench is at each step.
//   node tests/bench.real.ts <url> <git folder> <root> <proof> <commit> [serves] [start...]
// serves is "vite" unless given as "plain"; start is the command that runs the
// server when nothing answers on the url yet, e.g. npm run dev.
import { openBench } from "../src/bench/bench.ts";

const [url, folder, root, proof, commit, serves = "vite", ...start] = process.argv.slice(2);
if (
  url === undefined ||
  folder === undefined ||
  root === undefined ||
  proof === undefined ||
  commit === undefined
) {
  process.stdout.write(
    "usage: node tests/bench.real.ts <url> <git folder> <root> <proof> <commit> [serves] [start...]\n",
  );
  process.exit(2);
}
if (serves !== "vite" && serves !== "plain") {
  process.stdout.write(`serves must be "vite" or "plain", not "${serves}"\n`);
  process.exit(2);
}

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};
const since = (began: number): string => `${Date.now() - began} ms`;
const began = Date.now();
say(`opening ${url} (git folder ${folder}, root ${root}, proof ${proof})`);
const bench = await openBench({ url, bench: { folder, start, serves, root, ready: "", proof } }, {});
say(`open done in ${since(began)}; at ${JSON.stringify(await bench.current())}`);

const atBegan = Date.now();
const unchecked = await bench.at(commit, (seen) => {
  say(`on ${commit} after ${since(atBegan)}; ${seen.unchecked.length} file(s) unchecked`);
  return seen.unchecked;
});
say(`at() done in ${since(atBegan)}; unchecked: ${JSON.stringify(unchecked)}`);
say(`back at ${JSON.stringify(await bench.current())}; ${since(began)} in all`);
await bench.close();
say(`closed; ${since(began)} in all`);
