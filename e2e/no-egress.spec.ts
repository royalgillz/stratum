// Nothing leaves the site: every page, used as a visitor would, asks only its own origin for anything, and the phone's
// About line counts the same (0 requests left this site).
import { expect, type Page } from '@playwright/test';
import { fakeMic, needs, test } from './layout.ts';

const PAGES: [string, (page: Page) => Promise<void>][] = [
  ['/', async () => {}],
  ['/src/phone/', async (page) => {
    await page.getByRole('button', { name: 'Start listening' }).click(); // the worklet and ggwave
    await expect(page.locator('#tier')).toHaveText(/NO HUM|Calibrating/, { timeout: 15_000 });
    for (const tab of ['Report', 'Family', 'Odds', 'Care']) await page.getByRole('tab', { name: tab }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('#egress')).toHaveText(/^0 requests left this site since this page opened · LIVE\./);
  }],
  ['/src/district/', async (page) => {
    await page.getByRole('button', { name: 'Play' }).click();
    await expect.poll(async () => Number(await page.locator('#clock').getAttribute('data-t')), { timeout: 20_000 }).toBeGreaterThan(3600);
  }],
  ['/src/district/judge.html?speed=10', async (page) => {
    await page.getByRole('button', { name: 'Play the 90-second story' }).click();
    await expect(page.locator('#seq li').first()).toHaveText(/CALIBRATING/, { timeout: 10_000 });
  }],
  ['/src/district/coverage.html', async (page) => { await expect(page.locator('#matrix > li')).toHaveCount(15, { timeout: 15_000 }); }],
  // Placeholders until the staff board (4F.1) and the trainer demo (4F.3) replace them, with how each is used.
  ['/src/board/', async (page) => { await expect(page.getByRole('heading', { name: 'STRATUM staff board' })).toBeVisible(); }],
  ['/src/board/trainer.html', async (page) => { await expect(page.getByRole('heading', { name: 'STRATUM trainer demo' })).toBeVisible(); }],
];

const LISTENS = '/src/phone/'; // taps Start listening

for (const [path, use] of PAGES) test.describe(() => {
  if (path === LISTENS) needs('mediaDevices', 'AudioContext');
  test(`${path}: every request stays on this site`, async ({ page, baseURL }) => {
    test.setTimeout(60_000);
    if (path === LISTENS) await fakeMic(page);
    const away: string[] = [];
    page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(baseURL!).origin) away.push(r.url()); });
    await page.goto(path, { waitUntil: 'load' });
    await use(page);
    expect(away).toEqual([]);
  });
});
