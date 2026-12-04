import { chromium } from "playwright";

const base = process.env.RENDER_URL ?? "http://127.0.0.1:4173";
const jobs = [
  { page: "pitch", t: 26, sel: [".grid-4", ".buckets", ".spread"] },
  { page: "pitch", t: 36, sel: ["table.t", ".big-num", ".body"] },
  { page: "pitch", t: 45, sel: [".grid-3", ".mono.muted"] },
  { page: "pitch", t: 59, sel: [".h2", ".rule", ".mono"] },
  { page: "technical", t: 25, sel: [".code-box", ".grid-3"] },
  { page: "technical", t: 44, sel: [".buckets", ".grid-2"] },
  { page: "technical", t: 60, sel: [".code-box", ".grid-3"] },
  { page: "technical", t: 87, sel: ["table.t"] },
];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
for (const job of jobs) {
  const p = await ctx.newPage();
  await p.goto(`${base}/${job.page}.html`, { waitUntil: "load" });
  await p.waitForFunction(() => window.__ready === true);
  await p.evaluate((t) => window.renderAt(t), job.t);
  const boxes = await p.evaluate((sels) => {
    const out = [];
    for (const s of sels) {
      document.querySelectorAll(s).forEach((el, i) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0) return;
        out.push({ s: `${s}[${i}]`, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) });
      });
    }
    return out;
  }, job.sel);
  console.log(`\n${job.page} @ ${job.t}s`);
  for (const b of boxes) console.log(`  ${b.s.padEnd(18)} top=${String(b.top).padStart(4)} bottom=${String(b.bottom).padStart(4)} left=${String(b.left).padStart(4)} right=${String(b.right).padStart(4)}`);
  await p.close();
}
await browser.close();
