// Not hearing is not a reading: a silenced, muted or stopped microphone, interrupted sound or a hidden page shows
// PAUSED (never NO HUM) and pauses the fan line, with Resume listening on the button; on hearing again a gap line and
// the listening log say what was missed. Driven by a synthetic microphone and Playwright's clock.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectSoundLayout } from './layout.ts';

type W = { silence(on: boolean): void; track: MediaStreamTrack; ctx: AudioContext; opens: number; tiers: string[]; testApp: EventTarget };

/** The district's hum over a faint room; silence(true) gives digital silence; every #tier text is kept; the app's audio context and the latest microphone track are on window. */
async function setup(page: Page) {
  await page.clock.install();
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.tiers = [];
    w.opens = 0;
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
    window.AudioContext = class extends AC { constructor(o?: AudioContextOptions) { super(o); w.ctx ??= this; } }; // only the app's
    MediaDevices.prototype.getUserMedia = async () => {
      w.opens++;
      const c = new AC();
      await c.resume();
      const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0, s = 1; i < d.length; i++) d[i] = ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.2;
      const noise = new AudioBufferSourceNode(c, { buffer: buf, loop: true });
      const mic = new GainNode(c, { gain: 1 }), out = c.createMediaStreamDestination();
      noise.connect(new GainNode(c, { gain: 0.003 })).connect(mic);
      for (const [hz, gain] of [[400, 0.03], [800, 0.06]]) {
        const o = new OscillatorNode(c, { frequency: hz });
        o.connect(new GainNode(c, { gain })).connect(mic);
        o.start();
      }
      mic.connect(out);
      noise.start();
      w.silence = (on) => { mic.gain.value = on ? 0 : 1; };
      w.track = out.stream.getAudioTracks()[0];
      return out.stream;
    };
  });
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
}

const silence = (page: Page, on: boolean) => page.evaluate((on) => (window as unknown as W).silence(on), on);
const tiers = (page: Page) => page.evaluate(() => (window as unknown as W).tiers);
const opens = (page: Page) => page.evaluate(() => (window as unknown as W).opens);
/** What the browser does to a track: sets `muted` or `readyState` and fires the event. */
const trackSays = (page: Page, prop: 'muted' | 'readyState', value: boolean | string, event: string) => page.evaluate(([prop, value, event]) => {
  const t = (window as unknown as W).track;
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
  expect(csv[0]).toBe('stopped,resumed,minutes_paused,reason,sound_heard');
  expect(csv.slice(1)).toEqual([expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z,\d{4}-\d\d-\d\dT[\d:.]+Z,26\.\d,microphone silenced,no$/)]);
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
  await page.clock.fastForward('26:00');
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
  await page.clock.runFor(58_000);
  await expect(gap).toBeVisible();
  await page.clock.runFor(3_000);
  await expect(gap).toBeHidden();

  // A tap hides it at once.
  await setHidden(page, true);
  await setHidden(page, false);
  await expect(gap).toBeVisible();
  await gap.click();
  await expect(gap).toBeHidden();

  await page.reload({ waitUntil: 'domcontentloaded' });
  const csv = await saveLog(page);
  expect(csv).toHaveLength(3);
  expect(csv[1]).toMatch(/,26\.\d,screen off or app in background,yes$/);
  expect(csv[2]).toMatch(/,0\.\d,screen off or app in background,(yes|no)$/);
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
