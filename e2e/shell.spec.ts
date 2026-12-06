// The phone page's shell (phone.ts, index.html): the tabs and the address, the family basics every screen leans on, the
// first-run card and the Settings sheet (its focus, night colours and the readable font). Listen is listen.spec.ts.
import { expect } from '@playwright/test';
import { NEW_FAMILY_WORDS } from '../src/phone/family-words.ts';
import { expectFocusNotObscured, expectSoundLayout, expectTabBar, FIRST_VISIT, test } from './layout.ts';

const VISIBLE_TABS = [
  ['Listen', 'Listen to the grid'],
  ['Report', 'Report'],
  ['Family', 'Family'],
  ['Odds', 'Odds of a power cut'],
  ['Care', 'Breath Count'],
] as const;

/** WCAG contrast ratio of two computed rgb() colours. */
function contrast(a: string, b: string) {
  const lum = (c: string) => {
    const [r, g, bl] = c.match(/\d+(\.\d+)?/g)!.slice(0, 3).map((v) => { const s = Number(v) / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test.describe('phone page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  });

  test('every tab lays out cleanly, shows its screen and names it in the app bar', async ({ page }) => {
    for (const [tab, heading] of VISIBLE_TABS) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(`STRATUM: ${tab}`);
      await expectSoundLayout(page);
      await expectTabBar(page);
    }
    // The app bar: 48 px at least, Settings a 48 px target. No page header paragraphs above the screen any more.
    expect((await page.locator('.appbar').boundingBox())!.height).toBeGreaterThanOrEqual(48);
    const s = (await page.getByRole('button', { name: 'Settings' }).boundingBox())!;
    expect(Math.min(s.width, s.height)).toBeGreaterThanOrEqual(48);
    await expect(page.locator('body > header p')).toHaveCount(0);
  });

  test('arrow keys, Home and End move between tabs and the address keeps the screen', async ({ page }) => {
    await page.getByRole('tab', { name: 'Listen' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Report' })).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/#report$/);
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Care' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Care' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight'); // wraps
    await expect(page.getByRole('tab', { name: 'Listen' })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Home');
    await expect(page.getByRole('tab', { name: 'Listen' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Report', exact: true })).toBeVisible();
  });

  test('after a hash change focus goes to the selected tab: a "Go to" link, then the back button', async ({ page }) => {
    await page.getByRole('tab', { name: 'Family' }).click();
    await expect(page.getByRole('tab', { name: 'Family' })).toBeFocused();
    await page.evaluate(() => { location.hash = '#report'; }); // a "Go to" link: a new history entry
    await expect(page.getByRole('tab', { name: 'Report' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Report' })).toBeFocused(); // not left on Family, no longer selected
    await page.goBack();
    await expect(page.getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Family' })).toBeFocused();
    // From inside a screen: Report's "Go to Family tab" hides its own panel, and focus follows to Family's first step.
    await page.getByRole('tab', { name: 'Report' }).click();
    await page.getByRole('button', { name: 'I am OK' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Go to Family tab' }).click();
    await expect(page.getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Create a family' })).toBeFocused(); // no family yet: focus lands on Create
  });

  test('creates a family and shows its words', async ({ page }) => {
    await page.getByRole('tab', { name: 'Family' }).click();
    await page.getByRole('button', { name: 'Create a family' }).click();
    const words = (await page.locator('.words').textContent())!.trim().split(/\s+/);
    expect(words).toHaveLength(NEW_FAMILY_WORDS);
    await expect(page.getByRole('button', { name: 'Leave family' })).toBeVisible();
    await expectSoundLayout(page);
  });

  test('rejects a mistyped family word with a readable message', async ({ page }) => {
    await page.getByRole('tab', { name: 'Family' }).click();
    const input = page.getByLabel('Family words or their numbers');
    await input.fill('abandon ability able about above xylophonez');
    await page.getByRole('button', { name: 'Join family' }).click();
    await expect(page.getByRole('alert')).toContainText('xylophonez');
    await expect(input).toHaveValue('abandon ability able about above xylophonez'); // one typo, not every word to retype
    await expect(input).toBeFocused();
    await input.fill('abandon ability able about above absent');
    await input.press('Enter'); // the phone keyboard's Go button submits
    await expect(page.locator('.words')).toBeFocused(); // the new words are read out
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Leave family' }).press('Enter'); // by keyboard: Safari does not focus a clicked button (3iC.6 adds the tap)
    await expect(page.getByRole('button', { name: 'Create a family' })).toBeFocused();
    await expectSoundLayout(page);
  });

  test('OK without a family points the user to the Family tab', async ({ page }) => {
    await page.getByRole('tab', { name: 'Report' }).click();
    await page.getByRole('button', { name: 'I am OK' }).click();
    await expect(page.getByRole('dialog')).toContainText('Family tab');
    await page.getByRole('dialog').getByRole('button', { name: 'Go to Family tab' }).click();
    await expect(page.getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Create a family' })).toBeVisible();
  });
});

test.describe('first visit', () => {
  test.use({ storageState: FIRST_VISIT });

  test('a first-run card on Listen says what this is and how to try it, once; dismissing keeps focus on the screen', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Try the Hollow demo' }).click(); // the first open asks first (D-02)
    const card = page.getByRole('region', { name: 'New here?' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('STRATUM hears the grid and tells your family you are OK. Sound only: no network needed.');
    await expect(card).toContainText('Alone? Try the Care tab.');
    await expect(card.getByRole('link', { name: 'judge mode' })).toHaveAttribute('href', '/src/district/judge.html');
    // The laptop hint shows only on a wide screen, where a judge has opened the phone page by mistake.
    await expect(card.getByText('On a laptop?')).toBeVisible({ visible: page.viewportSize()!.width >= 900 });
    // The tier card (the onboarding itself) keeps the top 40% of the screen; the first-run card comes after it.
    expect((await page.locator('#tierCard').boundingBox())!.y).toBeLessThan(0.4 * page.viewportSize()!.height);
    expect((await card.boundingBox())!.y).toBeGreaterThan((await page.locator('#tierCard').boundingBox())!.y);
    await expectSoundLayout(page);
    // Only on Listen.
    await page.getByRole('tab', { name: 'Report' }).click();
    await expect(page.getByText('New here?')).toBeHidden();
    await page.getByRole('tab', { name: 'Listen' }).click();
    await card.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start listening' })).toBeFocused();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Listen to the grid' })).toBeVisible();
    await expect(page.getByText('New here?')).toHaveCount(0);
  });
});

test.describe('settings sheet', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  });

  test('opens as a sheet with the version and the three labels, keeps focus inside, closes on Esc and returns focus', async ({ page }) => {
    const open = page.getByRole('button', { name: 'Settings' });
    await open.click();
    const sheet = page.getByRole('dialog', { name: 'Settings' });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('#version')).toHaveText(/^Version \d+\.\d+\.\d+, build /);
    await expect(sheet.locator('.legend')).toHaveText('LIVE measured on this phone, REPLAY real recordings played back, SIMULATED from the model of the Hollow.');
    await expect(sheet).toContainText('The first visit and an update still trust whoever serves this site');
    await expectSoundLayout(page);
    // Tab and Shift+Tab cycle inside the sheet, past its last and its first stop.
    const stops = await sheet.evaluate((d) => [...d.querySelectorAll<HTMLElement>('button, input, select, summary, a[href]')].filter((e) => e.offsetParent !== null).length);
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < stops + 2; i++) {
        await page.keyboard.press(key);
        expect(await page.evaluate(() => !!document.activeElement?.closest('#settings')), `${key} ${i + 1} of ${stops + 2}`).toBe(true);
      }
    }
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(open).toBeFocused();
    await open.click();
    await sheet.getByRole('button', { name: 'Close settings' }).click();
    await expect(sheet).toBeHidden();
    await expect(open).toBeFocused();
  });

  test('inside the sheet, no focused control hides under its sticky header', async ({ page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Close settings' }).focus();
    await expectFocusNotObscured(page, 40); // focus cycles inside the sheet: 40 stops go round it at least once
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`night colours (${scheme} system): black, AA text and tier colours, kept after a reload`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByLabel('Night colours').check();
      await page.keyboard.press('Escape');
      await page.reload({ waitUntil: 'domcontentloaded' });
      const c = await page.evaluate(() => {
        const v = (name: string) => { const d = document.createElement('i'); d.style.color = `var(${name})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
        return { bg: getComputedStyle(document.body).backgroundColor, fg: v('--fg'), muted: v('--muted'), accent: v('--accent'), green: v('--green'), amber: v('--amber'), red: v('--red'), surface: v('--surface-2'), scheme: getComputedStyle(document.documentElement).colorScheme };
      });
      expect(c.bg).toBe('rgb(0, 0, 0)');
      expect(c.scheme).toBe('dark');
      for (const k of ['fg', 'muted', 'accent', 'green', 'amber', 'red'] as const) {
        expect(contrast(c[k], c.bg), `${k} on the night background`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c[k], 'rgb(23, 24, 26)'), `${k} on the sheet`).toBeGreaterThanOrEqual(4.5);
      }
      for (const [tab] of VISIBLE_TABS) {
        await page.getByRole('tab', { name: tab }).click();
        await expectSoundLayout(page);
      }
    });
  }

  test('the readable font: Atkinson Hyperlegible on every tab with no overflow; not offered for a non-Latin UI', async ({ page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Readable font').check();
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.fonts.ready);
    expect((await page.evaluate(() => getComputedStyle(document.body).fontFamily)).replaceAll('"', '')).toMatch(/^Atkinson Hyperlegible,/); // WebKit writes the name unquoted
    expect(await page.evaluate(() => document.fonts.check('16px "Atkinson Hyperlegible"'))).toBe(true);
    for (const [tab] of VISIBLE_TABS) {
      await page.getByRole('tab', { name: tab }).click();
      await expectSoundLayout(page);
      await expectTabBar(page);
    }
    // A Ukrainian UI (the language layer comes later; here the page's lang says it): the option and the font go.
    await page.evaluate(() => { document.documentElement.lang = 'uk'; });
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Readable font')).toBeHidden();
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).not.toMatch(/Atkinson/);
  });
});
