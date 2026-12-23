// record.mjs <wide|tall> [stop or move ids…]: films the 3D street once, at full quality, so that nobody's computer has to draw it.
// It writes public/film/<set>/<stop>.webm and .webp, and <n>.pack for the camera's way from one stop to the next.
// It needs `npx vite preview --port 4611` of a build, ffmpeg and a real graphics card.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? new URL("../../", import.meta.url))("playwright");
const { stops, moves } = JSON.parse(readFileSync(new URL("./stops.json", import.meta.url), "utf8"));
const [set = "wide", ...only] = process.argv.slice(2);
const SIZE = { wide: { view: [1600, 900], sharp: 1.5, loop: "1600:900", move: "1280:720" }, tall: { view: [412, 892], sharp: 2.6, loop: "720:1560", move: "480:1040" } }[set];
const out = new URL(`../public/film/${set}/`, import.meta.url).pathname;
const tmp = `${process.env.FILM_TMP ?? "/tmp"}/film-${set}`;
mkdirSync(out, { recursive: true });
const FPS = 24;
const wanted = (id) => only.length === 0 || only.includes(id);

const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=gl-egl", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: SIZE.view[0], height: SIZE.view[1] }, deviceScaleFactor: 1 });
page.on("pageerror", (error) => console.log("page:", error.message));
await page.goto("http://127.0.0.1:4611/?3d", { waitUntil: "load" });
await page.waitForFunction(() => window.noctuleStage !== undefined && document.querySelector("[data-stage]").dataset.three !== undefined, null, { timeout: 60000 });
await page.evaluate(async ([sharp, w, h]) => {
  window.requestAnimationFrame = () => 0;
  await new Promise((done) => setTimeout(done, 200));
  const S = window.noctuleStage;
  S.renderer.setPixelRatio(sharp);
  S.renderer.setSize(w, h, false);
  let time = 4000;
  window.film = (hour, ms, steps = 1) => {
    window.noctuleHour = hour;
    for (let n = 0; n < steps; n += 1) S.draw((time += ms), ms);
  };
  window.shot = () => new Promise((done) => S.renderer.domElement.toBlob((blob) => { const reader = new FileReader(); reader.onload = () => done(reader.result.split(",")[1]); reader.readAsDataURL(blob); }, "image/jpeg", 0.96));
  // The picture has to be read in the same breath in which it is drawn.
  window.take = (hour, ms, steps) => { window.film(hour, ms, steps); return window.shot(); };
}, [SIZE.sharp, ...SIZE.view]);
console.log(await page.evaluate(() => { const gl = window.noctuleStage.renderer.getContext(); return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL); }));
const say = (name, detail) => page.evaluate(([name, detail]) => { dispatchEvent(new CustomEvent(name, { detail })); }, [name, detail]);
const run = async (args, feed) => {
  const child = spawn("nice", ["-n", "10", "ffmpeg", "-y", "-v", "error", "-threads", "4", ...args], { stdio: ["pipe", "inherit", "inherit"] });
  if (feed) await feed(child.stdin);
  child.stdin.end();
  const [code] = await once(child, "close");
  if (code !== 0) throw new Error(`ffmpeg ended with ${code}`);
};
const heads = existsSync(`${out}heads.json`) ? JSON.parse(readFileSync(`${out}heads.json`, "utf8")) : {};

for (const stop of stops) {
  for (const variant of stop.variants ?? [""]) {
    const id = variant === "" ? stop.id : `${stop.id}-${variant}`;
    if (!wanted(id)) continue;
    const start = Date.now();
    await say("noctule:lamp", stop.id === "street" && variant === "");
    await say("noctule:power", variant !== "off" || stop.id !== "fuse");
    await page.evaluate((hour) => window.film(hour, 1000 / 24, 90), stop.at);
    if (stop.act) await say("noctule:act", { who: stop.act });
    await page.evaluate((hour) => window.film(hour, 1000 / 24, 14), stop.at);
    if (stop.act) heads[id] = await page.evaluate(([w, h]) => { const style = document.querySelector("[data-stage]").style; return [Number.parseFloat(style.getPropertyValue("--head-x")) / w, Number.parseFloat(style.getPropertyValue("--head-y")) / h].map((n) => Number(n.toFixed(4))); }, SIZE.view);
    const all = (stop.s + 1) * FPS;
    const raw = `${tmp}-${id}.mkv`;
    await run(["-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-vf", `scale=${SIZE.loop}:flags=lanczos`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "10", "-pix_fmt", "yuv420p", raw], async (pipe) => {
      for (let n = 0; n < all; n += 1) {
        const picture = Buffer.from(await page.evaluate(([hour, ms]) => window.take(hour, ms, 1), [stop.at, 1000 / FPS]), "base64");
        if (!pipe.write(picture)) await once(pipe, "drain");
      }
    });
    // The last second fades into the first one: the loop has no seam.
    const loop = `[0:v]split[a][b];[a]trim=start=1,setpts=PTS-STARTPTS,fps=${FPS},settb=1/${FPS}[tail];[b]trim=end=1,setpts=PTS-STARTPTS,fps=${FPS},settb=1/${FPS}[head];[tail][head]xfade=duration=1:offset=${stop.s - 1},format=yuv420p[v]`;
    await run(["-i", raw, "-filter_complex", loop, "-map", "[v]", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", set === "wide" ? "36" : "37", "-deadline", "good", "-cpu-used", "4", "-row-mt", "1", "-g", "240", "-an", `${out}${id}.webm`]);
    await run(["-i", `${out}${id}.webm`, "-frames:v", "1", "-c:v", "libwebp", "-quality", "80", `${out}${id}.webp`]);
    rmSync(raw);
    console.log(id, ((Date.now() - start) / 1000).toFixed(0), "s");
  }
}
for (const [n, count] of moves.entries()) {
  if (!wanted(`move-${n}`)) continue;
  const [a, b] = [stops[n], stops[n + 1]];
  await say("noctule:lamp", false);
  await say("noctule:power", true);
  await page.evaluate((hour) => window.film(hour, 1000 / 24, 60), a.at);
  const folder = `${tmp}-move-${n}`;
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  await run(["-f", "image2pipe", "-framerate", "24", "-c:v", "mjpeg", "-i", "-", "-vf", `scale=${SIZE.move}:flags=lanczos`, "-c:v", "libwebp", "-quality", "64", `${folder}/%03d.webp`], async (pipe) => {
    for (let k = 1; k <= count; k += 1) {
      const hour = a.at + ((b.at - a.at) * k) / (count + 1);
      const picture = Buffer.from(await page.evaluate(([hour, ms]) => window.take(hour, ms, 2), [hour, 1000 / 24]), "base64");
      if (!pipe.write(picture)) await once(pipe, "drain");
    }
  });
  // One file for one way: a list of lengths, then the pictures.
  const pictures = readdirSync(folder).sort().map((name) => readFileSync(`${folder}/${name}`));
  const sizes = new Uint32Array([pictures.length, ...pictures.map((one) => one.length)]);
  writeFileSync(`${out}${n}.pack`, Buffer.concat([Buffer.from(sizes.buffer), ...pictures]));
  rmSync(folder, { recursive: true });
  console.log(`move-${n}`, pictures.length, "pictures", (pictures.reduce((sum, one) => sum + one.length, 0) / 1024).toFixed(0), "KB");
}
writeFileSync(`${out}heads.json`, `${JSON.stringify(heads)}\n`);
await browser.close();
