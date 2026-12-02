# README media

Pictures for the project README. Every number in them keeps its label and matches `docs/coverage.md` and `public/evidence/`.

| File | What it shows | Label |
| --- | --- | --- |
| `hero.gif` | Judge mode's 90-second story, cut to a 10 s loop that opens on GREEN: the drawn phone goes GREEN, AMBER and RED, then NO HUM, and the family OK arrives in its inbox (encoded and decoded by the codec; no sound is played for it). 960 x 679, dark theme, Chromium on a local build | SIMULATED grid through LOOPBACK (the tracker and the codec are the shipped code); the phone's ENF-WHU line is REPLAY |
| `hero.png` | The same story at 78 s: the drawn phone at RED, 199.9 mHz below normal. 1640 x 912 | As above |
| `compare-light.svg`, `compare-dark.svg` | Worst-off tenth: need met (Directorate 66%, STRATUM 85%); power cuts warned 10 min ahead (0%, 40%); in the stress week the warning gain is gone (0% vs 0%) | SIMULATED, District 7, 7-day week, 20 seeds |
| `icons/` | listen, mesh, care, ledger, district: 24 px grid, 2 px strokes in `currentColor`, which is set to blue `#4493f8` on each icon so it reads on light and dark pages when shown as an image; the cards draw them in their own accent | |
| `cards/` | Five 1600 x 900 cards, one idea each (hear, pass on, care, prove, share fairly), with one figure and its source | Printed on each card |

To make them again (sources in `src/`):

```
node docs/media/src/compare.mjs    # the two SVGs, from public/evidence/seven-day.json and stress-week.json
node docs/media/src/cards.mjs      # the five cards, from src/*.html
npm run build
npx vite preview --port 7901
FFMPEG=<path to ffmpeg> node docs/media/src/hero.mjs http://localhost:7901    # hero.gif and hero.png, about 2 minutes
```

The hero recording zooms the page to 2x and hides the "Try it on a real phone" section below the story. Nothing else on the page is changed.
