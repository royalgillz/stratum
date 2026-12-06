// The first open and "Before the next cut", the setup flow (4A.3): the web app asks a real place or the Hollow demo
// (D-02); shelter mode then runs setup a step at a time, any step skippable, kept across a reload, run again from
// Settings, with the site code joined by its words or numbers (D-25 (a)).
import { expect, type Page } from '@playwright/test';
import { encode } from '../src/core/packet/codec.ts';
import { deriveKeys, type KeySet } from '../src/core/packet/keys.ts';
import { WORDS } from '../src/core/packet/wordlist.ts';
import { HEARD_YOU, refOf, replyMessage } from '../src/phone/codebook.ts';
import { NEW_FAMILY_WORDS } from '../src/phone/family-words.ts';
import { expectSoundLayout, FIRST_VISIT, needs, test } from './layout.ts';

const SITE = WORDS.slice(300, 306);
const step = (page: Page) => page.locator('.setup-step');
const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click();
const stored = (page: Page, k: string) => page.evaluate((k) => localStorage.getItem(k), k);

test.describe('first open', () => {
  test.use({ storageState: FIRST_VISIT });

  test('the web app asks first: a real place starts shelter mode and setup, with the tabs out of the way', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    const welcome = page.getByRole('region', { name: 'Welcome to STRATUM' });
    await expect(welcome).toBeVisible();
    await expect(page.locator('#welcomeTitle')).toBeFocused();
    await expect(welcome.getByRole('button', { name: 'Set up for a real place' })).toBeVisible();
    await expect(welcome.getByRole('button', { name: 'Try the Hollow demo' })).toBeVisible();
    await expect(page.getByRole('tablist')).toBeHidden();
    await expectSoundLayout(page);
    await Promise.all([page.waitForEvent('load'), welcome.getByRole('button', { name: 'Set up for a real place' }).click()]);
    await expect(step(page)).toContainText('Step 1 of 8');
    await expect(page.getByRole('heading', { name: 'Join your site' })).toBeFocused();
    await expect(page.locator('#tabName')).toHaveText('Before the next cut');
    await expect(page.getByRole('tablist')).toBeHidden();
    expect(await stored(page, 'stratum.profile')).toBe('shelter');
    expect(page.url()).not.toContain('profile=');
    await expectSoundLayout(page);
  });

  test('a real place, step by step: site, family, meeting place, safety, alerts, PIN, test, end; kept across a reload', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Set up for a real place' }).click()]);

    // The site: a wrong code says what is wrong; the numbers join, with the place names and the harm contact.
    await expect(step(page)).toContainText('Anyone with the site code can read messages sent to shelter staff, and can send false ones.');
    const code = page.getByLabel('Site code');
    await code.fill(`${SITE.join(' ')}`);
    await page.getByRole('button', { name: 'Join the site' }).click();
    await expect(page.getByRole('alert')).toHaveText('Not joined: the last number is the number of places: from 0 to 24.');
    await code.fill(`${SITE.slice(0, 5).join(' ')} notaword 4`);
    await page.getByRole('button', { name: 'Join the site' }).click();
    await expect(page.getByRole('alert')).toContainText('"notaword" is not one of the code words');
    await code.fill(`${SITE.map((w) => WORDS.indexOf(w) + 1).join(' ')} 4`);
    await page.getByLabel('Place names (optional)').fill('Front desk\nDorm A');
    await page.getByLabel('Who to tell about harm at this site (optional)').fill('The duty manager, room 2');
    await page.getByRole('button', { name: 'Join the site' }).click();
    await expect(page.getByText('This phone holds the site code: 4 places.')).toBeFocused();
    await expect(code).toHaveValue('');
    await expectSoundLayout(page);
    await next(page);

    // The family: new words, shown to type on the other phones.
    await expect(page.getByRole('heading', { name: 'Your family' })).toBeFocused();
    await page.getByRole('button', { name: 'Make new family words' }).click();
    // The English words (lang="en"), then the same family as numbers, as the Family tab shows them.
    await expect(step(page).locator('.words span[lang=en]')).toHaveText(new RegExp(`^(\\w+ ){${NEW_FAMILY_WORDS - 1}}\\w+$`));
    await expect(step(page).locator('.nums')).toHaveText(new RegExp(`^(\\d+ ){${NEW_FAMILY_WORDS - 1}}\\d+$`));
    await expect(step(page)).toContainText('Type the same six words, or the numbers, on every other phone in your family now.');
    await expectSoundLayout(page);
    await next(page);

    // The meeting place: kept on this phone only; setup goes on from here after a reload.
    await page.getByLabel('Meeting place').fill('The library steps');
    await page.getByRole('button', { name: 'Save the meeting place' }).click();
    await expect(page.getByText('Saved on this phone: The library steps')).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(step(page)).toContainText('Step 3 of 8');
    await expect(page.getByLabel('Meeting place')).toHaveValue('The library steps');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByText('This phone is in a family.')).toBeVisible();
    await next(page);
    await next(page);

    // Before relying on it: audible, not for life safety, who to tell about harm, Pass on, high-risk mode.
    await expect(step(page)).toContainText('Every message this phone sends or passes on is played out loud.');
    await expect(step(page)).toContainText('Do not rely on STRATUM for medical equipment or life-safety decisions');
    await expect(step(page)).toContainText('To report harm at this site: The duty manager, room 2');
    await page.getByRole('radio', { name: /^Receive only/ }).check();
    await expectSoundLayout(page);
    await next(page);

    // Alerts: a receive-only phone never plays a sound by itself, so the spoken alert choice is off.
    await expect(page.getByRole('heading', { name: 'Alerts' })).toBeFocused();
    await expect(page.getByRole('checkbox', { name: 'Let a spoken alert start by itself at the first RED' })).toBeDisabled();
    await expect(step(page)).toContainText('This phone is receive only, so it never plays a sound by itself.');
    await next(page);

    // A PIN.
    await step(page).getByLabel('New PIN (at least 4 characters)').fill('12');
    await page.getByRole('button', { name: 'Set PIN' }).click();
    await expect(page.getByRole('alert')).toHaveText('Use at least 4 characters.');
    await step(page).getByLabel('New PIN (at least 4 characters)').fill('2468');
    await page.getByRole('button', { name: 'Set PIN' }).click();
    await expect(page.getByText('This phone has a PIN.')).toBeFocused();
    await next(page);

    // The test step, then the end: the setup time is kept only when asked.
    await expect(page.getByRole('button', { name: 'Send a test OK' })).toBeEnabled();
    await expectSoundLayout(page);
    await next(page);
    await expect(step(page)).toContainText('Step 8 of 8');
    await page.getByRole('checkbox', { name: 'Keep how long setup took on this phone, for a field test' }).check();
    await expectSoundLayout(page);
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Family' })).toBeFocused();
    expect(await stored(page, 'stratum.setup')).toBe('done');
    expect(Number(await stored(page, 'stratum.setuptime'))).toBeGreaterThanOrEqual(0);
    expect(await stored(page, 'stratum.meet')).toBe('The library steps');
    expect(await stored(page, 'stratum.passon')).toBe('receive-only');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('tablist')).toBeVisible();
    await expect(page.locator('.setup-step')).toHaveCount(0);
  });

  test('Skip setup goes straight to the app, which works as before with no site code', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Set up for a real place' }).click()]);
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await expect(page.getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
    expect([await stored(page, 'stratum.setup'), await stored(page, 'stratum.setuptime'), await stored(page, 'stratum.site')]).toEqual(['done', null, null]);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('#set-setup')).toContainText('Shelter mode.');
    await expect(page.locator('#set-setup')).toContainText('No site code on this phone.');
  });
});

test.describe('right to left', () => {
  test.use({ storageState: FIRST_VISIT, start: { lang: 'pseudo-rtl' } });

  test('the first open and every setup step lay out right to left in a longer language, with no sideways scroll', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#welcomeTitle')).toBeFocused();
    await expectSoundLayout(page);
    await Promise.all([page.waitForEvent('load'), page.locator('#toReal').click()]);
    for (let n = 0; n < 12 && await page.locator('.setup-step').count(); n++) {
      await expect(page.locator('#setupTitle')).toBeFocused();
      await expectSoundLayout(page);
      await page.locator('#setupNext').click();
    }
    await expect(page.getByRole('tablist')).toBeVisible();
    await expectSoundLayout(page);
  });
});

test.describe('in shelter mode', () => {
  test.use({ start: { profile: 'shelter' } });

  test('Settings runs setup again; leaving the site keeps the family; the Hollow demo is one switch away', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Create a family' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    const slot = page.locator('#set-setup');
    await expect(slot.getByRole('heading', { name: 'Setup' })).toBeVisible();
    await slot.getByRole('button', { name: 'Run setup again' }).click();
    await expect(page.getByRole('heading', { name: 'Join your site' })).toBeFocused();
    await page.getByLabel('Site code').fill(`${SITE.join(' ')} 1`);
    await page.getByRole('button', { name: 'Join the site' }).click();
    await expect(page.getByText('This phone holds the site code: 1 place.')).toBeVisible();
    await next(page);
    await expect(page.getByText('This phone is in a family.')).toBeVisible();
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(slot).toContainText('This phone holds the site code: 1 place.');
    await expectSoundLayout(page);
    await slot.getByRole('button', { name: 'Leave the site' }).click();
    await expect(slot).toContainText('No site code on this phone.');
    await expect(slot.getByRole('heading', { name: 'Setup' })).toBeFocused();
    expect(await stored(page, 'stratum.site')).toBeNull();
    await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort())).toEqual(['stratum-keys']); // the family's stay
    await Promise.all([page.waitForEvent('load'), slot.getByRole('button', { name: 'Try the Hollow demo' }).click()]);
    await expect(page.getByRole('tab')).toHaveText(['Listen', 'Report', 'Family', 'Odds', 'Care']);
    expect(await stored(page, 'stratum.profile')).toBe('hollow');
  });

  test.describe(() => {
    needs('AudioContext'); // plays the test OK

    test('the test step sends an OK to the family and shows "Heard by 1" in plain words when a family phone replies', async ({ page }) => {
      await page.addInitScript(() => {
        const add = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
          const w = window as unknown as { app?: EventTarget; sent?: number[] };
          if (type === 'packet' && !w.app) { w.app = this; add.call(this, 'sent', (e) => (w.sent = [...(e as CustomEvent<{ bytes: Uint8Array }>).detail.bytes])); }
          return add.call(this, type, ...rest);
        };
      });
      await page.goto('/src/phone/?test', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Create a family' }).click();
      const words = (await page.locator('.words').textContent())!.trim();
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Run setup again' }).click();
      for (let i = 0; i < 6; i++) await next(page); // site, family, meet, safety, alerts, PIN
      await expect(page.getByRole('heading', { name: 'Test with a second phone' })).toBeFocused();
      await page.getByRole('button', { name: 'Send a test OK' }).click();
      const status = page.locator('#testStatus');
      await expect(status).toContainText('Played your OK out loud', { timeout: 15_000 });
      const bytes = await page.evaluate(() => (window as unknown as { sent: number[] }).sent);
      const member = Number(await stored(page, 'stratum.member'));
      const r = replyMessage(HEARD_YOU, refOf(member, new Uint8Array(bytes)), 31);
      const keys = (await deriveKeys(words, 'family')) as KeySet;
      const reply = [...await encode(keys, { type: r.type, minute: Math.floor(Date.now() / 60000), nonce: 5, hops: 3, payload: r.payload })];
      await page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), reply);
      await expect(status).toContainText('Heard by 1 family phone · measured on this phone.');
      await expectSoundLayout(page);
    });
  });
});
