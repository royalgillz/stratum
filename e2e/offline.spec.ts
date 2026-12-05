import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, fakeMic, needs, test } from './layout.ts';

// The Hollow has no network: after one visit online, every page must open and run from the service worker's cache.
test.use({ serviceWorkers: 'allow' });

/** Waits until this build's worker is active, so every file is in its cache (it activates only after the precache). */
const saved = (page: Page) => page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === 'activated', null, { timeout: 20_000 });

/** First visit online until the precache is done, then reload with no network. */
async function reloadOffline(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await saved(page);
  await page.context().setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
}

test.describe(() => {
  needs('mediaDevices', 'AudioContext');
  for (const scheme of ['light', 'dark'] as const) {
    test(`phone page, ${scheme}: offline after one visit, five tabs and Listen work`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await fakeMic(page);
      await reloadOffline(page, '/src/phone/');
      for (const [tab, heading] of [['Report', 'Report'], ['Family', 'Family'], ['Odds', 'Odds of a power cut'], ['Care', 'Breath Count'], ['Listen', 'Listen to the grid']]) {
        await page.getByRole('tab', { name: tab }).click();
        await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      }
      await page.getByRole('button', { name: 'Start listening' }).click(); // worklet and ggwave come from the cache
      await expect(page.locator('#tier')).toHaveText(/NO HUM|Calibrating/, { timeout: 15_000 });
      await expectSoundLayout(page);
    });
  }
});

test('the Ready offline chip shows only while every file of this build is saved', async ({ page }) => {
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  const chip = page.locator('.appbar').getByText('Ready offline');
  await expect(chip).toBeVisible({ timeout: 30_000 }); // the first visit: once the precache is done
  await expectSoundLayout(page);
  // A cleared cache (storage pressure, or the user) is no offline copy: the chip goes on the next load.
  await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('tab', { name: 'Listen' })).toBeVisible();
  await page.waitForTimeout(1000); // the worker's answer takes a few milliseconds; give it time to be wrong
  await expect(chip).toBeHidden();
  // The worker fetches the cleared files again while the page is open online: About soon finds them all.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('#version')).toContainText('Every file is saved', { timeout: 4000 });
  }).toPass({ timeout: 30_000 });
});

test('District 7 offline after one visit: Play runs the simulation, the coverage matrix loads its evidence', async ({ page }) => {
  test.setTimeout(60_000);
  await reloadOffline(page, '/src/district/');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => Number(await page.locator('#clock').getAttribute('data-t')), { timeout: 20_000 }).toBeGreaterThan(3600);
  await page.goto('/src/district/coverage.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#matrix > li')).toHaveCount(15, { timeout: 15_000 });
  await expect(page.locator('#status')).toHaveText('');
});

test('judge mode offline after one visit: the story plays', async ({ page }) => {
  await reloadOffline(page, '/src/district/judge.html?speed=10');
  await page.getByRole('button', { name: 'Play the 90-second story' }).click();
  await expect(page.locator('#seq li').first()).toHaveText(/CALIBRATING/, { timeout: 10_000 });
});

test('the staff board and the trainer demo offline after one visit: a site code is made, both phone frames open', async ({ page }) => {
  test.setTimeout(60_000);
  await reloadOffline(page, '/src/board/');
  await expect(page.getByRole('heading', { name: 'STRATUM: Staff board' })).toBeVisible();
  await page.getByRole('button', { name: 'Create a site code' }).click();
  await expect(page.locator('#codeWords')).toHaveText(/^(\S+ ){6}0$/);
  await page.goto('/src/board/trainer.html', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'STRATUM: Trainer demo' })).toBeVisible();
  for (const f of ['#phoneA', '#phoneB']) await expect(page.frameLocator(f).getByRole('tab', { name: 'Family' })).toBeVisible({ timeout: 30_000 });
});

test.describe(() => {
  needs('mediaDevices', 'AudioContext');
  test('the staff board offline after one visit: Listen loads the worklet and ggwave from the cache', async ({ page }) => {
    await fakeMic(page);
    await reloadOffline(page, '/src/board/');
    await page.getByRole('button', { name: 'Listen' }).click();
    await expect(page.locator('#listenStatus')).toHaveText(/^Listening\./, { timeout: 15_000 });
  });
});

test('a network that connects but never answers: the saved page opens at once, from the cache', async ({ page, context, browserName }) => {
  // Playwright's routing works through a service worker only in Chromium: in WebKit the unanswered route holds the reload.
  test.skip(browserName !== 'chromium', "Playwright's network routing past a service worker is Chromium only");
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  await saved(page);
  await context.route('**/src/phone/', () => {}); // never answered; the worker does not ask the network for a saved page
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 10_000 });
  await expect(page.getByRole('tab', { name: 'Listen' })).toBeVisible();
});

test('an update keeps only the newest older cache, and the new copy wins over the older one', async ({ page }) => {
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  await saved(page);
  const { keys, body } = await page.evaluate(async () => {
    const asset = document.querySelector<HTMLScriptElement>('script[type=module]')!.src; // under /assets/, served cache first
    for (const k of await caches.keys()) await caches.delete(k); // so the install below makes the newest cache, as a deploy does
    await caches.open('stratum-old1');
    await (await caches.open('stratum-old2')).put(asset, new Response('stale'));
    const reg = await navigator.serviceWorker.register('/sw.js?deploy'); // a new script URL installs a new worker, as a deploy does
    const w = reg.installing ?? reg.waiting!;
    await new Promise((r) => { if (w.state === 'installed') r(0); else w.addEventListener('statechange', () => { if (w.state === 'installed') r(0); }); });
    w.postMessage('skip'); // the Update tap
    await new Promise((r) => w.addEventListener('statechange', () => { if (w.state === 'activated') r(0); })); // after its activate handler
    return { keys: await caches.keys(), body: await (await fetch(asset)).text() };
  });
  expect(keys).toEqual(['stratum-old2', expect.stringMatching(/^stratum-[0-9a-f]{12}$/)]);
  expect(body).not.toBe('stale'); // caches.match alone would find the older cache's copy first
});

test('the manifest is linked from every page and Chrome can install from it', async ({ page, request }) => {
  for (const path of ['/', '/src/phone/', '/src/district/', '/src/district/judge.html', '/src/district/coverage.html', '/src/board/', '/src/board/trainer.html']) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest');
  }
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m).toMatchObject({ name: 'STRATUM', start_url: '/src/phone/', display: 'standalone' });
  expect((await request.get(m.start_url)).ok()).toBe(true);
  // Chrome needs both sizes; Android crops the maskable one to its own shape.
  expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
  for (const icon of m.icons) {
    const r = await request.get(icon.src);
    expect(r.ok()).toBe(true);
    expect(r.headers()['content-type']).toBe('image/png');
  }
});
