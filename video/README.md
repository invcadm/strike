# Strike — video production notes

Two videos, rendered deterministically from HTML.

| Output | Duration | What it is |
|---|---|---|
| `out/strike-pitch.mp4` | 1:02 | The story: problem → fix → rule → proof → product → limits |
| `out/strike-technical.mp4` | 1:37 | The engineering: architecture → create → observe → settle → verify → tests |
| `out/thumb-*.png` | 1280×720 | Thumbnails |
| `youtube.md` | — | Titles, descriptions, chapters, tags, visibility |

## Pipeline

```
render/*.html  ── capture.mjs ──> frames/<page>/f_00000.png
     │                                  │
     ├── cues.mjs ──> render/*.cues.json ── sound.py ──> audio/<page>-sfx.wav
     │                                  │
     └── engine.js: renderAt(t)          └── encode.mjs ──> out/strike-<page>.mp4
```

Determinism: every frame is `renderAt(t)` — a pure function of time. No wall clock, no
`requestAnimationFrame`, no physics, no random. `determinism.mjs` renders the same
timestamps in two separate browser contexts and requires byte-identical PNGs.

Audio is derived from the same cue sheet (`render/*.cues.json`), so a re-timed edit moves the
sound with the picture.

## Commands

```bash
python -m http.server 4173 --directory render     # serve the scenes
node cues.mjs pitch && node cues.mjs technical     # rebuild the cue sheet
python sound.py                                     # synthesise the audio
node capture.mjs pitch 30                           # PNG sequence
node encode.mjs pitch                               # MP4
node thumbs.mjs                                     # 1280x720 thumbnails
```

## Checks (all must pass before delivery)

| Script | What it proves |
|---|---|
| `determinism.mjs` | Same timestamp → byte-identical frame, across contexts |
| `qa.mjs` | Nothing overflows the 1920×1080 stage at sampled beats; fonts loaded |
| `overlap.mjs` | No two visible text blocks intersect on any sampled second |
| `contrast.mjs` | Every visible text node ≥ 4.5:1 (≥3:1 for large type); worst measured 6.52:1 |
| `check_frames.py` | Sampled frames from the *encoded* MP4: no empty beats, content inside the safe area |
| `check_audio.py` | Every scene cut is audibly marked; peak and approximate integrated loudness |

## Sound design

Restrained by intent (finance / technical = low decorative intensity):

- a quiet A-minor pad that changes chord per argument section, not per cut
- one soft low thud on each scene change, never a hit
- dry ticks on grouped element entrances, max three per scene, spaced ≥ 220 ms
- one swelling texture for the bucket fills, not fifteen clicks
- no music library, no samples, no AI model, no API key: everything is synthesised in `sound.py`

Delivery: −19 LUFS integrated, −1.5 dBTP ceiling, AAC 192 kbps 48 kHz stereo.

## Style

Paper and ink, one hairline, one accent (ink itself). Type is the app's own: Space Grotesk
display, Inter body, IBM Plex Mono numerics, Instrument Serif italic for emphasis. Depth comes
from rules and whitespace, never glow, never cards-inside-cards. Devnet / test-money claims are
on screen in the first three seconds and again in the closing scene.