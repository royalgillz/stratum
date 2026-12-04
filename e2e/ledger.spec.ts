import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, test } from './layout.ts';

/** Keeps the app (whatever subscribes to 'reading') on window, so test readings and packets go through the real event
 *  path; `level`: the level chosen on the Report tab, as kept on the phone. */
async function hookApp(page: Page, level?: string) {
  await page.addInitScript((level) => {
    if (level) localStorage.setItem('stratum.level', level);
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
      if (type === 'reading') (window as unknown as { testApp: EventTarget }).testApp = this;
      return add.call(this, type, ...rest);
    };
  }, level);
}
const fire = (page: Page, type: 'reading' | 'packet', detail: object) =>
  page.evaluate(([type, detail]) => (window as unknown as { testApp: EventTarget }).testApp.dispatchEvent(new CustomEvent(type, { detail })), [type, detail] as const);
const reading = (tier?: string) => ({ t: 0, state: tier ? 'LIVE' : 'NO_HUM', snrDb: 20, label: 'LIVE', tier, deviationMHz: -60 });
/** Marks the app as listening without opening the microphone. */
const listening = (page: Page) => page.evaluate(() => {
  const a = (window as unknown as { testApp: EventTarget & { listening: boolean } }).testApp;
  a.listening = true;
  a.dispatchEvent(new CustomEvent('listening', { detail: true }));
});
/** A public report from level 5, member m, sent now (by the page's clock): "Power cut here" (0x10) unless `code`. */
const report = (page: Page, member: number, code = 0x10) => page.evaluate(([member, code]) => {
  const decoded = { type: 2, hops: 3, minute: Math.floor(Date.now() / 60000), keySet: 'public', public: true, duplicate: false, timesHeard: 1,
    payload: { member, code, level: 5, sector: 0, flags: code === 0x11 ? 1 : 0, value: 0 } };
  (window as unknown as { testApp: EventTarget }).testApp.dispatchEvent(new CustomEvent('packet', { detail: { decoded, bytes: new Uint8Array(), at: Date.now() } }));
}, [member, code] as const);

test.describe('cut odds on the Listen tab', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page, '5');
    await page.clock.install();
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
  });

  test("the Your level row gives the chosen level's odds, the same figures as the Odds tab; they count only under strain", async ({ page }) => {
    const row = page.locator('#row-odds'), word = page.locator('#levelWord');
    await page.locator('#yourLevel summary').click();
    await fire(page, 'reading', reading('AMBER'));
    await expect(row).toHaveText('Cut odds: level 5, no data yet');
    for (const m of [1, 2, 3]) await report(page, m); // three phones report level 5 dark during the event
    await fire(page, 'reading', reading('GREEN'));
    await page.clock.fastForward('11:00'); // the event closes 10 min after GREEN
    await fire(page, 'reading', reading('GREEN'));
    await expect(row).toHaveText('Cut odds: level 5, 67% at AMBER · LIVE');
    await expect(row).toHaveAttribute('data-sev', '0'); // GREEN: the odds do not raise the level
    await fire(page, 'reading', reading('AMBER'));
    await expect(row).toHaveAttribute('data-sev', '2');
    await expect(word).toHaveText('Be ready');
    // The Why line, frozen at tier entry, carries the same odds line and the report counts.
    await expect(page.locator('#why')).toContainText('Level 5: cut in 1 of 1 past AMBER event, odds 67% · LIVE; reports heard: 0 from your family, 3 public · LIVE');
    await fire(page, 'reading', reading('RED'));
    await expect(row).toHaveText('Cut odds: level 5, no data yet'); // the past event never reached RED
    await expectSoundLayout(page);
    await page.getByRole('tab', { name: 'Odds' }).click();
    await page.getByRole('button', { name: 'AMBER', exact: true }).click();
    await expect(page.locator('.odds-row.mine')).toContainText(/Level 5 You\s*67%\s*1 of 1 observed event cut/);
  });
});

test.describe('Odds screen', () => {
  test('the shared empty state until the phone listens: an icon, one sentence and Go to Listen', async ({ page }) => {
    await page.goto('/src/phone/#ledger', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('tab', { name: 'Odds' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'Odds of a power cut', exact: true })).toBeVisible();
    await expect(page.locator('#ledger-empty')).toContainText('Not listening');
    await expect(page.locator('#ledgerOut .empty svg')).toBeVisible();
    await expect(page.getByText('the odds reset when the page reloads')).toBeVisible();
    await expect(page.locator('.odds-row')).toHaveCount(0);
    await expectSoundLayout(page);
    await page.getByRole('button', { name: 'Go to Listen' }).click();
    await expect(page.getByRole('tab', { name: 'Listen' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Listen' })).toBeFocused(); // not dropped to the page
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Start listening' })).toBeFocused(); // the URL fragment names no element
  });

  test('six level rows with a bar and a percentage, your level tinted, AMBER or RED to choose; the rule one tap away', async ({ page }) => {
    await hookApp(page, '5');
    await page.clock.install();
    await page.goto('/src/phone/#ledger', { waitUntil: 'domcontentloaded' });
    await listening(page);
    const rows = page.locator('.odds-row');
    await expect(rows).toHaveCount(6);
    await expect(page.locator('.odds-cap')).toHaveText('Odds of being cut at ▲ AMBER, by level (LIVE)');
    await expect(rows.filter({ hasText: 'no data yet' })).toHaveCount(6); // never 50% with no event seen
    await expect(page.locator('.odds-row.mine')).toContainText('Level 5 You');
    expect((await rows.first().boundingBox())!.y, 'the rows start on the first screen').toBeLessThan(page.viewportSize()!.height);

    await fire(page, 'reading', reading('GREEN'));
    await fire(page, 'reading', reading('RED'));
    for (const m of [1, 2, 3]) await report(page, m);
    await fire(page, 'reading', reading('GREEN'));
    await page.clock.fastForward('11:00');
    await fire(page, 'reading', reading('GREEN'));
    const amber = page.getByRole('button', { name: 'AMBER', exact: true }), red = page.getByRole('button', { name: 'RED', exact: true }); // the shapes are not part of the names
    await expect(amber).toHaveAttribute('aria-pressed', 'true');
    await red.press('Enter'); // by keyboard: keeping focus is the point (Safari does not focus a clicked button)
    await expect(red).toHaveAttribute('aria-pressed', 'true');
    await expect(red).toBeFocused(); // redrawn, focus kept on the choice
    await expect(page.locator('.odds-cap')).toHaveText('Odds of being cut at ■ RED, by level (LIVE)');
    const mine = page.locator('.odds-row.mine');
    await expect(mine).toContainText(/67%\s*1 of 1 observed event cut/);
    await expect(mine.locator('.bar-fg')).toHaveAttribute('width', '67');
    const tint = await mine.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(tint).not.toBe(await rows.first().evaluate((e) => getComputedStyle(e).backgroundColor));
    await expect(page.getByText('Reports heard (LIVE): 0 from your family, 3 public.')).toBeVisible();
    await expect(page.getByText('anyone can send public reports')).toBeHidden(); // the caveats sit after the rows, folded
    await page.getByText('How this is worked out').click();
    await expect(page.getByText('AMBER once its pitch is 50 mHz below normal, RED at 150 mHz below')).toBeVisible();
    await expect(page.getByText('(c + 1) / (e + 2)')).toBeVisible();
    await expectSoundLayout(page);
  });

  test('each place heard reports from is one row: Worse, Better or Cleared, and "not re-heard for N min" instead of expiry', async ({ page }) => {
    await hookApp(page);
    await page.clock.install();
    await page.goto('/src/phone/#ledger', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await expect(page.getByText('No reports heard yet.')).toBeVisible();
    await report(page, 1);
    const row = page.locator('.report-rows li');
    await expect(row).toHaveText('Level 5, sector A: Power cut here · from 1 phone · public, unverified · heard just now · LIVE');
    await report(page, 2, 0x11); // power back at the same place
    await expect(row).toHaveText('Cleared Level 5, sector A: Power back · from 2 phones · public, unverified · heard just now · LIVE');
    await page.clock.fastForward('04:10');
    await expect(row).toContainText('not re-heard for 4 min', { timeout: 35_000 });
    await expectSoundLayout(page);
  });
});
