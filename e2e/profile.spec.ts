// Profiles (4A.1, 4A.4, D-03): shelter mode shows its own tabs in its own order, plain words where the Hollow shows the
// label chips, and no fiction word on the screens and Settings rows this lane writes; the Hollow keeps today's app.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, test } from './layout.ts';

/** The fiction words that must never show in shelter mode (scripts/fiction-scan.mjs scans the field build for them). */
const FICTION = /\bHollow\b|\bDirectorate\b|\bDistrict 7\b|\bjudge mode\b|\bAna Reyes\b/i;
/** Visible text inside `selector`, every disclosure opened first; the web app's switch to the Hollow demo left out (D-02
 *  offers it there; the field build has none). */
const textOf = (page: Page, selector: string) => page.locator(selector).evaluate((root) => {
  for (const d of root.querySelectorAll('details')) d.open = true;
  const out: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement!;
    if (el.checkVisibility() && !el.closest('#switchProfile, #switchHelp') && n.textContent!.trim()) out.push(n.textContent!.trim());
  }
  return out.join(' ');
});

test.describe('shelter mode', () => {
  test.use({ start: { profile: 'shelter' } });

  test('shows Family, Report, Listen and Care in that order, opens on Family, and has no Odds', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('tab')).toHaveText(['Family', 'Report', 'Listen', 'Care']);
    await expect(page.getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tabName')).toHaveText('Family');
    await page.goto('/src/phone/#ledger', { waitUntil: 'domcontentloaded' }); // an old link to Odds lands on the first tab
    await expect(page.getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#screen-ledger')).toBeEmpty();
    // Arrow keys move along the profile's order.
    await page.getByRole('tab', { name: 'Family' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Report' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Care' })).toHaveAttribute('aria-selected', 'true');
    await expectSoundLayout(page);
  });

  test('Report and the Settings rows this lane writes say no fiction word; About says the labels in plain words', async ({ page }) => {
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    expect(await textOf(page, '#screen-report')).not.toMatch(FICTION);
    await page.getByRole('button', { name: 'Settings' }).click();
    for (const slot of ['#set-setup', '#set-send']) expect(await textOf(page, slot), slot).not.toMatch(FICTION);
    const legend = page.locator('#set-about .legend');
    await expect(legend).toHaveText('Every number says where it comes from: measured on this phone, a recording played back, or simulated (not heard).');
    await expect(legend.locator('.chip')).toHaveCount(0);
    await expect(page.locator('#set-about .home-link')).toBeHidden();
    await expect(page.locator('#set-setup')).toContainText('Shelter mode.');
    await expectSoundLayout(page);
  });
});

test.describe('shelter mode, right to left', () => {
  test.use({ start: { profile: 'shelter', lang: 'pseudo-rtl' } });

  test('Report, its own places, the send dialog and Settings lay out right to left in a longer language', async ({ page }) => {
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('#own > summary').click();
    await expectSoundLayout(page);
    await page.locator('#screen-report button[data-code]').first().click();
    await expect(page.locator('#confirm')).toBeVisible();
    await expectSoundLayout(page);
    await page.keyboard.press('Escape');
    await page.locator('#settingsBtn').click();
    await expect(page.locator('#set-setup')).toBeVisible();
    await expectSoundLayout(page);
  });
});

test('the Hollow keeps its five tabs, its chips and its home link', async ({ page }) => {
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('tab')).toHaveText(['Listen', 'Report', 'Family', 'Odds', 'Care']);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('#set-about .legend .chip')).toHaveCount(3);
  await expect(page.locator('#set-about .home-link')).toBeVisible();
  await expect(page.locator('#set-setup')).toContainText('The Hollow demo.');
  await expect(page.locator('#set-setup').getByRole('button', { name: 'Set up for a real place' })).toBeVisible();
});
