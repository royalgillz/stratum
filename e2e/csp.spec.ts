// The Content-Security-Policy on every built page (vite.config.ts) blocks nothing the pages need: no
// securitypolicyviolation while each page is used, ggwave included, and an injected inline script does not run.
import { expect, type Page } from '@playwright/test';
import { fakeMic, needs, test } from './layout.ts';

const used: [string, (page: Page) => Promise<void>][] = [
  ['/', async () => {}],
  ['/src/phone/', async (page) => {
    await page.getByRole('button', { name: 'Start listening' }).click(); // the worklet, and ggwave's wasm without eval
    await expect(page.locator('#tier')).toHaveText(/NO HUM|Calibrating/, { timeout: 15_000 });
    for (const tab of ['Report', 'Family', 'Odds', 'Care', 'Listen']) await page.getByRole('tab', { name: tab }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Readable font').check(); // the font file
  }],
  ['/src/district/', async (page) => {
    await page.getByRole('button', { name: 'Play' }).click(); // the simulation worker
    await expect.poll(async () => Number(await page.locator('#clock').getAttribute('data-t')), { timeout: 20_000 }).toBeGreaterThan(3600);
  }],
  ['/src/district/judge.html?speed=10', async (page) => {
    await page.getByRole('button', { name: 'Play the 90-second story' }).click();
    await expect(page.locator('#seq li').first()).toHaveText(/CALIBRATING/, { timeout: 10_000 });
  }],
  ['/src/district/coverage.html', async (page) => { await expect(page.locator('#matrix > li')).toHaveCount(15, { timeout: 15_000 }); }],
  ['/src/board/', async (page) => {
    await expect(page.getByRole('heading', { name: 'STRATUM: Staff board' })).toBeVisible();
    await page.getByRole('button', { name: 'Create a site code' }).click(); // the site keys, through Web Crypto
    await expect(page.locator('#codeWords')).toHaveText(/^(\S+ ){6}0$/);
    await page.getByRole('button', { name: 'Listen' }).click(); // the worklet, and ggwave's wasm without eval
    await expect(page.locator('#listenStatus')).toHaveText(/^Listening\./, { timeout: 15_000 });
  }],
  ['/src/board/trainer.html', async (page) => {
    await expect(page.getByRole('heading', { name: 'STRATUM: Trainer demo' })).toBeVisible();
    for (const f of ['#phoneA', '#phoneB']) await expect(page.frameLocator(f).getByRole('tab', { name: 'Family' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('status')).toHaveText(/^Step 2 of 8: /);
  }],
];

const LISTENS = ['/src/phone/', '/src/board/']; // each taps its Listen button

for (const [path, use] of used) test.describe(() => {
  if (LISTENS.includes(path)) needs('mediaDevices', 'AudioContext');
  test(`${path}: a strict policy, and nothing it blocks`, async ({ page }) => {
    test.setTimeout(60_000);
    if (LISTENS.includes(path)) await fakeMic(page);
    await page.addInitScript(() => {
      const w = window as unknown as { blocked: string[] };
      w.blocked = [];
      document.addEventListener('securitypolicyviolation', (e) => w.blocked.push(`${e.effectiveDirective} ${e.blockedURI}`));
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(path, { waitUntil: 'load' });
    const policy = await page.locator('meta[http-equiv=Content-Security-Policy]').getAttribute('content');
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "connect-src 'self'", "form-action 'self'"]) expect(policy).toContain(d);
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toContain('unsafe-inline'); // no inline script or style exception: style positions go through the CSSOM
    await use(page);
    // An inline script added by a page bug or an injection does not run.
    await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.ran = true'; document.body.append(s); });
    expect(await page.evaluate(() => (window as unknown as { ran?: boolean }).ran)).toBeUndefined();
    const blocked = await page.evaluate(() => (window as unknown as { blocked: string[] }).blocked);
    expect(blocked.filter((b) => b !== 'script-src-elem inline')).toEqual([]); // only the one just tried
    expect(errors.filter((e) => !/serviceWorker|service worker/i.test(e))).toEqual([]);
  });
});
