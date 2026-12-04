// Every phone string goes through t() (src/phone/i18n.ts). Under the test seams' pseudo-locales every letter of every
// catalogue string is an accented one, so a visible text node with plain letters on a tab, in the Settings sheet, in
// Report's sheet or in the first-run card is English that skipped t().
import { expect, type Page } from '@playwright/test';
import { FIRST_VISIT, test } from './layout.ts';

/** Visible text with plain letters, every disclosure opened first. Left as they are, so not counted: the name STRATUM,
 *  the label words LIVE, REPLAY and SIMULATED (chip() prints them bare; D-03 keeps them as chips in the Hollow),
 *  times, and the sector letters A to D (District 7's places, data). Screen-reader-only text counts. */
const english = (page: Page) => page.evaluate(() => {
  for (const d of document.querySelectorAll('details')) d.open = true;
  const found: string[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement!;
    if (el.closest('script, style') || !el.checkVisibility()) continue;
    const left = n.textContent!.replace(/STRATUM|LIVE|REPLAY|SIMULATED|\b\d{1,2}:\d{2}(\s?[AP]M)?|\b[A-D]\b/g, '');
    if (/[A-Za-z]/.test(left)) found.push(`${el.id || el.className || el.tagName}: ${n.textContent!.trim().slice(0, 80)}`);
  }
  return found;
});

const TABS = ['listen', 'report', 'family', 'ledger', 'care'];

for (const [lang, tag, dir] of [['pseudo', 'en-XA', 'ltr'], ['pseudo-rtl', 'ar-XB', 'rtl']] as const) {
  test.describe(`${lang}`, () => {
    test.use({ start: { lang } }); // every phone page opens with ?lang=<lang> (layout.ts)

    test('every tab, the Settings sheet and the Report sheet show no English', async ({ page }) => {
      await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('lang', tag);
      await expect(page.locator('html')).toHaveAttribute('dir', dir);
      const left: string[] = [];
      for (const tab of TABS) {
        await page.locator(`#tab-${tab}`).click();
        await expect(page.locator(`#screen-${tab}`)).toBeVisible();
        left.push(...(await english(page)).map((s) => `${tab} > ${s}`));
      }
      await page.locator('#settingsBtn').click();
      await expect(page.locator('#settings')).toBeVisible();
      left.push(...(await english(page)).map((s) => `settings > ${s}`));
      await page.keyboard.press('Escape');
      await page.locator('#tab-report').click();
      await page.locator('.okbtn').click();
      await expect(page.locator('#confirm')).toBeVisible();
      left.push(...(await english(page)).map((s) => `report sheet > ${s}`));
      expect(left).toEqual([]);
    });

    test.describe(() => {
      test.use({ storageState: FIRST_VISIT });
      test('the first-run card shows no English', async ({ page }) => {
        await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('.firstrun')).toBeVisible();
        expect(await english(page)).toEqual([]);
      });
    });
  });
}

test('English stays English: the seam takes only the pseudo-locales', async ({ page }) => {
  await page.goto('/src/phone/?lang=xx', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('tab', { name: 'Listen' })).toBeVisible();
});
