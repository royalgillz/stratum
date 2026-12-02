// Records judge mode's 90-second story and writes docs/media/hero.gif (a loop of GREEN, AMBER, RED and the
// family OK arriving) and docs/media/hero.png (the stage at RED: control bar, drawn phone, caption).
// Run: npm run build, then npx vite preview --port 7901, then
//   FFMPEG=<path to an ffmpeg with the gif encoder> node docs/media/src/hero.mjs http://localhost:7901
import { chromium } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:4173';
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const media = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'stratum-hero-'));
// The page is laid out at 820 x 660 CSS px and drawn at 2x (page zoom), so the 800 px GIF (the width the README shows, under 3 MB) is a downscale.
// 660 px holds the whole stage once the OK and its 25 bytes are in the inbox.
const W = 820, H = 660, Z = 2, D = 0.4; // D: fade between cuts, in seconds

const browser = await chromium.launch();
// bypassCSP: the built page's policy would block the framing style tag below (the recording only, never the site).
const ctx = await browser.newContext({ viewport: { width: W * Z, height: H * Z }, colorScheme: 'dark', bypassCSP: true, recordVideo: { dir: tmp, size: { width: W * Z, height: H * Z } } });
const page = await ctx.newPage();
const t0 = Date.now(); // the video starts with the page
const now = () => (Date.now() - t0) / 1000;
await page.goto(`${base}/src/district/judge.html`);
// Framing only: zoom, and hide the "Try it on a real phone" section that sits below the stage.
await page.addStyleTag({ content: `html { zoom: ${Z}; } #try { visibility: hidden; }` });
await page.waitForSelector('#card .tiercard[data-tier=READY]');
await page.click('#play'); // plays all chapters; the calibration is fast-forwarded, as a judge sees it
await page.waitForTimeout(300); // Play scrolls the stage (control bar first) to the top of the page
const box = await page.locator('#stage').boundingBox();
await page.evaluate((dy) => scrollBy(0, dy), box.y - 12 * Z); // 12 px of air above the control bar
// The card is redrawn on every reading, so a box can come back null for a detached copy: ask again.
let tier = null;
while (!tier) tier = await page.locator('#card .tc-word').boundingBox().catch(() => null);

const when = async (selector) => { await page.waitForSelector(selector, { timeout: 120_000 }); return now(); };
const card = (tier) => `#card .tiercard[data-tier=${tier}]`;
const shown = { green: await when(card('GREEN')), amber: await when(card('AMBER')), red: await when(card('RED')) };
await page.waitForTimeout(2600);
const atRed = await page.locator('#stage').boundingBox();
await page.screenshot({ path: media('hero.png'), clip: { x: 0, y: 0, width: W * Z, height: atRed.y + atRed.height + 24 * Z } });
shown.ok = await when('#inbox strong');
await page.waitForTimeout(3200); // the story ends at 90 s, 5 s after the OK; stop before the end card opens
const end = await page.locator('#stage').boundingBox();
if (end.y < 0 || end.y + end.height > H * Z) throw new Error(`the story is not inside the frame: ${JSON.stringify(end)}`);
const video = await page.video().path();
await ctx.close();
await browser.close();

// The video starts a second or so after the page opens. Find the frames where the tier card's word changes in
// the video and align this script's clock to them; the three tiers must agree on the lag.
const crop = `crop=${Math.round(tier.width)}:${36 * Z}:${Math.round(tier.x)}:${Math.round(tier.y)}`;
const log = spawnSync(ffmpeg, ['-hide_banner', '-i', video, '-vf', `${crop},select='gt(scene,0.1)',showinfo`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const changes = [...log.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
const lags = ['green', 'amber', 'red'].map((k) => shown[k] - Math.max(...changes.filter((c) => c <= shown[k])));
const lag = lags.reduce((a, b) => a + b) / lags.length;
if (Math.max(...lags) - Math.min(...lags) > 0.3 || lag > 3) throw new Error(`cannot align to the video: lags ${lags}, changes ${changes}`);
const { green, amber, red, ok } = Object.fromEntries(Object.entries(shown).map(([k, t]) => [k, t - lag]));
console.log({ lags, green, amber, red, ok });

// Four cuts: GREEN opens once its LIVE caption is up (frame 0 is what shows before the GIF plays), the others a
// little before their moment; the last fades into the first, so the GIF loops without a jump.
const cuts = [[green + 1, green + 3.4], [amber - 0.9, amber + 1.8], [red - 0.9, red + 2.3], [ok - 0.8, ok + 2.6], [green + 1, green + 1 + D]];
const lens = cuts.map(([a, b]) => b - a);
let graph = `[0:v]fps=12,scale=800:-1:flags=lanczos,split=${cuts.length}${cuts.map((_, i) => `[c${i}]`).join('')};`;
graph += cuts.map(([a, b], i) => `[c${i}]trim=${a.toFixed(2)}:${b.toFixed(2)},setpts=PTS-STARTPTS[s${i}];`).join('');
let last = 's0', len = lens[0];
for (let i = 1; i < cuts.length; i++) {
  graph += `[${last}][s${i}]xfade=transition=fadeblack:duration=${D}:offset=${(len - D).toFixed(2)}[x${i}];`;
  last = `x${i}`;
  len += lens[i] - D;
}
graph += `[${last}]trim=start=${D},setpts=PTS-STARTPTS`; // drop the first cut's opening, which the loop's fade replays
const palette = join(tmp, 'palette.png');
const run = (...args) => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
run('-i', video, '-filter_complex', `${graph},palettegen=stats_mode=full[p]`, '-map', '[p]', '-frames:v', '1', '-update', '1', palette);
run('-i', video, '-i', palette, '-filter_complex', `${graph}[v];[v][1:v]paletteuse=dither=none:diff_mode=rectangle`, '-loop', '0', media('hero.gif'));
rmSync(tmp, { recursive: true, force: true });
console.log(`hero.gif ${(len - D).toFixed(1)} s, ${(statSync(media('hero.gif')).size / 1e6).toFixed(2)} MB`);
