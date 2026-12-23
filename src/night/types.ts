// What the parts of the night agree on. Data only: every result of a step is
// plain JSON, because it is written to disk and read back after a restart.

import type { Who } from "../log/line.ts";

export type StepContext = {
  // True when an earlier process started this step and never finished it.
  resumed: boolean;
  signal: AbortSignal;
};

export type Step<T> = {
  who: Who;
  // Safe to run again after a cut. False: Omega refuses, and a person is asked.
  repeatable: boolean;
  run: (context: StepContext) => Promise<T>;
  // The sentence for the night log, made from the result.
  say: (result: T) => string;
  // A file the log line points to.
  ref?: (result: T) => string | undefined;
};

export type Durable = {
  // Finished before: the result from disk, nothing runs. Otherwise it runs once.
  once: <T>(key: string, step: Step<T>) => Promise<T>;
  // True when the key has a finished result on disk.
  isDone: (key: string) => boolean;
  // The finished result from disk, silently: no log line, nothing runs.
  peek: <T>(key: string) => T | undefined;
};

// A step was cut off, and nobody said it is safe to repeat.
export class IndeterminateStep extends Error {
  readonly key: string;
  constructor(key: string) {
    super(`step ${key} was cut off and is not marked as safe to repeat`);
    this.name = "IndeterminateStep";
    this.key = key;
  }
}
