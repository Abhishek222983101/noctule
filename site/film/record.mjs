// record.mjs <wide|tall> [stop or move ids…]: films the 3D street once, at full quality, so that nobody's computer has to draw it.
// It writes public/film/<set>/<stop>.film and .webp, and <n>.film for the camera's way from one stop to the next. A .film is a list
// of lengths and then the VP9 pictures: the page decodes them itself, because the video chip of some computers can't.
// STILLS=1 only takes one picture of each stop, to look at the framing.
// It needs `npx vite preview --port 4611` of a build, ffmpeg and a real graphics card.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? new URL("../../", import.meta.url))("playwright");
const { stops, moves } = JSON.parse(readFileSync(new URL("./stops.json", import.meta.url), "utf8"));
const [set = "wide", ...only] = process.argv.slice(2);
const SIZE = { wide: { view: [1760, 900], sharp: 1.4, loop: "1760:900", move: "1408:720" }, tall: { view: [412, 892], sharp: 2.6, loop: "720:1560", move: "608:1316" } }[set];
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
const VP9 = (crf) => ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", String(crf), "-deadline", "good", "-cpu-used", "4", "-row-mt", "1", "-g", "9999", "-an", "-f", "ivf"];
/** An IVF file without what we don't need: how many, how long each one is, then the pictures. */
const pack = (from, to) => {
  const file = readFileSync(from);
  const parts = [];
  for (let at = file.readUInt16LE(6); at + 12 <= file.length; at += 12 + file.readUInt32LE(at)) parts.push(file.subarray(at + 12, at + 12 + file.readUInt32LE(at)));
  writeFileSync(to, Buffer.concat([Buffer.from(new Uint32Array([parts.length, ...parts.map((one) => one.length)]).buffer), ...parts]));
  return `${parts.length} pictures, ${Math.round(file.length / 1024)} KB`;
};
const heads = {};
if (!existsSync(`${out}heads.json`)) writeFileSync(`${out}heads.json`, "{}\n");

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
    if (process.env.STILLS) {
      writeFileSync(`${tmp}-${id}.jpg`, Buffer.from(await page.evaluate((hour) => window.take(hour, 1000 / 24, 1), stop.at), "base64"));
      continue;
    }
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
    await run(["-i", raw, "-filter_complex", loop, "-map", "[v]", ...VP9(set === "wide" ? 35 : 36), `${raw}.ivf`]);
    pack(`${raw}.ivf`, `${out}${id}.film`);
    await run(["-i", `${raw}.ivf`, "-frames:v", "1", "-c:v", "libwebp", "-quality", "80", `${out}${id}.webp`]);
    rmSync(`${raw}.ivf`);
    rmSync(raw);
    console.log(id, ((Date.now() - start) / 1000).toFixed(0), "s");
  }
}
for (const [n, count] of moves.entries()) {
  if (process.env.STILLS) break;
  if (!wanted(`move-${n}`)) continue;
  const [a, b] = [stops[n], stops[n + 1]];
  await say("noctule:lamp", false);
  await say("noctule:power", true);
  await page.evaluate((hour) => window.film(hour, 1000 / 24, 60), a.at);
  const raw = `${tmp}-move-${n}.ivf`;
  await run(["-f", "image2pipe", "-framerate", "24", "-c:v", "mjpeg", "-i", "-", "-vf", `scale=${SIZE.move}:flags=lanczos,format=yuv420p`, ...VP9(36), raw], async (pipe) => {
    for (let k = 1; k <= count; k += 1) {
      const hour = a.at + ((b.at - a.at) * k) / (count + 1);
      const picture = Buffer.from(await page.evaluate(([hour, ms]) => window.take(hour, ms, 1), [hour, 1000 / 48]), "base64");
      if (!pipe.write(picture)) await once(pipe, "drain");
    }
  });
  console.log(`move-${n}`, pack(raw, `${out}${n}.film`));
  rmSync(raw);
}
// Two recorders may share the work: each one only adds the heads it has seen.
if (!process.env.STILLS) writeFileSync(`${out}heads.json`, `${JSON.stringify({ ...JSON.parse(readFileSync(`${out}heads.json`, "utf8")), ...heads })}\n`);
await browser.close();
