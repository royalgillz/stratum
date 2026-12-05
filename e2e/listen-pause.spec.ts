// Not hearing is not a reading: a silenced, muted or stopped microphone, interrupted sound or a hidden page shows
// PAUSED (never NO HUM) and pauses the fan line, with Resume listening on the button; on hearing again a gap line and
// the listening log say what was missed. Driven by a synthetic microphone and Playwright's clock. A planned close while
// this phone plays is never a gap. On an iPhone (stubbed: nothing here runs on one), Listen says what stops with the
// screen locked and when the screen may lock, and each saved CSV goes to the share sheet with a # line first.
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, fakeMic, IPHONE_APP, IPHONE_TAB, needs, stubbed, stubPlatform, test, type FakeMic, type PlatformStub } from './layout.ts';

type W = { mic: FakeMic; ctx: AudioContext; tiers: string[]; testApp: EventTarget };

/** The district's hum over a faint room (fakeMic); every #tier text is kept; the app's audio context is on window. */
async function setup(page: Page) {
  await page.clock.install();
  await fakeMic(page, { hum: true });
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.tiers = [];
    document.addEventListener('DOMContentLoaded', () => {
      const el = document.getElementById('tier')!;
      new MutationObserver(() => w.tiers.push(el.textContent!)).observe(el, { childList: true, characterData: true, subtree: true });
    });
    const add = EventTarget.prototype.addEventListener; // keeps the app, to feed it readings with a tier
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
      if (type === 'reading') w.testApp = this;
      return add.call(this, type, ...rest);
    };
    const AC = AudioContext;
    window.AudioContext = class extends AC { constructor(o?: AudioContextOptions) { super(o); w.ctx ??= this; } }; // only the app's: fakeMic keeps the browser's own
  });
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
}

const silence = (page: Page, on: boolean) => page.evaluate((on) => (window as unknown as W).mic.silence(on), on);
const tiers = (page: Page) => page.evaluate(() => (window as unknown as W).tiers);
const opens = (page: Page) => page.evaluate(() => (window as unknown as W).mic.opens);
/** What the browser does to a track: sets `muted` or `readyState` and fires the event. */
const trackSays = (page: Page, prop: 'muted' | 'readyState', value: boolean | string, event: string) => page.evaluate(([prop, value, event]) => {
  const t = (window as unknown as W).mic.track;
  Object.defineProperty(t, prop, { configurable: true, get: () => value });
  t.dispatchEvent(new Event(event as string));
}, [prop, value, event] as const);
const setHidden = (page: Page, hidden: boolean) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

async function saveLog(page: Page) {
  const more = page.locator('#gapMore');
  if (!(await more.evaluate((e: HTMLDetailsElement) => e.open))) await page.getByText('Listening log', { exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save listening log' }).click();
  return readFileSync(await (await download).path(), 'utf8').split('\n');
}

const NOT_HEARD = /^Listening stopped (.+), resumed (.+) \(26\smin\snot\sheard\) · LIVE$/;
/** The toggle while listening: Stop listening once the app can stop the microphone, else a pressed Listening. */
const ON = /^(Stop listening|Listening)$/;

test.describe('a microphone that stops', () => {
  needs('mediaDevices', 'AudioContext');

  test('a silenced microphone shows PAUSED and Resume listening, never NO HUM; the fan line waits; the gap is shown and logged', async ({ page }) => {
    test.setTimeout(90_000);
    await setup(page);
    const tier = page.locator('#tier'), dev = page.locator('#dev'), gap = page.locator('#gap'), btn = page.locator('#listenBtn'), fan = page.locator('#fan');
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(tier).toHaveText('Calibrating…', { timeout: 15_000 });
    await expect(btn).toHaveText(ON);
    await expect(btn).not.toHaveAttribute('aria-pressed'); // its label says the state; never natively disabled
    await expect(fan).toHaveText(/ · LIVE$/);

    await silence(page, true); // what Android gives a page in the background, or a microphone taken by a call
    await expect(tier).toHaveText('PAUSED', { timeout: 6_000 });
    await expect(page.locator('#state')).toHaveText('Not listening');
    await expect(page.getByRole('list', { name: 'Status' })).toContainText('Paused');
    await expect(dev).toHaveText(/^Stopped .+\. Reason: microphone silenced\.$/);
    await expect(tier).toHaveAttribute('role', 'status');
    await expect(btn).toHaveText('Resume listening');
    await expect(btn).toBeEnabled();
    await expect(fan).toHaveText('Fan: paused');
    await page.waitForTimeout(3_000); // the tracker and the fan watch are not fed the silence, so nothing replaces PAUSED
    await expect(tier).toHaveText('PAUSED');
    await expect(fan).toHaveText('Fan: paused');
    await expect(gap).toBeHidden();
    await expectSoundLayout(page);

    await page.clock.fastForward('26:00');
    await silence(page, false);
    await expect(page.locator('#gapText')).toHaveText(NOT_HEARD);
    const [, from, to] = NOT_HEARD.exec((await page.locator('#gapText').textContent())!)!;
    expect(from).not.toBe(to);
    await expect(btn).toHaveText(ON);
    await expect(btn).toHaveAttribute('data-act', 'stop');
    await expect(tier).toHaveText('Calibrating…', { timeout: 10_000 }); // the hum is heard again
    await expect(fan).toHaveText('Fan: listening for a steady fan · LIVE');
    expect((await tiers(page)).join(' | ')).not.toContain('NO HUM'); // the tier reads "○ NO HUM", so match inside each text
    await expectSoundLayout(page);

    const csv = await saveLog(page);
    expect(csv[0]).toMatch(/^# version=[^;]+; target=browser tab; sample_rate_hz=\d*; context_rate_hz=\d+; measured_rate_hz=\d*; echo_cancellation=\w*; microphone=[^;]*; wake_lock=(held|refused|missing); warnings=/);
    expect(csv[1]).toBe('stopped,resumed,minutes_paused,reason,sound_heard,notice_asked,notice_posted');
    expect(csv.slice(2)).toEqual([expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z,\d{4}-\d\d-\d\dT[\d:.]+Z,26\.\d,microphone silenced,no,,$/)]);
    await expectSoundLayout(page);
  });

  test('a hidden page that still gets sound pauses only the hum; the gap line outlasts tier changes until seen for 60 s or tapped; the log survives a reload', async ({ page }) => {
    test.setTimeout(90_000);
    await setup(page);
    const tier = page.locator('#tier'), gap = page.locator('#gap');
    await setHidden(page, true); // before listening there is nothing to pause
    await setHidden(page, false);
    await expect(tier).toHaveText('Not listening yet');

    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(tier).toHaveText('Calibrating…', { timeout: 15_000 });
    await setHidden(page, true); // screen off, or another app in front; here the microphone still gets sound, as on a laptop
    await expect(tier).toHaveText('PAUSED');
    await expect(page.locator('#dev')).toHaveText(/^Stopped .+\. Reason: screen off or app in background\.$/);
    await page.waitForTimeout(500); // sound keeps arriving: packets are still decoded, so the line will not say "not heard"
    // 26 min on, and paused there: no real second counts toward the line's 60 s on screen, only runFor's below.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 26 * 60_000));
    await setHidden(page, false);
    await expect(page.locator('#gapText')).toHaveText(/^Hum not checked (.+) to (.+) \(26\smin\) · LIVE$/);
    await expect(gap).toBeVisible();
    await expectSoundLayout(page);

    // Tier changes do not clear it (after a gap the tier starts again at GREEN).
    const reading = (t: string) => page.evaluate((t) => (window as unknown as W).testApp.dispatchEvent(new CustomEvent('reading', { detail: { t: 0, state: 'LIVE', snrDb: 20, label: 'LIVE', tier: t, deviationMHz: -10 } })), t);
    for (const t of ['GREEN', 'AMBER', 'RED', 'GREEN']) await reading(t);
    await expect(gap).toBeVisible();
    // Gone once it has been on screen for 60 s (on a small screen Start listening scrolled the page: back to it first).
    await gap.scrollIntoViewIfNeeded();
    // The app counts a second only once its IntersectionObserver has said the line is on screen. One made now reports
    // in the same task as the app's, so once it has, the app's has too.
    await gap.evaluate((el) => new Promise<void>((on) => new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); on(); } }).observe(el)));
    await page.clock.runFor(58_000);
    await expect(gap).toBeVisible();
    await page.clock.runFor(3_000);
    await expect(gap).toBeHidden();
    await page.clock.resume();

    // A tap hides it at once.
    await setHidden(page, true);
    await setHidden(page, false);
    await expect(gap).toBeVisible();
    await gap.click();
    await expect(gap).toBeHidden();

    await page.reload({ waitUntil: 'domcontentloaded' });
    const csv = await saveLog(page);
    expect(csv).toHaveLength(4); // the # line, the header and two gaps
    expect(csv[0]).toMatch(/; microphone=none; wake_lock=not asked; /); // after a reload, before listening
    expect(csv[2]).toMatch(/,26\.\d,screen off or app in background,yes,,$/);
    expect(csv[3]).toMatch(/,0\.\d,screen off or app in background,(yes|no),,$/);
    await expectSoundLayout(page);
  });

  test('interrupted sound, a muted track and a stopped microphone pause with no audio arriving; Resume listening opens the microphone again', async ({ page }) => {
    test.setTimeout(90_000);
    await setup(page);
    const tier = page.locator('#tier'), dev = page.locator('#dev'), btn = page.locator('#listenBtn'), gapText = page.locator('#gapText');
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(tier).toHaveText('Calibrating…', { timeout: 15_000 });

    // The browser stops the sound (a call): no blocks arrive at all, and the state change alone pauses.
    await page.evaluate(() => (window as unknown as W).ctx.suspend());
    await expect(tier).toHaveText('PAUSED');
    await expect(dev).toHaveText(/^Stopped .+\. Reason: sound interrupted \(a call or the browser\)\.$/);
    await expectSoundLayout(page);
    await page.getByRole('button', { name: 'Resume listening' }).click();
    await expect(gapText).toHaveText(/^Listening stopped .+ \(\d+\ss\snot\sheard\) · LIVE$/);
    await expect(btn).toHaveText(ON);
    expect(await opens(page)).toBe(1); // starting the sound again was enough

    // A muted track pauses at once, before 2 s of silence.
    await silence(page, true);
    await trackSays(page, 'muted', true, 'mute');
    await expect(tier).toHaveText('PAUSED', { timeout: 1_000 });
    await expect(dev).toHaveText(/Reason: microphone silenced\.$/);
    await trackSays(page, 'muted', false, 'unmute');
    await silence(page, false);
    await expect(btn).toHaveText(ON);

    // A stopped microphone: Resume listening opens a new one, and the hum is heard again.
    await silence(page, true);
    await trackSays(page, 'readyState', 'ended', 'ended');
    await expect(tier).toHaveText('PAUSED', { timeout: 1_000 });
    await expect(dev).toHaveText(/Reason: microphone stopped\.$/);
    await expect(btn).toHaveText('Resume listening');
    await page.clock.fastForward('09:26:00');
    await btn.click();
    await expect(btn).toHaveText(ON, { timeout: 10_000 });
    expect(await opens(page)).toBe(2);
    await expect(gapText).toHaveText(/ \(9\sh\s26\smin\snot\sheard\) · LIVE$/);
    // The duration never breaks across lines, even on the narrowest screen (200% zoom).
    const lines = await gapText.evaluate((e) => {
      const n = e.firstChild!, s = n.textContent!, r = document.createRange();
      r.setStart(n, s.indexOf('('));
      r.setEnd(n, s.indexOf('min') + 3);
      return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size;
    });
    expect(lines).toBe(1);
    await expect(tier).toHaveText('Calibrating…', { timeout: 10_000 });
    expect((await tiers(page)).join(' | ')).not.toContain('NO HUM'); // the tier reads "○ NO HUM", so match inside each text
    await expectSoundLayout(page);
  });
});

/** Keeps the app on window (no microphone needed), to send it the events the send path and the tracker emit. */
const keepApp = (page: Page) => page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
    if (type === 'reading') (window as unknown as W).testApp = this;
    return add.call(this, type, ...rest);
  };
});
/** The `i`th file sent to the share sheet (an iPhone saves through it), as lines. */
const shared = async (page: Page, i = 0) => {
  await expect.poll(async () => (await stubbed(page)).shared.length).toBeGreaterThan(i);
  const { files } = (await stubbed(page)).shared[i];
  return { name: files[0].name, type: files[0].type, lines: files[0].text.split('\n') };
};

// A planned close while this phone plays a message (never PAUSED, a gap or a notice; logged as sending) runs the real
// send path in self-hear.spec.ts.

for (const [where, stub, lock, chip, target, screenOn] of [
  ['a Safari tab', IPHONE_TAB, 'Safari may keep listening with the screen locked; not yet tested on an iPhone.', 'Ready offline while you open STRATUM and tap in it at least once a week', 'Safari tab', true],
  // A granted wake lock may not hold in the Home Screen app before iOS 18.4: Settings does not promise it.
  ['the Home Screen app', IPHONE_APP, 'Listening stops when you lock the screen or leave STRATUM; it says PAUSED when you come back. Not yet tested on an iPhone.', 'Ready offline', 'Home Screen app', false],
] as const satisfies readonly (readonly [string, PlatformStub, string, string, string, boolean])[]) {
  test(`on an iPhone, in ${where}: what stops with the screen locked, the offline chip, and each CSV through the share sheet with its # line`, async ({ page }) => {
    await stubPlatform(page, stub);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#lockLine')).toHaveText(lock);
    await expect(page.locator('#lockLine')).toBeVisible();
    await expect(page.locator('#chipOffline')).toHaveText(chip);
    await expect(page.locator('#awakeLine')).toBeHidden(); // not listening: nothing to keep awake
    await expectSoundLayout(page);

    await page.getByText('Listening log', { exact: true }).click();
    await page.getByRole('button', { name: 'Save listening log' }).click();
    const log = await shared(page);
    expect(log.name).toMatch(/^stratum-listening-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.csv$/);
    expect(log.type).toBe('text/csv');
    expect(log.lines[0]).toMatch(new RegExp(`^# version=[^;]+; target=${target}; sample_rate_hz=; context_rate_hz=; measured_rate_hz=; echo_cancellation=; microphone=none; wake_lock=not asked; warnings=$`));
    expect(log.lines[1]).toBe('stopped,resumed,minutes_paused,reason,sound_heard,notice_asked,notice_posted');

    // Settings, Listen: no Vibrate row, what an iPhone does instead, and the readings log for device runs.
    await page.getByRole('button', { name: 'Settings' }).click();
    const section = page.getByRole('region', { name: 'Listen and alerts' });
    await expect(section).toContainText('This phone cannot buzz for STRATUM in the browser.');
    await section.getByText('What will I feel?').click();
    await expect(section.locator('#feelMore')).toContainText('On an iPhone or iPad the screen flashes, the banner shows and a screen reader reads the alert out; with Alert sound on, a tone plays in place of the buzz. Not yet tested on an iPhone.');
    await expect(section).toContainText('On an iPhone or iPad the tone is meant to play through Silent mode from iOS 17. Not yet tested on an iPhone.'); // under Alert sound
    if (screenOn) await expect(section.locator('#screenOn')).toHaveText('The screen stays on while listening. Not yet tested on an iPhone.');
    else await expect(section.locator('#screenOn')).toBeHidden();
    await section.getByText('Readings log (for testers)').click();
    await expect(section).toContainText('Held in memory only, gone when the page closes.');
    await expectSoundLayout(page);
    await section.getByRole('button', { name: 'Save readings' }).click();
    const readings = await shared(page, 1);
    expect(readings.name).toMatch(/^stratum-readings-.+\.csv$/);
    expect(readings.lines[0]).toMatch(/^# version=/);
    expect(readings.lines[1]).toBe('time,state,snr_db,hz,blocks,silent_blocks');
  });
}

test('on other phones Listen says nothing about a locked screen, and the offline chip is as before', async ({ page }) => {
  await stubPlatform(page, { audioSession: false });
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#lockLine')).toBeHidden();
  await expect(page.locator('#chipOffline')).toHaveText('Ready offline');
});

test.describe('the microphone warnings', () => {
  needs('mediaDevices', 'AudioContext');
  test('show in the card under Start while listening, not under the processing line, and go when listening stops', async ({ page }) => {
    await keepApp(page);
    await fakeMic(page);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      const app = (window as unknown as { testApp: { micReport(): { warnings: string[] } } }).testApp, own = app.micReport.bind(app);
      app.micReport = () => ({ ...own(), warnings: ['A Bluetooth microphone is in use (earbuds or a headset).'] });
    });
    const warn = page.locator('#micWarn');
    await expect(warn).toBeHidden(); // not listening: the report is not shown
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(warn).toHaveText('A Bluetooth microphone is in use (earbuds or a headset).');
    await expect(warn).toBeVisible();
    await expect(page.locator('#micinfo')).not.toContainText('Bluetooth');
    await expectSoundLayout(page);
    await page.getByRole('button', { name: 'Stop listening' }).click();
    await expect(warn).toBeHidden();
  });
});

test('a browser that gives no microphone on an https page: on an iPhone, open this page in Safari', async ({ page }) => {
  await stubPlatform(page, IPHONE_TAB);
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(page.locator('#tier')).toHaveText('Not listening. This browser does not give STRATUM the microphone: open this page in Safari. Not yet tested on an iPhone.');
  await expect(page.getByRole('button', { name: 'Start listening' })).toBeEnabled();
  await expectSoundLayout(page);
});

test.describe('listening on an iPhone (stubbed, with a synthetic microphone)', () => {
  needs('mediaDevices', 'AudioContext');

  test('a microphone refused after it had opened says to close STRATUM fully and open it again', async ({ page }) => {
    await fakeMic(page);
    await page.addInitScript(() => { MediaDevices.prototype.getUserMedia = () => Promise.reject(new DOMException('refused', 'NotAllowedAfterOpen')); });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.locator('#tier')).toHaveText('Not listening. This phone refused the microphone after it had opened. Close STRATUM fully and open it again. Not yet tested on an iPhone.');
  });

  test('in the Home Screen app a granted wake lock is not trusted: Listen says to set Auto-Lock to Never, the CSV says held-unconfirmed', async ({ page }) => {
    await stubPlatform(page, IPHONE_APP);
    await fakeMic(page);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    const awake = page.locator('#awakeLine');
    await expect(awake).toBeHidden(); // not listening yet
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(awake).toHaveText('Before iOS 18.4 the Home Screen app cannot keep the screen on: set Auto-Lock to Never while listening. Not yet tested on an iPhone.');
    expect((await stubbed(page)).wakeLocks).toBe(1); // asked for all the same: from iOS 18.4 it holds
    await expectSoundLayout(page);
    await page.getByText('Listening log', { exact: true }).click();
    await page.getByRole('button', { name: 'Save listening log' }).click();
    const { lines } = await shared(page);
    expect(lines[0]).toMatch(/; target=Home Screen app; .*; wake_lock=held-unconfirmed; /);
    await page.getByRole('button', { name: 'Stop listening' }).click();
    await expect(awake).toBeHidden();
  });

  test('a refused wake lock: Listen says the screen may lock and to set Auto-Lock to Never; the readings log saves it with the readings', async ({ page }) => {
    test.setTimeout(60_000);
    await stubPlatform(page, { ...IPHONE_TAB, wakeLock: 'refused' });
    await fakeMic(page, { hum: true });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Start listening' }).click();
    const awake = page.locator('#awakeLine');
    await expect(awake).toHaveText('This iPhone or iPad may lock its screen and stop listening: set Auto-Lock to Never while listening. Not yet tested on an iPhone.');
    await expect(awake).toBeVisible();
    expect((await stubbed(page)).wakeLocks).toBe(1);
    await expect(page.locator('#tier')).toHaveText('Calibrating…', { timeout: 15_000 });
    await page.waitForTimeout(2_000);
    await expectSoundLayout(page);

    await page.getByRole('button', { name: 'Settings' }).click();
    const section = page.getByRole('region', { name: 'Listen and alerts' });
    await section.getByText('What will I feel?').click();
    await expect(section.locator('#screenOn')).toBeHidden(); // refused: the screen does not stay on
    await section.getByText('Readings log (for testers)').click();
    await section.getByRole('button', { name: 'Save readings' }).click();
    const { lines } = await shared(page);
    expect(lines[0]).toMatch(/^# version=[^;]+; target=Safari tab; sample_rate_hz=\d*; context_rate_hz=\d+; measured_rate_hz=\d*; echo_cancellation=\w*; microphone=[^;]*; wake_lock=refused; warnings=/);
    expect(lines[1]).toBe('time,state,snr_db,hz,blocks,silent_blocks');
    expect(lines.length).toBeGreaterThan(3);
    for (const l of lines.slice(2)) expect(l).toMatch(/^[\d\-T:.]+Z,(LISTENING|CALIBRATING|NO_HUM|LIVE|GREEN|AMBER|RED),(-?\d+\.\d)?,(\d+\.\d{4})?,\d+,\d+$/); // blocks counted by the microphone path
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Stop listening' }).click();
    await expect(awake).toBeHidden();
  });
});
