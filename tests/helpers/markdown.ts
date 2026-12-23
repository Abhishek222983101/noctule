// Reading the sections, tables and inline words of a Markdown document,
// for tests that compare the docs with code.

export type Table = { header: string[]; rows: string[][] };

export function splitSections(text: string): Map<string, string> {
  const sections = new Map<string, string>();
  let title = "";
  let body: string[] = [];
  for (const line of text.split("\n")) {
    const heading = line.match(/^#+\s+(.+?)\s*$/);
    if (heading === null) {
      body.push(line);
    } else {
      if (title !== "") sections.set(title, body.join("\n"));
      title = heading[1] ?? "";
      body = [];
    }
  }
  if (title !== "") sections.set(title, body.join("\n"));
  return sections;
}

export function parseTables(text: string): Table[] {
  const tables: Table[] = [];
  const lines = text.split("\n");
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined || !line.startsWith("|")) {
      index += 1;
      continue;
    }
    const header = cells(line);
    const separator = lines[index + 1];
    if (separator === undefined || !isSeparator(separator)) {
      index += 1;
      continue;
    }
    index += 2;
    const rows: string[][] = [];
    while (index < lines.length) {
      const row = lines[index];
      if (row === undefined || !row.startsWith("|")) break;
      rows.push(cells(row));
      index += 1;
    }
    tables.push({ header, rows });
  }
  return tables;
}

export function cleanCell(cell: string): string {
  return cell.replaceAll("`", "").replaceAll("**", "").trim();
}

export function backticked(text: string): string[] {
  const words: string[] = [];
  for (const match of text.matchAll(/`([^`]+)`/g)) {
    const word = match[1];
    if (word !== undefined) words.push(word);
  }
  return words;
}

function cells(line: string): string[] {
  return line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
}

function isSeparator(line: string): boolean {
  const parts = cells(line);
  return parts.length > 0 && parts.every((part) => /^:?-{2,}:?$/.test(part));
}
