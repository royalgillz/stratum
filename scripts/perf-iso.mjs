#!/usr/bin/env node
// Frame rate of District 7's 3D view (src/district/iso.ts) in headless Chromium, against a built page being served:
//   npm run build && npx vite preview --port 4173 --strictPort      (in one terminal)
//   node scripts/perf-iso.mjs [http://localhost:4173]              (in another)
// It opens the page in 3D, plays the seven-day week's hum sag (a REAL TIME act from hour 60) until the grid's tier leaves
// GREEN, pauses there so the tier pulses every frame, and counts the frames the view paints in 5 s:
//   calm     the view held still, only the pulse moving       budget: 60 fps on a desktop, 30 fps on a 4x-slowed phone
//   turning  a quarter turn every 250 ms (a key press)        reported, no budget
// Desktop: 1366 x 768 at 1x. Phone: 390 x 844 at 3x with the CPU slowed 4 times (Chrome DevTools Protocol). It also
// checks that a turn redraws each canvas's static layer once and a calm frame none.
// Prints one JSON line per run and PASS or FAIL per budget; exits 1 on a FAIL. A fixed 60 Hz display is assumed:
// headless Chromium paints at most 60 frames a second.
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:4173';
const SECONDS = 5, TURN_MS = 250;
const RUNS = [
  { name: 'desktop', context: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 }, slow: 1, budget: 57 },
  { name: 'phone 4x', context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, slow: 4, budget: 30 },
];
// 60 fps with a 5% allowance for a busy machine; 30 is the floor for the slowed phone.

const seam = (page) => page.evaluate(() => { const i = window.districtTest.iso; return { frames: i.frames, builds: i.builds, view: i.view }; });

async function measure(page, turning) {
  const a = await seam(page), t0 = Date.now();
  let turns = 0;
  if (turning) {
    await page.focus('#turn-right');
    while (Date.now() - t0 < SECONDS * 1000) { await page.keyboard.press('e'); turns++; await page.waitForTimeout(TURN_MS); }
  } else await page.waitForTimeout(SECONDS * 1000);
  const b = await seam(page), s = (Date.now() - t0) / 1000;
  return { fps: Math.round(((b.frames - a.frames) / s) * 10) / 10, turns, builds: b.builds - a.builds };
}

const browser = await chromium.launch();
let failed = false;
try {
  for (const run of RUNS) {
    const context = await browser.newContext(run.context), page = await context.newPage();
    await page.goto(`${BASE}/src/district/?test`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => 'districtTest' in window && document.querySelectorAll('#map-stratum g.cell').length === 24, null, { timeout: 30_000 });
    if (run.context.viewport.width < 700) await page.click('#more');
    await page.click('#view-3d');
    await page.locator('#scrub').fill('60');
    await page.waitForFunction(() => document.getElementById('act').textContent.includes('The hum sags'), null, { timeout: 60_000 });
    await page.click('#play');
    await page.waitForFunction(() => /AMBER|RED/.test(document.getElementById('kpi-grid').textContent), null, { timeout: 60_000 });
    await page.click('#play'); // pause: the tier holds and pulses
    await page.waitForTimeout(1000);
    if (run.slow > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: run.slow });
    const calm = await measure(page, false), turning = await measure(page, true);
    const pass = calm.fps >= run.budget, cache = calm.builds === 0 && turning.builds === turning.turns * 2;
    failed ||= !pass || !cache;
    console.log(JSON.stringify({ run: run.name, calm, turning }));
    console.log(`${run.name}: calm ${calm.fps} fps, budget ${run.budget}: ${pass ? 'PASS' : 'FAIL'}; turning ${turning.fps} fps (${turning.turns} turns, no budget); static layers redrawn ${calm.builds} while calm, ${turning.builds} for ${turning.turns} turns on 2 canvases: ${cache ? 'PASS' : 'FAIL'}`);
    await context.close();
  }
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
