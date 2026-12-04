// Build a cue sheet from the scene markup, so audio and picture cannot drift.
//   node video/cues.mjs pitch
import fs from "node:fs";
import path from "node:path";

const page = process.argv[2] ?? "pitch";
const html = fs.readFileSync(path.resolve("render", `${page}.html`), "utf8");

const scenes = [...html.matchAll(/<section class="scene([^"]*)" data-in="([\d.]+)" data-out="([\d.]+)">([\s\S]*?)<\/section>/g)].map(
  ([, cls, tin, tout, body]) => {
    const dark = /dark/.test(cls);
    const title = (body.match(/class="h1"[^>]*>([\s\S]*?)<\/h1>/) || body.match(/class="h2"[^>]*>([\s\S]*?)<\/h2>/) || [, ""])[1]
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 46);
    // element entrances inside this scene
    const ins = [...body.matchAll(/data-in="([\d.]+)"/g)].map((m) => +m[1]);
    const cells = [...body.matchAll(/data-cell="([\d.]+)"/g)].map((m) => +m[1]);
    const counts = [...body.matchAll(/data-count-to="([\d.]+)"[^>]*data-in="([\d.]+)"/g)].map((m) => +m[2]);
    return { tIn: +tin, tOut: +tout, dark, title, ins, cells, counts };
  },
);

const beats = {
  page,
  duration: Math.max(...scenes.map((s) => s.tOut)),
  scenes,
};

const out = path.resolve("render", `${page}.cues.json`);
fs.writeFileSync(out, JSON.stringify(beats, null, 2));
console.log(`${page}: ${beats.duration}s, ${scenes.length} scenes → ${path.relative(process.cwd(), out)}`);
for (const s of scenes) {
  console.log(`  ${String(s.tIn).padStart(6)}–${String(s.tOut).padStart(5)}  ${s.dark ? "dark " : "light"}  ${s.title}`);
}