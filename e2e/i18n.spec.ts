// Every phone string goes through t() (src/phone/i18n.ts). Under the test seams' pseudo-locales every letter of every
// catalogue string is an accented one, so a visible text node with plain letters on a tab, in the Settings sheet, in
// Report's sheet or in the first-run card is English that skipped t(). The same walk in English, pseudo (35% longer)
// and right to left checks every tab and sheet fits: no sideways scroll, 44 px targets.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, FIRST_VISIT, test } from './layout.ts';

/** Visible text with plain letters, every disclosure opened first. Left as they are, so not counted: the name STRATUM,
 *  the label words LIVE, REPLAY and SIMULATED (chip() prints them bare; D-03 keeps them as chips in the Hollow),
 *  times, the sector letters A to D (District 7's places, data), and text marked as another language on purpose (a
 *  language's own name in the picker, the English family words). Screen-reader-only text counts. */
const english = (page: Page) => page.evaluate(() => {
  for (const d of document.querySelectorAll('details')) d.open = true;
  const found: string[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement!;
    if (el.closest('script, style') || !el.checkVisibility() || el.closest('[lang]') !== document.documentElement) continue;
    const left = n.textContent!.replace(/STRATUM|LIVE|REPLAY|SIMULATED|\b\d{1,2}:\d{2}(\s?[AP]M)?|\b[A-D]\b/g, '');
    if (/[A-Za-z]/.test(left)) found.push(`${el.id || el.className || el.tagName}: ${n.textContent!.trim().slice(0, 80)}`);
  }
  return found;
});

const TABS = ['listen', 'report', 'family', 'ledger', 'care'];

for (const [lang, tag, dir] of [['en', 'en', 'ltr'], ['pseudo', 'en-XA', 'ltr'], ['pseudo-rtl', 'ar-XB', 'rtl']] as const) {
  test.describe(`${lang}`, () => {
    test.use({ start: { lang } }); // every phone page opens with ?lang=<lang> (layout.ts)
    const scan = async (page: Page, where: string) => (lang === 'en' ? [] : (await english(page)).map((s) => `${where} > ${s}`));

    test('every tab, the Settings sheet and the Report sheet fit, and show no English', async ({ page }) => {
      await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('lang', tag);
      await expect(page.locator('html')).toHaveAttribute('dir', dir);
      const left: string[] = [];
      for (const tab of TABS) {
        await page.locator(`#tab-${tab}`).click();
        await expect(page.locator(`#screen-${tab}`)).toBeVisible();
        left.push(...await scan(page, tab));
        await expectSoundLayout(page);
      }
      await page.locator('#settingsBtn').click();
      await expect(page.locator('#settings')).toBeVisible();
      left.push(...await scan(page, 'settings'));
      await expectSoundLayout(page);
      await page.keyboard.press('Escape');
      await page.locator('#tab-report').click();
      await page.locator('.okbtn').click();
      await expect(page.locator('#confirm')).toBeVisible();
      left.push(...await scan(page, 'report sheet'));
      await expectSoundLayout(page);
      expect(left).toEqual([]);
    });

    test('the family words and their numbers, then the board, fit and read in typing order', async ({ page }) => {
      await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
      await page.locator('#create').click();
      const nums = page.locator('.nums');
      await expect(nums).toBeVisible();
      const left = await scan(page, 'words card');
      await expectSoundLayout(page);
      // The code reads left to right on any page, as it is typed: the first number is the leftmost on the first line.
      const [first, start] = await nums.evaluate((p) => {
        const r = document.createRange(), text = p.firstChild!;
        r.setStart(text, 0);
        r.setEnd(text, 1);
        const one = r.getBoundingClientRect();
        r.selectNodeContents(text);
        const line = [...r.getClientRects()].filter((c) => Math.abs(c.top - one.top) < 2);
        return [one.x, Math.min(...line.map((c) => c.x))];
      });
      expect(first! - start!).toBeLessThan(2);
      await page.locator('#hideWords').click();
      await expect(page.locator('#boardSec')).toBeVisible();
      left.push(...await scan(page, 'board'));
      await expectSoundLayout(page);
      expect(left).toEqual([]);
    });

    if (lang !== 'en') {
      test.describe(() => {
        test.use({ storageState: FIRST_VISIT });
        test('the first-run card shows no English', async ({ page }) => {
          await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
          await expect(page.locator('.firstrun')).toBeVisible();
          expect(await english(page)).toEqual([]);
        });
      });
    }
  });
}

test('English stays English: the seam takes only the pseudo-locales', async ({ page }) => {
  await page.goto('/src/phone/?lang=xx', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('tab', { name: 'Listen' })).toBeVisible();
});

test('Settings offers English only, named in its own script; no unreviewed language is offered (D-12)', async ({ page }) => {
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  await page.locator('#settingsBtn').click();
  const lang = page.locator('#set-lang');
  await expect(lang.getByRole('heading', { name: 'Language' })).toBeVisible();
  const choices = lang.getByRole('radio');
  await expect(choices).toHaveCount(1);
  await expect(lang.getByRole('radio', { name: 'English' })).toBeChecked();
  await expect(lang.locator('label')).toHaveAttribute('lang', 'en');
  await expect(lang).toContainText('More languages come once a native speaker has checked each translation.');
  await expect(lang).not.toContainText(/Українська|العربية|Español/);
  await expectSoundLayout(page);
});

test.describe(() => {
  test.use({ start: { lang: 'pseudo' } });
  test('choosing a language keeps it on the phone and opens the app again in it', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.removeItem('stratum.lang'));
    await page.locator('#settingsBtn').click();
    const english = page.locator('#set-lang').getByRole('radio', { name: 'English' });
    await expect(english).not.toBeChecked(); // the page is in the pseudo-locale
    await Promise.all([page.waitForEvent('load'), english.click()]);
    expect(await page.evaluate(() => localStorage.getItem('stratum.lang'))).toBe('en');
  });
});
