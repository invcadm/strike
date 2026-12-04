// Render the two YouTube thumbnails at 1280x720.
import { chromium } from "playwright";
import path from "node:path";

const base = process.env.RENDER_URL ?? "http://127.0.0.1:4173";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
for (const name of ["pitch", "technical"]) {
  const p = await ctx.newPage();
  await p.goto(`${base}/thumb-${name}.html`, { waitUntil: "load" });
  await p.waitForFunction(() => window.__ready === true);
  await p.evaluate(() => window.renderAt(2));
  await p.screenshot({ path: path.resolve("out", `thumb-${name}.png`), animations: "disabled" });
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > 1280 || document.documentElement.scrollHeight > 720);
  console.log(`thumb-${name}.png  1280x720  overflow=${overflow}`);
  await p.close();
}
await browser.close();