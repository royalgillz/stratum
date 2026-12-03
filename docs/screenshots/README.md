# Screenshots

Web-page and phone-app screenshots, dark theme, taken with Playwright (Chromium) from a local build of this repo on Wed
Dec 2 2026 by `docs/media/src/shots.mjs`. None is from a real phone. The phone app's screenshots are 412 x 915 at twice
the pixel density, under reduced motion; none shows any family's words. Where a screenshot shows a reading or a packet,
it was fed in by the script through the app's own event path, as the e2e specs do, and a caption burned in at the top
says so.

To make them again: `npm run build`, `npx vite preview --port 7901`, then
`node docs/media/src/shots.mjs http://localhost:7901` (about a minute).

| File | What it shows | Label |
| --- | --- | --- |
| `phone-red.png` | Judge mode (`/src/district/judge.html`), played as a visitor plays it (the calibration fast-forwarded), 2.6 s into RED: the control bar at STEP 3 OF 5, the drawn phone's tier card and hum gauge (199.9 mHz below normal), the grid fed in beside the phone's reading. 1280 x 800 | SIMULATED (LOOPBACK) |
| `district.png` | District 7 (`/src/district/`), 1366 x 768, seven-day week, seed 1, after **Jump to the day-4 cut**: both rules side by side at day 4, 03:36. Under the Directorate's rule level 5 is dark (3,500 people at risk); under STRATUM's every sector is trimmed to 75% (0 at risk) | SIMULATED |
| `coverage.png` | The evidence page (`/src/district/coverage.html`), top of the page, 1280 x 800: the summary strip and the start of the real-data tiles | SIMULATED summary; the tiles are LIVE and REPLAY, each labelled |
| `fairness.png` | The evidence page's Results at a glance, problems 1 to 6: the Directorate's value beside STRATUM's for each (worst-off tenth 66% against 85%). 1120 x 552 | SIMULATED |
| `phone-listen.png` | Phone app, Listen tab, at AMBER after a falling series of readings: the alert banner with Seen, Your level, the tier card with its Do now line, the needle gauge and the 5-minute strip. Caption: "Readings fed in by a test script, labelled SIMULATED; not a device reading." | SIMULATED (test readings) |
| `phone-report.png` | Phone app, Report tab: I am OK across the top, level and sector chosen, then the Needs card | No number shown |
| `family-board.png` | Phone app, Family tab, after Create a family and Hide the words (no words on screen): "Authenticated to the family", then two board rows, one heard 2 min ago and one stale after 45 min, each with sent and arrived times and the Heard you and On my way buttons. Caption: "Test packets fed in by a test script in Chromium; not a device reading." | The page shows LIVE, as it labels any heard packet; the packets are test input, so the caption says so |
| `phone-odds.png` | Phone app, Odds tab, at AMBER: the AMBER and RED choice and six level rows, each "no data yet" (no reports heard). Same caption as `phone-listen.png` | SIMULATED (test readings) |
| `phone-care.png` | Phone app, Care tab, after **Try Ana's count (fictional)**: the scripted count's AMBER card, its rate and the disclaimer | SIMULATED |

The device photos in `docs/device/` are from the Galaxy Z Fold 7 runs of Nov 19 and 20 (`docs/device-results.md`). In
`device-phone-family-board.png` the family words are blurred: they were the test family's words.
