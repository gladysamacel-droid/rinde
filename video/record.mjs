// Records the live Rinde app on Stellar testnet (phone viewport) through a CDP screencast.
// Output: out/rec/frames/*.jpg + out/rec/marks.json + out/rec/app.mp4 (constant 30 fps).
// Every step is a real transaction: fresh browser wallet, faucet, deposit, switch_best, plan,
// keeper collects (Paid, Paid, Partial), top-up → Completed, Blend market, PIX cash-out via Abroad.
import { chromium } from "playwright";
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const APP = process.env.RINDE_APP ?? "https://rinde.rinde-api.workers.dev/";
const OUT = new URL("./out/rec/", import.meta.url).pathname;
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT + "frames", { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "en-US" });
await ctx.addInitScript(() => localStorage.setItem("rinde.lang", "en"));
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  const n = String(frames.length).padStart(6, "0");
  fs.writeFileSync(`${OUT}frames/${n}.jpg`, Buffer.from(f.data, "base64"));
  frames.push({ n, ts: f.metadata.timestamp });
  try { await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch {}
});
let t0 = 0;
const marks = {};
const mark = (name) => { marks[name] = Date.now() / 1000; console.log(new Date().toISOString().slice(11, 19), "mark", name); };
const wait = (s) => page.waitForTimeout(s * 1000);
const btn = (name) => page.getByRole("button", { name }).first();
const tap = async (name, timeout = 120000) => {
  const b = btn(name);
  await b.waitFor({ state: "visible", timeout });
  await page.waitForFunction((el) => !el.disabled, await b.elementHandle(), { timeout });
  await b.scrollIntoViewIfNeeded(); await wait(0.7); await b.click();
};
const text = (re, timeout = 240000) => page.getByText(re).first().waitFor({ state: "visible", timeout });
const idle = () => page.waitForFunction(() => ![...document.querySelectorAll("button")].some((b) => /signing/.test(b.textContent ?? "")), null, { timeout: 120000 }).catch(() => {});
const step = (n) => page.locator("ol li").nth(n - 1);
const stepDone = (n, timeout = 180000) => step(n).locator("span.bg-sats").first().waitFor({ timeout });

await page.goto(APP, { waitUntil: "networkidle" });
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
t0 = Date.now() / 1000;
await wait(1); mark("onboarding");
await wait(5);
mark("demo_click"); await tap("Try the demo");

// 1 · faucet
await btn(/Do it/).waitFor({ timeout: 120000 }); await wait(1.5);
mark("s1"); await tap(/Do it/); await stepDone(1); await idle(); mark("s1_done"); await wait(2);
// 2 · save 100
mark("s2"); await tap(/Do it/); await stepDone(2); await idle(); mark("s2_done"); await wait(2.5);
// best yield, picked on-chain (TUSD market: the Etherfuse adapters)
const best = btn(/Move to the best/);
if (await best.isVisible().catch(() => false)) {
  await best.scrollIntoViewIfNeeded(); await wait(1.2);
  mark("best"); await best.click(); await best.waitFor({ state: "hidden", timeout: 120000 }).catch(() => {}); await idle(); mark("best_done"); await wait(2.5);
} else { mark("best"); mark("best_done"); }
await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" })); await wait(1.2);
// 3 · schedule 3 × 40 by PIX
mark("s3"); await tap(/Do it/); await stepDone(3); await idle(); mark("plan"); await wait(4);

// While the keeper works: the BLEND market, where savings really go into Blend's pool
mark("blend"); await page.getByRole("button", { name: "BLEND", exact: true }).click(); await wait(3);
const bf = btn(/Get 50 USDC/);
if (await bf.isVisible().catch(() => false)) { await bf.scrollIntoViewIfNeeded(); await wait(0.8); await bf.click(); await bf.waitFor({ state: "hidden", timeout: 120000 }).catch(() => {}); await idle(); }
await wait(1.5); mark("blend_save");
await page.getByRole("button", { name: "Save", exact: true }).first().click(); await wait(1);
await page.getByRole("button", { name: /^Max/ }).first().click(); await wait(1);
await page.getByRole("dialog").getByRole("button", { name: /^Save/ }).click();
await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 120000 }).catch(() => {}); await idle(); await wait(2);
mark("blend_yield"); await page.getByText("Where your money earns").first().scrollIntoViewIfNeeded(); await wait(6);
mark("blend_end");

// Back to the TUSD market: the keeper has been collecting
await page.evaluate(() => window.scrollTo({ top: 0 })); await page.getByRole("button", { name: "TUSD", exact: true }).click(); await wait(2);
mark("watch");
await text(/^Partial$/, 300000); mark("partial"); await wait(5);
// 5 · top up 30 → next attempt charges only the missing 20
mark("s5"); await tap(/Do it/, 120000); await idle();
await text(/Completed/, 240000).catch(() => {}); await stepDone(5, 240000); mark("completed"); await wait(4);
// 6 · cash out the rest to PIX (Abroad flow)
mark("s6"); await tap(/Do it/); await wait(1.5);
await page.getByPlaceholder(/email, CPF/).fill("ana@exemplo.com.br"); await wait(1);
await page.getByRole("button", { name: /^Max/ }).first().click(); await wait(0.8);
mark("quote"); await tap("Get quote"); await btn("Confirm and send").waitFor({ timeout: 60000 }); await wait(3);
mark("confirm"); await btn("Confirm and send").click();
await text(/PIX sent/, 300000); mark("pix_sent"); await wait(5);
mark("end");

await cdp.send("Page.stopScreencast");
await browser.close();

// Frames → constant 30 fps video; marks relative to the first frame
const start = frames[0].ts;
const rel = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, +(v - start).toFixed(2)]));
fs.writeFileSync(OUT + "marks.json", JSON.stringify(rel, null, 2));
let list = "";
for (let i = 0; i < frames.length; i++) {
  const d = i + 1 < frames.length ? frames[i + 1].ts - frames[i].ts : 0.5;
  list += `file 'frames/${frames[i].n}.jpg'\nduration ${d.toFixed(4)}\n`;
}
list += `file 'frames/${frames.at(-1).n}.jpg'\n`;
fs.writeFileSync(OUT + "frames.txt", list);
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", OUT + "frames.txt",
  "-vf", "fps=30,scale=780:1688:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-crf", "16", "-preset", "medium", OUT + "app.mp4"]);
console.log("marks", rel);
