// The log as a person reads it while it is written: time, crew member,
// sentence. The file keeps every line; the screen leaves out what says the
// same thing twice, and counts the steps a restarted night did not repeat.
import { clock } from "../night/folder.ts";
import type { NightLog } from "./log.ts";

export function printing(log: NightLog, out: (line: string) => void): NightLog {
  let last = "";
  let reused = 0;
  const flush = (): void => {
    if (reused === 0) return;
    out(`      ${reused} ${reused === 1 ? "step was" : "steps were"} already done; none is repeated.`);
    reused = 0;
  };
  return {
    say: (who, did, sentence, extra) => {
      const line = log.say(who, did, sentence, extra);
      if (did === "step.reused") reused += 1;
      else if (line.say !== last) {
        flush();
        out(`${clock(line.t)} ${line.say}`);
        last = line.say;
      }
      return line;
    },
    read: () => log.read(),
    close: () => {
      flush();
      log.close();
    },
  };
}
