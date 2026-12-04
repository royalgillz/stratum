// Takes the screenshots in docs/screenshots/ (dark theme, Chromium) from a running build: the web pages, phone-red.png
// (judge mode at RED), district.png (District 7 at the day-4 cut), coverage.png (the evidence page's top) and
// fairness.png (its glance); then the phone app's tabs at 412 x 915: phone-listen.png, phone-report.png,
// family-board.png, phone-odds.png and phone-care.png.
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

// The phone app, one screenshot per tab. No microphone and no second phone here: readings and packets go in through the
// app's own event path, as the e2e specs feed them (e2e/listen.spec.ts, e2e/family-board.spec.ts). Readings are labelled
// SIMULATED; a heard packet always shows LIVE, so those screenshots carry a caption saying the packets are test input.
const phone = async (hash) => {
  const ctx = await browser.newContext({
    viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark',
    reducedMotion: 'reduce', serviceWorkers: 'block', bypassCSP: true,
    storageState: { cookies: [], origins: [{ origin: new URL(base).origin, localStorage: [{ name: 'stratum.firstrun', value: 'done' }] }] },
  });
  const p = await ctx.newPage();
  await p.clock.install(); // time still flows; hum() moves it on, so the strip chart spans minutes
  await p.addInitScript(() => {
    localStorage.setItem('stratum.member', '7');
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, ...rest) {
      if (type === 'reading') window.testApp = this;
      return add.call(this, type, ...rest);
    };
  });
  await p.goto(`${base}/src/phone/${hash}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.testApp);
  return p;
};
const fire = (p, type, detail) => p.evaluate(([type, detail]) => window.testApp.dispatchEvent(new CustomEvent(type, { detail })), [type, detail]);
const hum = async (p) => {
  await p.evaluate(() => { window.testApp.listening = true; window.testApp.dispatchEvent(new CustomEvent('listening', { detail: true })); });
  for (const d of [-8, -12, -20, -31, -44, -58, -71, -84]) {
    await p.clock.fastForward(25_000);
    await fire(p, 'reading', { t: 0, state: 'LIVE', snrDb: 30, label: 'SIMULATED', tier: d < -50 ? 'AMBER' : 'GREEN', deviationMHz: d });
  }
};
const heard = (p, member, minutesAgo) => p.evaluate(([member, minutesAgo]) => window.testApp.dispatchEvent(new CustomEvent('packet', { detail: {
  decoded: { type: 0, hops: 3, minute: Math.floor(Date.now() / 60000) - minutesAgo, keySet: 'family', public: false, duplicate: false, timesHeard: 1, payload: { member, code: 0, level: 3, sector: 1, flags: 0, value: 0 } },
  bytes: new Uint8Array(25), at: Date.now(),
} })), [member, minutesAgo]);
const caption = (p, text) => p.evaluate((text) => {
  const c = document.createElement('div');
  c.textContent = text;
  c.style.cssText = 'background:#7a2e00;color:#fff;font:600 15px/1.35 system-ui,sans-serif;padding:8px 14px;text-align:center';
  document.body.prepend(c);
}, text);
const shot = async (p, file) => { await p.waitForTimeout(400); await p.screenshot({ path: out(file) }); await p.context().close(); };

page = await phone('#listen');
await hum(page);
await page.locator('#tier', { hasText: 'AMBER' }).waitFor();
await caption(page, 'Readings fed in by a test script, labelled SIMULATED; not a device reading.');
await shot(page, 'phone-listen.png');

page = await phone('#report');
await page.getByRole('radio', { name: '3', exact: true }).check();
await page.getByRole('radio', { name: 'B', exact: true }).check();
await page.evaluate(() => scrollTo(0, 0));
await shot(page, 'phone-report.png');

// The family words show once after Create; they are hidden before the picture, so no words are in it.
page = await phone('#family');
await page.getByRole('button', { name: 'Create a family' }).click();
await page.getByRole('button', { name: 'Hide the words' }).click();
await heard(page, 202, 45);
await heard(page, 201, 2);
await page.locator('#board').scrollIntoViewIfNeeded();
await caption(page, 'Test packets fed in by a test script in Chromium; not a device reading.');
await page.evaluate(() => scrollTo(0, 0));
await shot(page, 'family-board.png');

page = await phone('#ledger');
await hum(page);
await page.locator('#ledgerOut .tierseg').waitFor();
await caption(page, 'Readings fed in by a test script, labelled SIMULATED; not a device reading.');
await shot(page, 'phone-odds.png');

page = await phone('#care');
await page.getByRole('button', { name: "Try Ana's count (fictional)" }).click();
await page.locator('#anaResult').scrollIntoViewIfNeeded();
await shot(page, 'phone-care.png');

await browser.close();
console.log('docs/screenshots: phone-red.png, district.png, coverage.png, fairness.png, phone-listen.png, phone-report.png, family-board.png, phone-odds.png, phone-care.png');
