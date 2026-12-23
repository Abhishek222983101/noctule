// Tests for src/leads/code.ts. Every test builds its own small app in a fresh
// temporary folder: a page with click handlers on bare elements, a styled
// component whose source renders no button, a component that passes the click
// on to a real button, and an element the keyboard already reaches. Both
// scanners must read the same app the same way.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { codeLeads, type Lead } from "../src/leads/code.ts";

const dirs: string[] = [];

afterEach(() => {
  const held = dirs.splice(0);
  for (const dir of held) rmSync(dir, { recursive: true, force: true });
});

function app(): string {
  const dir = mkdtempSync(join(tmpdir(), "noctule-leads-"));
  dirs.push(dir);
  return dir;
}

function write(dir: string, path: string, text: string): void {
  mkdirSync(join(dir, path, ".."), { recursive: true });
  writeFileSync(join(dir, path), text);
}

// The app the tests share: two bare handlers on Page, a styled component that
// keeps the click for nothing, a component that hands it to a real button,
// and an element the keyboard already reaches.
const SCREENS = `export function Page() {
  return (
    <div onClick={open} className="card">
      <li onClick={pick}>one</li>
    </div>
  );
}
`;

const VIEW = `export function View(props: { children?: unknown }) {
  return <div className="card">{props.children}</div>;
}
`;

const ROW = `export const Row = (props: { onClick: () => void; children?: unknown }) => (
  <button onClick={props.onClick}>{props.children}</button>
);
`;

const USAGE = `import { Row, View } from "./parts.tsx";
export function Screen() {
  return (
    <View onClick={go}>
      <Row onClick={go}>row</Row>
      <div role="button" tabIndex={0} onClick={go} onKeyUp={undo}>go</div>
    </View>
  );
}
`;

const LEGACY = `export const Badge = () => <span onClick={pop}>pop</span>;
`;

function writeApp(dir: string): void {
  write(dir, "src/screens.tsx", SCREENS);
  write(dir, "src/parts.tsx", `${VIEW}\n${ROW}`);
  write(dir, "src/usage.tsx", USAGE);
  write(dir, "src/legacy.jsx", LEGACY);
}

const SHAPES = (leads: readonly Lead[]) =>
  leads.map((lead) => ({
    file: lead.file,
    line: lead.line,
    component: lead.component,
    handler: lead.handler,
  }));

const EXPECTED = [
  { file: "src/legacy.jsx", line: 1, component: "Badge", handler: "onClick" },
  { file: "src/screens.tsx", line: 3, component: "Page", handler: "onClick" },
  { file: "src/screens.tsx", line: 4, component: "Page", handler: "onClick" },
  { file: "src/usage.tsx", line: 4, component: "View", handler: "onClick" },
];

describe("codeLeads", () => {
  it("finds the bare handlers and spares the safe ones, with the compiler", async () => {
    const dir = app();
    writeApp(dir);
    const found = await codeLeads({ folder: dir, roots: ["src"] });
    expect(SHAPES(found.leads)).toEqual(EXPECTED);
    expect(found.leads[0]?.why).toContain("no role");
    expect(found.leads[3]?.why).toContain("own source");
  });

  it("reads the same app with the own scanner", async () => {
    const dir = app();
    writeApp(dir);
    const found = await codeLeads({ folder: dir, roots: ["src"], scan: "own" });
    expect(SHAPES(found.leads)).toEqual(EXPECTED);
  });

  it("groups the leads by component, biggest first", async () => {
    const dir = app();
    writeApp(dir);
    const found = await codeLeads({ folder: dir, roots: ["src"], scan: "own" });
    expect(found.groups.map((group) => [group.component, group.count])).toEqual([
      ["Page", 2],
      ["Badge", 1],
      ["View", 1],
    ]);
  });

  it("follows the app's own components two levels when the file is there", async () => {
    const dir = app();
    // Page renders Card, Card renders Box, Box renders a bare div: the click
    // still lands on nothing the keyboard can reach.
    write(
      dir,
      "src/a.tsx",
      `export function Box() {
  return <div onClick={go}>box</div>;
}
`,
    );
    write(
      dir,
      "src/b.tsx",
      `import { Box } from "./a.tsx";
export const Card = () => <Box />;
`,
    );
    write(
      dir,
      "src/c.tsx",
      `import { Card } from "./b.tsx";
export const Page = () => <Card onClick={go} />;
`,
    );
    const own = await codeLeads({ folder: dir, roots: ["src"], scan: "own" });
    expect(own.leads.map((lead) => lead.component)).toEqual(["Box", "Card"]);
    // Card is spared when Box's source hands the click to a real button.
    write(
      dir,
      "src/a.tsx",
      `export function Box(props: { onClick: () => void }) {
  return <button onClick={props.onClick}>box</button>;
}
`,
    );
    const spared = await codeLeads({ folder: dir, roots: ["src"] });
    expect(spared.leads).toEqual([]);
  });

  it("reads an app whose source root is given absolute", async () => {
    const dir = app();
    writeApp(dir);
    const found = await codeLeads({ folder: dir, roots: [join(dir, "src")] });
    expect(SHAPES(found.leads)).toEqual(EXPECTED);
  });

  it("fails on a root that is not there, never an empty answer", async () => {
    const dir = app();
    write(dir, "src/screens.tsx", SCREENS);
    await expect(codeLeads({ folder: dir, roots: ["app"] })).rejects.toThrow(/cannot read the source root/);
  });
});
