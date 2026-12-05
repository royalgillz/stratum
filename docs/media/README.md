# README media

Pictures for the project README. Every number in them keeps its label and matches `docs/coverage.md` and `public/evidence/`.

| File | What it shows | Label |
| --- | --- | --- |
| `hero.gif` | Judge mode's 90-second story as a visitor plays it (Play fast-forwards the calibration), cut to a 10 s loop that opens on GREEN: the control bar, the drawn phone going GREEN, AMBER and RED, then NO HUM, and the family OK arriving in its inbox (encoded and decoded by the codec; no sound is played for it). 800 x 644, dark theme, Chromium on a local build, Dec 2 2026 | SIMULATED grid through LOOPBACK (the tracker and the codec are the shipped code); the phone's ENF-WHU line is REPLAY |
| `hero.png` | The same story at 78 s: the control bar at STEP 3 OF 5, the drawn phone at RED, 199.9 mHz below normal, the grid fed in beside the phone's reading. 1640 x 1096 | As above |
| `iso.gif` | District 7's 3D view (the Map and 3D switch at 3D) in the seven-day week's hum sag, paused with the grid at AMBER so the tier pulses: both rules side by side, turned a full circle through the four fixed views by the E key (Turn right), 1.8 s on each. 800 x 438, 8 frames a second, 7.2 s loop, dark theme, Chromium on a local build, Dec 5 2026 | SIMULATED, District 7, seed 1 |
| `iso.png` | The same moment, still, at view 1 of 4, with the control bar, both rules' people at risk and the turn buttons. 1280 x 701 | As above |
| `compare-light.svg`, `compare-dark.svg` | Worst-off tenth: need met (Directorate 66%, STRATUM 85%); power cuts warned 10 min ahead (0%, 40%); in the stress week the warning gain is gone (0% vs 0%) | SIMULATED, District 7, 7-day week, 20 seeds |
| `icons/` | listen, mesh, care, ledger, district: 24 px grid, 2 px strokes in `currentColor`, which is set to blue `#4493f8` on each icon so it reads on light and dark pages when shown as an image; the cards draw them in their own accent | |
| `cards/` | Five 1600 x 900 cards, one idea each (hear, pass on, care, prove, share fairly), with one figure and its source | Printed on each card |

To make them again (sources in `src/`):

```
node docs/media/src/compare.mjs    # the two SVGs, from public/evidence/seven-day.json and stress-week.json
node docs/media/src/cards.mjs      # the five cards, from src/*.html
node docs/media/src/mark.mjs       # the mark as public/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png and og.png
npm run build
npx vite preview --port 7901
FFMPEG=<path to ffmpeg> node docs/media/src/hero.mjs http://localhost:7901    # hero.gif and hero.png, about 2 minutes
FFMPEG=<path to ffmpeg> node docs/media/src/iso-gif.mjs http://localhost:7901 # iso.gif and iso.png, about 40 s
node docs/media/src/shots.mjs http://localhost:7901                         # the web-page and phone-app screenshots in docs/screenshots/, about a minute
```

The hero recording zooms the page to 2x and hides the "Try it on a real phone" section below the story; its browser skips the page's Content-Security-Policy so that framing style can be added. Nothing else on the page is changed. The ffmpeg must have the GIF encoder and the `xfade` and `palettegen` filters, which Playwright's own ffmpeg lacks. `iso-gif.mjs` changes nothing on the page; it keeps the GIF under 3 MB with 96 colours. Under heavy load either script can fail to align its clock to the video ("cannot align to the video"): run it again.
