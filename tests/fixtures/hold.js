// A small child process for the orphan tests. Its behaviour is chosen by its
// arguments alone, never by the environment. Usage:
//   node hold.js exit <code>        leaves at once with that code
//   node hold.js die                kills itself with SIGKILL after a moment
//   node hold.js carry <file> <tag> <s>  writes <file>, holds; <tag> only sits in its arguments
//   node hold.js touch <file> <s>   writes <file> the moment it starts, holds
//   node hold.js stubborn <file> <s> writes <file>, holds, ignores SIGTERM
//   node hold.js hold <s>           holds, dies on any signal
import { writeFileSync } from "node:fs";

const [mode, ...rest] = process.argv.slice(2);
const ms = Number(rest[rest.length - 1] ?? "30") * 1000;

if (mode === "exit") {
  process.exit(Number(rest[0] ?? "1"));
}
if (mode === "die") {
  setTimeout(() => process.kill(process.pid, "SIGKILL"), 100);
}
if (mode === "carry") {
  writeFileSync(rest[0], "started");
}
if (mode === "touch") {
  writeFileSync(rest[0], "started");
}
if (mode === "stubborn") {
  // The marker is written only after the handler is in place, so a test that
  // waits for it never signals before the ignore is active.
  process.on("SIGTERM", () => {});
  if (rest[0]) writeFileSync(rest[0], "started");
}
setTimeout(() => process.exit(0), ms);
