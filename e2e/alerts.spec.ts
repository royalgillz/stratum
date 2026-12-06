// The alert surface on the phone (src/phone/alerts.ts), driven through the app's real events: the banner on every tab,
// buzz patterns (or, on a phone that cannot buzz, the Alert sound tones), the "Do now" line, calm recovery cues, the
// send path's cues, the history of alerts, the count on the Family tab, the app's one voice and the not-listening notice.
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { encode, TYPES } from '../src/core/packet/codec.ts';
import { deriveKeys, type KeySet } from '../src/core/packet/keys.ts';
import { expectSoundLayout, fakeMic, needs, stubPlatform, test } from './layout.ts';

const WORDS = 'abandon ability able about above absent';
type W = { testApp: EventTarget & { setRelayMode(m: string): void }; buzz: unknown[]; cues: number[][]; cueMs: number; endCue: () => void };

/** Keeps the app on window and records every navigator.vibrate call (`vibrate` false: a phone that cannot buzz) and
 *  every tone cue played (app.playCue, here silent and `cueMs` long; below 0, until `endCue()`). */
async function hookApp(page: Page, vibrate = true) {
  if (!vibrate) await stubPlatform(page, { vibrate: false });
  await page.addInitScript((vibrate) => {
    const w = window as unknown as W;
    w.buzz = [];
    w.cues = [];
    w.cueMs = 0;
    if (vibrate) Object.defineProperty(navigator, 'vibrate', { value: (p: unknown) => (w.buzz.push(p), true) });
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
      if (type === 'reading') {
        w.testApp = this as W['testApp'];
        Object.defineProperty(this, 'playCue', { configurable: true,
          value: (p: number[]) => (w.cues.push([...p]), new Promise<void>((r) => (w.cueMs < 0 ? (w.endCue = r) : setTimeout(r, w.cueMs)))) });
      }
      return add.call(this, type, ...rest);
    };
  }, vibrate);
}
const fire = (page: Page, type: 'reading' | 'packet' | 'paused' | 'resumed' | 'fan' | 'sent' | 'relaying' | 'noise' | 'listening', detail: unknown) =>
  page.evaluate(([type, detail]) => (window as unknown as W).testApp.dispatchEvent(new CustomEvent(type, { detail })), [type, detail] as const);
const reading = (tier: string) => ({ t: 0, state: 'LIVE', snrDb: 20, label: 'LIVE', tier, deviationMHz: -60 });
const state = (s: 'NO_HUM' | 'CALIBRATING') => ({ t: 0, state: s, snrDb: 0, label: 'LIVE' });
const buzz = (page: Page) => page.evaluate(() => (window as unknown as W).buzz);
const cues = (page: Page) => page.evaluate(() => (window as unknown as W).cues);
const AMBER = [700], RED = [150, 100, 150, 100, 150, 250, 500, 150, 500, 150, 500], MESSAGE = [200, 150, 200], FAN = [500, 150, 200, 150, 500];
/** Alert sound, in Settings on a phone that cannot buzz: set it and close the sheet. */
async function alertSound(page: Page, on: boolean) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: 'Alert sound' }).setChecked(on);
  await page.keyboard.press('Escape');
}
const fan = (state: string) => ({ t: 0, state, levelDb: -40, baselineDb: -40, floorDb: -60, runningDb: -40, steady: true, label: 'LIVE' });
/** Vibrate on alerts, in Settings: set it and close the sheet. */
async function vibrate(page: Page, on: boolean) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: 'Vibrate on alerts' }).setChecked(on);
  await page.keyboard.press('Escape');
}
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
    for (const t of ['GREEN', 'AMBER', 'AMBER', 'RED', 'RED']) await fire(page, 'reading', reading(t));
    await expect(page.locator('#tier')).toHaveText('■ RED');
    expect(await buzz(page)).toEqual([AMBER, RED]);
    const banner = page.getByRole('region', { name: 'Alert' });
    await expect(banner).toContainText('RED: Power is likely to go soon');
    await expect(page.locator('#alertBannerDo')).toHaveText('Do now: Fill water, charge what you can and keep a torch at hand.');
    await expect(banner).toContainText('Buzzes again every 30 s until you tap Seen.');
    await expect(banner.locator('span[aria-hidden=true]')).toHaveText('■'); // the symbol is not read out
    await expect(banner.locator('#alertBannerText svg[aria-hidden=true]')).toHaveAttribute('data-icon', 'hum'); // nor the icon beside it
    await expect(page.locator('#alertNow')).toHaveText('RED: Power is likely to go soon', { timeout: 6000 }); // held 3 s, said without its symbol
    await expect(page.locator('#flash')).toHaveCSS('pointer-events', 'none');
    for (const tab of ['Report', 'Family', 'Odds', 'Care', 'Listen']) {
      await page.getByRole('tab', { name: tab }).click();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(banner).toBeVisible();
      // On Listen the tier card under the banner says the same Do now line; a short screen keeps the banner to one line.
      await expect(page.locator('#alertBannerDo')).toBeVisible({ visible: tab !== 'Listen' && page.viewportSize()!.height > 500 });
      await bannerInView(page);
      await expectSoundLayout(page);
    }
    const seen = banner.getByRole('button', { name: 'Seen' });
    expect((await seen.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await seen.focus();
    await page.keyboard.press('Enter');
    await expect(banner).toBeHidden();
    await expect(page.getByRole('tab', { name: 'Listen' })).toBeFocused(); // not dropped to the page with the banner

    // AMBER gets the banner too, on any tab, and is said there once it holds: calmly, as better than the RED said last.
    await page.getByRole('tab', { name: 'Report' }).click();
    await fire(page, 'reading', reading('GREEN'));
    await fire(page, 'reading', reading('AMBER'));
    await expect(banner).toContainText('AMBER: Power may go soon');
    await expect(page.locator('#alertBannerDo')).toHaveText('Do now: Fill water and charge phones and lights now.');
    await expect(page.locator('#alertSoon')).toHaveText('Better: AMBER: Power may go soon.', { timeout: 6000 });
    expect(await buzz(page)).toEqual([AMBER, RED, AMBER]);
  });

  test('a way down is calm: RED to AMBER and a fan that runs again are said, never buzzed or flashed', async ({ page }) => {
    await page.getByRole('tab', { name: 'Report' }).click();
    await fire(page, 'reading', reading('RED'));
    await expect(page.locator('#alertNow')).toHaveText('RED: Power is likely to go soon', { timeout: 6000 });
    await fire(page, 'reading', reading('AMBER'));
    await expect(page.locator('#alertSoon')).toHaveText('Better: AMBER: Power may go soon.', { timeout: 6000 });
    await fire(page, 'reading', reading('GREEN'));
    await expect(page.locator('#alertSoon')).toHaveText('Better: GREEN: Power looks steady.', { timeout: 6000 }); // said on any tab
    await fire(page, 'fan', fan('RUNNING'));
    await fire(page, 'fan', fan('STOPPED'));
    await expect(page.locator('#alertBannerDo')).toHaveText('Do now: Check the fan and the vents. Move to moving air if you feel unwell.');
    await fire(page, 'fan', fan('RUNNING'));
    await expect(page.locator('#alertSoon')).toHaveText('Better: the fan is running again.');
    expect(await buzz(page)).toEqual([RED, FAN]);
  });

  test("the send path's cues: one short buzz when a send ends, a status line while passing a message on, a noisy channel on the banner", async ({ page }) => {
    await fire(page, 'sent', { bytes: [], at: Date.now() });
    expect(await buzz(page)).toEqual([[300]]);
    const status = page.locator('#statusLine');
    await fire(page, 'relaying', true);
    await expect(status).toHaveText('Passing on a message (playing sound)');
    await expect(status).toHaveAttribute('role', 'status');
    await expectSoundLayout(page);
    await fire(page, 'relaying', false);
    await expect(status).toBeHidden();
    await fire(page, 'noise', { noisy: true, rejects: 12, at: Date.now() });
    const banner = page.getByRole('region', { name: 'Alert' });
    await expect(banner).toContainText('Channel noisy or under attack: messages may be missed.');
    await expect(page.locator('#alertBannerDo')).toHaveText('Do now: Messages may not get through. Tell your family in person if you can.');
    await expect(page.locator('#chipNoise')).toBeVisible(); // and a chip on the Listen card
    await fire(page, 'noise', { noisy: false, rejects: 0, at: Date.now() });
    await expect(page.locator('#chipNoise')).toBeHidden();
    await expect(banner).toContainText(new RegExp(`Channel noisy ${TIME} to ${TIME}, not seen`));
    expect(await buzz(page)).toEqual([[300]]); // nothing else buzzed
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
    // A tap on Seen moves focus to the tab in use, as Enter does, in every browser (Safari focuses no tapped button).
    await expect(page.getByRole('tab', { selected: true })).toBeFocused();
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
    await expect(soon).toHaveText("NO HUM: I can't hear the power line", { timeout: 6000 });
  });

  test('a family message is said person first with the time it arrived, counted on the Family tab, said once', async ({ page }) => {
    await page.getByRole('tab', { name: 'Family' }).click();
    await page.getByLabel('Family words or their numbers').fill(WORDS);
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
    // A need also stays on the banner, on every tab, with what to do, until Seen.
    await expect(page.locator('#alertBannerText')).toHaveText('Member 43: Needs help: Clean water (2 people). Level 5, sector B.');
    await expect(page.locator('#alertBannerDo')).toHaveText('Do now: Open the Family tab to see who needs help.');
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

  test('an unverified public water alert is never buzzed: shown on the banner and said as unverified; the vibrate setting is kept', async ({ page }) => {
    const alert = { type: 5, hops: 1, minute: Math.floor(Date.now() / 60000), keySet: 'public', public: true, duplicate: false, timesHeard: 1,
      payload: { member: 9, code: 0x30, level: 5, sector: 0, flags: 0, value: 0 } };
    await fire(page, 'packet', { decoded: alert, bytes: [], at: Date.now() });
    const line = 'Unverified public alert, anyone can send this: Water looks or smells wrong: hold, do not drink. Level 5, sector A.';
    await expect(page.locator('#alertSoon')).toContainText(`${line} Heard from 1 phone (can be faked). Passed on 2 times (not verified). Arrived `);
    const banner = page.getByRole('region', { name: 'Alert' });
    await expect(banner).toContainText(line);
    await expect(page.locator('#alertBannerDo')).toHaveText('Do now: Do not drink the water here until someone checks it.');
    await fire(page, 'packet', { decoded: { ...alert, duplicate: true, timesHeard: 2 }, bytes: [], at: Date.now() }); // a relayed copy
    // A second phone sending the same alert at the same place is said with the count, still without a buzz.
    await fire(page, 'packet', { decoded: { ...alert, payload: { ...alert.payload, member: 10 } }, bytes: [], at: Date.now() });
    await expect(page.locator('#alertSoon')).toContainText(`${line} Heard from 2 phones (can be faked).`);
    expect(await buzz(page)).toEqual([]);
    await expect(page.getByRole('tab', { name: 'Family 2 new' })).toBeVisible();
    await expectSoundLayout(page);

    await vibrate(page, false);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('checkbox', { name: 'Vibrate on alerts' })).not.toBeChecked();
    await page.keyboard.press('Escape');
    await fire(page, 'reading', reading('RED'));
    await expect(page.locator('#alertNow')).toHaveText('RED: Power is likely to go soon', { timeout: 6000 }); // still said
    expect(await buzz(page)).toEqual([]);
  });
});

test.describe('a phone that cannot buzz (every iPhone browser)', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page, false);
    await page.goto('/src/phone/?test#listen', { waitUntil: 'domcontentloaded' });
  });

  test('Settings says it cannot buzz and offers Alert sound, off by default; with it off, alerts flash and are said with no sound', async ({ page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    const section = page.getByRole('dialog', { name: 'Settings' }).getByRole('region', { name: 'Listen and alerts' });
    await expect(section.getByLabel('Vibrate on alerts')).toHaveCount(0);
    await expect(section).toContainText('This phone cannot buzz for STRATUM in the browser.');
    const sound = section.getByRole('checkbox', { name: 'Alert sound' });
    await expect(sound).not.toBeChecked();
    expect((await section.locator('label.check').filter({ hasText: 'Alert sound' }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(section).toContainText('Plays a short tone in place of each buzz. Off unless you turn it on, and never while Pass on is Receive only.');
    await section.getByText('What will I feel?').click();
    await expect(section.locator('#feelMore')).toContainText('the screen flashes, the banner shows and a screen reader reads the alert out');
    await expect(section.locator('.feel li')).toHaveText([
      'AMBER: one long tone.', 'RED: three short, then three long.', 'Fan stopped: long, short, long.', 'A family need: two quick tones.',
      'A breath count has ended: two short tones.', 'No tone for a public alert (anyone can send one), a recovery, a message passed on or your own message.',
    ]);
    await expectSoundLayout(page);
    await page.keyboard.press('Escape');

    for (const t of ['GREEN', 'AMBER', 'RED']) await fire(page, 'reading', reading(t));
    await expect(page.locator('#alertBannerWhen')).toHaveText(new RegExp(`^Since ${TIME}\\. Flashes again every 30 s until you tap Seen\\.$`));
    await expect(page.locator('#alertNow')).toHaveText('RED: Power is likely to go soon', { timeout: 6000 });
    await expect(page.locator('#listenThreat')).toHaveText('Listening makes no sound; sending does.');
    expect(await cues(page)).toEqual([]);
    expect(await buzz(page)).toEqual([]);
  });

  test('with Alert sound on, each cue plays its rhythm as tones; never a public alert, an own send or a calm cue, nor in Receive only', async ({ page }) => {
    await alertSound(page, true);
    await expect(page.locator('#listenThreat')).toHaveText('Listening makes no sound except the alert sound you turned on; sending does.');
    for (const t of ['GREEN', 'AMBER', 'RED']) await fire(page, 'reading', reading(t));
    await expect.poll(() => cues(page)).toEqual([AMBER, RED]);
    await expect(page.locator('#alertBannerWhen')).toHaveText(new RegExp(`^Since ${TIME}\\. Flashes and sounds again every 30 s until you tap Seen\\.$`));
    await fire(page, 'reading', reading('AMBER')); // the way down is calm
    await fire(page, 'fan', fan('RUNNING'));
    await fire(page, 'fan', fan('STOPPED'));
    await fire(page, 'fan', fan('RUNNING'));
    await fire(page, 'sent', { bytes: [], at: Date.now() });
    const water = { type: 5, hops: 1, minute: Math.floor(Date.now() / 60000), keySet: 'public', public: true, duplicate: false, timesHeard: 1,
      payload: { member: 9, code: 0x30, level: 5, sector: 0, flags: 0, value: 0 } };
    await fire(page, 'packet', { decoded: water, bytes: [], at: Date.now() });
    await expect(page.locator('#alertSoon')).toContainText('Unverified public alert', { timeout: 6000 });
    await expect.poll(() => cues(page)).toEqual([AMBER, RED, FAN]);
    expect(await buzz(page)).toEqual([]);
    await expectSoundLayout(page);

    await page.evaluate(() => (window as unknown as W).testApp.setRelayMode('receive-only'));
    await fire(page, 'reading', reading('RED'));
    await fire(page, 'fan', fan('STOPPED'));
    await page.waitForTimeout(300);
    expect(await cues(page)).toEqual([AMBER, RED, FAN]);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#listenThreat')).toHaveText('Listening makes no sound; sending does.');
    await page.reload({ waitUntil: 'domcontentloaded' }); // kept on this phone
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('checkbox', { name: 'Alert sound' })).toBeChecked();
  });

  test('tones play one after another; Seen and Stop listening drop any still waiting', async ({ page }) => {
    await alertSound(page, true);
    await page.evaluate(() => ((window as unknown as W).cueMs = -1)); // each tone plays until endCue()
    const endCue = () => page.evaluate(() => (window as unknown as W).endCue());
    for (const t of ['GREEN', 'AMBER', 'RED']) await fire(page, 'reading', reading(t));
    await expect.poll(() => cues(page)).toEqual([AMBER]); // RED waits its turn
    await page.getByRole('region', { name: 'Alert' }).getByRole('button', { name: 'Seen' }).click();
    await endCue();
    await page.waitForTimeout(500);
    expect(await cues(page)).toEqual([AMBER]);
    await fire(page, 'fan', fan('RUNNING'));
    await fire(page, 'fan', fan('STOPPED'));
    await fire(page, 'reading', reading('GREEN'));
    await fire(page, 'reading', reading('AMBER')); // an AMBER tone waits behind the fan's
    await expect.poll(() => cues(page)).toEqual([AMBER, FAN]);
    await fire(page, 'listening', false);
    await endCue();
    await page.waitForTimeout(500);
    expect(await cues(page)).toEqual([AMBER, FAN]);
  });
});

test('on a phone that cannot buzz, RED and a fan stop sound again every 30 s with Alert sound on, until Seen', async ({ page }) => {
  await hookApp(page, false);
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('stratum.alertsound', 'on'));
  await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  await fire(page, 'reading', reading('RED'));
  await expect.poll(() => cues(page)).toEqual([RED]);
  await page.clock.fastForward(31_000);
  await fire(page, 'reading', reading('RED'));
  await expect.poll(() => cues(page)).toEqual([RED, RED]);
  await expect(page.locator('#alertBanner')).toHaveClass(/again/);
  await page.getByRole('button', { name: 'Seen' }).click();
  await page.clock.fastForward(31_000);
  await fire(page, 'reading', reading('RED'));
  await fire(page, 'reading', reading('GREEN'));
  await fire(page, 'fan', fan('RUNNING'));
  await fire(page, 'fan', fan('STOPPED'));
  await expect.poll(() => cues(page)).toEqual([RED, RED, FAN]);
  await page.clock.fastForward(31_000);
  await fire(page, 'fan', fan('STOPPED'));
  await expect.poll(() => cues(page)).toEqual([RED, RED, FAN, FAN]);
  await page.getByRole('button', { name: 'Seen' }).click();
  await page.clock.fastForward(31_000);
  await fire(page, 'fan', fan('STOPPED'));
  await page.clock.runFor(500);
  expect(await cues(page)).toEqual([RED, RED, FAN, FAN]);
  expect(await buzz(page)).toEqual([]);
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

test.describe(() => {
  needs('mediaDevices', 'AudioContext');

  test('the not-listening notice: asked for only after the explanation, posted when the page hides while listening, gone on return', async ({ page }) => {
    await fakeMic(page);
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
    // The listening log keeps when the notice was posted, so a late or missing notice shows in a device run.
    await page.getByText('Listening log', { exact: true }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save listening log' }).click();
    const csv = readFileSync(await (await download).path(), 'utf8').split('\n');
    expect(csv[1]).toBe('stopped,resumed,minutes_paused,reason,sound_heard,notice_asked,notice_posted');
    expect(csv[2]).toMatch(/,screen off or app in background,(yes|no),,$/); // the first hide, with the notice off
    const [stopped, resumed, , , , asked, posted] = csv[3].split(',');
    for (const at of [asked, posted]) expect(at).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
    expect(Date.parse(asked)).toBeLessThanOrEqual(Date.parse(posted)); // asked for, then posted: a gap shows a frozen page
    expect(Date.parse(posted)).toBeGreaterThanOrEqual(Date.parse(stopped));
    expect(Date.parse(posted)).toBeLessThanOrEqual(Date.parse(resumed));
  });
});

// Headless Chromium refuses showNotification even with the permission granted, so the browser's notification list is
// stood in for here (a 300 ms post, as a busy phone takes); the page's own path through the registration is the real one.
// The worker's notificationclick handler needs a real phone (FT-08).
test.describe('the not-listening notice as a phone shows it: through the service worker registration', () => {
  test.use({ serviceWorkers: 'allow' });
  needs('mediaDevices', 'AudioContext', 'Notification');

  test('posted on hide while listening and closed on return, even when the return comes before the post is done', async ({ page }) => {
    test.setTimeout(60_000);
    await fakeMic(page);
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
