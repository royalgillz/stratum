import { expect, type Page } from '@playwright/test';
import { createDecoder, encode, TYPES } from '../src/core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../src/core/packet/keys.ts';
import { WORDS } from '../src/core/packet/wordlist.ts';
import { readSite, siteKeys } from '../src/core/site/site.ts';
import type { SiteCode } from '../src/core/site/types.ts';
import { CODEBOOK, HEARD_YOU, ON_MY_WAY, refOf, replyMessage } from '../src/phone/codebook.ts';
import { expectSoundLayout, needs, test } from './layout.ts';

/** Level and sector have no default (a guess would go on air as a false place): pick them as a user would, or none. */
async function place(page: Page, level = '5', sector = 'A') {
  await page.getByRole('radio', { name: level, exact: true }).check();
  await page.getByRole('radio', { name: sector, exact: true }).check();
}
async function createFamily(page: Page) {
  await page.getByRole('tab', { name: 'Family' }).click();
  await page.getByRole('button', { name: 'Create a family' }).click();
  await expect(page.getByRole('button', { name: 'Leave family' })).toBeVisible();
  await page.getByRole('tab', { name: 'Report' }).click();
}
const STATUS = '#sent';

test('a place is optional: with none chosen a message says so, and No place clears one, across a reload', async ({ page }) => {
  await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
  const radios = page.getByRole('group', { name: 'Where you are' }).getByRole('radio');
  for (const r of await radios.all()) await expect(r).not.toBeChecked();
  await page.getByRole('button', { name: 'Flooding or route blocked' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('Place not given, power on.');
  await expect(dlg.getByRole('button', { name: 'Send now' })).toBeVisible();
  await expectSoundLayout(page);
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await place(page);
  await page.getByRole('button', { name: 'Flooding or route blocked' }).click();
  await expect(dlg).toContainText('Level 5, sector A, power on.');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'No place' }).click();
  for (const r of await radios.all()) await expect(r).not.toBeChecked();
  await page.reload({ waitUntil: 'domcontentloaded' });
  for (const r of await radios.all()) await expect(r).not.toBeChecked();
  await page.getByRole('button', { name: 'Flooding or route blocked' }).click();
  await expect(dlg).toContainText('Place not given, power on.');
});

test('level and sector are segmented controls, 44 px each, moved by arrow keys and remembered', async ({ page }) => {
  await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
  const level = page.getByRole('group', { name: 'Level' }), sector = page.getByRole('group', { name: 'Sector' });
  await expect(level.getByRole('radio')).toHaveCount(6);
  await expect(sector.getByRole('radio')).toHaveCount(4);
  // No other screen's styles reach these fieldsets: no frame around the segments, and nothing clips a focus ring.
  for (const f of await page.locator('fieldset.seg').all()) {
    expect(await f.evaluate((e) => [getComputedStyle(e).overflow, getComputedStyle(e).borderTopWidth])).toEqual(['visible', '0px']);
  }
  for (const l of await page.locator('.seg label').all()) {
    const b = (await l.boundingBox())!;
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
  }
  await level.getByRole('radio', { name: '2' }).check();
  await level.getByRole('radio', { name: '2' }).press('ArrowRight'); // focused first: Safari does not focus a clicked radio
  await expect(level.getByRole('radio', { name: '3' })).toBeChecked();
  await sector.getByRole('radio', { name: 'D' }).check();
  // The chosen segment is filled, not only a different hue of border.
  const bg = (name: string) => level.locator('label', { hasText: name }).evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await bg('3')).not.toBe(await bg('4'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(level.getByRole('radio', { name: '3' })).toBeChecked();
  await expect(sector.getByRole('radio', { name: 'D' })).toBeChecked();
  await expectSoundLayout(page);
});

test.describe('report screen', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    await place(page);
  });

  test('"I am OK" comes first at full width, then the place, then named cards; public alerts are outlined in red', async ({ page }) => {
    const panel = page.locator('#screen-report');
    const ok = panel.getByRole('button', { name: 'I am OK' });
    await expect(panel.getByRole('button').first()).toHaveText('I am OK');
    const okBox = (await ok.boundingBox())!, panelBox = (await panel.boundingBox())!;
    expect(okBox.width).toBeGreaterThanOrEqual(panelBox.width - 2);
    expect(okBox.height).toBeGreaterThanOrEqual(48);
    expect(okBox.y).toBeLessThan((await page.getByRole('group', { name: 'Level' }).boundingBox())!.y);
    await expect(panel.locator('.card h3')).toHaveText(['Needs', 'Problems here', 'Public alerts', 'Messages as codes']);
    for (const [group, n] of [['Needs', 5], ['Problems here', 6], ['Public alerts', 2]] as const) {
      await expect(panel.getByRole('group', { name: group }).getByRole('button')).toHaveCount(n);
    }
    await expect(panel.locator('.card.public').getByText('Everyone nearby will hear this. Anyone can send this kind of alert, so others see it as unverified.')).toBeVisible();
    const red = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--red'));
    const outline = await panel.locator('.card.public').evaluate((e) => getComputedStyle(e).borderTopColor);
    expect(outline).toBe(await page.evaluate((c) => { const d = document.createElement('i'); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; }, red));
    for (const e of CODEBOOK.filter((x) => !x.reply)) await expect(panel.getByRole('button', { name: e.label, exact: true })).toBeVisible();
    for (const e of CODEBOOK.filter((x) => x.reply)) await expect(panel.getByRole('button', { name: e.label })).toHaveCount(0); // replies are tapped on Family
    await expect(panel.locator('[data-code] svg[aria-hidden=true]')).toHaveCount(14); // drawn icons, no emoji
    await expectSoundLayout(page);
  });

  test('the confirm sheet opens at its heading, says it cannot be called back, hints at volume; Cancel sends nothing', async ({ page }) => {
    await page.getByRole('button', { name: 'Power cut here' }).press('Enter'); // by keyboard: focus coming back to it is checked (Safari does not focus a clicked button)
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByRole('heading', { name: 'Power cut here' })).toBeFocused();
    expect(await dlg.evaluate((d) => d.scrollTop)).toBe(0);
    await expect(dlg).toHaveAccessibleDescription(/cannot be called back/);
    await expect(dlg).toContainText('Turn the volume up. Silent mode, or sound going to Bluetooth earbuds or hearing aids');
    await expect(dlg).toContainText('power off');
    await expect(dlg.getByLabel('Everyone nearby')).toBeChecked();
    await expect(dlg.getByLabel('Family only')).toBeDisabled(); // no family yet
    await expect(dlg.getByLabel('How many people?')).toBeHidden();
    // A sheet from the bottom edge, with a visible backdrop; the disabled choice looks disabled.
    const box = (await dlg.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(page.viewportSize()!.height - 1);
    expect(await page.locator('#confirm').evaluate((d) => getComputedStyle(d, '::backdrop').backgroundColor)).toBe('rgba(0, 0, 0, 0.6)');
    const color = (name: string) => dlg.locator('label', { hasText: name }).evaluate((l) => getComputedStyle(l).color);
    expect(await color('Family only')).not.toBe(await color('Everyone nearby'));
    await expectSoundLayout(page);
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.locator(STATUS)).toHaveText('');
    await expect(page.getByRole('button', { name: 'Power cut here' })).toBeFocused();
  });

  test.describe(() => {
    needs('AudioContext'); // these play a packet

    test('without a family, OK explains how to join and cannot be sent; a public report says only that it was played', async ({ page }) => {
      await page.getByRole('button', { name: 'I am OK' }).click();
      const dlg = page.getByRole('dialog');
      await expect(dlg).toContainText('Family tab');
      await expect(dlg.getByRole('button', { name: 'Send now' })).toBeHidden();
      await expect(dlg.getByRole('button', { name: 'Go to Family tab' })).toBeVisible();
      await expectSoundLayout(page);
      await dlg.getByRole('button', { name: 'Cancel' }).click();

      const sick = page.getByRole('button', { name: 'People coughing or sick' });
      await sick.press('Enter'); // by keyboard: focus coming back to it is the point (Safari does not focus a clicked button)
      await expect(dlg).toContainText('goes to everyone nearby');
      await dlg.getByLabel('How many people?').fill('4');
      await dlg.getByRole('button', { name: 'Send now' }).click();
      const sent = page.locator(STATUS);
      // "Sending" is said before the tones; the buttons do nothing meanwhile but keep focus.
      await expect(sent).toHaveText('Sending "People coughing or sick" to everyone nearby. Keep the phone still.');
      await expect(sick).toHaveAttribute('aria-disabled', 'true');
      await expect(sick).toBeFocused();
      await sick.click({ force: true }); // past Playwright's own wait for an enabled button
      await expect(dlg).toBeHidden(); // a tap while sending opens nothing
      const box = (await sent.boundingBox())!, vh = page.viewportSize()!.height;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(vh);
      await expectSoundLayout(page);
      await expect(sent).toContainText(/^Played "People coughing or sick" out loud at .+\. Phones within a few metres that are listening will get it\./, { timeout: 15_000 });
      await expect(sent).not.toContainText(/Sent|delivered/);
      await expect(sick).not.toHaveAttribute('aria-disabled');
    });

    test('with a family, a need goes to the family by default and OK says it was played, not received', async ({ page }) => {
      await createFamily(page);
      await page.getByRole('button', { name: 'Medicine' }).click();
      const dlg = page.getByRole('dialog');
      await expect(dlg).toContainText('Level 5, sector A.'); // a need carries no power state
      await expect(dlg).not.toContainText('power');
      await expect(dlg.getByLabel('Family only')).toBeChecked();
      await expect(dlg.getByLabel('Everyone nearby')).toBeEnabled();
      await expectSoundLayout(page);
      await dlg.getByRole('button', { name: 'Send now' }).click();
      await expect(page.locator(STATUS)).toContainText('Played "Medicine" out loud at', { timeout: 15_000 });

      await page.getByRole('button', { name: 'I am OK' }).click();
      await expect(dlg).toContainText('Goes to your family only.');
      await expect(dlg.getByLabel('How many people?')).toBeHidden();
      await dlg.getByRole('button', { name: 'Send now' }).click();
      await expect(page.locator(STATUS)).toContainText(/^Played your OK out loud at .+\. Family phones within a few metres that are listening will get it\./, { timeout: 15_000 });
      await expect(page.locator(STATUS)).not.toContainText('Sent to your family');
      await expectSoundLayout(page);
    });

    test('a HOLD WATER alert goes to everyone nearby, with level and sector and no power state, even with a family', async ({ page }) => {
      await createFamily(page);
      for (const name of ['Water looks or smells wrong: hold, do not drink', 'Tunnel flooded or blocked here']) {
        await page.getByRole('button', { name, exact: true }).click();
        const dlg = page.getByRole('dialog');
        await expect(dlg.getByRole('heading')).toContainText(name);
        await expect(dlg).toContainText('Level 5, sector A.');
        await expect(dlg).not.toContainText('power');
        await expect(dlg).toContainText('Goes to everyone nearby.');
        await expect(dlg).toContainText('Anyone can send this kind of alert, so others see it as unverified.');
        await expect(dlg.getByRole('group', { name: 'Send to' })).toBeHidden(); // no family choice: the codec allows alerts only in public
        await expectSoundLayout(page);
        if (name.startsWith('Tunnel')) { await dlg.getByRole('button', { name: 'Cancel' }).click(); break; }
        await dlg.getByRole('button', { name: 'Send now' }).click();
        await expect(page.locator(STATUS)).toContainText(`Played "${name}" out loud`, { timeout: 15_000 });
      }
    });

    test('after a power cut is sent, the power box shows off and focus stayed on the button used', async ({ page }) => {
      const box = page.getByLabel('Power on here');
      await expect(box).toBeChecked();
      await page.getByRole('button', { name: 'Power cut here' }).focus();
      await page.keyboard.press('Enter');
      await page.getByRole('dialog').getByRole('button', { name: 'Send now' }).click();
      await expect(page.locator(STATUS)).toContainText('Played "Power cut here"', { timeout: 15_000 });
      await expect(box).not.toBeChecked();
      await expect(page.getByRole('button', { name: 'Power cut here' })).toBeFocused();
      await expectSoundLayout(page);
    });

    test('when the browser blocks sound, the send fails clearly and the buttons come back', async ({ page }) => {
      await page.addInitScript(() => { AudioContext.prototype.resume = () => new Promise(() => {}); });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Water looks wrong' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Send now' }).click();
      await expect(page.locator(STATUS)).toContainText('Not sent: sound is blocked. Try again.', { timeout: 15_000 });
      await expect(page.getByRole('button', { name: 'Medicine' })).not.toHaveAttribute('aria-disabled');
      await expectSoundLayout(page);
    });

    test('a send that has to wait its turn says so, then plays after the one on air', async ({ page }) => {
      test.setTimeout(60_000);
      await page.addInitScript(() => {
        const w = window as unknown as { onAir: [number, number][] };
        w.onAir = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: Parameters<typeof start>) {
          const t = this.context.currentTime;
          w.onAir.push([t, t + this.buffer!.duration]);
          return start.apply(this, a);
        };
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await createFamily(page);
      await page.getByRole('tab', { name: 'Care' }).click();
      await page.getByRole('button', { name: "Try Ana's count (fictional)" }).click();
      await page.getByRole('button', { name: 'Request medicine' }).click();
      await expect(page.locator('#careSent')).toContainText('Sending');
      await page.getByRole('tab', { name: 'Report' }).click();
      await page.getByRole('button', { name: 'Power cut here' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Send now' }).click();
      await expect(page.locator(STATUS)).toHaveText('Waiting to play "Power cut here": 1 message goes first.');
      await expect(page.locator(STATUS)).toContainText('Played "Power cut here"', { timeout: 20_000 });
      const onAir = await page.evaluate(() => (window as unknown as { onAir: [number, number][] }).onAir);
      expect(onAir).toHaveLength(2);
      expect(onAir[1][0]).toBeGreaterThanOrEqual(onAir[0][1] - 0.05); // one packet on air at a time
      await expectSoundLayout(page);
    });

    test('after a send: a neighbour passing it on shows "Heard relayed", and family replies show "Heard by N"', async ({ page }) => {
      // Keep the app object (it gets a 'packet' listener) to read the bytes it sends.
      await page.addInitScript(() => {
        const add = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
          const w = window as unknown as { app?: EventTarget; sent?: number[] };
          if (type === 'packet' && !w.app) {
            w.app = this;
            add.call(this, 'sent', (e) => (w.sent = [...(e as CustomEvent<{ bytes: Uint8Array }>).detail.bytes]));
          }
          return add.call(this, type, ...rest);
        };
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('tab', { name: 'Family' }).click();
      await page.getByRole('button', { name: 'Create a family' }).click();
      const words = (await page.locator('.words').textContent())!.trim();
      await page.getByRole('tab', { name: 'Report' }).click();
      await page.getByRole('button', { name: 'Medicine' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Send now' }).click();
      const sent = page.locator(STATUS);
      await expect(sent).toContainText('Played "Medicine" out loud', { timeout: 15_000 });
      const bytes = await page.evaluate(() => (window as unknown as { sent: number[] }).sent);
      const hear = (b: number[]) => page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), b);

      await hear(bytes); // its own copy with its hop count unchanged: this phone hearing itself, never a relay
      await page.waitForTimeout(300);
      await expect(sent).not.toContainText('relayed');
      await hear(bytes.map((v, i) => (i === 16 ? v - 1 : v))); // one neighbour passed it on
      await expect(sent).toContainText(/Heard relayed, 1 hop \(not verified\), .+ · LIVE\./);

      const keys = (await deriveKeys(words, 'family')) as KeySet;
      const member = Number(await page.evaluate(() => localStorage.getItem('stratum.member')));
      const ref = refOf(member, new Uint8Array(bytes));
      const replyFrom = async (m: number, code: number, nonce: number) => {
        const r = replyMessage(code, ref, m);
        return [...await encode(keys, { type: r.type, minute: Math.floor(Date.now() / 60000), nonce, hops: 3, payload: r.payload })];
      };
      await hear(await replyFrom(31, HEARD_YOU, 1));
      await expect(sent).toContainText('Heard by 1 family phone, 0 on the way · LIVE.');
      await hear(await replyFrom(32, ON_MY_WAY, 2));
      await hear(await replyFrom(31, ON_MY_WAY, 3)); // the same member again: still two phones
      await expect(sent).toContainText('Heard by 2 family phones, 2 on the way · LIVE.');
      await expectSoundLayout(page);
    });
  });

  test('a suggested report is shown to check, and is never sent without a tap', async ({ page }) => {
    await page.addInitScript(() => {
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
        if (type === 'prefill') (window as unknown as { app: EventTarget }).app = this;
        return add.call(this, type, ...rest);
      };
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.evaluate(() => (window as unknown as { app: EventTarget }).app.dispatchEvent(new CustomEvent('prefill', { detail: { code: 0x14, why: 'The fan stopped.' } })));
    await expect(page.getByText('Suggested report: "Fan stopped or air hot". The fan stopped. Check it, then send it yourself.')).toBeVisible();
    await expect(page.locator(STATUS)).toHaveText('');
    await expectSoundLayout(page);
    await page.getByRole('button', { name: 'Check and send' }).click();
    await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('Fan stopped or air hot');
  });
});

// The site code (D-25 (a), 4A.7) and high-risk mode (D-26, 4A.6). The site's key set as the staff board derives it, here
// in Node through the site component (SITE-003); the phone-to-board path is site-path.spec.ts.
const SITE_WORDS = WORDS.slice(200, 206);
const siteFixture = () => siteKeys(readSite(`${SITE_WORDS.join(' ')} 3`) as SiteCode);
/** Keeps every packet this phone sends, in order, on window.sent. */
const keepSent = (page: Page) => page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
    const w = window as unknown as { app?: EventTarget; sent: number[][] };
    if (type === 'packet' && !w.app) {
      w.app = this;
      w.sent = [];
      add.call(this, 'sent', (e) => w.sent.push([...(e as CustomEvent<{ bytes: Uint8Array }>).detail.bytes]));
    }
    return add.call(this, type, ...rest);
  };
});
const sentPackets = (page: Page) => page.evaluate(() => (window as unknown as { sent: number[][] }).sent);

test.describe('shelter mode with a site code', () => {
  test.use({ start: { profile: 'shelter' } });
  needs('AudioContext'); // these play packets

  test('a need goes to the family, to shelter staff or to both; staff read theirs, the family theirs', async ({ page }) => {
    await keepSent(page);
    await page.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Create a family' }).click();
    const words = (await page.locator('.words').textContent())!.trim();
    // Join the site in setup, run again from Settings.
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Run setup again' }).click();
    await page.getByLabel('Site code').fill(`${SITE_WORDS.map((w) => WORDS.indexOf(w) + 1).join(' ')} 3`); // by its numbers
    await page.getByLabel('Place names (optional)').fill('Front desk\nClinic');
    await page.getByRole('button', { name: 'Join the site' }).click();
    await expect(page.getByText('This phone holds the site code: 3 places.')).toBeVisible();
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await page.getByRole('tab', { name: 'Report' }).click();
    await expect(page.locator('#place option')).toHaveText(['No place: say place not given', 'Front desk', 'Clinic', 'Place 3']);
    await page.getByLabel('Where you are (optional)').selectOption({ label: 'Clinic' });

    const dlg = page.getByRole('dialog');
    await page.getByRole('button', { name: 'Medicine' }).click();
    await expect(dlg).toContainText('Clinic.');
    await expect(dlg.getByRole('radio')).toHaveCount(4);
    await expect(dlg.getByLabel('Family only')).toBeChecked();
    await expect(dlg.getByText('Anyone with the site code can read messages sent to shelter staff, and can send false ones.')).toBeHidden();
    await dlg.getByLabel('Shelter staff', { exact: true }).check();
    await expect(dlg.getByText('Anyone with the site code can read messages sent to shelter staff, and can send false ones.')).toBeVisible();
    await expectSoundLayout(page);
    await dlg.getByRole('button', { name: 'Send now' }).click();
    const status = page.locator(STATUS);
    await expect(status).toContainText(/^Played "Medicine" out loud at .+\. A staff laptop or phone within a few metres that is listening will get it\./, { timeout: 15_000 });

    await page.getByRole('button', { name: 'Medicine' }).click();
    await dlg.getByLabel('Family and shelter staff (two messages)').check();
    await expect(dlg).toContainText('Plays two messages, one after the other: twice the sound, and twice as long.');
    await dlg.getByRole('button', { name: 'Send now' }).click();
    await expect(status).toContainText('message 1 of 2: to your family');
    await expect(status).toContainText(/^Played "Medicine" out loud twice at .+: once for your family, once for shelter staff\./, { timeout: 25_000 });

    const site = await siteFixture(), family = (await deriveKeys(words, 'family')) as KeySet;
    const staff = createDecoder([site], await publicKeys()), home = createDecoder([family], await publicKeys());
    const [toStaff, toFamily, toStaff2] = await sentPackets(page);
    for (const b of [toStaff, toStaff2]) {
      const d = await staff(new Uint8Array(b), Date.now());
      expect(d).toMatchObject({ type: TYPES.NEED, keySet: 'site', public: false, payload: { level: 1, sector: 1 } }); // place 2
      expect(await home(new Uint8Array(b), Date.now())).toHaveProperty('reject');
    }
    expect(await home(new Uint8Array(toFamily), Date.now())).toMatchObject({ type: TYPES.NEED, keySet: 'family' });

    // Another resident's request to staff (or a false one: anyone with the site code can send it) is not family news.
    const other = await encode(site, { type: TYPES.NEED, minute: Math.floor(Date.now() / 60000), nonce: 0x51e, hops: 3, payload: { member: 77, code: 0x20, level: 1, sector: 0, flags: 0, value: 0 } });
    await page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), [...other]);
    await page.getByRole('tab', { name: 'Family' }).click();
    await expect(page.locator('#screen-family')).toBeVisible();
    await expect(page.locator('#screen-family')).not.toContainText('Member 77');
  });

  test('Report offers no public alerts and no place picker of District levels; a family adds and removes its own places', async ({ page }) => {
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Public alerts' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Water looks or smells wrong: hold, do not drink' })).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Level' })).toHaveCount(0);
    await page.locator('#own > summary').click();
    await page.getByLabel('New place').fill('Home');
    await page.getByRole('button', { name: 'Add place' }).click();
    await page.getByLabel('New place').fill('School');
    await page.getByRole('button', { name: 'Add place' }).click();
    await expect(page.locator('#place option')).toHaveText(['No place: say place not given', 'Home', 'School']);
    await expectSoundLayout(page);
    await page.getByLabel('Where you are (optional)').selectOption({ label: 'School' });
    await page.getByRole('button', { name: 'I am OK' }).click();
    await expect(page.getByRole('dialog')).toContainText('School, power on.');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Remove Home' }).click();
    await expect(page.locator('#place option')).toHaveText(['No place: say place not given', 'School']);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('Where you are (optional)')).toHaveValue('23'); // School kept its number
  });
});

test.describe('high-risk mode', () => {
  needs('AudioContext');

  test('turns Pass on to receive only and keeps no log; a send then needs a 1 s hold or a second press', async ({ page }) => {
    await keepSent(page);
    await page.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Create a family' }).click();
    const words = (await page.locator('.words').textContent())!.trim();
    const hear = (b: number[]) => page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), b);
    await hear(new Array(25).fill(0)); // turned away, and logged: the Hollow keeps the heard-packet log
    expect(await page.evaluate(() => localStorage.getItem('stratum.heardlog'))).not.toBeNull();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('checkbox', { name: 'High-risk mode' }).check();
    await expect(page.getByRole('radio', { name: /^Receive only/ })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: /^Keep a log of packets heard/ })).toBeDisabled();
    await expect(page.getByRole('checkbox', { name: /^Keep a log of packets heard/ })).not.toBeChecked();
    await expect(page.locator('#set-send')).toContainText('High-risk mode keeps no log.');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await hear(new Array(25).fill(0));
    expect(await page.evaluate(() => [localStorage.getItem('stratum.heardlog'), localStorage.getItem('stratum.gaps')])).toEqual([null, null]);

    await page.getByRole('tab', { name: 'Report' }).click();
    const dlg = page.getByRole('dialog'), go = dlg.getByRole('button', { name: 'Send now' });
    // A press: armed, not sent; the second sends.
    await page.getByRole('button', { name: 'I am OK' }).click();
    await expect(dlg).toContainText('High-risk mode: hold Send now for 1 second, then let go. Or press it twice.');
    await expectSoundLayout(page);
    await go.click();
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#holdSay')).toHaveText('Not sent yet: press again to send, or hold for 1 second.');
    expect(await sentPackets(page)).toEqual([]);
    await go.click();
    await expect(dlg).toBeHidden();
    await expect(page.locator(STATUS)).toContainText('Played your OK out loud', { timeout: 15_000 });
    // By keyboard: Enter arms, Enter again sends.
    await page.getByRole('button', { name: 'I am OK' }).click();
    await go.focus();
    await page.keyboard.press('Enter');
    await expect(dlg).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(dlg).toBeHidden();
    await expect.poll(async () => (await sentPackets(page)).length, { timeout: 15_000 }).toBe(2);
    // Held for 1 s and let go: one press sends.
    await page.getByRole('button', { name: 'I am OK' }).click();
    await go.scrollIntoViewIfNeeded(); // at 200% zoom the dialog scrolls; the mouse presses where the button is on screen
    const box = (await go.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1200);
    await page.mouse.up();
    await expect(dlg).toBeHidden();
    await expect.poll(async () => (await sentPackets(page)).length, { timeout: 15_000 }).toBe(3);

    // A Family reply is guarded the same way and shows it the same way: armed after a press, with no long-press callout.
    const keys = (await deriveKeys(words, 'family')) as KeySet;
    await hear([...await encode(keys, { type: TYPES.NEED, minute: Math.floor(Date.now() / 60000), nonce: 0x51, hops: 3, payload: { member: 42, code: 0x21, level: 1, sector: 1, flags: 1, value: 0 } })]); // a request: the inbox offers replies
    await page.getByRole('tab', { name: 'Family' }).click();
    const reply = page.getByRole('button', { name: 'Heard you to member 42' });
    await expect(reply).toHaveClass(/held-send/);
    await reply.click();
    await expect(reply).toHaveClass(/armed/);
    await expect(reply).toHaveCSS('outline-style', 'solid');
    expect(await sentPackets(page)).toHaveLength(3); // armed, not sent
  });
});
