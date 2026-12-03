// stubPlatform (e2e/layout.ts) on every project: a page sees the platform it sets, asked the way src/shared/platform.ts
// asks, and what the page does with the stubs is recorded. The lanes' iPhone specs stand on this.
import { expect, type Page } from '@playwright/test';
import { IPHONE_APP, IPHONE_TAB, stubbed, stubPlatform, test } from './layout.ts';

/** A blank page of this site (a secure origin), so the stubs are seen without the app reacting to them. */
async function blank(page: Page) {
  await page.route('**/stub-probe', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>probe</title>' }));
  await page.goto('/stub-probe');
}
const sees = (page: Page) => page.evaluate(() => ({
  vibrate: 'vibrate' in navigator,
  notify: typeof Notification !== 'undefined',
  audioSession: 'audioSession' in navigator,
  wakeLock: 'wakeLock' in navigator,
  shareFiles: navigator.canShare?.({ files: [new File([''], 'x.csv', { type: 'text/csv' })] }) ?? false,
  serviceWorker: 'serviceWorker' in navigator,
  native: (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true,
  touch: navigator.maxTouchPoints,
  installed: matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches,
  tab: matchMedia('(display-mode: browser)').matches,
}));

test('an iPhone in a Safari tab: no buzz and no notices; its audio session, share sheet and wake lock are recorded', async ({ page }) => {
  await stubPlatform(page, IPHONE_TAB);
  await blank(page);
  expect(await sees(page)).toMatchObject({ vibrate: false, notify: false, audioSession: true, wakeLock: true, shareFiles: true, native: false, touch: 5, installed: false, tab: true });
  await page.evaluate(async () => {
    const nav = navigator as Navigator & { audioSession: { type: string } };
    nav.audioSession.type = 'playback';
    nav.audioSession.type = 'auto';
    await navigator.share({ files: [new File(['a,b\n1,2'], 'log.csv', { type: 'text/csv' })] });
    await navigator.wakeLock.request('screen');
  });
  expect(await stubbed(page)).toEqual({ buzz: [], notices: [], audioTypes: ['playback', 'auto'], wakeLocks: 1, shared: [{ files: [{ name: 'log.csv', type: 'text/csv', text: 'a,b\n1,2' }] }] });
});

test('the Home Screen app reads as installed, and its notices are asked for and recorded', async ({ page }) => {
  await stubPlatform(page, IPHONE_APP);
  await blank(page);
  expect(await sees(page)).toMatchObject({ notify: true, installed: true, tab: false });
  expect(await page.evaluate(async () => [Notification.permission, await Notification.requestPermission(), Notification.permission])).toEqual(['default', 'granted', 'granted']);
  await page.evaluate(() => new Notification('Not listening', { body: 'Tap to listen again.' }));
  expect((await stubbed(page)).notices).toEqual([{ title: 'Not listening', body: 'Tap to listen again.' }]);
});

test('a phone that buzzes, the native app, no service worker, no file sharing and a refused wake lock', async ({ page }) => {
  await stubPlatform(page, { vibrate: true, native: true, serviceWorker: false, canShareFiles: false, wakeLock: 'refused', touchPoints: 0, displayMode: 'standalone' });
  await blank(page);
  expect(await sees(page)).toMatchObject({ vibrate: true, shareFiles: false, serviceWorker: false, native: true, touch: 0, installed: true });
  expect(await page.evaluate(() => 'share' in navigator)).toBe(false);
  await page.evaluate(() => navigator.vibrate([200, 100, 200]));
  expect(await page.evaluate(() => navigator.wakeLock.request('screen').then(() => 'held', (e: Error) => e.name))).toBe('NotAllowedError');
  expect(await stubbed(page)).toMatchObject({ buzz: [[200, 100, 200]], wakeLocks: 1 });
});
