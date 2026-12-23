import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { commitAll, git, head } from "../src/bench/git.ts";
import { parseAddress } from "../src/jobs/address.ts";
import { looksSame } from "../src/referee/looksSame.ts";
import { startSite } from "./helpers/site.ts";

// One black column on white, moved one pixel to the right between the commits.
// Every page carries the same Ready marker, which openPage waits for.
const MARKER = `<span style="position:fixed;left:300px;top:400px">Ready</span>`;
const SHIFT_BEFORE = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><div style="width:100px;height:100vh;background:#000"></div>${MARKER}</body>`;
const SHIFT_AFTER = SHIFT_BEFORE.replace(
  'background:#000"></div>',
  'background:#000;margin-left:1px"></div>',
);

// The same page at both commits, with a button whose focus ring reaches 5 px
// outside its box, so only the ring may appear when the control is focused.
const WITH_BUTTON = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">
<style>button:focus { outline: 3px solid #f00; outline-offset: 2px; }</style>
<div style="width:100px;height:100vh;background:#000"></div>
<button data-testid="go" style="position:fixed;left:200px;top:40px;width:80px;height:30px">Go</button>${MARKER}
</body>`;

// The bar drifts with the wall clock while the page loads, then stops, so two
// loads of the same commit end on different widths.
const ANIMATED = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">
<div id="m" style="height:40px;background:#000;width:10px"></div>${MARKER}
<script>const m=document.getElementById("m");let k=0;const t=setInterval(()=>{m.style.width=Math.floor(Date.now()/20)%400+"px";k+=1;if(k>25)clearInterval(t)},80)</script>
</body>`;

describe("looksSame", () => {
  let root: string;
  let site: Awaited<ReturnType<typeof startSite>>;
  let input: Parameters<typeof looksSame>[0];
  let commits: { shiftFix: string; buttonHead: string; animatedHead: string };

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "looks-same-"));
    await git(root, ["init"]);
    await git(root, ["config", "user.email", "crew@example.invalid"]);
    await git(root, ["config", "user.name", "fixture"]);
    writeFileSync(join(root, "page.html"), SHIFT_BEFORE);
    await commitAll(root, "shift before");
    const shiftBefore = await head(root);
    writeFileSync(join(root, "page.html"), SHIFT_AFTER);
    await commitAll(root, "shift fix");
    const shiftFix = await head(root);
    writeFileSync(join(root, "page.html"), WITH_BUTTON);
    await commitAll(root, "steady with button");
    const buttonHead = await head(root);
    writeFileSync(join(root, "page.html"), ANIMATED);
    await commitAll(root, "animated");
    const animatedHead = await head(root);
    site = await startSite({ "/": () => readFileSync(join(root, "page.html"), "utf8") });
    input = {
      url: `${site.origin}/`,
      ready: { text: "Ready" },
      control: parseAddress("go"),
      bench: { dir: root, before: shiftBefore, fix: shiftFix },
      shots: join(root, "shots-shift"),
    };
    commits = { shiftFix, buttonHead, animatedHead };
  }, 30_000);

  afterAll(async () => {
    await site.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("a 1 px shift is caught and located", async () => {
    const receipt = await looksSame(input);
    expect(receipt.state).toBe("failed");
    expect(receipt.sentence).toMatch(/x \d+, y \d+/);
    expect(receipt.sentence).toMatch(/1 × 900 px/);
    for (const name of ["before.png", "after.png", "differences.png"]) {
      expect(readFileSync(join(input.shots, name)).byteLength).toBeGreaterThan(0);
    }
  });

  it("a focus ring is allowed", async () => {
    const receipt = await looksSame({
      ...input,
      bench: { dir: root, before: commits.buttonHead, fix: commits.buttonHead },
      shots: join(root, "shots-button"),
    });
    expect(receipt.state).toBe("passed");
  });

  it("an animated page is unclear", async () => {
    const receipt = await looksSame({
      ...input,
      bench: { dir: root, before: commits.animatedHead, fix: commits.animatedHead },
      shots: join(root, "shots-animated"),
    });
    expect(receipt.state).toBe("unclear");
    expect(receipt.sentence).toMatch(/not steady/);
  });
});
