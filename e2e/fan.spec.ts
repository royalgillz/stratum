// Fan-stop alert on the Listen tab, driven through the page by a synthetic microphone:
// steady noise (the fan) over a faint floor (the room), then the fan stops.
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, fakeMic, needs, test, type FakeMic } from './layout.ts';

needs('mediaDevices', 'AudioContext');
type Mic = { mic: FakeMic };

const STOPPED = 'FAN STOPPED: the air may stop moving. Check the fan and the vents, and move to moving air if you feel unwell. · LIVE';

/** The fan test log, from Settings (Listen and alerts): its CSV lines. */
async function fanLog(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByText('Fan test log (for testers)').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save fan log' }).click();
  const csv = readFileSync(await (await download).path(), 'utf8').split('\n');
  await page.keyboard.press('Escape');
  return csv;
}

for (const scheme of ['light', 'dark'] as const) {
  test(`${scheme}: a fan heard running, then stopped, raises the alert within 5 s`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: scheme });
    await fakeMic(page, { fan: true });
    await page.addInitScript(() => {
      const w = window as unknown as { buzz: unknown[] };
      w.buzz = [];
      Object.defineProperty(navigator, 'vibrate', { value: (p: unknown) => (w.buzz.push(p), true) });
    });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    const fan = page.locator('#fan');
    await expect(fan).toBeEmpty();
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(fan).toHaveText('Fan: listening for a steady fan · LIVE');
    await expect(fan).toHaveAttribute('role', 'status');
    await expect(fan).toHaveText('Fan: running · LIVE', { timeout: 30_000 });
    await expectSoundLayout(page);

    const stoppedAt = Date.now();
    await page.evaluate(() => (window as unknown as Mic).mic.fan(false));
    await expect(fan).toHaveText(STOPPED, { timeout: 5_000 });
    expect(Date.now() - stoppedAt).toBeLessThanOrEqual(5_000);
    expect(await page.evaluate(() => (window as unknown as { buzz: unknown[] }).buzz)).toHaveLength(1);
    await expect(page.locator('#alertBannerDo')).toHaveText('Do now: Check the fan and the vents. Move to moving air if you feel unwell.');

    // The alert reads as an alert, fits the screen and keeps the hum line above it.
    const s = await fan.evaluate((e) => {
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      return { right: r.right, weight: Number(cs.fontWeight), color: cs.color, bg: getComputedStyle(document.body).backgroundColor, below: document.getElementById('dev')!.getBoundingClientRect().bottom <= r.top };
    });
    expect(s.right).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(s.weight).toBeGreaterThanOrEqual(700);
    expect(s.color).not.toBe(s.bg);
    expect(s.below).toBe(true);
    const csv = await fanLog(page);
    // The first line says how the file was made: the microphone open, its sample rate and echo cancellation.
    expect(csv[0]).toMatch(/^# version=[^;]+; target=browser tab; sample_rate_hz=\d*; context_rate_hz=\d+; measured_rate_hz=\d*; echo_cancellation=\w*; microphone=[^;]*; wake_lock=(held|refused|missing); warnings=/);
    expect(csv[1]).toBe('time,t_s,level_db,baseline_db,floor_db,running_db,steady,state');
    expect(csv.at(-1)).toMatch(/,STOPPED$/);
    await expectSoundLayout(page);

    // A muted microphone gives no readings: listening pauses, and the fan line waits instead of keeping the old state.
    await page.evaluate(() => (window as unknown as Mic).mic.silence(true));
    await expect(page.locator('#tier')).toHaveText('PAUSED', { timeout: 5_000 });
    await expect(page.locator('#state')).toHaveText('Not listening');
    await expect(fan).toHaveText('Fan: paused');
    await expect(fan).not.toHaveClass('STOPPED');
    await expectSoundLayout(page);
  });
}

test('the in-world hum alone is not a fan, and a hum cut is not a fan stop', async ({ page }) => {
  test.setTimeout(90_000);
  await fakeMic(page, { hum: true });
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
  const fan = page.locator('#fan');
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(fan).toHaveText('Fan: listening for a steady fan · LIVE');
  await page.waitForTimeout(15_000); // past the 10 s a steady sound needs to count as a fan
  await page.evaluate(() => (window as unknown as Mic).mic.hum(false));
  await page.waitForTimeout(6_000); // past the 5 s mark for a stop
  await expect(fan).toHaveText('Fan: listening for a steady fan · LIVE');
  const rows = (await fanLog(page)).slice(2); // after the # line and the header
  expect(rows.length).toBeGreaterThan(150);
  expect(new Set(rows.map((r) => r.split(',').at(-1)))).toEqual(new Set(['LISTENING']));
});
