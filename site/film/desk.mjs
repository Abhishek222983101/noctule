// desk.mjs: renders the desk to public/film/<set>/desk.webp. Needs `npx vite --port 4612`.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? new URL("../../", import.meta.url))("playwright");
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=gl-egl", "--ignore-gpu-blocklist"] });
for (const [set, w, h, to] of [["wide", 1920, 1080, 1920], ["tall", 900, 1950, 900]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on("pageerror", (error) => console.log("page:", error.message));
  await page.goto(`http://127.0.0.1:4612/film/desk.html?set=${set}`);
  await page.waitForFunction(() => document.title === "ready", null, { timeout: 40000 });
  await page.waitForTimeout(600);
  const raw = `${process.env.FILM_TMP ?? "/tmp"}/desk-${set}.png`;
  await page.locator("canvas").screenshot({ path: raw });
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", raw, "-vf", `scale=${to}:-1`, "-c:v", "libwebp", "-quality", "82", new URL(`../public/film/${set}/desk.webp`, import.meta.url).pathname]);
  rmSync(raw);
}
await browser.close();
