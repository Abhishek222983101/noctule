// Shared argument helpers for the commands: the nearest known word for an
// unknown command or option, said in one plain sentence.
function distance(a: string, b: string): number {
  let previous: number[] = [];
  for (let j = 0; j <= b.length; j += 1) previous.push(j);
  for (let i = 1; i <= a.length; i += 1) {
    const row: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const swap = a[i - 1] === b[j - 1] ? 0 : 1;
      const left = row[j - 1] ?? 0;
      const up = previous[j] ?? 0;
      const corner = previous[j - 1] ?? 0;
      row.push(Math.min(left + 1, up + 1, corner + swap));
    }
    previous = row;
  }
  return previous[b.length] ?? a.length;
}

// The nearest known word, or null when nothing is close enough to suggest.
export function nearest(given: string, words: readonly string[]): string | null {
  const name = given.toLowerCase();
  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const word of words) {
    const at = distance(name, word.toLowerCase());
    if (at < bestDistance) {
      bestDistance = at;
      best = word;
    }
  }
  const limit = Math.max(2, Math.floor(given.length / 2));
  return best !== null && bestDistance <= limit ? best : null;
}

export function unknownOption(option: string, known: readonly string[], command: string): string {
  const who = command === "" ? "noctule" : `noctule ${command}`;
  const close = nearest(option, known);
  return close === null
    ? `${who}: unknown option "${option}"; try "noctule --help".`
    : `${who}: unknown option "${option}"; the nearest known option is "${close}".`;
}
