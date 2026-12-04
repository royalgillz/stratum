// The Listen screen (screens/listen.ts): before listening, the REPLAY line, the microphone, the tier card in each
// state, "Your level", the gauge and strip, and its Settings section. The shell is shell.spec.ts.
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, fakeMic, needs, stubPlatform, test, type Api } from './layout.ts';

// The committed REPLAY figures (npm run score:enf), read from disk so the screen is checked against the evidence, not against itself.
const enfAll = JSON.parse(readFileSync('public/evidence/enf-whu.json', 'utf8')), enf = enfAll.withHum, cm = enf.clipMedians, tiers = enfAll.tiers.absolute;

/** Keeps the app on window, so a test can feed it readings through its real event path. */
const hookApp = (page: Page) => page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
    if (type === 'reading') (window as unknown as { testApp: EventTarget }).testApp = this;
    return add.call(this, type, ...rest);
  };
});
const fire = (page: Page, detail: object, type = 'reading') => page.evaluate(([type, d]) => (window as unknown as { testApp: EventTarget }).testApp.dispatchEvent(new CustomEvent(type, { detail: d })), [type, detail] as const);
/** Marks the app as listening without opening the microphone (Chrome's fake one plays a beep that reads NO HUM). */
const listening = (page: Page) => page.evaluate(() => {
  const a = (window as unknown as { testApp: EventTarget & { listening: boolean } }).testApp;
  a.listening = true;
  a.dispatchEvent(new CustomEvent('listening', { detail: true }));
});
const reading = (tier: string | undefined, deviationMHz = -10, state = 'LIVE') => ({ t: 0, state, snrDb: 20, label: 'LIVE', tier, deviationMHz });

test.describe('phone page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  });

  test('before listening: the card is the onboarding, a small idle line, no claim of a live relay', async ({ page }) => {
    const tier = page.locator('#tier');
    await expect(tier).toHaveText('Not listening yet');
    expect(await tier.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeLessThan(24); // not alarm-sized
    await expect(page.locator('#relayCount')).toHaveText('Relaying starts when you tap Start listening.');
    await expect(page.getByRole('list', { name: 'Status' })).toContainText('Not listening');
    await expect(page.locator('#tierCard .threat')).toHaveText('Listening makes no sound; sending does.');
    await expect(page.locator('#yourLevel')).toBeHidden(); // nothing to sum up yet
    await expect(page.locator('#strip')).toBeHidden();
    await expectSoundLayout(page);
  });

  test('the main actions stand out, and the Listen screen points to judge mode for the hum', async ({ page }) => {
    // The tracker follows the Hollow's 400 Hz grid: a normal room never has it, so the screen points to judge mode.
    await expect(page.getByText("Listens for the Hollow's 400 Hz grid hum. To try it, play judge mode (from the home page)")).toBeVisible();
    // Start listening and Create a family carry the accent fill, as judge mode's Play does.
    const fill = (name: string) => page.getByRole('button', { name }).evaluate((e) => {
      const s = getComputedStyle(e);
      return { bg: s.backgroundColor, fg: s.color, bodyBg: getComputedStyle(document.body).backgroundColor };
    });
    const listen = await fill('Start listening');
    await page.getByRole('tab', { name: 'Family' }).click();
    for (const b of [listen, await fill('Create a family')]) {
      expect(b.bg, 'accent fill').not.toBe('rgba(0, 0, 0, 0)');
      expect(b.fg, 'text on the fill is the page background').toBe(b.bodyBg);
    }
    await expectSoundLayout(page);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`Listen shows the tracker's REPLAY error on real recordings, small and readable (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const line = page.locator('#replay');
      await expect(line).toBeVisible();
      await expect(line).toHaveText(`Checked on ${enf.clips} recordings of a real grid: typically ${Math.round(cm.medianMHz)} mHz off · REPLAY`); // one line; the rest one tap away
      const s = await line.evaluate((e) => {
        const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        return { size: parseFloat(cs.fontSize), right: r.right, color: cs.color, bg: getComputedStyle(document.body).backgroundColor, tier: parseFloat(getComputedStyle(document.getElementById('tier')!).fontSize) };
      });
      expect(s.size).toBeGreaterThanOrEqual(14); // readable on the fold cover
      expect(s.size).toBeLessThanOrEqual(s.tier); // the tier stays the main thing
      expect(s.right).toBeLessThanOrEqual(page.viewportSize()!.width);
      expect(s.color).not.toBe(s.bg);
      // Both medians the evidence file asks for, with their clip counts, one tap away.
      await page.getByText('How sure is this?').click();
      const more = page.locator('#replayMore');
      await expect(more.locator('p').first()).toBeVisible();
      await expect(more).toContainText(`In a replay of ${enf.clips} recordings of a real 50 Hz grid, the tracker was typically ${Math.round(cm.medianMHz)} mHz off; ${Math.round((100 * cm.over500) / cm.clips)}% of the ${cm.clips} scored followed another hum instead · REPLAY`);
      await expect(more).toContainText(`replayed ${enf.clips} recordings of a real 50 Hz grid`);
      await expect(more).toContainText(`each recording's median error: ${cm.medianMHz} mHz (${cm.clips} recordings; ${enf.clips - cm.clips} gave no reading)`);
      await expect(more).toContainText(`all ${enf.scored.toLocaleString('en-US')} readings pooled: ${enf.medianMHz} mHz`);
      await expect(more).toContainText(`${cm.over500} of the ${cm.clips} recordings were off by over 500 mHz`);
      // The tiers on the real grid: false warnings and misses, with how much was checked
      await expect(more).toContainText(`Warnings, checked the same way over ${tiers.comparedHours} hours of tiers from ${tiers.clipsCompared} recordings: while the real grid stayed GREEN, the tracker showed AMBER or RED on ${(100 * tiers.falseAlarmShare).toFixed(1)}% of readings, ${tiers.falseEntriesPerHour} false warnings an hour; it showed GREEN on ${(100 * tiers.missShare).toFixed(1)}% of readings where the real grid was AMBER or RED.`);
      await expect(more).toContainText('The grid here runs at 400 Hz, not 50 Hz, so take these figures as a guide · REPLAY');
      await expectSoundLayout(page);
    });
  }

  for (const [name, setup, says, apis] of [
    ['refused', () => { MediaDevices.prototype.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); }, 'Microphone permission was refused', ['mediaDevices']],
    ['not https', () => { Object.defineProperty(navigator, 'mediaDevices', { value: undefined }); }, 'must be opened over https', []],
    ['worklet gone after an update', () => { AudioWorklet.prototype.addModule = () => Promise.reject(new DOMException('Unable to load a worklet', 'AbortError')); }, 'STRATUM was updated: reload the page to listen.', ['mediaDevices', 'AudioContext']],
  ] as const satisfies readonly (readonly [string, () => void, string, readonly Api[]])[]) test.describe(() => {
    needs(...apis);
    test(`a microphone that will not open (${name}) says why in plain words`, async ({ page }) => {
      await fakeMic(page);
      await page.addInitScript(setup);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Start listening' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Not listening.' })).toContainText(says);
      await expect(page.locator('#tier')).not.toContainText('undefined');
      await expect(page.getByRole('button', { name: 'Start listening' })).toBeEnabled();
      await expectSoundLayout(page);
    });
  });

  test.describe(() => {
    needs('mediaDevices', 'AudioContext');
    test('opens the microphone and reports a tracker state, never a fake reading; the toggle keeps focus', async ({ page }) => {
      await fakeMic(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      const btn = page.locator('#listenBtn');
      await btn.press('Enter'); // by keyboard: keeping keyboard focus is the point (Safari does not focus a clicked button)
      // A room with no grid hum: the honest answer is NO HUM or calibrating.
      await expect(page.locator('#tier')).toHaveText(/NO HUM|Calibrating/, { timeout: 15_000 });
      await expect(page.locator('#relayCount')).toHaveText('Passed on 0 messages this session · LIVE');
      await expect(btn).not.toHaveAttribute('aria-pressed'); // the label says the state: "Stop listening, pressed" would read as stop being on
      await expect(btn).toBeFocused(); // never natively disabled, so focus stays on it
      await expect(page.getByRole('list', { name: 'Status' })).toContainText('Listening');
      await expect(page.locator('#levelWord')).toHaveText('Unknown'); // never Safe without a heard hum
      await expect(btn).toHaveText('Stop listening');
      await btn.press('Enter');
      await expect(btn).toHaveText('Start listening');
      await expect(btn).not.toHaveAttribute('aria-pressed');
      await expect(btn).toBeFocused();
      await expect(page.locator('#tier')).toHaveText('Not listening'); // stopped by the user: not "yet"
      await expect(page.locator('#levelWord')).toHaveText('Unknown');
      await expect(page.getByRole('list', { name: 'Status' })).toContainText('Not listening');
      await expectSoundLayout(page);
    });
  });
});

test('NO HUM reads "○ NO HUM" in grey, as judge mode does, never in a tier colour', async ({ page }) => {
  await hookApp(page);
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  await fire(page, { t: 0, state: 'LIVE', snrDb: 20, label: 'LIVE', tier: 'GREEN', deviationMHz: -10 });
  await fire(page, { t: 1, state: 'NO_HUM', snrDb: 0, label: 'LIVE' });
  const tier = page.locator('#tier');
  await expect(tier).toHaveText('○ NO HUM');
  await expect(page.locator('#tierCard')).toHaveAttribute('data-tier', ''); // no tier tint
  const c = await tier.evaluate((e) => ({ fg: getComputedStyle(e).color, muted: getComputedStyle(document.documentElement).getPropertyValue('--muted') }));
  expect(c.fg).toBe(await page.evaluate((m) => { const d = document.createElement('i'); d.style.color = m; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; }, c.muted));
});

test.describe('Listen card', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page);
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  });

  test('the tier card starts in the top 40% of the screen; listening, its word stays above the tab bar', async ({ page }) => {
    const vh = page.viewportSize()!.height, box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    expect((await box('#tierCard')).y).toBeLessThan(0.4 * vh);
    await listening(page);
    await fire(page, reading('GREEN'));
    await expect(page.locator('#tier')).toHaveText('● GREEN');
    const word = await box('#tier'), bar = await box('.tabs');
    expect(word.y + word.height).toBeLessThanOrEqual(bar.y);
    if (vh >= 600) expect((await box('#tierCard')).y).toBeLessThan(0.4 * vh); // "Your level" is one line above it
    await expectSoundLayout(page);
  });

  test('at RED the banner on Listen keeps to its alert and Seen, so the tier card still starts in the top 40%', async ({ page }) => {
    const vh = page.viewportSize()!.height;
    await listening(page);
    for (const t of ['GREEN', 'RED', 'RED']) await fire(page, reading(t, t === 'RED' ? -200 : -10));
    await expect(page.locator('#alertBanner')).toBeVisible();
    await expect(page.locator('#alertBannerDo')).toBeHidden(); // the card below says the same Do now line
    await expect(page.locator('#doNow')).toHaveText('Do now: Fill water, charge what you can and keep a torch at hand.');
    if (vh >= 600) expect((await page.locator('#tierCard').boundingBox())!.y).toBeLessThan(0.4 * vh); // "Your level" is one line above it
    await expectSoundLayout(page);
  });

  test('each state in plain words with the tier word kept, and what to do now', async ({ page }) => {
    const [tier, state, act, dev] = ['#tier', '#state', '#doNow', '#dev'].map((s) => page.locator(s));
    await fire(page, reading(undefined, 0, 'NO_HUM'));
    await expect(tier).toHaveText('○ NO HUM');
    await expect(state).toHaveText("I can't hear the power line");
    await expect(act).toHaveText('Do now: Hold the phone near the hum: here, judge mode playing with Sound on.');
    await expect(dev).toHaveText('No warning without a clean hum: it fails closed.');
    for (const [t, glyph, says, does] of [
      ['GREEN', '●', 'Power looks steady', 'Nothing to do now. Keep this phone near the hum.'],
      ['AMBER', '▲', 'Power may go soon', 'Fill water and charge phones and lights now.'],
      ['RED', '■', 'Power is likely to go soon', 'Fill water, charge what you can and keep a torch at hand.'],
    ] as const) {
      await fire(page, reading(t, t === 'GREEN' ? -10 : t === 'AMBER' ? -80 : -200));
      await expect(tier).toHaveText(`${glyph} ${t}`);
      await expect(page.locator('#tierCard')).toHaveAttribute('data-tier', t);
      await expect(state).toHaveText(says);
      await expect(act).toHaveText(`Do now: ${does}`);
    }
    await expect(dev).toHaveText('200.0 mHz below normal (hum pitch) · LIVE');
    // Why, frozen when the tier began, from the values then.
    await expect(page.locator('#why')).toHaveText(/^Why, at .+: 200\.0 mHz below normal \(hum pitch\) · LIVE; reports heard: 0 from your family, 0 public · LIVE/);
    await fire(page, reading('RED', -260));
    await expect(page.locator('#why')).toContainText('200.0 mHz below normal');
    await fire(page, reading(undefined, 0, 'NO_HUM')); // after a tier: the hum stopped
    await expect(tier).toHaveText('○ NO HUM');
    await expect(state).toHaveText('Power is off or the hum stopped');
    await expect(act).toHaveText('Do now: Check the lights. If the power is off, save your phone battery.');
    await fire(page, reading(undefined, 0, 'CALIBRATING'));
    await expect(tier).toHaveText('Calibrating…');
    await expect(state).toHaveText("Learning this grid's normal sound, about 30 s. Keep the phone still.");
    await expect(act).toBeHidden();
    // Each word is explained in plain words, one tap away.
    await page.getByText('What the words mean').click();
    await expect(page.locator('#wordsMore')).toContainText('AMBER at 50 mHz below normal, RED at 150.');
    await expectSoundLayout(page);
  });

  test('"Your level" sums up four rows and is never Safe while the hum is not heard as a tier', async ({ page }) => {
    await listening(page);
    const box = page.locator('#yourLevel'), word = page.locator('#levelWord');
    const fan = (state: string) => fire(page, { t: 1, state, levelDb: -40, baselineDb: -40, floorDb: -60, runningDb: -40, steady: true, label: 'LIVE' }, 'fan');
    await expect(box).toBeVisible();
    await expect(word).toHaveText('Unknown'); // listening, no reading yet
    await fire(page, reading(undefined, 0, 'CALIBRATING'));
    await expect(word).toHaveText('Unknown');
    await fire(page, reading('GREEN'));
    await expect(word).toHaveText('Unknown'); // the fan not checked yet
    await fan('RUNNING');
    await expect(word).toHaveText('Safe');
    await fire(page, reading(undefined, 0, 'NO_HUM'));
    await expect(word).toHaveText('Unknown');
    await fire(page, reading('AMBER', -80));
    await expect(word).toHaveText('Be ready');
    await fan('STOPPED');
    await expect(word).toHaveText('Act now');
    // The one line opens to the four rows; each keeps its label and opens what it sums up.
    await box.locator('summary').click();
    for (const [id, label] of [['hum', 'Hum: ▲ AMBER · LIVE'], ['odds', 'Cut odds: choose your level on the Report tab'], ['fan', 'Fan: STOPPED · LIVE'], ['family', 'Family: no need heard']]) {
      await expect(page.locator(`#row-${id}`)).toHaveText(label);
    }
    await expectSoundLayout(page);
    await page.locator('#row-odds').click();
    await expect(page.getByRole('tab', { name: 'Odds' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Listen' }).click();
    await page.locator('#row-hum').click();
    await expect(page.locator('#tierCard')).toBeFocused();
  });

  test('while listening the gauge and the strip chart show the deviation; both are hidden from screen readers', async ({ page }) => {
    await listening(page);
    for (const d of [-10, -30, -80]) await fire(page, reading(d < -50 ? 'AMBER' : 'GREEN', d));
    const strip = page.locator('#strip');
    await expect(strip).toBeVisible();
    await expect(strip).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('#stripPath')).toHaveAttribute('d', /^M[\d.]+ [\d.]+L/);
    await expect(page.locator('#gaugeBox .gauge')).toBeVisible();
    await expect(page.locator('#tier')).toHaveAttribute('role', 'status'); // the tier stays the live region
    await expectSoundLayout(page);
  });
});

test.describe('settings sheet', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  });

  test('Listen and alerts: Vibrate as a whole 48 px row, what each buzz feels like, and the fan test log', async ({ page }) => {
    await stubPlatform(page, { vibrate: true }); // a phone that can buzz (WebKit has no vibrate: there the row is Alert sound)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Settings' }).click();
    const sheet = page.getByRole('dialog', { name: 'Settings' });
    const section = sheet.getByRole('region', { name: 'Listen and alerts' });
    await expect(section).toBeVisible();
    const row = section.locator('label.check').filter({ hasText: 'Vibrate on alerts' }), r = (await row.boundingBox())!;
    expect(r.height).toBeGreaterThanOrEqual(48);
    await expect(section.getByLabel('Vibrate on alerts')).toBeChecked();
    await row.click({ position: { x: r.width - 10, y: r.height / 2 } }); // the far end of the row toggles too
    await expect(section.getByLabel('Vibrate on alerts')).not.toBeChecked();
    await section.getByText('What will I feel?').click();
    await expect(section.locator('.feel li')).toHaveCount(7);
    await section.getByText('Fan test log (for testers)').click();
    await expect(section.getByRole('button', { name: 'Save fan log' })).toBeVisible();
    await expectSoundLayout(page);
    await page.keyboard.press('Escape');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(sheet.getByLabel('Vibrate on alerts')).not.toBeChecked(); // kept on this phone
  });
});
