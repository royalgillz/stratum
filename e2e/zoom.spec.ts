// The phone shell at every size, 200% zoom included (the zoom200 project): the bottom tab bar never overlaps its
// labels and keeps 48 px targets, the send status shrinks so it stops covering the screen, label chips stay readable.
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
  for (const tab of ['Listen', 'Report', 'Family', 'Ledger', 'Care']) {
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
  await expect(page.getByRole('tab', { name: 'Ledger' })).toHaveAttribute('aria-selected', 'true');
});

test('the send status shrinks to one line a few seconds after it changes; a failure keeps its size', async ({ page }) => {
  await page.clock.install();
  await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
  const sent = page.locator('#sent');
  const say = (text: string, cls = '') => sent.evaluate((e, [t, c]) => { e.setAttribute('class', c); e.textContent = t; }, [text, cls] as const);
  await say('⏳ Sending "People coughing or sick" to everyone nearby… keep the phone still.');
  const tall = (await sent.boundingBox())!.height;
  await page.clock.fastForward(5000);
  await expect(sent).toHaveClass(/small/);
  const small = (await sent.boundingBox())!.height;
  expect(small).toBeLessThan(tall);
  expect(small).toBeLessThanOrEqual(0.1 * page.viewportSize()!.height + 8); // about one line, also at 200% zoom
  const box = (await sent.boundingBox())!, bar = (await page.locator('.tabs').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 1); // above the tab bar, not under it
  await say('✔ Sent "People coughing or sick" to everyone nearby at 10:42.');
  await expect(sent).not.toHaveClass(/small/); // a change shows in full again
  await say('✖ Not sent: sound is blocked. Tap Send again.', 'err');
  await page.clock.fastForward(5000);
  expect((await sent.boundingBox())!.height).toBeGreaterThan(small); // the reason stays readable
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
