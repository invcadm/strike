"""Procedural sound design for the Strike videos.

Local synthesis only: no model, no downloads, no API key. Everything is a
deterministic function of the cue sheet, so audio and picture cannot drift.

Design intent (finance / technical => restrained):
  - one soft low thud on each scene change, never a hit
  - dry ticks on grouped element entrances (not one per element)
  - a single swelling texture for the bucket fills, not 15 clicks
  - no music, no risers, no whooshes
"""
import json
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48000
ROOT = Path(__file__).resolve().parent
RNG = np.random.default_rng(20261204)


def env(n, attack, decay, curve=2.0):
    a = max(1, int(attack * SR))
    d = max(1, n - a)
    up = np.linspace(0, 1, a) ** 0.6
    down = np.exp(-np.linspace(0, curve * 6, d))
    return np.concatenate([up, down])[:n]


def bandpass(x, lo, hi):
    """Cheap FFT band-pass. Deterministic and good enough for short transients."""
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    mask = np.ones_like(freqs)
    mask[freqs < lo] = 0
    mask[freqs > hi] = 0
    # soft shoulders
    edge = (freqs >= lo) & (freqs < lo * 1.6)
    mask[edge] = np.linspace(0, 1, edge.sum())
    edge2 = (freqs <= hi) & (freqs > hi / 1.6)
    mask[edge2] = np.linspace(1, 0, edge2.sum())
    return np.fft.irfft(spec * mask, n=len(x))


def tick(dur=0.035, lo=1800, hi=5200, gain=0.20):
    n = int(dur * SR)
    noise = RNG.standard_normal(n)
    body = bandpass(noise, lo, hi) * env(n, 0.0008, 0.04, 3.0)
    click = np.sin(2 * np.pi * 2400 * np.arange(n) / SR) * env(n, 0.0004, 0.012, 6.0) * 0.35
    return (body + click) * gain


def thud(dur=0.42, f0=96, f1=44, gain=0.21):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t * 11)
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, 0.09, 2.2)
    sub = np.sin(2 * np.pi * 41 * t) * env(n, 0.004, 0.14, 1.8) * 0.5
    air = bandpass(RNG.standard_normal(n), 180, 900) * env(n, 0.001, 0.05, 3.0) * 0.25
    return (tone + sub + air) * gain


def swell(dur=1.05, lo=420, hi=2100, gain=0.13):
    """One rise-and-settle texture used for grouped fills."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = bandpass(RNG.standard_normal(n), lo, hi)
    shape = np.exp(-((t - dur * 0.62) ** 2) / (2 * (dur * 0.20) ** 2))
    tone = np.sin(2 * np.pi * (lo * 1.5) * t) * shape * 0.18
    return (noise * shape * 0.7 + tone) * gain


# A minor 9th, voiced low. Original synthesis: no sample, no licence.
CHORDS = {
    "open": [110.00, 164.81, 220.00, 329.63],   # A2 E3 A3 E4
    "still": [98.00, 146.83, 196.00, 293.66],   # G2 D3 G3 D4
    "close": [87.31, 130.81, 174.61, 261.63],   # F2 C3 F3 C4
}


def pad(dur, freqs, gain=0.145):
    """Slow-breathing drone. Two detuned partials per voice for width, plus a
    filtered noise floor so it reads as texture rather than a held note."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for i, f in enumerate(freqs):
        for det, w in ((0.0, 1.0), (0.6, 0.5), (-0.45, 0.45)):
            out += np.sin(2 * np.pi * (f + det) * t + i * 0.7) * w
        out += np.sin(2 * np.pi * f * 2 * t) * 0.12          # octave shimmer
    out /= len(freqs) * 2.0

    # slow amplitude breathing, one cycle per ~7s, offset per voice section
    breath = 0.82 + 0.18 * np.sin(2 * np.pi * t / 7.3)
    # opening and closing fade
    fade = np.minimum(1, t / 0.9) * np.minimum(1, (dur - t) / 0.9)
    fade = np.clip(fade, 0, 1) ** 1.2
    bed = bandpass(RNG.standard_normal(n), 90, 700) * 0.05
    return (out * breath + bed) * fade * gain


def place_pad(buf, sig, at):
    i = int(at * SR)
    end = min(len(buf), i + len(sig))
    if end > i:
        buf[i:end] += sig[: end - i]


def place(buf, sig, at):
    i = int(at * SR)
    if i < 0:
        sig = sig[-i:]
        i = 0
    end = min(len(buf), i + len(sig))
    if end > i:
        buf[i:end] += sig[: end - i]


def build(page):
    cues = json.loads((ROOT / "render" / f"{page}.cues.json").read_text())
    total = cues["duration"] + 1.0
    buf = np.zeros(int(total * SR))
    events = []

    # Music bed: chords change with the argument, not with every cut.
    # Sections are keyed off the scene index so a re-timed edit stays in sync.
    keys = ["open", "still", "open", "open", "still", "open", "still", "close"]
    for i, s in enumerate(cues["scenes"]):
        dur = s["tOut"] - s["tIn"] + 0.6
        place_pad(buf, pad(dur, CHORDS[keys[i % len(keys)]]), s["tIn"])

    for s in cues["scenes"]:
        t_in, t_out = s["tIn"], s["tOut"]
        # scene change: one soft thud, on the cut, never louder than a page turn
        place(buf, thud(), t_in + 0.02)
        events.append((round(t_in + 0.02, 2), "thud"))

        # grouped element entrances: first three distinct insides after the cut,
        # spaced so they read as texture rather than a machine gun
        ins = sorted({round(v, 2) for v in s["ins"] if v > t_in + 0.1})
        picked = []
        for v in ins:
            if all(abs(v - p) > 0.22 for p in picked):
                picked.append(v)
        for v in picked[:3]:
            place(buf, tick(gain=0.13 if s["dark"] else 0.105), v)
            events.append((v, "tick"))

        # bucket fills: one swell for the group, not one click per cell
        if s["cells"]:
            first = min(s["cells"])
            place(buf, swell(), first - 0.06)
            events.append((round(first - 0.06, 2), "swell"))

        # counter roll: a tick on land only
        for c in s["counts"]:
            place(buf, tick(lo=2600, hi=6200, gain=0.085), c + 1.05)
            events.append((round(c + 1.05, 2), "tick-land"))

    peaks = np.abs(buf).max()
    if peaks > 0.92:
        buf = buf / peaks * 0.92
    # gentle 30 ms fade at the very end
    tail = int(0.3 * SR)
    buf[-tail:] *= np.linspace(1, 0, tail) ** 1.6
    return buf, events


def write_wav(path, buf):
    data = (np.clip(buf, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


if __name__ == "__main__":
    pages = sys.argv[1:] or ["pitch", "technical"]
    for page in pages:
        buf, events = build(page)
        out = ROOT / "audio" / f"{page}-sfx.wav"
        out.parent.mkdir(parents=True, exist_ok=True)
        write_wav(out, buf)
        kinds = {}
        for _, k in events:
            kinds[k] = kinds.get(k, 0) + 1
        print(f"{page}: {len(buf)/SR:.1f}s  {len(events)} cues  {kinds}  -> {out.relative_to(ROOT)}")