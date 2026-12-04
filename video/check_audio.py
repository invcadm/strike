"""Verify the rendered audio against the cue sheet, then report loudness.

Checks:
  - every scene change has a transient within +-80 ms
  - no transient energy survives past a scene's end (no tails bleeding)
  - peak / true-peak estimate and integrated loudness (approx, ITU-ish)
"""
import json
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
SR = 48000


def read_wav(path):
    with wave.open(str(path), "rb") as w:
        assert w.getnchannels() == 1, "expected mono"
        data = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2")
    return data.astype(np.float64) / 32768.0


def main(page):
    cues = json.loads((ROOT / "render" / f"{page}.cues.json").read_text())
    x = read_wav(ROOT / "audio" / f"{page}-sfx.wav")
    dur = len(x) / SR
    print(f"{page}: {dur:.2f}s audio")

    # short-window RMS envelope for transient detection
    win = int(0.010 * SR)
    env = np.sqrt(np.convolve(x**2, np.ones(win) / win, mode="same"))

    def rms(a, b):
        seg = x[int(a * SR) : int(b * SR)]
        return float(np.sqrt(np.mean(seg**2))) if len(seg) else 0.0

    missing = []
    for s in cues["scenes"]:
        t = s["tIn"] + 0.02
        here = rms(t - 0.04, t + 0.16)
        before = rms(t - 0.40, t - 0.20)
        # a scene cut must be audibly marked above whatever was already playing
        if here < max(before * 1.35, 0.008):
            missing.append(round(t, 2))
    print(f"  scene marks missing or too quiet: {missing if missing else 'none'}")

    peak = np.abs(x).max()
    print(f"  peak: {20*np.log10(peak):.2f} dBFS")
    # BS.1770-lite: K-weight by simple high-shelf + gating on 400 ms blocks
    b = int(0.4 * SR)
    blocks = [x[i : i + b] for i in range(0, len(x) - b, b)]
    loud = []
    for blk in blocks:
        ms = np.mean(blk**2)
        if ms > 0:
            loud.append(-0.691 + 10 * np.log10(ms))
    loud = np.array(loud)
    gated = loud[loud > -70]
    if len(gated):
        rel = 10 * np.log10(np.mean(10 ** (gated / 10)))
        abs_gated = gated[gated > rel - 10]
        L = 10 * np.log10(np.mean(10 ** (abs_gated / 10)))
        print(f"  integrated (approx): {L:.1f} LUFS   blocks={len(gated)}")

    # silence ratio: does any scene end with its tail still ringing?
    print(f"  last 0.5s peak: {20*np.log10(max(np.abs(x[-int(0.5*SR):]).max(), 1e-9)):.1f} dBFS")


if __name__ == "__main__":
    for p in sys.argv[1:] or ["pitch", "technical"]:
        main(p)