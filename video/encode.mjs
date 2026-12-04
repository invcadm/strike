// Encode the PNG sequence + SFX into the final MP4.
//   node encode.mjs <pitch|technical>
// Loudness is normalised to -18 LUFS (sparse SFX, no narration) with a -1.5 dBTP ceiling.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const page = process.argv[2] ?? "pitch";
const fps = 30;
const frames = path.resolve("frames", page);
const audio = path.resolve("audio", `${page}-sfx.wav`);
const outDir = path.resolve("out");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `strike-${page}.mp4`);

const count = fs.readdirSync(frames).filter((f) => f.endsWith(".png")).length;
if (!count) throw new Error(`no frames in ${frames}`);

// Sound design is sparse (thuds, ticks, one swell), so a light compressor keeps
// the transients present before loudness normalisation to -19 LUFS.
const filter = "volume=9dB,alimiter=limit=0.84:attack=5:release=120:level=false,loudnorm=I=-19:TP=-1.5:LRA=20";

const args = [
  "-y",
  "-hide_banner",
  "-loglevel", "error",
  "-framerate", String(fps),
  "-i", path.join(frames, "f_%05d.png"),
  "-i", audio,
  "-af", filter,
  "-c:v", "libx264",
  "-preset", "slow",
  "-crf", "17",
  "-pix_fmt", "yuv420p",
  "-profile:v", "high",
  "-level", "4.1",
  "-x264-params", "keyint=60:min-keyint=30:scenecut=0",
  "-c:a", "aac",
  "-b:a", "192k",
  "-ar", "48000",
  "-ac", "2",
  "-movflags", "+faststart",
  "-shortest",
  "-metadata", `title=Strike — ${page}`,
  "-metadata", "artist=Strike",
  out,
];

const t0 = Date.now();
execFileSync("ffmpeg", args, { stdio: "inherit" });
console.log(`encoded ${count} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s → ${out}`);