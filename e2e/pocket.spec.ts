// Pocket mode and the battery log (src/phone/pocket.ts, screens/listen.ts): the button once listening; a black page
// with one dim line that moves each minute and Exit; alerts above it; Exit by a 1 s touch hold or at once by any other
// press; the battery log's rows, its CSV, where it is kept and what Listen says without a battery level. No test presses
// Start (WebKit here has no Web Audio): the app is marked listening through its real event path, as listen.spec does.
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, IPHONE_APP, IPHONE_TAB, stubbed, stubPlatform, test } from './layout.ts';

type App = EventTarget & { listening: boolean; fanHz: number };
type W = { testApp: App; fullscreenAsked: unknown[]; battery: { drain(): void; plug(): void } };
/** Keeps the app on window, so a test can feed it readings through its real event path. */
const hookApp = (page: Page) => page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
    if (type === 'reading') (window as unknown as W).testApp = this as App;
    return add.call(this, type, ...rest);
  };
});
const fire = (page: Page, detail: object, type = 'reading') => page.evaluate(([type, d]) => (window as unknown as W).testApp.dispatchEvent(new CustomEvent(type, { detail: d })), [type, detail] as const);
/** Marks the app as listening without opening the microphone. */
const listening = (page: Page) => page.evaluate(() => {
  const a = (window as unknown as W).testApp;
  a.listening = true;
  a.dispatchEvent(new CustomEvent('listening', { detail: true }));
});
const reading = (tier: string | undefined, deviationMHz = -10, state = 'LIVE') => ({ t: 0, state, snrDb: 20, label: 'LIVE', tier, deviationMHz });
/** Records each request for full screen, and refuses it, as a browser may. */
const recordFullscreen = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as W;
  w.fullscreenAsked = [];
  Element.prototype.requestFullscreen = function (o?: FullscreenOptions) { w.fullscreenAsked.push(o ?? null); return Promise.reject(new TypeError('refused')); };
});
/** A battery at 80%, not charging; `window.battery.drain()` takes a point off, `plug()` starts charging. */
const fakeBattery = (page: Page) => page.addInitScript(() => {
  const b = Object.assign(new EventTarget(), { charging: false, level: 0.8 });
  Object.defineProperty(Navigator.prototype, 'getBattery', { configurable: true, value: async () => b });
  (window as unknown as W).battery = {
    drain() { b.level = Math.round(b.level * 100 - 1) / 100; b.dispatchEvent(new Event('levelchange')); },
    plug() { b.charging = true; b.dispatchEvent(new Event('chargingchange')); },
  };
});
/** The page hidden (the screen off) or shown again, as the browser says it. */
const show = (page: Page, visible: boolean) => page.evaluate((v) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => !v });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') });
  document.dispatchEvent(new Event('visibilitychange'));
}, visible);
/** The battery log as Save writes it: a download, or the share sheet on a stubbed iPhone. */
async function savedBattery(page: Page) {
  await page.locator('#batteryMore').evaluate((d: HTMLDetailsElement) => (d.open = true));
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save battery log' }).click();
  const d = await saved;
  expect(d.suggestedFilename()).toMatch(/^stratum-battery-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.csv$/);
  return readFileSync((await d.path())!, 'utf8').split('\n');
}
const enterBtn = (page: Page) => page.getByRole('button', { name: 'Pocket mode (black screen)' });
const exitBtn = (page: Page) => page.getByRole('button', { name: 'Exit Pocket mode' });
const pocket = (page: Page) => page.getByRole('region', { name: 'Pocket mode' });
/** The line's box sits inside the screen. */
async function inside(page: Page) {
  const b = (await page.locator('#pocketBox').boundingBox())!, v = page.viewportSize()!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(v.width + 0.5);
  expect(b.y + b.height).toBeLessThanOrEqual(v.height + 0.5);
  return b;
}

test.describe('Pocket mode', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page);
    await recordFullscreen(page);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`shown once listening; enters a black page with the full screen and the wake lock asked again, and the fan watch at 4 a second (${scheme})`, async ({ page, browserName }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await stubPlatform(page, { wakeLock: true });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
      await expect(enterBtn(page)).toBeHidden();
      await listening(page);
      await expect(enterBtn(page)).toBeVisible();
      await expect(enterBtn(page)).toBeEnabled();
      await expectSoundLayout(page);
      await enterBtn(page).click();
      await expect(pocket(page)).toBeVisible();
      await expect(exitBtn(page)).toBeFocused();
      // WebKit with iPhone or iPad settings has no element full screen (it drops the stub too), as an iPhone has none.
      expect(await page.evaluate(() => (window as unknown as W).fullscreenAsked)).toEqual(browserName === 'chromium' ? [{ navigationUI: 'hide' }] : []);
      await expect.poll(async () => (await stubbed(page)).wakeLocks).toBe(1);
      for (const sel of ['.appbar', '.tabs', 'main']) await expect(page.locator(sel)).toBeHidden();
      await expect(page.locator('#alertNow')).toBeAttached(); // the app's voices stay in the page
      const look = await page.locator('#pocketLine').evaluate((e) => {
        const s = getComputedStyle(e);
        return { fg: s.color, size: s.fontSize, bg: getComputedStyle(document.getElementById('pocket')!).backgroundColor, live: e.closest('[aria-live]') !== null };
      });
      expect(look).toEqual({ fg: 'rgb(138, 138, 138)', size: '14px', bg: 'rgb(0, 0, 0)', live: false });
      expect(await page.evaluate(() => (window as unknown as W).testApp.fanHz)).toBe(4);
      await inside(page);
      await expectSoundLayout(page);
      await page.evaluate(() => document.dispatchEvent(new Event('fullscreenchange'))); // full screen left (Back): Pocket mode stays
      await expect(pocket(page)).toBeVisible();
      await exitBtn(page).click(); // a mouse, no touch press: at once
      await expect(pocket(page)).toBeHidden();
      await expect(enterBtn(page)).toBeFocused();
      await expect(page.locator('.tabs')).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as W).testApp.fanHz)).toBe(10);
      expect(errors).toEqual([]);
    });
  }

  test('without full screen (an iPhone, where only the Home Screen app fills the screen) it enters all the same', async ({ page }) => {
    await page.addInitScript(() => { delete (Element.prototype as Partial<Element>).requestFullscreen; });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await enterBtn(page).click();
    await expect(pocket(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('the line: listening, the tier, passing on, the time and LIVE; it updates and moves each minute inside the screen', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 7, 21, 4, 10) });
    await page.addInitScript(() => {
      localStorage.setItem('stratum.passon', 'on');
      let i = 0;
      Math.random = () => Math.floor(i++ / 2) % 2; // two draws a move: the first spot at the top left, the next at the bottom right
    });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await fire(page, reading('GREEN'));
    await enterBtn(page).click();
    const line = page.locator('#pocketLine');
    await expect(line).toHaveText(/^Listening · GREEN · 0 passed on · (21:04|0?9:04\s?PM) · LIVE$/);
    const first = await inside(page);
    await fire(page, {}, 'relayed');
    await fire(page, reading(undefined, 0, 'NO_HUM'));
    await expect(line).toHaveText(/^Listening · NO HUM · 1 passed on · (21:04|0?9:04\s?PM) · LIVE$/);
    await page.clock.runFor(60_000);
    await expect(line).toHaveText(/ · (21:05|0?9:05\s?PM) · LIVE$/);
    const next = await inside(page);
    expect([next.x, next.y]).not.toEqual([first.x, first.y]);
    await page.evaluate(() => { // the app pauses as the page hides
      const a = (window as unknown as W).testApp as App & { paused: object };
      a.paused = { at: Date.now(), why: 'hidden', cause: 'hidden' };
      a.dispatchEvent(new CustomEvent('paused', { detail: a.paused }));
    });
    await expect(line).toHaveText(/^Paused \(screen off or app in background\) · 1 passed on · /);
    await expectSoundLayout(page);
  });

  test('with Pass on off the line says nothing about passing on', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('stratum.passon', 'off'));
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await fire(page, reading('AMBER', -80));
    await enterBtn(page).click();
    await expect(page.locator('#pocketLine')).toHaveText(/^Listening · AMBER · \d{1,2}:\d{2}(\s?[AP]M)? · LIVE$/);
  });

  test('a RED shows the banner and the flash above the black page, and the line moves clear of the banner', async ({ page }) => {
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await enterBtn(page).click();
    await page.evaluate(() => { // the flash's colour lasts 600 ms: note each one
      const f = document.getElementById('flash')!, w = window as unknown as { flashes: string[] };
      w.flashes = [];
      new MutationObserver(() => { if (f.className) w.flashes.push(f.className); }).observe(f, { attributes: true });
    });
    for (const t of ['GREEN', 'RED', 'RED']) await fire(page, reading(t, t === 'RED' ? -200 : -10));
    const banner = page.locator('#alertBanner');
    await expect(banner).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { flashes: string[] }).flashes)).toContain('RED');
    const top = await page.evaluate(() => {
      const b = document.getElementById('alertBanner')!, r = b.getBoundingClientRect(), seen = document.getElementById('seenBtn')!.getBoundingClientRect();
      const at = (x: number, y: number) => document.elementFromPoint(x, y);
      return { banner: b.contains(at(r.left + 8, r.top + 8)), seen: at(seen.left + seen.width / 2, seen.top + seen.height / 2)?.id, flash: getComputedStyle(document.getElementById('flash')!).zIndex, pocket: getComputedStyle(document.getElementById('pocket')!).zIndex };
    });
    expect(top).toEqual({ banner: true, seen: 'seenBtn', flash: '3', pocket: '1' });
    await expect(page.locator('#pocketLine')).toHaveText(/^Listening · RED · /);
    const b = (await banner.boundingBox())!, box = await inside(page);
    if (page.viewportSize()!.height - (b.y + b.height) >= box.height) expect(box.y).toBeGreaterThanOrEqual(b.y + b.height - 1);
    await expectSoundLayout(page);
  });

  for (const motion of ['no-preference', 'reduce'] as const) {
    test(`Exit: a 1 s touch hold exits with a ring, a short touch stays, Enter exits at once (${motion} motion)`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
      await listening(page);
      await enterBtn(page).click();
      /** A touch press on Exit held `ms`, then let go, with the browser's click after it; what the button looked like
       *  100 ms into the press. */
      const press = (ms: number) => page.evaluate(async (ms) => {
        const b = document.getElementById('pocketExit')!, o = { bubbles: true, pointerType: 'touch', isPrimary: true, pointerId: 7 };
        b.dispatchEvent(new PointerEvent('pointerdown', o));
        await new Promise((r) => setTimeout(r, 100));
        const s = getComputedStyle(b), mid = { holding: b.classList.contains('holding'), animation: s.animationName, ring: s.boxShadow !== 'none' };
        await new Promise((r) => setTimeout(r, ms - 100));
        b.dispatchEvent(new PointerEvent('pointerup', o));
        b.click();
        return mid;
      }, ms);
      const mid = await press(300);
      expect(mid.holding).toBe(true);
      expect(mid.animation).toBe(motion === 'reduce' ? 'none' : 'pocket-hold');
      if (motion === 'reduce') expect(mid.ring).toBe(true); // the whole ring at once
      await expect(pocket(page)).toBeVisible(); // a short touch: still in Pocket mode
      await expect(exitBtn(page)).not.toHaveClass(/holding/);
      await press(1300);
      await expect(pocket(page)).toBeHidden();
      await expect(enterBtn(page)).toBeFocused();
      await enterBtn(page).click();
      await expect(exitBtn(page)).toBeFocused();
      await page.keyboard.press('Enter'); // a key, a screen reader or a switch: at once
      await expect(pocket(page)).toBeHidden();
    });
  }

  test('a refused wake lock: the line says the screen may lock, the battery log has its row, and no pause is added', async ({ page }) => {
    await stubPlatform(page, { wakeLock: 'refused' });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await page.evaluate(() => { Math.random = () => 1; }); // the line at the bottom right, so the warning would push it off screen
    await enterBtn(page).click();
    await expect(page.locator('#pocketWarn')).toHaveText('The screen may lock: listening stops then.');
    await expect(page.locator('#pocketLine')).toHaveText(/^Listening · /); // not paused
    await inside(page); // the line grew under its old spot, so it moved back inside the screen
    await expectSoundLayout(page);
    await exitBtn(page).click();
    await expect(page.locator('#gap')).toBeHidden();
    const lines = await savedBattery(page);
    expect(lines[1]).toBe('time,battery_pct,charging,mode,visibility,listening,audio_blocks,readings,wake_lock');
    expect(lines.some((l) => /,pocket,visible,yes,\d+,\d+,refused$/.test(l))).toBe(true);
  });

  test('hidden then shown again: Pocket mode stays, the wake lock is asked again, and the battery log keeps both', async ({ page }) => {
    await stubPlatform(page, { wakeLock: true });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await enterBtn(page).click();
    await expect.poll(async () => (await stubbed(page)).wakeLocks).toBe(1);
    await show(page, false);
    await show(page, true);
    await expect.poll(async () => (await stubbed(page)).wakeLocks).toBe(2);
    await expect(pocket(page)).toBeVisible();
    await expect(exitBtn(page)).toBeVisible();
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('stratum.battery') ?? '[]') as unknown[][]);
    expect(kept.some((r) => r[3] === 'pocket' && r[4] === 'hidden')).toBe(true); // written as the page hid
  });

  test('on an iPhone in a Safari tab, a line under the button says what Pocket mode cannot hide (not yet tested on an iPhone)', async ({ page }) => {
    await stubPlatform(page, IPHONE_TAB);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#pocketTab')).toBeHidden();
    await listening(page);
    await expect(page.locator('#pocketTab')).toHaveText("In a Safari tab Pocket mode keeps Safari's bars: open STRATUM from the Home Screen for a fully black screen. Not yet tested on an iPhone.");
    await expectSoundLayout(page);
  });

  test('in the Home Screen app on an iPhone, the line warns that the screen may lock (not yet tested on an iPhone)', async ({ page }) => {
    await stubPlatform(page, IPHONE_APP);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await expect(page.locator('#pocketTab')).toBeHidden();
    await enterBtn(page).click();
    await expect(page.locator('#pocketWarn')).toHaveText('The screen may lock: listening stops then. Not yet tested on an iPhone.');
    await expectSoundLayout(page);
  });
});

test.describe('Pocket mode in shelter mode', () => {
  test.use({ start: { profile: 'shelter' } });
  test('the line says whether the power line is heard, never a tier, in plain words', async ({ page }) => {
    await hookApp(page);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await fire(page, reading('RED', -200)); // the tracker's tier never reaches the power line monitor (MAINS-003)
    await enterBtn(page).click();
    const line = page.locator('#pocketLine');
    await expect(line).toHaveText(/^Listening · Looking for the power line… · .* · measured on this phone$/);
    await expect(line).not.toHaveText(/GREEN|AMBER|RED|LIVE/);
    await expectSoundLayout(page);
  });
});

test.describe('right to left and the pseudo-locale', () => {
  test.use({ start: { lang: 'pseudo-rtl' } });
  test('Pocket mode and the battery log show no English and fit', async ({ page }) => {
    await hookApp(page);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await listening(page);
    await fire(page, reading('GREEN'));
    const english = (root: string) => page.evaluate((root) => {
      for (const d of document.querySelectorAll('details')) d.open = true;
      const found: string[] = [];
      const walk = document.createTreeWalker(document.querySelector(root)!, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement!;
        if (!el.checkVisibility()) continue;
        const left = n.textContent!.replace(/STRATUM|LIVE|REPLAY|SIMULATED|GREEN|\b\d{1,2}:\d{2}(\s?[AP]M)?/g, '');
        if (/[A-Za-z]/.test(left)) found.push(`${el.id || el.className || el.tagName}: ${n.textContent!.trim().slice(0, 80)}`);
      }
      return found;
    }, root);
    await expect(page.locator('#pocketBtn')).toBeVisible();
    expect((await english('#screen-listen')).filter((s) => /pocket|battery/i.test(s))).toEqual([]);
    await expectSoundLayout(page);
    await page.locator('#pocketBtn').click();
    await expect(page.locator('#pocket')).toBeVisible();
    expect(await english('#pocket')).toEqual([]);
    await inside(page);
    await expectSoundLayout(page);
  });
});

test.describe('the battery log', () => {
  test.beforeEach(async ({ page }) => { await hookApp(page); });

  test('a row each minute and at each level change while listening, saved with its head line; kept as stratum.battery in the Hollow and listed in About', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 7, 21, 4, 10) });
    await fakeBattery(page);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.clock.runFor(120_000); // not listening: no rows
    await listening(page);
    await page.clock.runFor(60_000);
    await page.evaluate(() => (window as unknown as W).battery.drain());
    await page.evaluate(() => (window as unknown as W).battery.plug());
    const lines = await savedBattery(page);
    expect(lines[0]).toMatch(/^# version=.*; wake_lock=/);
    expect(lines.slice(1)).toEqual([
      'time,battery_pct,charging,mode,visibility,listening,audio_blocks,readings,wake_lock',
      expect.stringMatching(/^2026-12-0[78]T\d\d:06:\d\d\.\d{3}Z,80,no,normal,visible,yes,0,0,not asked$/), // Start
      expect.stringMatching(/^2026-12-0[78]T\d\d:07:\d\d\.\d{3}Z,80,no,normal,visible,yes,0,0,not asked$/), // a minute on
      expect.stringMatching(/,79,no,normal,visible,yes,0,0,not asked$/), // the level fell
      expect.stringMatching(/,79,yes,normal,visible,yes,0,0,not asked$/), // plugged in
    ]);
    expect(await page.evaluate(() => localStorage.getItem('stratum.battery'))).toBeNull(); // written every 10 rows, not per row
    await show(page, true); // a change of visibility writes it
    expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('stratum.battery')!) as unknown[]).length)).toBe(5);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('#set-about [data-store="stratum.battery"]')).toHaveText('Battery log while listening: the battery level, charging, Pocket mode, the screen and the screen lock, each minute and at each change: up to 7 days');
  });

  for (const how of ['shelter mode', 'high-risk mode'] as const) {
    test(`in ${how} it stays in memory: saved from Listen, never kept on the phone`, async ({ page }) => {
      await fakeBattery(page);
      if (how === 'high-risk mode') await page.addInitScript(() => localStorage.setItem('stratum.highrisk', 'on'));
      await page.goto(`/src/phone/${how === 'shelter mode' ? '?profile=shelter' : ''}#listen`, { waitUntil: 'domcontentloaded' });
      await listening(page);
      await show(page, true);
      await enterBtn(page).click();
      await exitBtn(page).click();
      expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k === 'stratum.battery'))).toEqual([]);
      expect((await savedBattery(page)).filter((l) => /,pocket,/.test(l)).length).toBeGreaterThan(0);
      if (how === 'shelter mode') {
        await page.getByRole('button', { name: 'Settings' }).click();
        await expect(page.locator('#set-about [data-store="stratum.battery"]')).toContainText(': up to 7 days, off unless you turn it on');
      }
    });
  }

  test('a write the phone did not keep (storage full) brings a line on Listen', async ({ page }) => {
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === 'stratum.battery') throw new DOMException('quota', 'QuotaExceededError');
        return set.call(this, k, v);
      };
    });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#batteryLost')).toBeHidden();
    await listening(page);
    await show(page, true);
    await expect(page.locator('#batteryLost')).toHaveText('The battery log could not be kept on this phone (storage may be full): save it before the page closes.');
    await expectSoundLayout(page);
  });

  test('where the browser gives no battery level, the columns stay empty and Listen says so', async ({ page }) => {
    await page.addInitScript(() => { delete (Navigator.prototype as unknown as Record<string, unknown>).getBattery; });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await page.locator('#batteryMore summary').click();
    await expect(page.locator('#batteryNone')).toHaveText('This phone does not tell the browser its battery level.');
    await expectSoundLayout(page);
    const rows = (await savedBattery(page)).slice(2);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r).toMatch(/^[\dT:.Z-]+,,,normal,/);
  });

  test('on an iPhone it says to note the battery % by hand (not yet tested on an iPhone)', async ({ page }) => {
    await stubPlatform(page, IPHONE_TAB);
    await page.addInitScript(() => { delete (Navigator.prototype as unknown as Record<string, unknown>).getBattery; });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.locator('#batteryMore summary').click();
    await expect(page.locator('#batteryNone')).toHaveText('An iPhone does not tell a web page its battery level: note the battery % at the start and end of a run. Not yet tested on an iPhone.');
    await expectSoundLayout(page);
  });
});
