// The home page (index.html) on every viewport.
import { expect, test } from '@playwright/test';
import { expectQr, expectSoundLayout } from './layout.ts';

test('home page says where and what STRATUM is, judge mode first, one result with its loss and the device test, spikes tucked away', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('In the Hollow, a city underground')).toBeVisible();
  await expect(page.getByText('hears the grid weaken before a power cut')).toBeVisible();
  await expect(page.getByText('Rung 0')).toHaveCount(0);
  // Every number keeps its label, and the loss sits beside the win.
  await expect(page.locator('.facts li').nth(0)).toContainText(/STRATUM 40% vs Directorate 0%.*STRATUM 85% vs Directorate 66%.*20 seeds · SIMULATED$/);
  await expect(page.locator('.facts li').nth(1)).toHaveText('Against us: in the stress week the warning gain is gone, STRATUM 0% vs Directorate 0% · SIMULATED');
  // The caveats on the big numbers are not set smaller than the page's body text
  const [note, body] = await page.locator('.facts .lead .caveat').evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(document.body).fontSize]);
  expect(parseFloat(note)).toBeGreaterThanOrEqual(parseFloat(body));
  await expect(page.locator('.facts li').nth(2)).toContainText(/^Tested on a real phone \(Galaxy Z Fold 7, Nov 19 2026\).* · LIVE$/);
  await expect(page.locator('.facts li').nth(3)).toContainText(/^Care: a decision aid, not a medical device, for children under five\..* · LIVE/);
  await expect(page.getByText('One loop, all fifteen problems')).toBeVisible();
  const links = page.locator('main a:visible'); // the site bar has its own spec
  await expect(links).toHaveText(['Start here: Judge mode', 'Coverage matrix', 'Phone app', 'District 7']);
  // The way in is the filled button at the top of the first screen.
  const start = await links.first().evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, bottom: e.getBoundingClientRect().bottom }));
  expect(start.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(start.bottom).toBeLessThanOrEqual(page.viewportSize()!.height);
  for (const a of await links.all()) expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expectQr(page);
  const qr = (await page.getByRole('img', { name: /^QR code/ }).boundingBox())!, phone = (await page.getByRole('main').getByRole('link', { name: 'Phone app' }).boundingBox())!;
  expect(qr.y - (phone.y + phone.height), 'the QR code sits by the Phone app link').toBeLessThan(120);
  await expect(page.getByRole('link', { name: 'Emitter' })).toBeHidden();
  await page.getByText('Developer spikes').click();
  await expect(page.getByRole('link', { name: 'Emitter' })).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light dark');
  await expectSoundLayout(page);
});
