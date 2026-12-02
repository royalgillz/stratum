// Takes the web-page screenshots in docs/screenshots/ (dark theme, Chromium) from a running build:
// phone-red.png (judge mode at RED), district.png (District 7 at the day-4 cut), coverage.png (the evidence page's top)
// and fairness.png (its glance). The phone app's own screenshots (family-board.png) are not made here.
// Run: npm run build, then npx vite preview --port 7901, then node docs/media/src/shots.mjs http://localhost:7901
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:4173';
const out = (f) => fileURLToPath(new URL(`../../screenshots/${f}`, import.meta.url));
const browser = await chromium.launch();
const open = async (width, height, reducedMotion = 'no-preference') => {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: 'dark', reducedMotion, serviceWorkers: 'block' });
  return ctx.newPage();
};

// Judge mode, played as a visitor plays it (the calibration fast-forwarded), 2.6 s into RED.
let page = await open(1280, 800);
await page.goto(`${base}/src/district/judge.html`);
await page.waitForSelector('#card .tiercard[data-tier=READY]');
await page.click('#play');
await page.waitForSelector('#card .tiercard[data-tier=RED]', { timeout: 120_000 });
await page.waitForTimeout(2600);
await page.screenshot({ path: out('phone-red.png') });
await page.context().close();

// District 7, seed 1, seven-day week, paused on the step the demo square goes dark under the Directorate's rule.
// Reduced motion keeps the week from playing on its own, so the jump lands paused.
page = await open(1366, 768, 'reduce');
await page.goto(`${base}/src/district/`);
const cut = page.locator('#jump-bar');
await page.waitForFunction(() => document.querySelector('#jump-bar')?.textContent?.includes('day-4'), null, { timeout: 60_000 });
await cut.click();
await page.locator('#clock', { hasText: 'day 4, 03:36' }).waitFor({ timeout: 60_000 });
await page.waitForTimeout(500);
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: out('district.png') });
await page.context().close();

// The evidence page: its top, and the glance (both rules on every scored problem).
page = await open(1280, 800);
await page.goto(`${base}/src/district/coverage.html`);
await page.locator('#glance svg').first().waitFor();
await page.screenshot({ path: out('coverage.png') });
// The glance's title and its first six rows, from the page as laid out at the top (so the sticky nav stays in place).
const glance = (await page.locator('#glance').boundingBox()), six = (await page.locator('#dumbbells > :nth-child(6)').boundingBox());
await page.screenshot({ path: out('fairness.png'), fullPage: true, clip: { x: glance.x, y: glance.y, width: glance.width, height: six.y + six.height + 16 - glance.y } });
await page.context().close();

await browser.close();
console.log('docs/screenshots: phone-red.png, district.png, coverage.png, fairness.png');
