import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectSoundLayout, expectTabBar, FIRST_VISIT } from './layout.ts';

const VISIBLE_TABS = [
  ['Listen', 'Listen to the grid'],
  ['Report', 'Report'],
  ['Family', 'Family'],
  ['Ledger', 'Odds of a power cut'],
  ['Care', 'Breath Count'],
] as const;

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
const fire = (page: Page, detail: object) => page.evaluate((d) => (window as unknown as { testApp: EventTarget }).testApp.dispatchEvent(new CustomEvent('reading', { detail: d })), detail);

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
    // From inside a screen: Report's "Go to Family tab" hides its own panel, and focus follows to the tab.
    await page.getByRole('tab', { name: 'Report' }).click();
    await page.getByRole('button', { name: 'I am OK' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Go to Family tab' }).click();
    await expect(page.getByRole('tab', { name: 'Family' })).toBeFocused();
  });

  test('creates a family and shows six words', async ({ page }) => {
    await page.getByRole('tab', { name: 'Family' }).click();
    await page.getByRole('button', { name: 'Create a family' }).click();
    const words = (await page.locator('.words').textContent())!.trim().split(/\s+/);
    expect(words).toHaveLength(6);
    await expect(page.getByRole('button', { name: 'Leave family' })).toBeVisible();
    await expectSoundLayout(page);
  });

  test('rejects a mistyped family word with a readable message', async ({ page }) => {
    await page.getByRole('tab', { name: 'Family' }).click();
    const input = page.getByLabel('Six family words');
    await input.fill('abandon ability able about above xylophonez');
    await page.getByRole('button', { name: 'Join family' }).click();
    await expect(page.getByRole('alert')).toContainText('xylophonez');
    await expect(input).toHaveValue('abandon ability able about above xylophonez'); // one typo, not six words to retype
    await expect(input).toBeFocused();
    await input.fill('abandon ability able about above absent');
    await input.press('Enter'); // the phone keyboard's Go button submits
    await expect(page.locator('.words')).toBeFocused(); // the new words are read out
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Leave family' }).click();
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

  test('before listening: a small idle line, no claim of a live relay', async ({ page }) => {
    const tier = page.locator('#tier');
    await expect(tier).toHaveText('Not listening yet');
    expect(await tier.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeLessThan(24); // not alarm-sized
    await expect(page.locator('#relayCount')).toHaveText('Relaying starts when you tap Start listening.');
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

  for (const [name, setup, says] of [
    ['refused', () => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); }, 'Microphone permission was refused'],
    ['not https', () => { Object.defineProperty(navigator, 'mediaDevices', { value: undefined }); }, 'must be opened over https'],
    ['worklet gone after an update', () => { AudioWorklet.prototype.addModule = () => Promise.reject(new DOMException('Unable to load a worklet', 'AbortError')); }, 'STRATUM was updated: reload the page to listen.'],
  ] as const) {
    test(`a microphone that will not open (${name}) says why in plain words`, async ({ page }) => {
      await page.addInitScript(setup);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Start listening' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Not listening.' })).toContainText(says);
      await expect(page.locator('#tier')).not.toContainText('undefined');
      await expect(page.getByRole('button', { name: 'Start listening' })).toBeEnabled();
      await expectSoundLayout(page);
    });
  }

  test('opens the microphone and reports a tracker state, never a fake reading', async ({ page }) => {
    await page.getByRole('button', { name: 'Start listening' }).click();
    // Chrome's fake microphone plays a beep, not grid hum: the honest answer is NO HUM or calibrating.
    await expect(page.locator('#tier')).toHaveText(/NO HUM|Calibrating/, { timeout: 15_000 });
    await expect(page.locator('#relayCount')).toHaveText('Passed on 0 messages this session · LIVE');
    await expectSoundLayout(page);
  });
});

test('NO HUM reads "○ NO HUM" in grey, as judge mode does, never in a tier colour', async ({ page }) => {
  await hookApp(page);
  await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
  await fire(page, { t: 0, state: 'LIVE', snrDb: 20, label: 'LIVE', tier: 'GREEN', deviationMHz: -10 });
  await fire(page, { t: 1, state: 'NO_HUM', snrDb: 0, label: 'LIVE' });
  const tier = page.locator('#tier');
  await expect(tier).toHaveText('○ NO HUM');
  await expect(tier).toHaveClass('NO_HUM');
  const c = await tier.evaluate((e) => ({ fg: getComputedStyle(e).color, muted: getComputedStyle(document.documentElement).getPropertyValue('--muted') }));
  expect(c.fg).toBe(await page.evaluate((m) => { const d = document.createElement('i'); d.style.color = m; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; }, c.muted));
});

test.describe('first visit', () => {
  test.use({ storageState: FIRST_VISIT });

  test('a first-run card on Listen says what this is and how to try it, once; dismissing keeps focus on the screen', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    const card = page.getByRole('region', { name: 'New here?' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('STRATUM hears the grid and tells your family you are OK. Sound only: no network needed.');
    await expect(card).toContainText('Alone? Try the Care tab.');
    await expect(card.getByRole('link', { name: 'judge mode' })).toHaveAttribute('href', '/src/district/judge.html');
    // The laptop hint shows only on a wide screen, where a judge has opened the phone page by mistake.
    await expect(card.getByText('On a laptop?')).toBeVisible({ visible: page.viewportSize()!.width >= 900 });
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
    // Tab and Shift+Tab cycle inside the sheet.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('#settings'))).toBe(true);
    }
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('#settings'))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(open).toBeFocused();
    await open.click();
    await sheet.getByRole('button', { name: 'Close settings' }).click();
    await expect(sheet).toBeHidden();
    await expect(open).toBeFocused();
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
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"Atkinson Hyperlegible"/);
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
