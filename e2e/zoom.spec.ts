// The phone shell at every size, 200% zoom included (the zoom200 project): the bottom tab bar never overlaps its
// labels and keeps 48 px targets, the send status steps out of the way without losing a word, label chips stay readable.
import { expect, test } from '@playwright/test';
import { expectSoundLayout, expectTabBar } from './layout.ts';

// The four web pages at every size, 200% zoom included: nothing scrolls sideways and every target is 44 px.
for (const [path, ready] of [['/', '#parts > li.part'], ['/src/district/judge.html', '#card .tiercard'], ['/src/district/?test', '#map-stratum g.cell'], ['/src/district/coverage.html', '#matrix > li']] as const) {
  test(`${path}: no sideways scroll, 44 px targets`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator(ready).first()).toBeAttached({ timeout: 15_000 });
    await expectSoundLayout(page);
  });
}

test('the tab bar: icon over label, 48 px, no overlap or cut label on any tab; arrow keys still move', async ({ page }) => {
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  for (const tab of ['Listen', 'Report', 'Family', 'Odds', 'Care']) {
    await page.getByRole('tab', { name: tab }).click();
    await expectTabBar(page);
    await expectSoundLayout(page);
    // The end of the screen scrolls clear of the bar.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const last = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[role=tabpanel]:not([hidden])')!;
      return { bottom: panel.getBoundingClientRect().bottom, bar: document.querySelector('.tabs')!.getBoundingClientRect().top };
    });
    expect(last.bottom).toBeLessThanOrEqual(last.bar + 1);
  }
  await expect(page.locator('.tabs svg[aria-hidden=true]')).toHaveCount(5);
  await page.getByRole('tab', { name: 'Care' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Odds' })).toHaveAttribute('aria-selected', 'true');
});

test('the send status leaves its spot over the screen a few seconds after it changes, every word kept; a failure stays in view', async ({ page }) => {
  await page.clock.install();
  await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
  const sent = page.locator('#sent');
  const say = (text: string, cls = '') => sent.evaluate((e, [t, c]) => { e.setAttribute('class', c); e.textContent = t; }, [text, cls] as const);
  const how = () => sent.evaluate((e) => ({ position: getComputedStyle(e).position, cut: e.scrollWidth > e.clientWidth }));
  const aboveBar = async () => {
    const box = (await sent.boundingBox())!, bar = (await page.locator('.tabs').boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 1); // above the tab bar, not under it
  };
  await say('Played "People coughing or sick" out loud at 10:42. Phones within a few metres that are listening will get it. Heard relayed, 1 hop (not verified), 10:42 · LIVE.');
  expect(await how()).toEqual({ position: 'sticky', cut: false });
  await aboveBar();
  await page.clock.fastForward(5000);
  await expect(sent).toHaveClass(/small/);
  expect(await how(), 'in the page under the cards, nothing cut off').toEqual({ position: 'static', cut: false });
  await say('Played "People coughing or sick" out loud at 10:43.');
  await expect(sent).not.toHaveClass(/small/); // a change shows in view again
  await say('Not sent: sound is blocked. Try again.', 'err');
  await page.clock.fastForward(5000);
  expect(await how()).toEqual({ position: 'sticky', cut: false }); // the reason stays in view
  await aboveBar();
  await expectSoundLayout(page);
});

test('label chips are at least 14 px, also at 200% zoom', async ({ page }) => {
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Settings' }).click();
  const sizes = await page.locator('#settings .chip').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(sizes).toHaveLength(3);
  for (const s of sizes) expect(s).toBeGreaterThanOrEqual(14);
  await expectSoundLayout(page);
});

test('District 7 on a short screen (200% zoom): the bar scrolls away, so a jump puts the maps at the top, not a bar height down', async ({ page }) => {
  test.skip(page.viewportSize()!.height > 500, 'a taller screen keeps the bar sticky; district.spec.ts checks the jump there');
  await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
  const cut = page.locator('#jump-cut');
  await expect(cut).toHaveText(/^Jump to the day-\d+ cut$/, { timeout: 30_000 }); // the pre-pass has found the cut
  await cut.click();
  const top = async () => (await page.locator('#maps').boundingBox())!.y;
  await expect.poll(top, { timeout: 15_000 }).toBeLessThanOrEqual(24); // 16 px below the top of the screen
  expect(await top()).toBeGreaterThanOrEqual(0);
});
