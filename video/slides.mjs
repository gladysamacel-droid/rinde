// Renders every slide of slides.html to out/slides/<id>.mp4 (1920×1080, 30 fps), stepping the CSS
// entrance animations frame by frame so they are smooth and deterministic. The build holds the last
// frame for as long as the narration needs. Also writes out/slides/bezel.png and mask.png.
import { chromium } from "playwright";
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const here = new URL(".", import.meta.url).pathname;
const OUT = here + "out/slides/";
fs.mkdirSync(OUT, { recursive: true });
const { scenes } = JSON.parse(fs.readFileSync(here + "scenes.json", "utf8"));
const only = process.argv.slice(2);
const ids = [...new Set(scenes.map((s) => s.slide))].filter((id) => !only.length || only.includes(id));
const FPS = 30;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const open = async (id) => {
  await page.goto(`file://${here}slides.html?s=${id}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
};

for (const id of ["bezel", "mask"]) {
  await open(id);
  if (id === "bezel") await page.screenshot({ path: OUT + "bezel.png", omitBackground: true });
  else await page.screenshot({ path: OUT + "mask.png", clip: { x: 0, y: 0, width: 434, height: 940 } });
}

for (const id of ids) {
  await open(id);
  const end = await page.evaluate(() => {
    const a = document.getAnimations();
    a.forEach((x) => x.pause());
    return Math.max(0, ...a.map((x) => x.effect.getComputedTiming().endTime)) / 1000;
  });
  const n = Math.ceil((end + 0.3) * FPS);
  const dir = `${OUT}${id}/`;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  for (let f = 0; f <= n; f++) {
    await page.evaluate((t) => document.getAnimations().forEach((x) => { x.currentTime = t; }), (f / FPS) * 1000);
    await page.screenshot({ path: `${dir}${String(f).padStart(4, "0")}.jpg`, type: "jpeg", quality: 95 });
  }
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-framerate", String(FPS), "-i", `${dir}%04d.jpg`,
    "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p", `${OUT}${id}.mp4`]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("✔", id, `${(n / FPS).toFixed(1)}s`);
}
await browser.close();
