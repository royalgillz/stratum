// Records District 7's 3D view and writes docs/media/iso.gif (one full turn of the four fixed views while the grid's
// tier pulses, both rules side by side, SIMULATED on each canvas) and docs/media/iso.png (the first view, still).
// Run: npm run build, then npx vite preview --port 7901, then
//   FFMPEG=<path to an ffmpeg with the gif encoder> node docs/media/src/iso-gif.mjs http://localhost:7901
import { chromium } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:4173';
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const media = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'stratum-iso-'));
const W = 1280, H = 800, HOLD = 1.8; // seconds on each view

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: 'dark', recordVideo: { dir: tmp, size: { width: W, height: H } } });
const page = await ctx.newPage();
const t0 = Date.now(); // the video starts with the page
const now = () => (Date.now() - t0) / 1000;
await page.goto(`${base}/src/district/?test`);
await page.waitForFunction(() => 'districtTest' in window && document.querySelectorAll('#map-stratum g.cell').length === 24, null, { timeout: 30_000 });
await page.click('#view-3d');
// The seven-day week's hum sag (a REAL TIME act from hour 60), paused once the tier leaves GREEN, so it pulses.
await page.locator('#scrub').fill('60');
await page.waitForFunction(() => document.getElementById('act').textContent.includes('The hum sags'), null, { timeout: 60_000 });
await page.click('#play');
await page.waitForFunction(() => /AMBER|RED/.test(document.getElementById('kpi-grid').textContent), null, { timeout: 60_000 });
await page.click('#play');
// The frame: the sticky control bar (Map | 3D, the rule), then both rules' captions and canvases, then the turn buttons.
await page.evaluate(() => scrollBy(0, document.getElementById('maps').getBoundingClientRect().top - document.getElementById('bar').getBoundingClientRect().bottom - 4));
await page.waitForTimeout(800);
const ctl = await page.locator('#isoCtl').boundingBox();
if (ctl.y + ctl.height + 8 > H) throw new Error(`the turn buttons are below the frame: ${JSON.stringify(ctl)}`);
const clip = { x: 0, y: 0, width: W, height: Math.round(ctl.y + ctl.height + 8) };
await page.screenshot({ path: media('iso.png'), clip });
const label = await page.locator('#isoView').boundingBox();

// Four quarter turns by key (E, with the turn button focused, as a keyboard user does), each view held HOLD s.
const turns = [];
await page.focus('#turn-right');
await page.waitForTimeout(HOLD * 1000);
for (let i = 0; i < 4; i++) {
  turns.push(now());
  await page.keyboard.press('e');
  await page.waitForTimeout(HOLD * 1000);
}
const video = await page.video().path();
await ctx.close();
await browser.close();

// The video starts a few seconds after the page opens. Find the frames where the view's status line ("View n of 4")
// changes and align this script's clock to them: the lag at which all four turns meet a change within 0.3 s.
const crop = `crop=${Math.round(label.width)}:${Math.round(label.height)}:${Math.round(label.x)}:${Math.round(label.y)}`;
const log = spawnSync(ffmpeg, ['-hide_banner', '-i', video, '-vf', `${crop},select='gt(scene,0.02)',showinfo`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const changes = [...log.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
const near = (lag) => turns.map((t) => changes.find((c) => Math.abs(t - lag - c) <= 0.3));
const lag = changes.map((c) => turns[0] - c).find((l) => l >= 0 && near(l).every((c) => c !== undefined));
if (lag === undefined) throw new Error(`cannot align to the video: turns ${turns}, changes ${changes}`);
const lags = near(lag).map((c, i) => turns[i] - c);
console.log({ lags });

// From half a view before the first turn to half a view after the fourth: the last frame shows the view the first
// one does, so the GIF loops on one full turn. 8 frames a second and 96 colours keep the pulsing pair under 3 MB.
const mean = lags.reduce((a, b) => a + b) / lags.length;
const start = turns[0] - mean - HOLD / 2, end = turns[3] - mean + HOLD / 2;
const graph = `[0:v]trim=${start.toFixed(2)}:${end.toFixed(2)},setpts=PTS-STARTPTS,crop=${clip.width}:${clip.height}:${clip.x}:${clip.y},fps=8,scale=800:-1:flags=lanczos`;
const palette = join(tmp, 'palette.png');
const run = (...args) => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
run('-i', video, '-filter_complex', `${graph},palettegen=max_colors=96:stats_mode=full[p]`, '-map', '[p]', '-frames:v', '1', '-update', '1', palette);
run('-i', video, '-i', palette, '-filter_complex', `${graph}[v];[v][1:v]paletteuse=dither=none:diff_mode=rectangle`, '-loop', '0', media('iso.gif'));
rmSync(tmp, { recursive: true, force: true });
const mb = statSync(media('iso.gif')).size / 1e6;
console.log(`iso.gif ${(end - start).toFixed(1)} s, ${mb.toFixed(2)} MB`);
if (mb > 3) throw new Error('iso.gif is over 3 MB: lower the frame rate or the width');
