import { expect, type Page } from '@playwright/test';
import { encode, TYPES, type EncodeInput } from '../src/core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../src/core/packet/keys.ts';
import { packetText, readPacketText } from '../src/core/ptext/ptext.ts';
import { HEARD_YOU, replyMessage } from '../src/phone/codebook.ts';
import { qrSvg } from '../src/phone/qr-encode.ts';
import { expectSoundLayout, fakeCamera, IPHONE_APP, IPHONE_TAB, needs, noDetector, stubPlatform, test } from './layout.ts';

// Codes (6C): the last send shown as a code or a QR code, and a code typed or scanned from another phone, shown on
// Report only and marked typed, never as a hearing.

interface Seen { sent: number[][]; played: number[][]; packet: number; arrival: number }
/** Keeps what the app does on window.seen: each own message sent (`sent`), each packet queued to play, a message or
 *  one passed on (`played`, through app.send), and each `packet` and `arrival` event. */
const keepEvents = (page: Page) => page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  type App = EventTarget & { send(b: Uint8Array, ...o: unknown[]): unknown };
  const w = window as unknown as { app?: App; seen: Seen };
  w.seen = { sent: [], played: [], packet: 0, arrival: 0 };
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
    if (type === 'packet' && !w.app) {
      const app = this as App, send = app.send;
      w.app = app;
      app.send = function (this: App, b: Uint8Array, ...o: unknown[]) { w.seen.played.push([...b]); return send.call(this, b, ...o); };
      add.call(this, 'sent', (e) => w.seen.sent.push([...(e as CustomEvent<{ bytes: Uint8Array }>).detail.bytes]));
      add.call(this, 'packet', () => w.seen.packet++);
      add.call(this, 'arrival', () => w.seen.arrival++);
    }
    return add.call(this, type, ...rest);
  };
});
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen);
const hear = (page: Page, b: number[]) => page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), b);

/** Creates a family on the Family tab: its key set, as another family phone derives it, and a member number that is
 *  not this phone's (77, or 78 when this phone drew 77). */
async function family(page: Page) {
  await page.getByRole('tab', { name: 'Family' }).click();
  await page.getByRole('button', { name: 'Create a family' }).click();
  const words = (await page.locator('.words').textContent())!.trim();
  const own = await page.evaluate(() => Number(localStorage.getItem('stratum.member')));
  return { keys: (await deriveKeys(words, 'family')) as KeySet, them: own === 77 ? 78 : 77 };
}
const now = () => Math.floor(Date.now() / 60000);
let nonce = 0x51e0c0; // a fresh one for each packet: the decoder's seen-set takes a repeat for the same packet
/** A packet another phone sent, and its code. */
async function packet(keys: KeySet, o: Omit<Partial<EncodeInput>, 'payload'> & { payload?: Partial<EncodeInput['payload']> } = {}) {
  const bytes = await encode(keys, { type: TYPES.NEED, minute: now(), nonce: nonce++, hops: 3, ...o, payload: { member: 77, code: 0x20, level: 2, sector: 1, flags: 0, value: 3, ...o.payload } });
  return { bytes, code: packetText(bytes) };
}
/** Types `code` under "Code from another phone" and presses Enter code. */
async function enter(page: Page, code: string) {
  await page.getByLabel('Code from another phone').fill(code);
  await page.getByRole('button', { name: 'Enter code' }).click();
}
const TYPED = '#typed';

test('a code from another phone shows on Report only, marked typed, not heard: never on Family, Listen or Odds', async ({ page }) => {
  await keepEvents(page);
  await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
  const { keys, them } = await family(page);
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.getByText('When sound cannot carry a message, the phone that sent it can show it as a code. Codes stop working after 24 h.')).toBeVisible();
  const need = await packet(keys, { payload: { member: them } });
  await enter(page, need.code);
  await expect(page.locator(TYPED)).toHaveText(new RegExp(`^Member ${them}: Needs help: Medicine \\(3 people\\) · sent .+ · Level 2, sector B · typed, not heard LIVE$`));
  await expect(page.locator(`${TYPED} .chip`)).toHaveText('LIVE');
  await expect(page.getByRole('button', { name: 'Pass it on by sound' })).toBeVisible();
  // The same code again reads, said as entered before; a public report says anyone can send it.
  await enter(page, need.code.toLowerCase().replaceAll(' ', '-'));
  await expect(page.locator(TYPED)).toContainText('· entered before ·');
  const report = await packet(await publicKeys(), { type: TYPES.REPORT, payload: { member: 88, code: 0x10, level: 0, sector: 0, value: 0 } });
  await enter(page, report.code);
  await expect(page.locator(TYPED)).toHaveText(/^Member 88: Report: Power cut here · unverified: anyone can send this · sent .+ · Place not given · power off · typed, not heard LIVE$/);
  await expectSoundLayout(page);

  // No `packet` event: Family, Listen, Odds and the alerts hear packets only through it.
  expect(await seen(page)).toEqual({ sent: [], played: [], packet: 0, arrival: 0 });
  for (const [tab, screen] of [['Family', 'family'], ['Listen', 'listen'], ['Odds', 'ledger']]) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.locator(`#screen-${screen}`)).toBeVisible();
    await expect(page.locator(`#screen-${screen}`)).not.toContainText(new RegExp(`Member (${them}|88)\\b|Medicine|Power cut here`));
  }
  // Heard by sound later, the same packet is news: the typed copy did not use up its first hearing.
  await hear(page, [...need.bytes]);
  await expect.poll(async () => (await seen(page)).arrival).toBe(1);
});

test('a code that is not right is refused in plain words: a wrong character, a missing one, a typing slip', async ({ page }) => {
  await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
  const { code } = await packet(await publicKeys(), { type: TYPES.REPORT, payload: { code: 0x13 } });
  const typed = page.locator(TYPED);
  await enter(page, `U${code.slice(1)}`);
  await expect(typed).toHaveText('"U" is not used in codes: they have only the digits 0 to 9 and the letters A to Z without U. Check that character.');
  await expect(typed).toHaveClass('err');
  await enter(page, code.slice(1));
  await expect(typed).toHaveText('A code has 41 letters and digits: eight groups of five, then one more. Check for a missing or extra one.');
  const slip = code.replace(/^./, (c) => (c === '7' ? '8' : '7'));
  await enter(page, slip);
  await expect(typed).toHaveText('This code has a typing mistake. Check each letter and digit against the other phone.');
  await expect(page.getByRole('button', { name: 'Pass it on by sound' })).toBeHidden();
  await expectSoundLayout(page);
  await enter(page, code.replaceAll('0', 'O').replaceAll('1', 'l'));
  await expect(typed).toContainText('Flooding or route blocked');
});

test('an old code is refused, an impossible place rejected, another family\'s code not read, and a reply shown as a reply', async ({ page }) => {
  await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
  const { keys } = await family(page);
  await page.getByRole('tab', { name: 'Report' }).click();
  const typed = page.locator(TYPED);
  await enter(page, (await packet(keys, { minute: now() - 24 * 60 - 2 })).code);
  await expect(typed).toHaveText('This code is more than 24 h old. Codes stop working after 24 h.');
  await enter(page, (await packet(keys, { payload: { level: 7 } })).code);
  await expect(typed).toHaveText('Rejected: this code names a place that does not exist.');
  await enter(page, (await packet((await deriveKeys('zoo zoo zoo zoo zoo zoo', 'family')) as KeySet)).code);
  await expect(typed).toHaveText('This phone cannot read this code: it is for another family or another site.');
  const r = replyMessage(HEARD_YOU, 0x4d2, 31);
  await enter(page, packetText(await encode(keys, { type: r.type, minute: now(), nonce: 7, hops: 3, payload: r.payload })));
  await expect(typed).toHaveText(/^A reply from Member 31: Heard you · sent .+ · Place not given · typed, not heard LIVE$/);
  await expectSoundLayout(page);
});

test.describe('shelter mode', () => {
  test.use({ start: { profile: 'shelter' } });

  test('a public alert\'s code shows nothing, and a typed line says its label in plain words', async ({ page }) => {
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    const pub = await publicKeys();
    await enter(page, (await packet(pub, { type: TYPES.HOLD_WATER, payload: { code: 0x30, level: 0, sector: 0, value: 0 } })).code);
    await expect(page.locator(TYPED)).toHaveText('This phone shows no public alerts in shelter mode, so this code shows nothing here.');
    await enter(page, (await packet(pub, { type: TYPES.NEED, payload: { member: 9, code: 0x21, level: 0, sector: 0, value: 0 } })).code);
    await expect(page.locator(TYPED)).toHaveText(/^Member 9: Needs help: Clean water · unverified: anyone can send this · sent .+ · Place not given · typed, not heard · measured on this phone$/);
    await expectSoundLayout(page);
  });
});

test.describe('with sound', () => {
  needs('AudioContext'); // these play a packet

  test('after a send, Show as code and Show as QR give that packet: the code reads back to its bytes', async ({ page }) => {
    await keepEvents(page);
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    await family(page);
    await page.getByRole('tab', { name: 'Report' }).click();
    await expect(page.getByRole('button', { name: 'Show as code' })).toBeHidden(); // nothing sent yet
    await page.getByRole('button', { name: 'I am OK' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Send now' }).click();
    await expect(page.locator('#sent')).toContainText('Played your OK out loud', { timeout: 15_000 });
    await page.getByRole('button', { name: 'Show as code' }).click();
    const code = (await page.locator('.pcode').textContent())!;
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5} ){8}[0-9A-HJKMNP-TV-Z]$/);
    expect([...(readPacketText(code) as Uint8Array)]).toEqual((await seen(page)).sent[0]);
    await expect(page.getByText('On another phone, type this code under "Enter code" on Report. Codes stop working after 24 h.')).toBeVisible();
    await expectSoundLayout(page);

    await page.getByRole('button', { name: 'Show as QR' }).click();
    const qr = page.getByRole('img', { name: 'QR code of your last message' });
    await expect(qr).toBeVisible();
    await expect(page.locator('.pcode')).toHaveCount(0);
    expect(await qr.locator('path').getAttribute('d')).toBe(qrSvg(`P ${code}`).match(/ d="([^"]+)"/)![1]);
    expect(await qr.locator('svg').evaluate((s) => [...s.attributes].map((a) => a.name))).not.toContain('style');
    for (const scheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      expect(await qr.evaluate((d) => [getComputedStyle(d.querySelector('rect')!).fill, getComputedStyle(d.querySelector('path')!).fill])).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
      const box = (await qr.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(150);
      expect(Math.abs(box.width - box.height)).toBeLessThan(2);
      await expectSoundLayout(page);
    }
    // A new send takes the old code away until it has played.
    await page.getByRole('button', { name: 'I am OK' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Send now' }).click();
    await expect(page.getByRole('button', { name: 'Show as QR' })).toBeHidden();
    await expect(qr).toBeHidden();
    await expect(page.getByRole('button', { name: 'Show as QR' })).toBeVisible({ timeout: 15_000 });
  });

  test('Pass it on by sound plays the typed packet as it came, and its echo shows nowhere', async ({ page }) => {
    await keepEvents(page);
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    const { keys, them } = await family(page);
    await page.getByRole('tab', { name: 'Report' }).click();
    const need = await packet(keys, { payload: { member: them } });
    await enter(page, need.code);
    await page.getByRole('button', { name: 'Pass it on by sound' }).click();
    await expect(page.locator('#passSay')).toHaveText('Passing it on by sound. Keep the phone still.');
    await expect(page.locator('#passSay')).toHaveText(/^Played it out loud at .+\. Phones within a few metres that are listening will get it\.$/, { timeout: 15_000 });
    expect((await seen(page)).played).toEqual([[...need.bytes]]); // the same bytes: nothing new on air
    await hear(page, [...need.bytes]); // its own playback heard back
    await hear(page, [...need.bytes].map((v, i) => (i === 16 ? v - 1 : v))); // a neighbour passing it on
    expect(await seen(page)).toMatchObject({ packet: 0, arrival: 0 });
    await page.getByRole('tab', { name: 'Family' }).click();
    await expect(page.locator('#screen-family')).toBeVisible();
    await expect(page.locator('#screen-family')).not.toContainText(`Member ${them}`);
  });

  test('in high-risk mode a short press only arms Pass it on; the second press plays it', async ({ page }) => {
    await keepEvents(page);
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    const { keys } = await family(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('checkbox', { name: 'High-risk mode' }).check();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await page.getByRole('tab', { name: 'Report' }).click();
    await enter(page, (await packet(keys)).code);
    const pass = page.getByRole('button', { name: 'Pass it on by sound' });
    await pass.click();
    await expect(page.locator('#passSay')).toHaveText('Not sent yet: press again to send, or hold for 1 second.');
    await expect(pass).toHaveClass(/armed/);
    expect((await seen(page)).played).toEqual([]);
    await expectSoundLayout(page);
    await pass.click();
    await expect(page.locator('#passSay')).toContainText('Played it out loud at', { timeout: 15_000 });
    expect((await seen(page)).played).toHaveLength(1);
  });
});

test.describe('scanning', () => {
  needs('camera'); // Chromium: WebKit on Windows has no media streams for the stub camera

  test('Scan reads a message\'s QR code through the camera into the same path, and refuses another kind in plain words', async ({ page }) => {
    const { code } = await packet(await publicKeys(), { type: TYPES.REPORT, payload: { member: 88, code: 0x13, level: 0, sector: 0, value: 0 } });
    await fakeCamera(page, `P ${code}`);
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Scan', exact: true }).click();
    await expect(page.locator(TYPED)).toHaveText(/^Member 88: Report: Flooding or route blocked · unverified: anyone can send this · sent .+ · Place not given · power off · typed, not heard LIVE$/);
    await expect(page.getByLabel('Code from another phone')).toHaveValue(code);
    await expect(page.getByRole('dialog', { name: 'Scan a code' })).toHaveCount(0); // closed, the camera with it
    await expectSoundLayout(page);
  });

  test('a family code\'s QR scanned here is refused', async ({ page }) => {
    await fakeCamera(page, 'F 101 102 103 104 105 106');
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Scan', exact: true }).click();
    await expect(page.locator(TYPED)).toHaveText('That QR code is not a message. Scan the one under "Show as QR" on the other phone.');
    await expect(page.getByLabel('Code from another phone')).toHaveValue('');
  });
});

test.describe('no Scan button', () => {
  // Whether this phone can scan is worked out as the screen mounts, in a few microtasks when the answer is no: a page
  // evaluate after the screen shows runs after them.
  const noScan = async (page: Page) => {
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Enter code' })).toBeVisible();
    await page.evaluate(() => new Promise((ok) => setTimeout(ok)));
    await expect(page.getByRole('button', { name: 'Scan', exact: true })).toHaveCount(0);
    await expectSoundLayout(page);
  };

  test('without a barcode detector, as in Safari and Firefox', async ({ page }) => {
    await noDetector(page);
    await noScan(page);
  });

  for (const [name, stub] of [['a Safari tab', IPHONE_TAB], ['the Home Screen app', IPHONE_APP]] as const) {
    test(`on an iPhone, in ${name}, even with a detector: the code is typed (not yet tested on an iPhone)`, async ({ page }) => {
      await stubPlatform(page, stub);
      await fakeCamera(page, 'P 0');
      await noScan(page);
    });
  }
});

test.describe('right to left', () => {
  test.use({ start: { lang: 'pseudo-rtl' } });

  test('the codes card and a typed line lay out right to left, the code itself left to right', async ({ page }) => {
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const { code } = await packet(await publicKeys(), { type: TYPES.REPORT, payload: { code: 0x14 } });
    await page.locator('#codeIn').fill(code);
    await page.locator('#codeForm button').first().click();
    await expect(page.locator(TYPED)).not.toBeEmpty();
    await expect(page.locator(TYPED)).not.toHaveClass('err');
    await expect(page.locator('#codeIn')).toHaveAttribute('dir', 'ltr');
    await expectSoundLayout(page);
  });
});
