// Layout QA: for key beats, check that visible elements sit inside the frame
// and that text is not clipped. Writes stills for eyeballing.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const base = process.env.RENDER_URL ?? "http://127.0.0.1:4173";
const jobs = {
  pitch: [1.5, 8.0, 15.0, 26.0, 36.0, 45.0, 52.0, 59.0],
  technical: [2.0, 10.0, 25.0, 44.0, 60.0, 76.0, 87.0, 94.0],
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const out = path.resolve("qa");
fs.mkdirSync(out, { recursive: true });

for (const [page, times] of Object.entries(jobs)) {
  const p = await ctx.newPage();
  await p.goto(`${base}/${page}.html`, { waitUntil: "load" });
  await p.waitForFunction(() => window.__ready === true);
  const fonts = await p.evaluate(() => document.fonts.check("500 100px SG") && document.fonts.check("italic 40px Serif"));

  for (const t of times) {
    await p.evaluate((x) => window.renderAt(x), t);
    const report = await p.evaluate(() => {
      const bad = [];
      let visible = 0;
      document.querySelectorAll("[data-in]").forEach((el) => {
        const o = parseFloat(el.style.opacity || "0");
        if (o < 0.05) return;
        visible++;
        const r = el.getBoundingClientRect();
        if (r.right > 1921 || r.bottom > 1081 || r.left < -1 || r.top < -1) {
          bad.push({
            tag: el.tagName.toLowerCase(),
            text: (el.textContent || "").trim().slice(0, 28),
            box: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)],
          });
        }
      });
      const scenes = [...document.querySelectorAll(".scene")]
        .filter((s) => parseFloat(s.style.opacity || "0") > 0.05)
        .map((s) => s.querySelector(".h1,.h2")?.textContent?.trim().slice(0, 30) || "(no title)");
      return { visible, bad, scenes };
    });
    await p.screenshot({ path: path.join(out, `${page}_${t.toFixed(1)}.png`) });
    const flag = report.bad.length ? "OVERFLOW" : "ok";
    console.log(`${page} t=${t} fonts=${fonts} ${flag} scenes=${JSON.stringify(report.scenes)}`);
    for (const b of report.bad) console.log(`   ! ${b.tag} "${b.text}" ${JSON.stringify(b.box)}`);
  }
  await p.close();
}
await browser.close();
