import { expect, type Page } from '@playwright/test';
import { CHAPTERS, READY_CAPTION, STILL_MISSING } from '../src/district/judge-script.ts';
import { REPLAY_TEXT } from '../src/district/judge-text.ts';
import { expectQr, expectSoundLayout, IPHONE_TAB, needs, stubbed, stubPlatform, test } from './layout.ts';

const JUDGE = '/src/district/judge.html';
const narrow = (page: Page) => page.viewportSize()!.width < 640;
const card = (page: Page) => page.locator('#card .tiercard');
const chapter = (page: Page, name: string) => page.getByRole('list', { name: 'Chapters: jump to one' }).getByRole('button', { name, exact: true });
const IPHONE = 'or iPhone (Safari, iOS 16.4 or later; not yet tested on an iPhone)';

/** Records each click, the end of its handlers and each AudioContext resume, with the audio session type at each, on
 *  `window.order`: a resume between a click and its end ran inside the tap, before any await. */
const logOrder = (page: Page) => page.addInitScript(() => {
  const log: string[] = ((window as unknown as { order: string[] }).order = []);
  const type = () => (navigator as unknown as { audioSession?: { type: string } }).audioSession?.type ?? 'none';
  addEventListener('click', () => log.push('click'), { capture: true });
  addEventListener('click', () => log.push(`end ${type()}`));
  if (typeof AudioContext !== 'function') return;
  const resume = AudioContext.prototype.resume;
  AudioContext.prototype.resume = function () { log.push(`resume ${type()}`); return resume.call(this); };
});
const order = (page: Page) => page.evaluate(() => (window as unknown as { order: string[] }).order);

/** The element is wholly on screen, below `top` (the sticky bar's bottom edge when it matters). */
async function inView(page: Page, sel: string, top = 0) {
  const b = (await page.locator(sel).boundingBox())!;
  expect(b.y, `${sel} top`).toBeGreaterThanOrEqual(top - 1);
  expect(b.y + b.height, `${sel} bottom`).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
}

test.describe('judge mode', () => {
  test('the stage is on screen at load: the phone Ready, Play on the bar, six jump points, the premise', async ({ page }) => {
    await page.goto(JUDGE, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Judge mode: the 90-second story', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play the 90-second story' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sound', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('list', { name: 'Chapters: jump to one' }).getByRole('button')).toHaveText(['◌Calibrate', '●GREEN', '▲AMBER', '■RED', '○Cut', '✓OK arrives']);
    await expect(card(page)).toHaveAttribute('data-tier', 'READY', { timeout: 15_000 }); // drawn by the module; the local server can be slow
    await expect(page.locator('#caption')).toHaveText(READY_CAPTION);
    await expect(page.locator('#speedNote')).toBeHidden();
    await inView(page, '#bar');
    await inView(page, '#card');
    await inView(page, '#gauge');
    await expect(page.locator('#end')).toBeHidden();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light dark');
    if (narrow(page)) {
      // No QR where no second phone can scan it: one button opens the app instead.
      await expect(page.locator('.qr img')).toBeHidden();
      await expect(page.locator('#try').getByRole('link', { name: 'Open the app' })).toHaveAttribute('href', '/src/phone/');
    } else {
      await expect(page.locator('#try')).toContainText(`On a second phone, Android, in Chrome, ${IPHONE}, scan the code`);
      await expect(page.locator('#addr')).toHaveText(/\/src\/phone\/$/);
      await expect(page.locator('#try').getByRole('link', { name: 'Open the app' })).toBeHidden();
      await expectQr(page);
    }
    await expectSoundLayout(page);
  });

  test('Play all at x10: each chapter starts on the tracker\'s own reading, the bar stays in view, the end card takes focus', async ({ page }) => {
    test.setTimeout(60_000);
    // speed=10 shortens the 90 s timeline to 9 s for this test only; the page labels it.
    await page.goto(`${JUDGE}?speed=10`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#speedNote')).toContainText('TEST SPEED x10');
    // Record the drawn phone's tier and the step line each time the caption changes.
    await page.evaluate(() => {
      const seen: string[][] = ((window as unknown as { seen: string[][] }).seen = []);
      const cap = document.getElementById('caption')!;
      new MutationObserver(() => seen.push([cap.textContent ?? '', document.querySelector('#card .tiercard')?.getAttribute('data-tier') ?? '', document.getElementById('step')!.textContent ?? '']))
        .observe(cap, { childList: true, characterData: true, subtree: true });
    });
    await page.getByRole('button', { name: 'Play the 90-second story' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeFocused(); // focus stays on the control after a tap (Safari does not focus a clicked button: the page does)
    await expect(card(page)).toHaveAttribute('data-tier', 'GREEN');
    await inView(page, '#bar');
    await inView(page, '#card');
    await page.evaluate(() => scrollBy(0, 400));
    await inView(page, '#bar'); // sticky while the story plays
    await expect(page.locator('#seq li')).toHaveText([/CALIBRATING/, /^● GREEN/, /^▲ AMBER/, /^■ RED/, /^○ NO HUM/], { timeout: 30_000 });
    await expect(page.locator('#inbox')).toContainText('I am OK from family member 12', { timeout: 15_000 });

    const next = page.getByRole('link', { name: 'Next: the evidence' });
    await expect(next).toBeFocused({ timeout: 15_000 });
    await expect(next).toHaveAttribute('href', './coverage.html');
    const bar = (await page.locator('#bar').boundingBox())!;
    await inView(page, '#end', bar.y + bar.height); // the whole end card, clear of the sticky bar, with no scrolling
    await expect(page.locator('#rows li')).toHaveText([/^▲ AMBER before the cut\s*17 s$/, /^■ RED before the cut\s*4.5 s$/, /^○ NO HUM after the cut\s*2 s$/, /^✓ OK decoded\s*1, from 25 bytes$/]);
    await expect(page.locator('#end')).toContainText('SIMULATED through the real tracker and codec.');
    await expect(page.locator('#missing')).toHaveText(STILL_MISSING);
    await expect(page.locator('#caption')).toHaveText(CHAPTERS[5].lines[1][1]);
    await expect(chapter(page, 'OK arrives')).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('#ffNote')).toHaveText(/^Fast-forwarded: the same tracker processed 33.5 s of SIMULATED hum in \d+\.\d s\. .*press Calibrate/);
    await expect(page.locator('#seq li')).toHaveCount(5); // nothing flickered after the cut
    if (narrow(page)) {
      await expect(page.locator('#end').getByRole('link', { name: 'Open the app' })).toBeVisible();
      await expect(page.locator('#end').getByRole('link', { name: 'Try with a real phone' })).toBeHidden();
      await expect(page.locator('.qr img')).toBeHidden();
    } else {
      await expect(page.locator('#end').getByRole('link', { name: 'Try with a real phone' })).toHaveAttribute('href', '#try');
      await expect(page.locator('#end').getByRole('link', { name: 'Open the app' })).toBeHidden();
    }
    await expectSoundLayout(page);

    // Chapter gating: a chapter's caption shows only once the phone shows its tier, with its step number.
    const seen = await page.evaluate(() => (window as unknown as { seen: string[][] }).seen);
    const tierOf = ['', 'GREEN', 'AMBER', 'RED', 'NO_HUM', 'NO_HUM'];
    for (const [caption, tier, step] of seen) {
      const i = CHAPTERS.findIndex((c) => c.lines.some(([, s]) => s === caption));
      expect(i, `a caption from the script: ${caption}`).toBeGreaterThanOrEqual(1); // Play skips the calibration's captions
      expect(tier, caption).toBe(tierOf[i]);
      expect(step, caption).toContain(`STEP ${i} OF 5: ${CHAPTERS[i].tick}`);
    }
    for (const c of CHAPTERS.slice(1)) expect(seen.map(([s]) => s), c.tick).toContain(c.lines[0][1]);

    // Printed, the end card keeps the result and drops the controls.
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#end')).toBeVisible();
    await expect(page.locator('#bar')).toBeHidden();
    await expect(page.locator('#end .actions')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });

    // Play again by keyboard: the card hides, and focus goes to the play control, not to the page.
    await page.getByRole('button', { name: 'Play again' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#end')).toBeHidden();
    await expect(page.locator('#play')).toBeFocused();
  });

  test.describe(() => {
    needs('AudioContext'); // the level meter reads Web Audio

    test('Pause holds the story, Resume carries on, Restart starts over; Sound is a pressed toggle with a level meter', async ({ page }) => {
      test.setTimeout(60_000);
      await page.goto(`${JUDGE}?speed=10`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Play the 90-second story' }).click();
      await expect(card(page)).toHaveAttribute('data-tier', 'GREEN', { timeout: 10_000 });
      const sound = page.getByRole('button', { name: 'Sound', exact: true }), meter = page.locator('#meter');
      await expect(meter).not.toHaveAttribute('data-level', '0'); // the hum reaches the speaker
      await sound.click();
      await expect(sound).toHaveAttribute('aria-pressed', 'false');
      await expect(meter).toHaveAttribute('data-level', '0');
      await sound.click();
      await expect(sound).toHaveAttribute('aria-pressed', 'true');

      await page.getByRole('button', { name: 'Pause' }).click();
      const resume = page.getByRole('button', { name: 'Resume' });
      await expect(resume).toBeFocused();
      await expect(meter).toHaveAttribute('data-level', '0'); // nothing plays while paused
      const step = page.locator('#step'), at = (await step.textContent())!;
      await page.waitForTimeout(1500); // 15 s of story at x10
      await expect(step).toHaveText(at);
      await resume.click();
      await expect(step).not.toHaveText(at);
      await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();

      await expect(page.locator('#seq li').nth(2)).toHaveText(/AMBER/, { timeout: 10_000 });
      await page.getByRole('button', { name: 'Restart' }).click();
      await expect(page.locator('#inbox')).toHaveText('No messages yet');
      await expect(page.locator('#seq li').first()).toHaveText(/CALIBRATING/);
      await expect(page.locator('#seq li').nth(1)).toHaveText(/GREEN/);
      await expect(chapter(page, 'GREEN')).toHaveAttribute('aria-current', 'step');
      await expectSoundLayout(page);
    });
  });

  test('on an iPhone (stubbed), Play sets the audio session to playback and resumes the sound inside the tap', async ({ page, apis }) => {
    await stubPlatform(page, IPHONE_TAB);
    await logOrder(page);
    await page.goto(`${JUDGE}?speed=10`, { waitUntil: 'domcontentloaded' });
    await expect(card(page)).toHaveAttribute('data-tier', 'READY', { timeout: 15_000 });
    await page.getByRole('button', { name: 'Play the 90-second story' }).click();
    // Silent mode mutes any other type; the context starts only inside a gesture. No Web Audio here: the type is still set.
    expect(await order(page)).toEqual(apis.AudioContext ? ['click', 'resume playback', 'end playback'] : ['click', 'end playback']);
    expect((await stubbed(page)).audioTypes).toEqual(['playback']);
    await expect(page.getByRole('button', { name: 'Pause' })).toBeFocused();
    await expectSoundLayout(page);
  });

  test('Calibrate plays the calibration in real time; a jump ahead fast-forwards the same tracker and says so; a jump back starts over', async ({ page }) => {
    await page.goto(JUDGE, { waitUntil: 'domcontentloaded' }); // real speed
    await page.getByRole('button', { name: 'Sound', exact: true }).click();
    await chapter(page, 'Calibrate').focus();
    await page.keyboard.press('Enter'); // the jump points work from the keyboard
    await expect(chapter(page, 'Calibrate')).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('#caption')).toHaveText(CHAPTERS[0].lines[0][1]);
    await expect(card(page)).toHaveAttribute('data-tier', 'CALIBRATING', { timeout: 10_000 });
    await expect(page.locator('#step')).toContainText('Calibrating, before step 1');
    await expect(page.locator('#ffNote')).toBeHidden();

    await chapter(page, 'AMBER').click();
    await expect(card(page)).toHaveAttribute('data-tier', 'AMBER', { timeout: 10_000 });
    await expect(page.locator('#seq li')).toHaveText([/CALIBRATING/, /GREEN/, /AMBER/]);
    await expect(page.locator('#caption')).toHaveText(CHAPTERS[2].lines[0][1]);
    await expect(page.locator('#step')).toContainText('STEP 2 OF 5: AMBER');
    await expect(page.locator('#ffNote')).toHaveText(/^Fast-forwarded: the same tracker processed \d+\.\d s of SIMULATED hum in \d+\.\d s\.$/);

    await chapter(page, 'GREEN').click();
    await expect(page.locator('#seq li')).toHaveText([/CALIBRATING/, /GREEN/], { timeout: 10_000 });
    await expect(page.locator('#step')).toContainText('STEP 1 OF 5: GREEN');
    await expect(page.locator('#ffNote')).toContainText('press Calibrate');
    await expectSoundLayout(page);
  });

  test('the REPLAY line sits behind "How sure is this?", readable in the dark theme; reduced motion turns transitions off', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.goto(JUDGE, { waitUntil: 'domcontentloaded' });
    const line = page.locator('#replay');
    await expect(line).toBeHidden();
    await page.getByText('How sure is this?').click();
    await expect(line).toHaveText(REPLAY_TEXT);
    await expect(line).toBeVisible();
    const [fg, bg] = await line.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(document.querySelector('.phone')!).backgroundColor]);
    expect(fg).not.toBe(bg);
    expect(await card(page).evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0s, 0s');
    await expectSoundLayout(page);
  });
});
