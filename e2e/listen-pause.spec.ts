// Not hearing is not a reading: a silenced microphone or a hidden page shows PAUSED (never NO HUM), and on
// hearing again a gap line and the listening log say what was missed. Driven by a synthetic microphone.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectSoundLayout } from './layout.ts';

type W = { mute(): void; unmute(): void; jump(ms: number): void; tiers: string[]; testApp: EventTarget };

/** The district's hum over a faint room, with mute() for digital silence; Date.now can jump ahead; every #tier text is kept. */
async function setup(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as W;
    const now = Date.now;
    let skew = 0;
    Date.now = () => now() + skew;
    w.jump = (ms) => { skew += ms; };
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
    MediaDevices.prototype.getUserMedia = async () => {
      const c = new AudioContext();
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
      w.mute = () => { mic.gain.value = 0; };
      w.unmute = () => { mic.gain.value = 1; };
      return out.stream;
    };
  });
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
}

const call = (page: Page, fn: 'mute' | 'unmute') => page.evaluate((f) => (window as unknown as W)[f](), fn);
const jump = (page: Page, ms: number) => page.evaluate((m) => (window as unknown as W).jump(m), ms);
const tiers = (page: Page) => page.evaluate(() => (window as unknown as W).tiers);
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

const GAP = /^Listening stopped (.+), resumed (.+) \(26 min not heard\) · LIVE$/;

test('a silenced microphone shows PAUSED, never NO HUM, and the gap is shown and logged when it hears again', async ({ page }) => {
  test.setTimeout(90_000);
  await setup(page);
  const tier = page.locator('#tier'), dev = page.locator('#dev'), gap = page.locator('#gap');
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(tier).toHaveText('Calibrating…', { timeout: 15_000 });

  await call(page, 'mute'); // what Android gives a page in the background, or a microphone taken by a call
  await expect(tier).toHaveText('PAUSED: not listening', { timeout: 6_000 });
  await expect(dev).toHaveText(/^Stopped .+\. Reason: microphone silenced\.$/);
  await expect(tier).toHaveAttribute('role', 'status');
  await page.waitForTimeout(3_000); // the tracker is not fed the silence, so nothing replaces PAUSED
  await expect(tier).toHaveText('PAUSED: not listening');
  await expect(gap).toBeHidden();
  await expectSoundLayout(page);

  await jump(page, 26 * 60_000);
  await call(page, 'unmute');
  await expect(gap).toHaveText(GAP);
  const [, from, to] = GAP.exec((await gap.textContent())!)!;
  expect(from).not.toBe(to);
  await expect(tier).toHaveText('Calibrating…', { timeout: 10_000 }); // the hum is heard again
  expect(await tiers(page)).not.toContain('NO HUM');
  await expectSoundLayout(page);

  const csv = await saveLog(page);
  expect(csv[0]).toBe('stopped,resumed,minutes_not_heard,reason');
  expect(csv.slice(1)).toEqual([expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z,\d{4}-\d\d-\d\dT[\d:.]+Z,26\.\d,microphone silenced$/)]);
  await expectSoundLayout(page);
});

test('a hidden page shows PAUSED; the gap line stays until the tier changes, and the log is kept across a reload', async ({ page }) => {
  test.setTimeout(90_000);
  await setup(page);
  const tier = page.locator('#tier'), gap = page.locator('#gap');
  await setHidden(page, true); // before listening there is nothing to pause
  await setHidden(page, false);
  await expect(tier).toHaveText('Not listening yet');

  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(tier).toHaveText('Calibrating…', { timeout: 15_000 });
  await setHidden(page, true); // screen off, or another app in front
  await expect(tier).toHaveText('PAUSED: not listening');
  await expect(page.locator('#dev')).toHaveText(/^Stopped .+\. Reason: screen off or app in background\.$/);
  await jump(page, 26 * 60_000);
  await setHidden(page, false);
  await expect(gap).toHaveText(GAP);
  await expect(gap).toBeVisible();
  await expectSoundLayout(page);

  // The first tier heard after the gap keeps the line; the next change hides it.
  const reading = (t: string) => page.evaluate((t) => (window as unknown as W).testApp.dispatchEvent(new CustomEvent('reading', { detail: { t: 0, state: 'LIVE', snrDb: 20, label: 'LIVE', tier: t, deviationMHz: -10 } })), t);
  await reading('GREEN');
  await reading('GREEN');
  await expect(gap).toBeVisible();
  await reading('AMBER');
  await expect(gap).toBeHidden();

  await page.reload({ waitUntil: 'domcontentloaded' });
  const csv = await saveLog(page);
  expect(csv).toHaveLength(2);
  expect(csv[1]).toMatch(/,26\.\d,screen off or app in background$/);
  await expectSoundLayout(page);
});
