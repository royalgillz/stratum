// The alert surface on the phone (src/phone/alerts.ts), driven through the app's real events: the banner on every tab,
// buzz patterns, the history of alerts, the count on the Family tab, the app's one voice and the not-listening notice.
import { expect, test, type Page } from '@playwright/test';
import { encode, TYPES } from '../src/core/packet/codec.ts';
import { deriveKeys, type KeySet } from '../src/core/packet/keys.ts';
import { expectSoundLayout } from './layout.ts';

const WORDS = 'abandon ability able about above absent';
type W = { testApp: EventTarget; buzz: unknown[] };

/** Keeps the app on window and records every navigator.vibrate call. */
async function hookApp(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.buzz = [];
    Object.defineProperty(navigator, 'vibrate', { value: (p: unknown) => (w.buzz.push(p), true) });
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
      if (type === 'reading') w.testApp = this;
      return add.call(this, type, ...rest);
    };
  });
}
const fire = (page: Page, type: 'reading' | 'packet' | 'paused' | 'resumed', detail: object) =>
  page.evaluate(([type, detail]) => (window as unknown as W).testApp.dispatchEvent(new CustomEvent(type, { detail })), [type, detail] as const);
const reading = (tier: string) => ({ t: 0, state: 'LIVE', snrDb: 20, label: 'LIVE', tier, deviationMHz: -60 });
const state = (s: 'NO_HUM' | 'CALIBRATING') => ({ t: 0, state: s, snrDb: 0, label: 'LIVE' });
const buzz = (page: Page) => page.evaluate(() => (window as unknown as W).buzz);
const AMBER = [700], RED = [150, 100, 150, 100, 150, 250, 500, 150, 500, 150, 500], MESSAGE = [200, 150, 200], PUBLIC = [200, 150, 200, 150, 200];
const TIME = String.raw`\d{1,2}:\d{2}(?: [AP]M)?`;

/** The banner is inside the screen, under any scroll. */
async function bannerInView(page: Page) {
  const b = (await page.locator('#alertBanner').boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height);
}

test.describe('alert surface', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page);
    await page.goto('/src/phone/?test#listen', { waitUntil: 'domcontentloaded' });
  });

  test('AMBER and RED buzz their own patterns once; the banner holds on every tab while scrolled; a tier is said once it has held', async ({ page }) => {
    await expect(page.getByRole('checkbox', { name: 'Vibrate on alerts' })).toBeChecked();
    for (const t of ['GREEN', 'AMBER', 'AMBER', 'RED', 'RED']) await fire(page, 'reading', reading(t));
    await expect(page.locator('#tier')).toHaveText('■ RED: DANGER, cut likely soon');
    expect(await buzz(page)).toEqual([AMBER, RED]);
    const banner = page.getByRole('region', { name: 'Alert' });
    await expect(banner).toContainText('RED: DANGER, cut likely soon');
    await expect(banner).toContainText('Buzzes again every 30 s until you tap Seen.');
    await expect(banner.locator('[aria-hidden=true]')).toHaveText('■'); // the symbol is not read out
    await expect(page.locator('#alertNow')).toHaveText('RED: DANGER, cut likely soon', { timeout: 6000 }); // held 3 s, said without its symbol
    await expect(page.locator('#flash')).toHaveCSS('pointer-events', 'none');
    for (const tab of ['Report', 'Family', 'Ledger', 'Care', 'Listen']) {
      await page.getByRole('tab', { name: tab }).click();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(banner).toBeVisible();
      await bannerInView(page);
      await expectSoundLayout(page);
    }
    const seen = banner.getByRole('button', { name: 'Seen' });
    expect((await seen.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await seen.focus();
    await page.keyboard.press('Enter');
    await expect(banner).toBeHidden();
    await expect(page.getByRole('tab', { name: 'Listen' })).toBeFocused(); // not dropped to the page with the banner

    // AMBER gets the banner too, on any tab, and is said there once it holds.
    await page.getByRole('tab', { name: 'Report' }).click();
    await fire(page, 'reading', reading('GREEN'));
    await fire(page, 'reading', reading('AMBER'));
    await expect(banner).toContainText('AMBER: WARNING, grid under strain');
    await expect(page.locator('#alertSoon')).toHaveText('AMBER: WARNING, grid under strain', { timeout: 6000 });
    expect(await buzz(page)).toEqual([AMBER, RED, AMBER]);
  });

  test('an alert that ended unseen stays as a history line until Seen; Settings lists every alert', async ({ page }) => {
    const banner = page.getByRole('region', { name: 'Alert' });
    await fire(page, 'reading', reading('AMBER'));
    await fire(page, 'reading', reading('GREEN'));
    await expect(banner).toHaveText(new RegExp(`AMBER ${TIME} to ${TIME}, not seen`));
    await expect(banner).toContainText('This alert has ended. Tap Seen to clear it.');
    await fire(page, 'reading', reading('RED'));
    await fire(page, 'reading', state('NO_HUM')); // the cut: no hum ends the RED
    await expect(banner).toContainText(new RegExp(`RED ${TIME} to ${TIME}, not seen`));
    await expectSoundLayout(page);
    await banner.getByRole('button', { name: 'Seen' }).click();
    await expect(banner).toBeHidden();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('#alertLog li')).toHaveText([new RegExp(`^■ RED ${TIME} to ${TIME}, seen$`), new RegExp(`^▲ AMBER ${TIME} to ${TIME}, seen$`)]);
  });

  test('states are said only once they hold: flips in a noisy room are not read out', async ({ page }) => {
    const soon = page.locator('#alertSoon');
    for (let i = 0; i < 8; i++) {
      await fire(page, 'reading', state(i % 2 ? 'NO_HUM' : 'CALIBRATING'));
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(1000);
    await expect(soon).toBeEmpty();
    await expect(page.locator('#alertNow')).toBeEmpty();
    await fire(page, 'reading', state('NO_HUM'));
    await expect(soon).toHaveText('NO HUM: no grid hum heard', { timeout: 6000 });
  });

  test('a family message is said person first with the time it arrived, counted on the Family tab, said once', async ({ page }) => {
    await page.getByRole('tab', { name: 'Family' }).click();
    await page.getByLabel('Six family words').fill(WORDS);
    await page.getByRole('button', { name: 'Join family' }).click();
    await expect(page.getByRole('button', { name: 'Leave family' })).toBeVisible();
    await page.getByRole('tab', { name: 'Listen' }).click();
    const keys = (await deriveKeys(WORDS, 'family')) as KeySet;
    const packet = async (member: number, type: number, code: number, value = 0) => [...await encode(keys, {
      type, minute: Math.floor(Date.now() / 60000), nonce: member * 100 + code, hops: 3, payload: { member, code, level: 5, sector: 1, flags: 1, value },
    })];
    const hear = (b: number[]) => page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), b);
    const badge = page.getByRole('tab', { name: /^Family/ }).locator('.badge');

    await hear(await packet(42, TYPES.OK, 0));
    await expect(page.locator('#alertSoon')).toHaveText(new RegExp(`^Member 42: I am OK\\. Level 5, sector B\\. Arrived ${TIME}\\.$`));
    await expect(badge).toHaveText('1 new');
    await expect(page.getByRole('tab', { name: 'Family 1 new' })).toBeVisible();
    const need = await packet(43, TYPES.NEED, 0x21, 2);
    await hear(need);
    await expect(page.locator('#alertSoon')).toHaveText(new RegExp(`^Member 43: Needs help: Clean water \\(2 people\\)\\. Level 5, sector B\\. Arrived ${TIME}\\.$`));
    await expect(badge).toHaveText('2 new');
    expect(await buzz(page)).toEqual([MESSAGE]); // a need buzzes; an OK is only said
    await hear(need); // a relayed copy: the inbox row counts it, nothing is said or counted again
    await page.waitForTimeout(500);
    await expect(badge).toHaveText('2 new');
    expect(await buzz(page)).toEqual([MESSAGE]);
    await expectSoundLayout(page);
    await page.getByRole('tab', { name: /^Family/ }).click();
    await expect(badge).toBeHidden();
    await expect(page.locator('#inbox')).toHaveAttribute('aria-live', 'off'); // the app's one voice said it already
    await expect(page.locator('#inbox li').first()).toContainText('heard 2×');
  });

  test('a public water alert buzzes its own pattern once and is said as one member\'s claim; the vibrate setting is kept', async ({ page }) => {
    const alert = { type: 5, hops: 3, minute: Math.floor(Date.now() / 60000), keySet: 'public', public: true, duplicate: false, timesHeard: 1,
      payload: { member: 9, code: 0x30, level: 5, sector: 0, flags: 0, value: 0 } };
    await fire(page, 'packet', { decoded: alert, bytes: [], at: Date.now() });
    await expect(page.locator('#alertSoon')).toHaveText(new RegExp(`^Member 9, public alert: Water looks or smells wrong: hold, do not drink\\. Level 5, sector A\\. 1 sender, unconfirmed\\. Arrived ${TIME}\\.$`));
    await fire(page, 'packet', { decoded: { ...alert, duplicate: true, timesHeard: 2 }, bytes: [], at: Date.now() }); // a relayed copy
    expect(await buzz(page)).toEqual([PUBLIC]);
    // A second sender of the same alert at the same place is said, but does not buzz again.
    await fire(page, 'packet', { decoded: { ...alert, payload: { ...alert.payload, member: 10 } }, bytes: [], at: Date.now() });
    await expect(page.locator('#alertSoon')).toContainText('Member 10, public alert: Water looks or smells wrong: hold, do not drink. Level 5, sector A. 2 senders, unconfirmed.');
    expect(await buzz(page)).toEqual([PUBLIC]);
    await expect(page.getByRole('tab', { name: 'Family 2 new' })).toBeVisible();

    await page.getByRole('checkbox', { name: 'Vibrate on alerts' }).uncheck();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('checkbox', { name: 'Vibrate on alerts' })).not.toBeChecked();
    await fire(page, 'reading', reading('RED'));
    await expect(page.locator('#alertNow')).toHaveText('RED: DANGER, cut likely soon', { timeout: 6000 }); // still said
    expect(await buzz(page)).toEqual([]);
  });
});

test('RED buzzes, flashes and pulses the banner again every 30 s until Seen', async ({ page }) => {
  await hookApp(page);
  await page.clock.install();
  await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  await fire(page, 'reading', reading('RED'));
  expect(await buzz(page)).toEqual([RED]);
  await page.clock.fastForward(31_000);
  await fire(page, 'reading', reading('RED')); // readings arrive many times a second while listening
  expect(await buzz(page)).toEqual([RED, RED]);
  await expect(page.locator('#alertBanner')).toHaveClass(/again/);
  await page.getByRole('button', { name: 'Seen' }).click();
  await page.clock.fastForward(31_000);
  await fire(page, 'reading', reading('RED'));
  expect(await buzz(page)).toEqual([RED, RED]);
  await expect(page.locator('#alertBanner')).toBeHidden();
});

test('a pause ends every alert at the pause: nothing is shown as still on while the phone is not hearing', async ({ page }) => {
  await hookApp(page);
  await page.clock.install({ time: new Date('2026-12-02T14:00:00') });
  await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  await fire(page, 'reading', reading('RED'));
  await page.clock.fastForward(60_000);
  const at = await page.evaluate(() => Date.now());
  await fire(page, 'paused', { at, why: 'hidden', cause: 'hidden' });
  const banner = page.getByRole('region', { name: 'Alert' });
  const hm = (ms: number) => page.evaluate((ms) => new Date(Math.floor(ms / 60000) * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), ms);
  const [from, to] = [await hm(at - 60_000), await hm(at)];
  await expect(page.locator('#alertBannerText')).toHaveText(`■ RED ${from} to ${to}, not seen`);
  await expect(page.locator('#alertBannerWhen')).toHaveText(`Listening paused at ${to}. Tap Seen to clear it.`);
  await expect(banner).not.toContainText('Buzzes again');
  await page.clock.fastForward(30 * 60_000);
  expect(await buzz(page)).toEqual([RED]); // no repeat while paused
  await fire(page, 'resumed', { from: at, to: at + 30 * 60_000, why: 'hidden', heard: false });
  await fire(page, 'reading', state('CALIBRATING')); // the first readings after Resume carry no tier
  await expect(page.locator('#alertBannerText')).toHaveText(`■ RED ${from} to ${to}, not seen`); // still ends at the pause
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('#alertLog li')).toHaveText([`■ RED ${from} to ${to}, not seen`]);
});

test('the not-listening notice: asked for only after the explanation, posted when the page hides while listening, gone on return', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { asked: number; notes: { title: string; o: NotificationOptions & { vibrate?: number[] } }[]; shut: number };
    w.asked = 0; w.notes = []; w.shut = 0;
    class N {
      static permission: NotificationPermission = 'default';
      static async requestPermission() { w.asked++; N.permission = 'granted'; return N.permission; }
      onclick: (() => void) | null = null;
      constructor(title: string, o: NotificationOptions) { w.notes.push({ title, o }); }
      close() { w.shut++; }
    }
    Object.defineProperty(window, 'Notification', { value: N });
  });
  const setHidden = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  const notes = () => page.evaluate(() => (window as unknown as { notes: { title: string; o: { requireInteraction?: boolean; vibrate?: number[]; tag?: string } }[] }).notes);
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(page.locator('#tier')).toHaveText(/NO HUM|Calibrating/, { timeout: 15_000 });
  await setHidden(true); // not turned on: no notice, and no permission asked
  await setHidden(false);
  expect(await notes()).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(0);

  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('dialog')).toContainText('A phone browser stops the microphone when the screen turns off');
  await page.getByRole('button', { name: 'Turn on the notice' }).click();
  await expect(page.locator('#notifyState')).toHaveText('On: a notice appears when this phone stops listening.');
  expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(1);
  await expectSoundLayout(page);
  await page.keyboard.press('Escape');

  await setHidden(true);
  await expect.poll(notes).toEqual([{ title: 'STRATUM is not listening', o: expect.objectContaining({ requireInteraction: true, vibrate: [1000, 300, 1000], tag: 'not-listening' }) }]);
  await setHidden(false);
  await expect.poll(() => page.evaluate(() => (window as unknown as { shut: number }).shut)).toBe(1);
  await expect(page.locator('#gap')).toBeVisible(); // the gap line records the pause as before
});

// Headless Chromium refuses showNotification even with the permission granted, so the browser's notification list is
// stood in for here (a 300 ms post, as a busy phone takes); the page's own path through the registration is the real one.
// The worker's notificationclick handler needs a real phone (FT-08).
test.describe('the not-listening notice as a phone shows it: through the service worker registration', () => {
  test.use({ serviceWorkers: 'allow' });

  test('posted on hide while listening and closed on return, even when the return comes before the post is done', async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => {
      const open: { tag?: string; close(): void }[] = [];
      Object.assign(window, { notices: open });
      Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
      Notification.requestPermission = async () => 'granted';
      ServiceWorkerRegistration.prototype.showNotification = (_title: string, o?: NotificationOptions) => new Promise<void>((done) => setTimeout(() => {
        const n = { tag: o?.tag, close: () => { if (open.includes(n)) open.splice(open.indexOf(n), 1); } };
        open.push(n);
        done();
      }, 300));
      ServiceWorkerRegistration.prototype.getNotifications = async (f?: GetNotificationOptions) => open.filter((n) => !f?.tag || n.tag === f.tag) as unknown as Notification[];
    });
    const setHidden = (hidden: boolean) => page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    const shown = () => page.evaluate(() => (window as unknown as { notices: unknown[] }).notices.length);
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.locator('#tier')).toHaveText(/NO HUM|Calibrating/, { timeout: 15_000 });
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Turn on the notice' }).click();
    await expect(page.locator('#notifyState')).toHaveText('On: a notice appears when this phone stops listening.');
    await page.keyboard.press('Escape');

    await setHidden(true);
    await expect.poll(shown).toBe(1);
    await setHidden(false);
    await expect.poll(shown).toBe(0);
    // A quick hide and return (an app-switcher flick): back before the post is done, the notice is not left behind.
    await setHidden(true);
    await setHidden(false);
    await page.waitForTimeout(1000);
    expect(await shown()).toBe(0);
  });
});
