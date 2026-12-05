// The power line monitor (screens/listen.ts in shelter mode, src/phone/mains.ts, src/core/mains): 50 or 60 Hz mains
// heard or not heard, research only, never a tier or a warning; "power looks off" when the charger stops as the hum
// goes, asked and never sent; the line where the browser cannot say it is charging (every iPhone target); research
// mode's log. Readings reach the app through its real event path; one test runs a synthetic microphone end to end.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, IPHONE_TAB, needs, stubbed, stubPlatform, test } from './layout.ts';

type W = { testApp: EventTarget & { listening: boolean }; battery: { unplug(): void } };
/** Keeps the app on window, so a test can feed it readings through its real event path. */
const hookApp = (page: Page) => page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
    if (type === 'reading') (window as unknown as W).testApp = this as W['testApp'];
    return add.call(this, type, ...rest);
  };
});
/** A charger the test unplugs (`window.battery.unplug()`), charging at the start. */
const fakeBattery = (page: Page) => page.addInitScript(() => {
  const b = Object.assign(new EventTarget(), { charging: true });
  Object.defineProperty(Navigator.prototype, 'getBattery', { configurable: true, value: async () => b });
  (window as unknown as W).battery = { unplug() { b.charging = false; b.dispatchEvent(new Event('chargingchange')); } };
});
/** Marks the app as listening without opening the microphone. */
const listening = (page: Page) => page.evaluate(() => {
  const a = (window as unknown as W).testApp;
  a.listening = true;
  a.dispatchEvent(new CustomEvent('listening', { detail: true }));
});
type R = { t: number; state: string; snrDb: number; label: string; f?: number; tier?: string; deviationMHz?: number };
/** One tracker's readings from its start: t from 2 s, every 0.5 s, with a grid frequency `f` or NO HUM. */
const run = (n: number, f?: number, from = 2): R[] => Array.from({ length: n }, (_, i) => ({ t: from + i / 2, state: f ? 'CALIBRATING' : 'NO_HUM', snrDb: f ? 25 : 4, label: 'LIVE', ...(f ? { f } : {}) }));
const feed = (page: Page, rs: R[]) => page.evaluate((rs) => { for (const d of rs) (window as unknown as W).testApp.dispatchEvent(new CustomEvent('reading', { detail: d })); }, rs);
/** The probe: 8 readings for each candidate (50 Hz at harmonics 2 and 3, then 60 Hz), hum only on candidate `hum`. */
const probe = (page: Page, hum: number | null) => feed(page, [0, 1, 2, 3].flatMap((k) => run(8, k === hum ? 50.02 : undefined)));

const shelter = { profile: 'shelter' } as const;

test.describe('the power line monitor', () => {
  test.use({ start: shelter });
  test.beforeEach(async ({ page }) => {
    await hookApp(page);
    await fakeBattery(page);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`before listening: its name, what it does, research only, and no level, tier or gauge (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
      const screen = page.locator('#screen-listen');
      await expect(screen.getByRole('heading', { name: 'Power line monitor' })).toBeAttached();
      await expect(page.locator('#intro')).toHaveText('Listens for the hum of mains power and says whether it hears it. Hold the phone near something plugged in: a charger, a lamp or a fridge. Uses the microphone on this phone only. Nothing is recorded or uploaded.');
      await expect(page.locator('#state')).toHaveText('Research only: it says what it hears and never warns, until it has been tested beside a meter.');
      await expect(page.locator('#tier')).toHaveText('Not listening yet');
      await expect(page.locator('#yourLevel')).toBeHidden();
      await expect(page.locator('#gaugeBox')).toBeHidden();
      await expect(page.locator('#noBattery')).toBeHidden(); // this browser says when it is charging
      await expect(page.locator('#research')).toBeHidden(); // research mode is off
      await expect(screen).not.toContainText(/Hollow|judge|District|400 Hz/, { useInnerText: true });
      // The REPLAY figures are the reason it never warns: said under them.
      await page.getByText('How sure is this?').click();
      await expect(page.locator('#replayMore')).toContainText('So the power line monitor shows no warnings until it has been tested beside a meter · REPLAY');
      await expect(page.locator('#replayMore')).not.toContainText('400 Hz');
      await page.getByText('What the words mean').click();
      await expect(page.locator('#wordsMore')).toContainText('Research only: no warnings until a test beside a meter shows they would be right.');
      await expectSoundLayout(page);
    });
  }

  test('looks for the power line, then says it is heard, with its harmonic and signal, each number labelled', async ({ page }) => {
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await expect(page.locator('#tier')).toHaveText('Looking for the power line…');
    await probe(page, 1); // the 3rd harmonic holds hum
    await feed(page, run(2, 50.0213));
    await expect(page.locator('#tier')).toHaveText('Power line heard: 50.02 Hz · LIVE');
    await expect(page.locator('#dev')).toHaveText('Harmonic 3 of 50 Hz, 25 dB above the noise · LIVE');
    await feed(page, run(1, undefined, 3));
    await expect(page.locator('#tier')).toHaveText("I can't hear the power line");
    await expect(page.locator('#dev')).toHaveText('');
    await expectSoundLayout(page);
  });

  test('says it cannot hear the power line after a probe that finds nothing, and keeps looking', async ({ page }) => {
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await probe(page, null);
    await expect(page.locator('#tier')).toHaveText("I can't hear the power line");
    await probe(page, 2); // the next probe finds 60 Hz, at the 2nd harmonic
    await feed(page, run(1, 59.98));
    await expect(page.locator('#tier')).toHaveText('Power line heard: 59.98 Hz · LIVE');
    await expect(page.locator('#dev')).toHaveText('Harmonic 2 of 60 Hz, 25 dB above the noise · LIVE');
  });

  test('a tracker tier never shows on the card: no tier word, no gauge, nothing to do', async ({ page }) => {
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await probe(page, 0);
    await feed(page, [...run(1, 50.02), ...[0, 1, 2].map((i): R => ({ t: 40 + i / 2, state: 'LIVE', snrDb: 25, label: 'LIVE', f: 49.8, tier: 'RED', deviationMHz: -220 }))]);
    await expect(page.locator('#tier')).toHaveText('Power line heard: 49.80 Hz · LIVE');
    const card = page.locator('#tierCard');
    await expect(card).not.toContainText(/RED|AMBER|likely to go|may go soon|Fill water|mHz/, { useInnerText: true });
    await expect(card).not.toHaveAttribute('data-tier', /./);
    await expect(page.locator('#gaugeBox')).toBeHidden();
    await expect(page.locator('#yourLevel')).toBeHidden();
  });

  // Expected to fail until the merge connects 4A.1's seam: while the tracker setting is mains (50 or 60 Hz), app.ts
  // emits readings with no tier, so alerts.ts never puts an AMBER or RED banner up in shelter mode. Then this passes
  // and Playwright reports it: remove test.fail.
  test('no AMBER or RED banner from the power line in shelter mode', async ({ page }) => {
    test.fail(true, '4A.1 seam: app.ts must drop the tier from mains readings (see the comment above)');
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await probe(page, 0);
    await feed(page, [...run(1, 50.02), ...[0, 1, 2, 3].map((i): R => ({ t: 40 + i / 2, state: 'LIVE', snrDb: 25, label: 'LIVE', f: 49.8, tier: 'RED', deviationMHz: -220 }))]);
    await page.waitForTimeout(500);
    await expect(page.locator('#alertBanner')).toBeHidden();
  });

  test('power looks off when the charger stops as the hum goes: it asks, and a report is only suggested, never sent', async ({ page }) => {
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await probe(page, 0);
    await feed(page, run(2, 50.01));
    await expect(page.locator('#powerOff')).toBeHidden();
    await page.evaluate(() => (window as unknown as W).battery.unplug());
    await expect(page.locator('#powerOff')).toBeHidden(); // the charger alone is not enough
    await feed(page, run(1, undefined, 3));
    const box = page.locator('#powerOff');
    await expect(box).toBeVisible();
    await expect(page.locator('#powerOffText')).toHaveText(/^Power looks off \(charger stopped at \d{1,2}:\d{2}( [AP]M)?\)\. Is the power off here\? Nothing is sent unless you send it\.$/);
    await expectSoundLayout(page);
    await box.getByRole('button', { name: 'Check a power cut report' }).click();
    await expect(page.locator('#screen-report')).toBeVisible();
    await expect(page.locator('#prefillText')).toHaveText(/^Suggested report: "Power cut here"\. The charger stopped at \d{1,2}:\d{2}( [AP]M)? as the power line hum went\. Check it, then send it yourself\.$/);
    await expect(page.locator('#confirm')).toBeHidden(); // nothing opened to send, nothing played
  });

  test('"Not now" puts the question away, and the hum going alone asks nothing', async ({ page }) => {
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await listening(page);
    await probe(page, 0);
    await feed(page, [...run(2, 50.01), ...run(1, undefined, 3)]);
    await expect(page.locator('#tier')).toHaveText("I can't hear the power line");
    await expect(page.locator('#powerOff')).toBeHidden(); // the hum went, the charger did not stop
    await page.evaluate(() => (window as unknown as W).battery.unplug());
    await expect(page.locator('#powerOff')).toBeVisible();
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.locator('#powerOff')).toBeHidden();
    await expect(page.locator('#tierCard')).toBeFocused();
  });

  test('Settings: research mode, and no hum warning to feel or hear', async ({ page }) => {
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Settings' }).click();
    const section = page.getByRole('region', { name: 'Listen and alerts' });
    await section.getByText('What will I feel?').click();
    await expect(section.locator('#feelMore')).not.toContainText(/AMBER|RED/);
    await expect(section.locator('#feelMore')).toContainText(/A fan stop (buzzes|flashes) again every 30 s until you tap Seen/);
    await expect(section).toContainText('turning it off deletes the log');
    await expectSoundLayout(page);
  });
});

test.describe('the power line monitor where the browser cannot say it is charging', () => {
  test.use({ start: shelter });
  test('on an iPhone (a Safari tab), Listen says so, and that it is not yet tested on an iPhone', async ({ page }) => {
    await stubPlatform(page, IPHONE_TAB);
    await page.addInitScript(() => { delete (Navigator.prototype as unknown as Record<string, unknown>).getBattery; });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#noBattery')).toHaveText('An iPhone does not tell a web page when it is charging, so a charger stopping cannot be noticed. Not yet tested on an iPhone.');
    await expect(page.locator('#noBattery')).toBeVisible();
    await expectSoundLayout(page);
  });

  test('elsewhere, the browser is named, not the phone', async ({ page }) => {
    await stubPlatform(page, { audioSession: false });
    await page.addInitScript(() => { delete (Navigator.prototype as unknown as Record<string, unknown>).getBattery; });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#noBattery')).toHaveText('This browser does not say when the phone is charging, so a charger stopping cannot be noticed.');
  });
});

test.describe('research mode', () => {
  test.use({ start: shelter });
  test('turned on in Settings: Listen marks moments and saves a CSV with a blank meter column; off deletes the log', async ({ page }) => {
    await hookApp(page);
    await fakeBattery(page);
    await stubPlatform(page, IPHONE_TAB); // the CSV goes through the share sheet, where the test can read it
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('checkbox', { name: 'Research mode (power line log)' }).check();
    await expect(page.locator('#set-about [data-store="stratum.research"]')).toHaveText('Power line research log, if you turn research mode on: what the power line monitor heard each second, whether the phone was charging, and your marks (latest 6 hours): up to 30 days, off unless you turn it on');
    await page.getByRole('button', { name: 'Close settings' }).click();
    const research = page.getByRole('region', { name: 'Research log' });
    await expect(research).toBeVisible();
    await listening(page);
    await probe(page, 0);
    await feed(page, run(2, 50.0213));
    await research.getByRole('button', { name: 'Mark this moment' }).click();
    await expect(page.locator('#marked')).toHaveText(/^Mark 1 at \d{1,2}:\d{2}( [AP]M)?: write down what happened\.$/);
    await expectSoundLayout(page);
    await research.getByRole('button', { name: 'Save research log' }).click();
    await expect.poll(async () => (await stubbed(page)).shared.length).toBe(1);
    const file = (await stubbed(page)).shared[0].files[0], lines = file.text.split('\n');
    expect(file.name).toMatch(/^stratum-research-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.csv$/);
    expect(lines[0]).toMatch(/^# version=/);
    expect(lines[1]).toBe('time,hz,snr_db,state,f0_hz,harmonic,charging,mark,meter_hz');
    expect(lines.some((l) => /^[\dT:.Z-]+,50\.0213,25\.0,heard,50,2,yes,(1)?,$/.test(l))).toBe(true);
    expect(lines.some((l) => /,1,$/.test(l))).toBe(true); // the mark
    expect(await page.evaluate(() => localStorage.getItem('stratum.research'))).not.toBeNull();

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('checkbox', { name: 'Research mode (power line log)' }).uncheck();
    expect(await page.evaluate(() => localStorage.getItem('stratum.research'))).toBeNull();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(research).toBeHidden();
  });

  test('the Hollow has no research mode and keeps its tier card', async ({ page }) => {
    await page.goto('/src/phone/?profile=hollow#listen', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Listen to the grid' })).toBeAttached();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('checkbox', { name: 'Research mode (power line log)' })).toHaveCount(0);
  });
});

test.describe('right to left and the pseudo-locale', () => {
  test.use({ start: { profile: 'shelter', lang: 'pseudo-rtl' } });
  test('the monitor, its question and research mode show no English and fit', async ({ page }) => {
    await hookApp(page);
    await fakeBattery(page);
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('#settingsBtn').click();
    await page.locator('#researchOn').check();
    await page.keyboard.press('Escape');
    await listening(page);
    await probe(page, 0);
    await feed(page, run(2, 50.02));
    await page.evaluate(() => (window as unknown as W).battery.unplug());
    await feed(page, run(1, undefined, 3));
    await expect(page.locator('#powerOff')).toBeVisible();
    await page.locator('#markBtn').click();
    const english = await page.evaluate(() => {
      for (const d of document.querySelectorAll('details')) d.open = true;
      const found: string[] = [];
      const walk = document.createTreeWalker(document.getElementById('screen-listen')!, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement!;
        if (!el.checkVisibility()) continue;
        const left = n.textContent!.replace(/STRATUM|LIVE|REPLAY|SIMULATED|\b\d{1,2}:\d{2}(\s?[AP]M)?/g, '');
        if (/[A-Za-z]/.test(left)) found.push(`${el.id || el.className || el.tagName}: ${n.textContent!.trim().slice(0, 80)}`);
      }
      return found;
    });
    expect(english).toEqual([]);
    await expectSoundLayout(page);
  });
});

test.describe('end to end with a synthetic microphone', () => {
  needs('mediaDevices', 'AudioContext');
  test.use({ start: shelter });
  test('hears 50.02 Hz mains through its 3rd harmonic, the louder one, and says so', async ({ page }) => {
    test.setTimeout(120_000); // the probe tries four settings, about 6 s each, before it says anything
    // A faint room (as fakeMic's) with a 50.02 Hz grid's hum: 100.04 Hz, and 150.06 Hz twice as loud.
    await page.addInitScript(() => {
      const AC = AudioContext;
      MediaDevices.prototype.getUserMedia = async () => {
        const c = new AC();
        await c.resume();
        const all = new GainNode(c), out = c.createMediaStreamDestination();
        const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
        for (let i = 0, s = 1; i < d.length; i++) d[i] = ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.2;
        const noise = new AudioBufferSourceNode(c, { buffer: buf, loop: true });
        noise.connect(new GainNode(c, { gain: 0.003 })).connect(all);
        noise.start();
        for (const [hz, gain] of [[100.04, 0.03], [150.06, 0.06]]) {
          const tone = new OscillatorNode(c, { frequency: hz });
          tone.connect(new GainNode(c, { gain })).connect(all);
          tone.start();
        }
        all.connect(out);
        return out.stream;
      };
    });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.locator('#tier')).toHaveText('Looking for the power line…');
    await expect(page.locator('#tier')).toHaveText(/^Power line heard: 50\.0[123] Hz · LIVE$/, { timeout: 60_000 });
    await expect(page.locator('#dev')).toHaveText(/^Harmonic 3 of 50 Hz, \d+ dB above the noise · LIVE$/);
    await expectSoundLayout(page);
  });
});
