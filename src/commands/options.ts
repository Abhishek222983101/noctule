// The words after a command, sorted once for every command: options that take
// a value, switches, and plain words. A wrong one comes back as one plain
// sentence, never as an exception.
import { unknownOption } from "./args.ts";

export type OptionTable = {
  command: string;
  values?: readonly string[];
  switches?: readonly string[];
  // Plain words the command takes, at most, and what one of them is called.
  words?: { max: number; name: string };
};

export type Options = { values: Map<string, string>; switches: Set<string>; words: string[] };

export function readOptions(argv: readonly string[], table: OptionTable): Options | { problem: string } {
  const takesValue = table.values ?? [];
  const switches = table.switches ?? [];
  const most = table.words?.max ?? 0;
  const read: Options = { values: new Map(), switches: new Set(), words: [] };
  const who = `noctule ${table.command}`;
  for (let at = 0; at < argv.length; at += 1) {
    const word = argv[at] as string;
    if (takesValue.includes(word)) {
      at += 1;
      const value = argv[at];
      if (value === undefined) return { problem: `${who}: ${word} needs a value; see --help.` };
      read.values.set(word, value);
    } else if (switches.includes(word)) {
      read.switches.add(word);
    } else if (word.startsWith("--")) {
      return { problem: unknownOption(word, [...takesValue, ...switches], table.command) };
    } else if (read.words.length < most) {
      read.words.push(word);
    } else {
      return {
        problem:
          most === 0
            ? `${who}: unexpected argument "${word}"; see --help.`
            : `${who}: takes ${most === 1 ? "one" : `at most ${most}`} ${table.words?.name}; "${word}" is one too many.`,
      };
    }
  }
  return read;
}
