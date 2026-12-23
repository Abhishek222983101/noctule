// The child of tests/durable.test.ts: runs one durable step in its own
// process, so the test can kill it with SIGKILL and count afterwards what ran.
// Args: <stateDir> <effects-file> <mode> <key> <repeatable yes|no> <log-file>.
// Modes: run (finish the step), hang (run, then never return), hang-on-done
// (finish the step but block before the step.done line is written).
// Exit: 0 finished or answered from disk, 2 refused as indeterminate, 3 failed.
import { appendFileSync } from "node:fs";
import { openLog } from "../../src/log/log.ts";
import { openDurable } from "../../src/night/durable.ts";
import { IndeterminateStep, type StepContext } from "../../src/night/types.ts";

const [stateDir, effectsFile, mode, key, repeatable, logFile] = process.argv.slice(2);
if (
  stateDir === undefined ||
  effectsFile === undefined ||
  mode === undefined ||
  key === undefined ||
  repeatable === undefined ||
  logFile === undefined
) {
  process.exit(4);
}

const writeEffect = (resumed: boolean): void => {
  appendFileSync(effectsFile, `${JSON.stringify({ key, pid: process.pid, resumed })}\n`);
};

const step = {
  who: "hands" as const,
  repeatable: repeatable === "yes",
  run: async (context: StepContext): Promise<{ n: number }> => {
    writeEffect(context.resumed);
    if (mode === "hang") {
      // A promise that never settles does not keep node alive: the event loop
      // drains and the process ends by itself before the kill arrives. An
      // interval holds the loop open until the test kills this process.
      setInterval(() => undefined, 3_600_000);
      await new Promise<never>(() => undefined);
    }
    return { n: 1 };
  },
  say: (): string => "Hands: made one commit.",
};

const log = openLog(logFile);
if (mode === "hang-on-done") {
  const real = log.say.bind(log);
  log.say = (who, did, sentence, extra) => {
    if (did === "step.done") {
      // Block without returning until the test kills this process, so the
      // result file is on disk and the step.done line is still missing.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
    }
    return real(who, did, sentence, extra);
  };
}

const durable = openDurable({ stateDir, log });
try {
  await durable.once(key, step);
  process.exit(0);
} catch (error) {
  process.exit(error instanceof IndeterminateStep ? 2 : 3);
}
