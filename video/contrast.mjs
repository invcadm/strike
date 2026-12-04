// Contrast audit: every visible text node, against its effective background.
import { chromium } from "playwright";

const base = process.env.RENDER_URL ?? "http://127.0.0.1:4173";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });

const lum = (rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

let worst = { ratio: 99 };
for (const page of ["pitch", "technical"]) {
  const p = await ctx.newPage();
  await p.goto(`${base}/${page}.html`, { waitUntil: "load" });
  await p.waitForFunction(() => window.__ready === true);
  for (let t = 1; t < (await p.evaluate(() => window.__duration)); t += 2.5) {
    await p.evaluate((x) => window.renderAt(x), t);
    const samples = await p.evaluate(() => {
      const parse = (s) => (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
      const out = [];
      document.querySelectorAll(".scene [data-in]").forEach((el) => {
        const scene = el.closest(".scene");
        const so = parseFloat(scene?.style.opacity ?? "1");
        const eo = parseFloat(el.style.opacity || "0");
        if (so * eo < 0.8) return;
        if (!el.textContent || !el.textContent.trim()) return;
        const cs = getComputedStyle(el);
        const bg = scene.classList.contains("dark") ? [11, 11, 12] : [255, 255, 255];
        out.push({
          text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 26),
          fg: parse(cs.color),
          size: parseFloat(cs.fontSize),
          bg,
        });
      });
      return out;
    });
    for (const s of samples) {
      if (s.fg.length < 3) continue;
      const L1 = Math.max(lum(s.fg), lum(s.bg));
      const L2 = Math.min(lum(s.fg), lum(s.bg));
      const ratio = (L1 + 0.05) / (L2 + 0.05);
      const need = s.size >= 24 ? 3 : 4.5;
      if (ratio < worst.ratio) worst = { ratio, text: s.text, size: s.size, page, t };
      if (ratio < need) {
        console.log(`  LOW ${ratio.toFixed(2)} (need ${need}) ${page} t=${t} "${s.text}" ${s.size}px`);
      }
    }
  }
  await p.close();
}
await browser.close();
console.log(`\nworst ratio ${worst.ratio.toFixed(2)}:1 — "${worst.text}" (${worst.size}px, ${worst.page} t=${worst.t})`);