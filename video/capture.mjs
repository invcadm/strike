// Deterministic frame capture: renderAt(t) -> PNG sequence.
//   node capture.mjs <pitch|technical> [fps]
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const page = process.argv[2] ?? "pitch";
const fps = Number(process.argv[3] ?? 30);
const base = process.env.RENDER_URL ?? "http://127.0.0.1:4173";
const outDir = path.resolve("frames", page);

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ["--force-color-profile=srgb", "--font-render-hinting=none"] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
p.on("console", (m) => {
  if (m.type() === "error") console.error("page error:", m.text());
});

await p.goto(`${base}/${page}.html`, { waitUntil: "load" });
await p.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
const duration = await p.evaluate(() => window.__duration);
const frames = Math.ceil(duration * fps);
console.log(`${page}: ${duration.toFixed(2)}s → ${frames} frames at ${fps}fps`);

const started = Date.now();
for (let i = 0; i < frames; i++) {
  const t = i / fps;
  await p.evaluate((time) => window.renderAt(time), t);
  await p.screenshot({
    path: path.join(outDir, `f_${String(i).padStart(5, "0")}.png`),
    animations: "disabled",
    caret: "hide",
  });
  if (i % 150 === 0) {
    const pct = ((i / frames) * 100).toFixed(0);
    console.log(`  ${pct}%  frame ${i}/${frames}  ${((Date.now() - started) / 1000).toFixed(0)}s`);
  }
}

await browser.close();
console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s → ${outDir}`);
