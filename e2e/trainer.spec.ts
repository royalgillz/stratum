import { expect, type FrameLocator, type Page } from '@playwright/test';
import { NEW_FAMILY_WORDS } from '../src/phone/family-words.ts';
import { expectSoundLayout, needs, test } from './layout.ts';

// The trainer demo (src/board/trainer.html): two phone frames in memory on the SIMULATED bridge, a guided script, no
// sound played and nothing kept on disk.

// Every frame counts the sounds it starts (an oscillator or a buffer source), so "no audio played" is checked, not assumed.
const countSounds = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { soundsStarted: number };
  w.soundsStarted = 0;
  if (typeof AudioScheduledSourceNode === 'undefined') return; // no Web Audio here (WebKit on Windows): nothing can play
  const start = AudioScheduledSourceNode.prototype.start;
  AudioScheduledSourceNode.prototype.start = function (this: AudioScheduledSourceNode, ...a: Parameters<typeof start>) { w.soundsStarted++; return start.apply(this, a); };
});

/** Opens a tab in a phone frame, past the phone's own first-run card if it shows one. The frame's bottom is scrolled
 *  into view first: its tab bar is fixed there, and Chromium scrolls no outer page for a fixed element. */
async function tab(frame: FrameLocator, name: string) {
  await expect(frame.getByRole('tab', { name })).toBeVisible({ timeout: 30_000 }); // a phone frame loads slowly in WebKit on Windows
  await frame.owner().evaluate((f) => f.scrollIntoView({ block: 'end' }));
  const ok = frame.getByRole('button', { name: 'Got it' });
  if (await ok.isVisible()) await ok.click();
  await frame.getByRole('tab', { name }).click();
}

test.describe('trainer demo', () => {
  test.beforeEach(async ({ page }) => {
    await countSounds(page);
    await page.goto('/src/board/trainer.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'STRATUM: Trainer demo' })).toBeVisible();
  });

  test('shows two phone frames in shelter mode on the bridge, the SIMULATED line and the script, and fits in both themes', async ({ page }) => {
    await expect(page.getByText('SIMULATED: the two phones pass messages inside this page, not by sound.')).toBeVisible();
    const src = await page.locator('iframe').evaluateAll((fs) => fs.map((f) => new URL((f as HTMLIFrameElement).src).search));
    expect(src).toHaveLength(2);
    expect(src[0]).toBe(src[1]);
    expect(src[0]).toMatch(/^\?memory&bridge=[0-9a-f]{12}&profile=shelter$/);
    await expect(page.getByTitle('Phone A')).toBeVisible();
    await expect(page.getByTitle('Phone B')).toBeVisible();
    await expect(page.getByRole('status')).toHaveText(/^Step 1 of 8: /);
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await expectSoundLayout(page);
    }
  });

  test('Back and Next move through the script by keyboard, and Start again empties both phones', async ({ page }) => {
    const next = page.getByRole('button', { name: 'Next' });
    await expect(page.getByRole('button', { name: 'Back' })).toBeHidden();
    await next.focus();
    for (let i = 0; i < 7; i++) await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText(/^Step 8 of 8: /);
    await expect(page.getByRole('button', { name: 'Start again' })).toBeFocused();
    await page.getByRole('button', { name: 'Back' }).press('Enter');
    await expect(page.getByRole('status')).toHaveText(/^Step 7 of 8: /);
    await next.press('Enter');
    const bridge = await page.locator('iframe').first().getAttribute('src');
    await page.getByRole('button', { name: 'Start again' }).press('Enter');
    await expect(page.getByRole('status')).toHaveText(/^Step 1 of 8: /);
    expect(await page.locator('iframe').first().getAttribute('src')).not.toBe(bridge); // a new bridge, two new phones
  });
});

test.describe('trainer demo, one round', () => {
  // On the bridge the phone still waits for its audio context before a send (send.ts), and WebKit on Windows has none.
  needs('AudioContext');
  test.beforeEach(async ({ page }) => {
    await countSounds(page);
    await page.goto('/src/board/trainer.html', { waitUntil: 'domcontentloaded' });
  });

  test('the script runs end to end: create, write down, join, send OK, read the board, leave; no sound and nothing kept', async ({ page }) => {
    const before = await page.evaluate(() => Object.keys(localStorage).sort());
    const a = page.frameLocator('iframe[title="Phone A"]'), b = page.frameLocator('iframe[title="Phone B"]');
    const next = page.getByRole('button', { name: 'Next' }), step = page.getByRole('status');
    page.on('dialog', (d) => void d.accept()); // Leave family asks first

    await next.click(); // 2: create on A
    await expect(page.locator('#steps li[aria-current=step]')).toContainText('On phone A, open Family and tap "Create a family"');
    await tab(a, 'Family');
    await a.getByRole('button', { name: 'Create a family' }).click();
    const words = (await a.locator('.words').innerText()).trim().split(/\s+/).join(' ');
    expect(words.split(' ')).toHaveLength(NEW_FAMILY_WORDS);

    // The frames share no words: B is still empty.
    await tab(b, 'Family');
    await expect(b.getByRole('button', { name: 'Create a family' })).toBeVisible();
    await expect(b.locator('body')).not.toContainText(words);

    await next.click(); // 3: write them down
    await next.click(); // 4: join on B
    await b.getByLabel('Family words or their numbers').fill(words);
    await b.getByRole('button', { name: 'Join family' }).click();
    await expect(b.getByRole('button', { name: 'Leave family' })).toBeVisible();

    await next.click(); // 5: send OK from B
    await expect(step).toHaveText(/^Step 5 of 8: /);
    await tab(b, 'Report');
    for (const [group, value] of [['level', '2'], ['sector', '1']] as const) {
      const radio = b.locator(`input[name=${group}][value="${value}"]`);
      if (await radio.count()) await radio.check({ force: true }); // a place, while the phone still asks for one
    }
    await b.getByRole('button', { name: 'I am OK' }).click();
    await b.getByRole('button', { name: 'Send now' }).click();

    await next.click(); // 6: read the board on A
    await tab(a, 'Family');
    await expect(a.locator('#board')).toContainText('simulated, not heard'); // shelter mode's plain words for SIMULATED (D-03)
    await expect(a.locator('#board')).toContainText('I am OK');

    await next.click(); // 7: leave on both
    for (const f of [a, b]) {
      await tab(f, 'Family');
      await f.getByRole('button', { name: 'Leave family' }).click();
      await expect(f.getByRole('button', { name: 'Create a family' })).toBeVisible();
    }
    await next.click(); // 8: done
    await expect(step).toHaveText(/^Step 8 of 8: /);
    await expect(next).toBeHidden();
    await expect(page.getByRole('button', { name: 'Start again' })).toBeFocused();

    // Nothing played aloud, nothing kept on disk.
    for (const f of page.frames()) expect(await f.evaluate(() => (window as unknown as { soundsStarted?: number }).soundsStarted ?? 0)).toBe(0);
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(before);
    const dbs = await page.evaluate(async () => (indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : []));
    expect(dbs).toEqual([]);
  });
});

test('trainer demo, right to left: the page and both phones read right to left and still fit', async ({ page }) => {
  await page.goto('/src/board/trainer.html?lang=pseudo-rtl', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  for (const f of [0, 1]) await expect(page.frameLocator('iframe[title]').nth(f).locator('html')).toHaveAttribute('dir', 'rtl', { timeout: 30_000 });
  await expectSoundLayout(page);
});
