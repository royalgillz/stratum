# Screenshots

Web-page screenshots, dark theme, taken with Playwright (Chromium) from a local build of this repo on Wed Dec 2 2026 by
`docs/media/src/shots.mjs`. None is from a real phone. `family-board.png` is older (light theme, Thu Nov 19 2026): the
phone app's screenshots are retaken once its tabs are redrawn.

To make them again: `npm run build`, `npx vite preview --port 7901`, then
`node docs/media/src/shots.mjs http://localhost:7901` (about a minute).

| File | What it shows | Label |
| --- | --- | --- |
| `phone-red.png` | Judge mode (`/src/district/judge.html`), played as a visitor plays it (the calibration fast-forwarded), 2.6 s into RED: the control bar at STEP 3 OF 5, the drawn phone's tier card and hum gauge (199.9 mHz below normal), the grid fed in beside the phone's reading. 1280 x 800 | SIMULATED (LOOPBACK) |
| `district.png` | District 7 (`/src/district/`), 1366 x 768, seven-day week, seed 1, after **Jump to the day-4 cut**: both rules side by side at day 4, 03:36. Under the Directorate's rule level 5 is dark (3,500 people at risk); under STRATUM's every sector is trimmed to 75% (0 at risk) | SIMULATED |
| `coverage.png` | The evidence page (`/src/district/coverage.html`), top of the page, 1280 x 800: the summary strip and the start of the real-data tiles | SIMULATED summary; the tiles are LIVE and REPLAY, each labelled |
| `fairness.png` | The evidence page's Results at a glance, problems 1 to 6: the Directorate's value beside STRATUM's for each (worst-off tenth 66% against 85%). 1120 x 552 | SIMULATED |
| `family-board.png` | Phone page, Family tab, 412 x 915, light theme, Nov 19 2026, with a caption burned in at the top: "Test packets injected in Chromium; not a device reading." Below it, a created family and two board rows (one heard 2 min ago, one stale after 45 min). The two packets were injected through the app's packet event, as `e2e/family-board.spec.ts` does, not heard by a microphone | The page shows LIVE, as it labels any heard packet; the packets are test input, so the caption says so |
