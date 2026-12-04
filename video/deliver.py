"""Check the finished films against the delivery contract, then summarise.

Read-only: it reports, it does not re-encode. Run after encode.mjs.
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"

TARGET_I = -19.0
TOL = 1.5
MIN_SECONDS = 45


def probe(path):
    res = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration,size",
            "-show_entries", "stream=codec_name,width,height,r_frame_rate,pix_fmt,channels,sample_rate",
            "-of", "json", str(path),
        ],
        capture_output=True, text=True, check=True,
    )
    return json.loads(res.stdout)


def loudness(path):
    res = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af",
         f"loudnorm=I={TARGET_I}:TP=-1.5:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    blob = res.stderr[res.stderr.rfind("{") :]
    blob = blob[: blob.find("}") + 1]
    data = json.loads(blob)
    return float(data["input_i"]), float(data["input_tp"])


def main():
    rows = []
    fails = 0
    for name in ("strike-pitch", "strike-technical"):
        path = OUT / f"{name}.mp4"
        if not path.exists():
            print(f"MISSING {path}")
            fails += 1
            continue
        meta = probe(path)
        fmt = meta["format"]
        v = next(s for s in meta["streams"] if s["codec_name"] == "h264")
        a = next(s for s in meta["streams"] if s["codec_name"] == "aac")
        dur = float(fmt["duration"])
        i, tp = loudness(path)

        checks = [
            ("1080p", v["width"] == 1920 and v["height"] == 1080),
            ("30 fps", v["r_frame_rate"] == "30/1"),
            ("yuv420p", v["pix_fmt"] == "yuv420p"),
            ("stereo 48k", a["channels"] == 2 and a["sample_rate"] == "48000"),
            ("length", dur >= MIN_SECONDS),
            ("loudness", abs(i - TARGET_I) <= TOL),
            ("true peak", tp <= -1.0),
        ]
        bad = [n for n, ok in checks if not ok]
        fails += len(bad)
        rows.append(
            {
                "file": path.name,
                "duration": round(dur, 2),
                "mb": round(int(fmt["size"]) / 1e6, 2),
                "lufs": round(i, 1),
                "dbtp": round(tp, 2),
                "bad": bad,
            }
        )

    print(f"{'file':24} {'dur':>7} {'size':>7} {'LUFS':>7} {'dBTP':>6}  status")
    for r in rows:
        status = "ok" if not r["bad"] else "FAIL " + ",".join(r["bad"])
        print(f"{r['file']:24} {r['duration']:>7.2f} {r['mb']:>6.2f}M {r['lufs']:>7.1f} {r['dbtp']:>6.2f}  {status}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())