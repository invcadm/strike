// Overlap audit: within each scene, do any two visible text blocks intersect?
import { chromium } from "playwright";

const base = process.env.RENDER_URL ?? "http://127.0.0.1:4173";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
let total = 0;

for (const page of ["pitch", "technical"]) {
  const p = await ctx.newPage();
  await p.goto(`${base}/${page}.html`, { waitUntil: "load" });
  await p.waitForFunction(() => window.__ready === true);
  const duration = await p.evaluate(() => window.__duration);

  console.log(`\n${page}`);
  for (let t = 1; t < duration; t += 1.5) {
    await p.evaluate((x) => window.renderAt(x), t);
    const hits = await p.evaluate(() => {
      const sceneOf = (el) => el.closest(".scene");
      const els = [...document.querySelectorAll(".scene [data-in]")].filter((el) => {
        const scene = sceneOf(el);
        const so = parseFloat(scene?.style.opacity ?? "1");
        const eo = parseFloat(el.style.opacity || "0");
        return so * eo > 0.55 && el.getBoundingClientRect().width > 0;
      });
      const boxes = els.map((el) => ({
        text: (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 22),
        r: el.getBoundingClientRect(),
      }));
      const out = [];
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i].r;
          const b = boxes[j].r;
          const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          // nesting is fine (parent wrappers); only flag real intersections
          const nested =
            (a.left <= b.left && a.right >= b.right && a.top <= b.top && a.bottom >= b.bottom) ||
            (b.left <= a.left && b.right >= a.right && b.top <= a.top && b.bottom >= a.bottom);
          if (ox > 6 && oy > 6 && !nested) {
            out.push([boxes[i].text, boxes[j].text, Math.round(ox), Math.round(oy)]);
          }
        }
      }
      return out;
    });
    if (hits.length) {
      total += hits.length;
      console.log(`  t=${t.toFixed(1)} overlaps: ${JSON.stringify(hits.slice(0, 3))}`);
    }
  }
  await p.close();
}
await browser.close();
console.log(total ? `\n${total} overlaps` : "\nno text overlaps");