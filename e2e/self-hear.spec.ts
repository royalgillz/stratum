// The self-hear check: while listening, the phone's own decoder hearing its own send says so; not hearing it gives a
// volume hint; not listening says "not checked". Never counted as delivery or as a relay. CI has no speaker or real
// microphone, so the ?test seam plays the loopback: the bytes of the send are fed back in as the sound ends.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, fakeMic, needs, test } from './layout.ts';

needs('mediaDevices', 'AudioContext'); // every test sends, and listens

/** Keeps the app object (it gets a 'packet' listener) so a test can feed a send's own bytes back in. */
const hookApp = (page: Page) => page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
    const w = window as unknown as { app?: EventTarget };
    if (type === 'packet' && !w.app) w.app = this;
    return add.call(this, type, ...rest);
  };
});
/** From now on, each own send is heard by this phone's own decoder as it ends (a speaker the microphone can hear). */
const loopback = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { app: EventTarget; phoneTest: { hear(b: number[]): Promise<void> } };
  w.app.addEventListener('sent', (e) => void w.phoneTest.hear([...(e as CustomEvent<{ bytes: Uint8Array }>).detail.bytes]));
});

async function setUp(page: Page, listen: boolean) {
  await fakeMic(page);
  await hookApp(page);
  await page.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Create a family' }).click();
  await expect(page.getByRole('button', { name: 'Leave family' })).toBeVisible();
  if (listen) {
    await page.getByRole('tab', { name: 'Listen' }).click();
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.locator('#relayCount')).toHaveText('Passed on 0 messages this session · LIVE', { timeout: 15_000 }); // the microphone is open
  }
  await page.getByRole('tab', { name: 'Report' }).click();
  await page.getByRole('radio', { name: '2', exact: true }).check();
  await page.getByRole('radio', { name: 'C', exact: true }).check();
}

async function sendOk(page: Page) {
  await page.getByRole('button', { name: 'I am OK' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send now' }).click();
  await expect(page.locator('#sent')).toContainText('Played your OK out loud', { timeout: 15_000 });
}

test('a phone that hears its own send says so, and does not count it as a relay', async ({ page }) => {
  await setUp(page, true);
  await loopback(page);
  await sendOk(page);
  const sent = page.locator('#sent');
  await expect(sent).toContainText('Your phone heard its own send.', { timeout: 10_000 });
  await expect(sent).not.toContainText(/relayed|Heard by/);
  await expectSoundLayout(page);
});

test('a phone that does not hear its own send says to check the volume, silent mode or Bluetooth', async ({ page }) => {
  await setUp(page, true);
  await sendOk(page);
  await expect(page.locator('#sent')).toContainText('Your phone did not hear its own send: check the volume, silent mode or Bluetooth.', { timeout: 10_000 });
  await expectSoundLayout(page);
});

test('not listening, or the check turned off in Settings: "not checked", never a guess', async ({ page }) => {
  await setUp(page, false);
  await loopback(page);
  await sendOk(page);
  const sent = page.locator('#sent');
  await expect(sent).toContainText('Not checked whether your phone heard its own send: it checks only while listening.');
  await expect(sent).not.toContainText('heard its own send.');

  await page.getByRole('button', { name: 'Settings' }).click();
  const check = page.getByRole('region', { name: 'Sending and passing on' }).getByLabel('Check that this phone hears its own send');
  await expect(check).toBeChecked(); // on by default
  await check.uncheck();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Listen' }).click();
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(page.locator('#relayCount')).toHaveText('Passed on 0 messages this session · LIVE', { timeout: 15_000 });
  await page.getByRole('tab', { name: 'Report' }).click();
  await sendOk(page);
  await expect(sent).toContainText('Not checked whether your phone heard its own send');
  await expectSoundLayout(page);
});
