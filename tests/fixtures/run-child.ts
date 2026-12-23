// Runs one runTirion in this process, so the test can kill us with SIGKILL
// while the supervisor's process group lives on. The options come as JSON in
// the first argument.
import { runTirion } from "../../src/hands/run.ts";

const input = JSON.parse(process.argv[2] ?? "{}");
await runTirion(input);
