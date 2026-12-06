// What an iPhone or iPad sees that other phones do not (3iC): Add to Home Screen in the first-run card and in a Settings
// row, the Family line that points there, the notice text per place, the wipe that names both copies, and About.
// Stubbed: not yet tested on an iPhone. Every other phone keeps what it showed before.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, FIRST_VISIT, IPHONE_APP, IPHONE_TAB, stubPlatform, test, type PlatformStub } from './layout.ts';

const INSTALL = 'Add STRATUM to your Home Screen';
const ANDROID: PlatformStub = { vibrate: true, audioSession: false, touchPoints: 5 };
const NOTICE = 'A phone browser stops the microphone when the screen turns off or another app is in front. STRATUM can then put a notice on this phone, with its own buzz, so you know it is not listening. Tap the notice to come back. Your browser asks for permission first.';

const settings = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  return page.getByRole('dialog', { name: 'Settings' });
};

test.describe('first visit', () => {
  test.use({ storageState: FIRST_VISIT });

  test('in a Safari tab the first-run card says how to add STRATUM to the Home Screen and why', async ({ page }) => {
    await stubPlatform(page, IPHONE_TAB);
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Try the Hollow demo' }).click(); // the first open asks first (D-02)
    const card = page.getByRole('region', { name: 'New here?' });
    await expect(card.getByRole('heading', { name: INSTALL })).toBeVisible();
    await expect(card).toContainText('Tap Share, then Add to Home Screen, then open STRATUM from its icon.');
    await expect(card.locator('.why li')).toHaveText([
      'Safari deletes what STRATUM keeps after 7 days of Safari use without a tap in STRATUM.',
      'Only the Home Screen app can show a notice when listening stops.',
      'The Home Screen app keeps its own copy: if your family is not there, join it in the app.',
      'The iPhone may ask for the microphone each time STRATUM opens.',
    ]);
    await expect(card).toContainText('iPhone: iOS 16.4 or later. Not yet tested on an iPhone.');
    await expectSoundLayout(page);
  });

  for (const [where, stub] of [['the Home Screen app', IPHONE_APP], ['Android', ANDROID]] as const) {
    test(`in ${where} the first-run card is as before, with no Home Screen block`, async ({ page }) => {
      await stubPlatform(page, stub);
      await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Try the Hollow demo' }).click();
      await expect(page.getByRole('region', { name: 'New here?' })).toBeVisible();
      await expect(page.getByText(INSTALL)).toHaveCount(0);
    });
  }
});

test('in a Safari tab Settings starts with the Home Screen row, and the notice line links to it', async ({ page }) => {
  await stubPlatform(page, IPHONE_TAB);
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
  const sheet = await settings(page);
  const row = sheet.getByRole('region', { name: INSTALL });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Not yet tested on an iPhone.');
  await expect(sheet.locator('#noticeWhy')).toHaveText('In a Safari tab, listening may go on with the screen locked; not yet tested on an iPhone. A notice when listening stops needs the Home Screen app.');
  await expect(sheet.locator('#notifyState')).toContainText('On iPhone the notice needs Add to Home Screen first. Not yet tested on an iPhone.');
  await sheet.locator('#set-install').evaluate((e) => e.parentElement!.scrollTo(0, e.parentElement!.scrollHeight)); // away from the row
  await sheet.getByRole('button', { name: 'How to add STRATUM to the Home Screen' }).click();
  await expect(sheet.locator('#set-install')).toBeFocused();
  await expect(row).toBeInViewport();
  await expectSoundLayout(page);
});

test('in the Home Screen app: no Home Screen row; the notice and the update line say what the app does', async ({ page }) => {
  await stubPlatform(page, IPHONE_APP);
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
  const sheet = await settings(page);
  await expect(sheet.locator('#set-install')).toBeHidden();
  await expect(sheet.locator('#noticeWhy')).toHaveText('In the Home Screen app, listening stops when you lock the screen or leave STRATUM. STRATUM can then put a notice on this phone, with no buzz, so you know it is not listening. Your browser asks for permission first. Not yet tested on an iPhone.');
  await expect(sheet.locator('#updateWhen')).toHaveText('STRATUM keeps running the copy saved on this phone until you tap Update, or until you close STRATUM fully and open it again (not yet tested on an iPhone).');
  await expect(sheet.locator('#persist')).toHaveText(/^(Kept: this browser will not clear|Not kept for sure: this browser may clear) what STRATUM keeps when storage runs low\.$/);
  await expectSoundLayout(page);
});

test('on Android Settings is as before: no Home Screen row, the notice with its own buzz, no storage line', async ({ page }) => {
  await stubPlatform(page, ANDROID);
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
  const sheet = await settings(page);
  await expect(sheet.locator('#set-install')).toBeHidden();
  await expect(sheet.locator('#noticeWhy')).toHaveText(NOTICE);
  await expect(sheet.locator('#updateWhen')).toHaveText('STRATUM keeps running the copy saved on this phone until you tap Update, or until every STRATUM tab has closed.');
  await expect(sheet.locator('#egress')).toContainText('left this site'); // About is filled in
  await expect(sheet.locator('#persist')).toBeHidden();
});

test('in a Safari tab Family says to add STRATUM to the Home Screen first, and the wipe names both copies', async ({ page }) => {
  await stubPlatform(page, IPHONE_TAB);
  await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#screen-family')).toContainText('Add to Home Screen first, so the family is kept (not yet tested on an iPhone).');
  await expect(page.getByRole('button', { name: 'Create a family' })).toBeEnabled(); // never blocking
  await expectSoundLayout(page);
  await page.locator('#screen-family').getByRole('button', { name: 'How to add STRATUM to the Home Screen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Settings' });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('#set-install')).toBeFocused();

  const both = 'On iPhone, Safari and the Home Screen app keep separate copies: remove it in both (not yet tested on an iPhone).';
  await expect(sheet.locator('#set-wipe')).toContainText(both);
  const said = new Promise<string>((ok) => page.once('dialog', (d) => { ok(d.message()); void d.dismiss(); }));
  await sheet.getByRole('button', { name: 'Remove everything STRATUM keeps on this phone' }).click();
  expect(await said).toBe(`Remove everything STRATUM keeps on this phone? You need your family words to join your family again. ${both}`);
});

// The Home Screen app is one of the two copies: its wipe names both too, but it is not asked to add itself again.
for (const [where, stub, both] of [['the Home Screen app', IPHONE_APP, true], ['Android', ANDROID, false]] as const) {
  test(`in ${where} Family has no Home Screen line; the wipe ${both ? 'names both copies' : 'is as before'}`, async ({ page }) => {
    await stubPlatform(page, stub);
    await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Create a family' })).toBeVisible();
    await expect(page.locator('#screen-family')).not.toContainText('Add to Home Screen first');
    const sheet = await settings(page);
    await expect(sheet.locator('#set-wipe')).toContainText('It is not a forensic wipe of the phone.');
    if (both) await expect(sheet.locator('#set-wipe')).toContainText('separate copies');
    else await expect(sheet.locator('#set-wipe')).not.toContainText('separate copies');
  });
}

// WebKit (Safari's engine; on Windows here, not yet tested on an iPhone) does not scroll a focused control clear of the
// tab bar by itself: phone.ts does. Every control Tab reaches on Report is fully on screen, under the bars.
test('Tab through Report: every focused control is clear of the tab bar and the top bars', async ({ page }) => {
  await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Report' }).focus();
  for (let i = 0; i < 18; i++) {
    await page.keyboard.press('Tab');
    const where = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      if (!el || el.closest('.tabs, dialog, .banner, #statusLine') || el === document.body) return null;
      const r = el.getBoundingClientRect(), pad = getComputedStyle(document.documentElement);
      return { what: `${el.tagName} ${el.textContent!.trim().slice(0, 30)}`, top: r.top, bottom: r.bottom, min: parseFloat(pad.scrollPaddingTop) - 8, max: innerHeight - parseFloat(pad.scrollPaddingBottom) + 8 };
    });
    if (!where) continue;
    expect(where.top, `${where.what} below the top bars`).toBeGreaterThanOrEqual(where.min - 1);
    expect(where.bottom, `${where.what} above the tab bar`).toBeLessThanOrEqual(where.max + 1);
  }
});
