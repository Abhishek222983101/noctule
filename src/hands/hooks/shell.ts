// Reading a shell command far enough for the fence to judge it: the command
// splits into segments on ; && || | and line breaks, and each segment into
// words and redirects, with quotes and escapes respected.

export type Redirect = { op: string; target: string | null };

export type Segment = {
  text: string;
  words: string[];
  redirects: Redirect[];
  heredoc: boolean;
};

// The width of the separator at i, so `&&` and `||` are eaten whole; a lone
// `&` also ends a segment, like `;` does in bash.
function boundaryWidth(text: string, i: number): number {
  const ch = text[i];
  if (ch === ";" || ch === "\n" || ch === "\r") return 1;
  if (ch === "&" || ch === "|") return text[i + 1] === ch ? 2 : 1;
  return 0;
}

// The index of the quote that closes the one at start. A backslash escapes
// the next character inside double quotes; inside single quotes it is text.
function quoteEnd(text: string, start: number): number {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\" && quote === '"') {
      i += 1;
    } else if (ch === quote) {
      return i;
    }
    i += 1;
  }
  return text.length;
}

export function splitSegments(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let i = 0;
  while (i < command.length) {
    const ch = command[i];
    if (ch === "\\") {
      current += command.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = quoteEnd(command, i);
      current += command.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    // A lone & separates commands, but not in a redirect like 2>&1.
    const width =
      command[i] === "&" && (command[i - 1] === ">" || command[i - 1] === "<")
        ? 0
        : boundaryWidth(command, i);
    if (width > 0) {
      segments.push(current);
      current = "";
      i += width;
      continue;
    }
    current += ch;
    i += 1;
  }
  segments.push(current);
  return segments;
}

// A reason when the text would expand something or run a command itself:
// $NAME, ${...}, $'...', <( ), >( ), backticks or brace expansion. Inside
// single quotes all of it is plain text; a $ before a space, a quote or the
// end is plain too.
export function hiddenTextReason(text: string): string | null {
  let single = false;
  let double = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\" && !single) {
      i += 2;
      continue;
    }
    if (ch === "'" && !double) {
      single = !single;
    } else if (ch === '"' && !single) {
      double = !double;
    } else if (!single) {
      const next = text[i + 1] ?? "";
      if (
        ch === "`" ||
        ((ch === "<" || ch === ">") && next === "(") ||
        (ch === "$" && /[A-Za-z0-9_{(']/.test(next))
      ) {
        return "Variables, $'...', <( ) and backticks are not allowed outside single quotes; write the plain text instead.";
      }
      // {} alone never expands; it is find's placeholder.
      if (
        (ch === "{" || ch === "}") &&
        !double &&
        !(ch === "{" && next === "}") &&
        !(ch === "}" && text[i - 1] === "{")
      ) {
        return "Brace expansion { , } is not allowed outside quotes; write the paths out instead.";
      }
    }
    i += 1;
  }
  return null;
}

// A word that sets an environment variable before the command, like GIT_DIR=x.
export function isAssignment(word: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(word);
}

export function parseSegment(text: string): Segment {
  const words: string[] = [];
  const redirects: Redirect[] = [];
  let heredoc = false;
  let word = "";
  let quoted = false;
  // No space has come between the word so far and the next character, so a
  // digit word glued to `>` is a file descriptor, as in 2>file.
  let attached = false;

  function flush(): void {
    if (word !== "" || quoted) words.push(word);
    word = "";
    quoted = false;
    attached = false;
  }

  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      if (word === "" && !quoted) attached = true;
      word += text.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quoted = true;
      const end = quoteEnd(text, i);
      word += text.slice(i + 1, end);
      i = end + 1;
      continue;
    }
    if (ch === " " || ch === "\t") {
      flush();
      i += 1;
      continue;
    }
    if (ch === "<" || ch === ">") {
      let op = ch;
      i += 1;
      if (text[i] === ch) {
        op += ch;
        i += 1;
        if (op === "<<") {
          heredoc = true;
          while (i < text.length && text[i] !== " " && text[i] !== "\t") i += 1;
          continue;
        }
      }
      if (attached && /^\d+$/.test(word)) {
        word = "";
        quoted = false;
      }
      flush();
      while (i < text.length && (text[i] === " " || text[i] === "\t")) i += 1;
      let target = "";
      let targetQuoted = false;
      while (i < text.length && text[i] !== " " && text[i] !== "\t" && text[i] !== "<" && text[i] !== ">") {
        if (text[i] === "\\") {
          target += text.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (text[i] === '"' || text[i] === "'") {
          targetQuoted = true;
          const end = quoteEnd(text, i);
          target += text.slice(i + 1, end);
          i = end + 1;
          continue;
        }
        target += text[i];
        i += 1;
      }
      redirects.push({ op, target: target === "" && !targetQuoted ? null : target });
      continue;
    }
    if (word === "" && !quoted) attached = true;
    word += ch;
    i += 1;
  }
  flush();
  return { text, words, redirects, heredoc };
}
