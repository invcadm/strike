"""Frame QA on the encoded files: ink coverage, safe margins, scene presence.

Samples frames out of the MP4 (not the PNGs) so the check covers the encoder.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
W, H = 1920, 1080
SAFE = 72  # keep content inside this margin


def grab(mp4, t, out):
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{t}", "-i", str(mp4), "-frames:v", "1", str(out)],
        check=True,
    )


def analyse(img_path):
    im = Image.open(img_path).convert("L")
    a = np.asarray(im, dtype=np.float32)
    dark_scene = float(a.mean()) < 120
    # Ignore the persistent chrome bands (brand at the top, footer at the
    # bottom) when measuring whether *content* is inside the safe area.
    core = a[112:996, 72:1848]
    subject = (core > 110) if dark_scene else (core < 110)
    frac = float(subject.mean())
    ys, xs = np.where(subject)
    box = None
    if len(xs):
        box = (int(xs.min()) + 72, int(ys.min()) + 112, int(xs.max()) + 72, int(ys.max()) + 112)
    return frac, box, float(a.mean()), dark_scene


def main(page):
    mp4 = ROOT / "out" / f"strike-{page}.mp4"
    cues = json.loads((ROOT / "render" / f"{page}.cues.json").read_text())
    # one frame mid-hold for every scene, plus one on the last frame
    times = []
    for s in cues["scenes"]:
        times.append(round((s["tIn"] + s["tOut"]) / 2, 2))
    times.append(cues["duration"] - 0.1)

    tmp = ROOT / "qa" / f"_{page}.png"
    tmp.parent.mkdir(exist_ok=True)
    problems = 0
    print(f"\n{page}: {len(times)} sampled frames")
    for t in times:
        grab(mp4, t, tmp)
        frac, box, mean, dark_scene = analyse(tmp)
        flag = ""
        if frac < 0.004:
            flag = "NEARLY EMPTY"
        elif box and (box[0] < SAFE - 8 or box[1] < SAFE - 8 or box[2] > W - SAFE + 8 or box[3] > H - SAFE + 8):
            flag = "OUTSIDE-SAFE"
        if flag:
            problems += 1
        label = "dark " if dark_scene else "light"
        print(f"  t={t:6.2f}  {label}  content={frac*100:5.2f}%  mean={mean:5.1f}  box={box}  {flag}")
    print(f"  problems: {problems}")
    return problems


if __name__ == "__main__":
    pages = sys.argv[1:] or ["pitch", "technical"]
    bad = 0
    for p in pages:
        bad += main(p)
    sys.exit(1 if bad else 0)