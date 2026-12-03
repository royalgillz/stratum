import { expect, type Page } from '@playwright/test';
import { encode, TYPES } from '../src/core/packet/codec.ts';
import { publicKeys } from '../src/core/packet/keys.ts';
import { expectFocusNotObscured, expectSoundLayout, fakeMic, IPHONE_TAB, needs, stubbed, stubPlatform, test } from './layout.ts';

const SPEAK_LEAD_MS = 1000; // src/phone/send.ts (not imported: it pulls in the browser-only app module)

/** Records each sound this phone plays: [start, end] on the audio clock; `startedAt`, when each started, and `shownAt`,
 *  when the status line last came into view (page time). */
const recordOnAir = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { onAir: [number, number][]; startedAt: number[]; shownAt: number };
  w.onAir = [];
  w.startedAt = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: Parameters<typeof start>) {
    const t = this.context.currentTime;
    w.onAir.push([t, t + this.buffer!.duration]);
    w.startedAt.push(performance.now());
    return start.apply(this, a);
  };
  new MutationObserver(() => {
    const line = document.getElementById('statusLine');
    if (line && !line.hidden && !w.shownAt) w.shownAt = performance.now();
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
});
const onAir = (page: Page) => page.evaluate(() => (window as unknown as { onAir: unknown[] }).onAir.length);

/** A public report from another phone, heard through the ?test seam (the path the modem feeds). */
async function hearReport(page: Page, nonce: number) {
  const bytes = await encode(await publicKeys(), {
    type: TYPES.REPORT, minute: Math.floor(Date.now() / 60000), nonce, hops: 3,
    payload: { member: 77, code: 0x10, level: 4, sector: 2, flags: 0, value: 0 },
  });
  await page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), [...bytes]);
}

async function openSending(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  return page.getByRole('region', { name: 'Sending and passing on' });
}

test('Pass on is off on a fresh phone, says first that every sound can be heard and located, and remembers the choice', async ({ page }) => {
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
  const slot = await openSending(page);
  await expect(slot).toContainText('Every message this phone sends or passes on is played out loud. Anyone nearby can hear it, and the sound can be traced to where the phone is.');
  const pass = slot.getByRole('group', { name: 'Pass on messages for others' });
  await expect(pass.getByRole('radio', { name: /^Off/ })).toBeChecked();
  await expect(pass.getByRole('radio', { name: /^Receive only/ })).not.toBeChecked();
  await expectSoundLayout(page);

  await pass.getByRole('radio', { name: /^Receive only/ }).check();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openSending(page);
  await expect(pass.getByRole('radio', { name: /^Receive only/ })).toBeChecked();
  await pass.getByRole('radio', { name: /^On/ }).check();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openSending(page);
  await expect(pass.getByRole('radio', { name: /^On/ })).toBeChecked();
  await expectSoundLayout(page);
});

for (const mode of ['Off', 'Receive only'] as const) {
  test(`with Pass on ${mode}, a message heard for others is never played`, async ({ page }) => {
    await recordOnAir(page);
    await page.clock.install();
    await page.goto('/src/phone/?test#listen', { waitUntil: 'domcontentloaded' });
    if (mode !== 'Off') {
      await (await openSending(page)).getByRole('radio', { name: /^Receive only/ }).check();
      await page.keyboard.press('Escape');
    }
    await hearReport(page, 4242);
    await page.clock.fastForward(15_000); // past every relay slot
    expect(await onAir(page)).toBe(0);
  });
}

test.describe(() => {
  needs('AudioContext'); // the message is played on

  test('with Pass on on, a heard message is played on, and a status line in view says so a second before the sound and while it plays', async ({ page }) => {
    await recordOnAir(page);
    await page.clock.install();
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    await (await openSending(page)).getByRole('radio', { name: /^On/ }).check();
    await page.keyboard.press('Escape');
    const chip = page.getByRole('status').filter({ hasText: 'Passing on a message (playing sound)' });
    await expect(chip).toBeHidden();
    await hearReport(page, 4343);
    await page.clock.fastForward(10_000); // the relay's slot: at most 9 s
    await expect(chip).toBeVisible();
    await expectSoundLayout(page);
    await page.clock.resume();
    await expect(chip).toBeHidden({ timeout: 10_000 });
    expect(await onAir(page)).toBe(1);
    // Said before the tones, as an own send's "Sending" is: a screen reader never talks over them (U21).
    const t = await page.evaluate(() => {
      const w = window as unknown as { startedAt: number[]; shownAt: number };
      return { startedAt: w.startedAt, shownAt: w.shownAt };
    });
    expect(t.startedAt[0] - t.shownAt).toBeGreaterThanOrEqual(SPEAK_LEAD_MS - 1);
  });
});

test('while the status line shows, a focused control never hides under it or the banner (Shift+Tab through Report)', async ({ page }) => {
  await page.addInitScript(() => {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
      if (type === 'relaying') (window as unknown as { relayApp: EventTarget }).relayApp = this;
      return add.call(this, type, ...rest);
    };
  });
  await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => (window as unknown as { relayApp: EventTarget }).relayApp.dispatchEvent(new CustomEvent('relaying', { detail: true })));
  await expect(page.locator('#statusLine')).toBeVisible();
  await expect(page.locator('#statusLine svg[aria-hidden=true]')).toHaveCount(1); // its own icon, not a card's header
  await expectFocusNotObscured(page);
  await expectSoundLayout(page);
});

test.describe(() => {
  needs('mediaDevices', 'AudioContext');

  test('with Pass on on, the Listen tab counts each message this phone passes on while listening', async ({ page }) => {
    await fakeMic(page);
    // The app object is not reachable from a built page: remember whichever target gets a 'relayed' listener.
    await page.addInitScript(() => {
      localStorage.setItem('stratum.passon', 'on');
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
        if (type === 'relayed') (window as unknown as { relayApp: EventTarget }).relayApp = this;
        return add.call(this, type, ...rest);
      };
    });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.getByText('Passed on 0 messages this session · LIVE')).toBeVisible({ timeout: 15_000 });
    const relay = () => page.evaluate(() => (window as unknown as { relayApp: EventTarget }).relayApp.dispatchEvent(new CustomEvent('relayed', { detail: new Uint8Array(1) })));
    await relay();
    await expect(page.getByRole('status').filter({ hasText: 'Passed on 1 message this session · LIVE' })).toBeVisible();
    await relay();
    await expect(page.getByText('Passed on 2 messages this session · LIVE')).toBeVisible();
    await expectSoundLayout(page);
  });
});

test('where the share sheet takes files (an iPhone), the heard-packet log goes to it as a CSV file', async ({ page }) => {
  await stubPlatform(page, IPHONE_TAB);
  await page.goto('/src/phone/?test#listen', { waitUntil: 'domcontentloaded' });
  await hearReport(page, 4545);
  const slot = await openSending(page);
  await slot.getByRole('button', { name: 'Download the log (CSV)' }).click();
  await expect.poll(async () => (await stubbed(page)).shared).toEqual([{ files: [{ name: expect.stringMatching(/^stratum-heard-\d{4}-\d\d-\d\d\.csv$/), type: 'text/csv', text: expect.stringMatching(/^time,type,key_set,hops,reject\n\d{4}-.+Z,REPORT,public,3,\n$/) }] }]);
  await expectSoundLayout(page);
});

test('the heard-packet log downloads as CSV with its columns, and can be turned off', async ({ page }) => {
  await stubPlatform(page, { canShareFiles: false }); // a browser whose share sheet takes no files
  await page.addInitScript(() => {
    const make = URL.createObjectURL;
    URL.createObjectURL = (b: Blob | MediaSource) => { (window as unknown as { csv: Blob }).csv = b as Blob; return make.call(URL, b); };
  });
  await page.goto('/src/phone/?test#listen', { waitUntil: 'domcontentloaded' });
  await hearReport(page, 4444);
  const slot = await openSending(page);
  const keep = slot.getByLabel('Keep a log of packets heard (7 days)');
  await expect(keep).toBeChecked();
  const [file] = await Promise.all([page.waitForEvent('download'), slot.getByRole('button', { name: 'Download the log (CSV)' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^stratum-heard-\d{4}-\d\d-\d\d\.csv$/);
  expect(await page.evaluate(() => (window as unknown as { csv: Blob }).csv.text())).toMatch(/^time,type,key_set,hops,reject\n\d{4}-.+Z,REPORT,public,3,\n$/);
  await keep.uncheck();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openSending(page);
  await expect(keep).not.toBeChecked();
  await expectSoundLayout(page);
});
