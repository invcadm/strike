// Determinism proof: render the same timestamps twice in separate browser
// contexts and require byte-identical PNGs.
import { chromium } from "playwright";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const base = process.env.RENDER_URL ?? "http://127.0.0.1:4173";
const times = [0.5, 12.9, 26.4, 36.5, 45.3, 59.1, 96.9];
const browser = await chromium.launch();
const out = path.resolve("qa", "det");
fs.mkdirSync(out, { recursive: true });

const hashes = [];
for (const pass of [1, 2]) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(`${base}/pitch.html`, { waitUntil: "load" });
  await p.waitForFunction(() => window.__ready === true);
  for (const t of times) {
    await p.evaluate((x) => window.renderAt(x), t);
    const buf = await p.screenshot({ animations: "disabled" });
    const h = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
    hashes.push({ pass, t, h });
    if (pass === 2) fs.writeFileSync(path.join(out, `det_${t}.png`), buf);
  }
  await ctx.close();
}
await browser.close();

let bad = 0;
for (const t of times) {
  const a = hashes.find((h) => h.pass === 1 && h.t === t).h;
  const b = hashes.find((h) => h.pass === 2 && h.t === t).h;
  const ok = a === b;
  if (!ok) bad++;
  console.log(`  t=${String(t).padStart(6)}  ${a}  ${b}  ${ok ? "identical" : "DIFFERS"}`);
}
console.log(bad ? `${bad} non-deterministic frames` : "all sampled frames deterministic");
process.exit(bad ? 1 : 0);