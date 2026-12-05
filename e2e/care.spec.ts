// Breath Count: a breath counter, not a medical device. Every live count gives the counter-only output; the WHO-chart
// classifier runs only on the scripted fictional "Try Ana's count", labelled SIMULATED.
import { expect, test, type Page } from '@playwright/test';
import { expectSoundLayout, stubPlatform } from './layout.ts';

const COUNTER = /A breath counter, not a medical device/;
type W = { buzz: unknown[] };

/** Counts `breaths` taps, one every `every` ms from the start, then lets the minute run out. */
async function count(page: Page, breaths: number, every: number) {
  await page.getByRole('button', { name: 'Start 60-second count' }).click();
  const tap = page.getByRole('button', { name: 'Tap once per breath' });
  for (let i = 0; i < breaths; i++) {
    await page.clock.runFor(every);
    await tap.click();
  }
  await page.clock.runFor(61_000 - breaths * every);
}

test.describe('Care tab: Breath Count', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as W;
      w.buzz = [];
      Object.defineProperty(navigator, 'vibrate', { value: (p: unknown) => (w.buzz.push(p), true) });
    });
    await page.clock.install(); // before the page loads, so performance.now and timers are fake
    await page.goto('/src/phone/#care', { waitUntil: 'domcontentloaded' });
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000)); // no real time leaks into the count
  });

  test('says what it is and is not, with one threat line, and lays out cleanly', async ({ page }) => {
    await expect(page.getByRole('tab', { name: 'Care' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'Breath Count' })).toBeVisible();
    await expect(page.getByRole('note')).toContainText(COUNTER);
    await expect(page.getByRole('note')).toContainText('gives no advice');
    await expect(page.locator('#screen-care .threat')).toHaveText('Counting makes no sound and sends nothing.');
    await expect(page.getByRole('button', { name: 'Start 60-second count' })).toBeVisible(); // no age or questions first
    await expect(page.getByLabel('Years')).toHaveCount(0);
    await expectSoundLayout(page);
  });

  test('a 160 px tap target with a count ring; the time and Stop stay in sight while counting', async ({ page }) => {
    await page.getByRole('button', { name: 'Start 60-second count' }).click();
    await expect(page.getByRole('button', { name: 'Start 60-second count' })).toBeHidden();
    await expect(page.locator('.count')).toContainText('· LIVE');
    const tap = page.getByRole('button', { name: 'Tap once per breath' });
    await expect(tap).toBeFocused();
    expect((await tap.boundingBox())!.height).toBeGreaterThanOrEqual(160);
    await expect(tap.locator('svg.ring')).toBeVisible();
    await tap.click();
    await page.clock.runFor(1000);
    await tap.click();
    await expect(page.locator('#taps')).toHaveText('2 breaths');
    await expect(page.locator('#ringN')).toHaveText('2');
    await page.clock.runFor(10_500);
    await expect(page.locator('#left')).toHaveText(/^(49|50) s left$/);
    const ring = Number(await page.locator('#ringFg').getAttribute('stroke-dashoffset'));
    expect(ring).toBeLessThan(2 * Math.PI * 44); // the ring fills as the minute runs
    await expect(page.locator('#announce')).toHaveText('50 seconds left');
    await page.clock.runFor(3000); // 47 s left: still the 10 s announcement, not one per second
    await expect(page.locator('#announce')).toHaveText('50 seconds left');
    // The tap target is never under the bar: its centre takes a tap.
    expect(await tap.evaluate((b) => {
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })).toBe(true);
    if (page.viewportSize()!.height > 500) {
      // Sticky: scrolled to the end, the time and Stop are still on screen, below the banner, beside each other. On a
      // short screen (200% zoom) the bar scrolls with the page instead, so it never covers the tap target.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const bar = (await page.locator('#countBar').boundingBox())!, stop = (await page.getByRole('button', { name: 'Stop' }).boundingBox())!;
      expect(bar.y).toBeGreaterThanOrEqual(0);
      expect(stop.y + stop.height).toBeLessThanOrEqual(page.viewportSize()!.height);
      await expect(page.getByRole('button', { name: 'Stop' })).toBeInViewport();
      await expect(page.locator('#left')).toBeInViewport();
    } else await expect(page.locator('#countBar')).toHaveCSS('position', 'static');
    await expectSoundLayout(page);
    // Stopped early: not valid, and no number to misread.
    await page.getByRole('button', { name: 'Stop' }).click();
    const result = page.locator('#result');
    await expect(result).toHaveText('Not valid, count againThe count stopped before one minute. If you missed breaths, count again.');
    await expect(result).toBeFocused();
    await expect(page.locator('#announce')).toBeEmpty(); // the hidden timer text is cleared; the focused card reads once
    await expect(page.getByRole('button', { name: 'Count again' })).toBeVisible();
  });

  test('a full live count gives the counter-only output, the same for every count: a number to compare with your chart', async ({ page }) => {
    await count(page, 45, 1300); // fast for a two-year-old on the chart, but a live count is never classified
    const result = page.locator('#result');
    await expect(result.locator('.tc-word')).toHaveText('45 breaths in 60 s · LIVE');
    await expect(result.locator('.tc-action')).toHaveText('Compare with your chart.');
    await expect(result).not.toContainText(/AMBER|RED|GREEN|fast|medicine|SIMULATED/);
    await expect(result.locator('.chip')).toHaveCount(0); // the label in words, never a chip that reads as a tier
    await expect(result.locator('[data-tier]')).toHaveCount(0); // no tier colour
    await expect(result).toBeFocused();
    await expect(page.getByRole('button', { name: 'Request medicine' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Count again' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as W).buzz)).toEqual([[300, 200, 300]]); // the end of the count is felt
    await expect(page.locator('#countBar')).toHaveCSS('position', 'static'); // held at the top only while counting
    await expectSoundLayout(page);
  });

  test('missed taps make the count not valid, with no number shown', async ({ page }) => {
    await page.getByRole('button', { name: 'Start 60-second count' }).click();
    const tap = page.getByRole('button', { name: 'Tap once per breath' });
    for (let i = 0; i < 30; i++) {
      await page.clock.runFor(i === 15 ? 20_000 : 1300); // 20 s without a tap in the middle
      await tap.click();
    }
    await page.clock.runFor(10_000);
    await expect(page.locator('#result .tc-word')).toHaveText('Not valid, count again');
    await expect(page.locator('#result')).not.toContainText(/\d+ breaths/);
    await expect(page.locator('#result .tc-action')).toHaveText('Some breaths seem to be missing. If you missed breaths, count again.');
  });

  test("Ana's count (fictional): the only place the chart classifies, every number SIMULATED; the request shows what it needs first", async ({ page }) => {
    await page.getByRole('button', { name: "Try Ana's count (fictional)" }).click();
    const box = page.locator('#anaResult');
    await expect(box).toBeFocused();
    await expect(box).toContainText("Ana's child (fictional): 2 years 2 months, cough, no danger signs, 46 breaths counted in 60 s · SIMULATED");
    await expect(box.locator('.tiercard')).toHaveAttribute('data-tier', 'AMBER');
    await expect(box.locator('.tc-word')).toHaveText('▲ AMBER');
    await expect(box.locator('.chip')).toHaveText('SIMULATED');
    await expect(box).toContainText('Rate: 46 breaths per minute (fast is 40 or more at this age) · SIMULATED');
    await expect(box).toContainText('Decision aid, not a medical device');
    await expect(box).not.toContainText('LIVE');
    // Who gets the request and what it needs, before the button.
    const needs = page.locator('#need .needs li');
    await expect(needs).toHaveText([
      'Goes to: your family only, as about 3 s of sound. Anyone nearby hears the sound; only your family can read it.',
      'Family: none yet. Create or join one on the Family tab first.',
      'Choose your level and sector on the Report tab first.',
      "This sends a real \"Medicine\" request for Ana's fictional child, with no count or colour: family phones within a few metres that are listening will show it.",
    ]);
    const list = (await page.locator('#need .needs').boundingBox())!, btn = (await page.getByRole('button', { name: 'Request medicine' }).boundingBox())!;
    expect(list.y + list.height).toBeLessThanOrEqual(btn.y);
    await expectSoundLayout(page);
    await page.getByRole('button', { name: 'Request medicine' }).click();
    await expect(page.locator('#careSent')).toHaveClass('err');
    await expect(page.locator('#careSent')).toContainText('Join a family first');
    await page.getByRole('button', { name: 'Go to Family tab' }).click();
    await expect(page.getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
  });

  test("Ana's scripted card never sits beside a live count: Start hides it, and Try Ana waits while counting", async ({ page }) => {
    const ana = page.getByRole('button', { name: "Try Ana's count (fictional)" }), box = page.locator('#anaResult');
    await ana.click();
    await expect(box).toBeVisible();
    await page.getByRole('button', { name: 'Start 60-second count' }).click();
    await expect(box).toBeHidden();
    await expect(page.getByRole('button', { name: 'Request medicine' })).toBeHidden();
    await expect(ana).toHaveAttribute('aria-disabled', 'true');
    await ana.click({ force: true }); // a tap still lands on an aria-disabled button
    await expect(box).toBeHidden(); // nothing while a live count runs
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(ana).not.toHaveAttribute('aria-disabled', 'true');
    await expectSoundLayout(page);
  });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`in shelter mode Care is the counter alone: no fictional count, no chart (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/src/phone/?profile=shelter#care', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Breath Count' })).toBeVisible();
    await expect(page.getByRole('note')).toContainText(COUNTER);
    await expect(page.getByRole('button', { name: 'Start 60-second count' })).toBeVisible();
    await expect(page.locator('#ana')).toBeHidden();
    await expect(page.getByRole('button', { name: "Try Ana's count (fictional)" })).toHaveCount(0);
    await expect(page.locator('#screen-care')).not.toContainText(/Ana|SIMULATED|Medicine/, { useInnerText: true });
    await expect(page.locator('.count')).toContainText('· measured on this phone'); // the label in plain words (D-03)
    await expectSoundLayout(page);
  });
}

test('while this phone passes on a message during a count, the time and Stop stay clear of the status line', async ({ page }) => {
  test.skip(page.viewportSize()!.height <= 500, 'a short screen scrolls the count bar with the page, so it never covers the tap target (care.css)');
  await page.addInitScript(() => {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
      if (type === 'relaying') (window as unknown as { relayApp: EventTarget }).relayApp = this;
      return add.call(this, type, ...rest);
    };
  });
  await page.goto('/src/phone/#care', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Start 60-second count' }).click();
  await page.evaluate(() => (window as unknown as { relayApp: EventTarget }).relayApp.dispatchEvent(new CustomEvent('relaying', { detail: true })));
  const line = page.locator('#statusLine');
  await expect(line).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--status-h'))).not.toBe('0px');
  const under = (await line.boundingBox())!;
  for (const id of ['#stop', '#left']) {
    const box = (await page.locator(id).boundingBox())!;
    expect(box.y, `${id} below the status line`).toBeGreaterThanOrEqual(under.y + under.height - 1);
    await expect(page.locator(id)).toBeInViewport();
  }
  await expectSoundLayout(page);
});

test("a request from Ana's count that cannot play says it was not sent", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('stratum.level', '2');
    localStorage.setItem('stratum.sector', '2');
    (window as { AudioContext: unknown }).AudioContext = class { constructor() { throw new Error('audio blocked'); } };
  });
  await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Create a family' }).click();
  await expect(page.getByRole('button', { name: 'Leave family' })).toBeVisible();
  await page.getByRole('tab', { name: 'Care' }).click();
  await page.getByRole('button', { name: "Try Ana's count (fictional)" }).click();
  await expect(page.locator('#needFamily')).toHaveText('Family: joined.');
  await expect(page.locator('#careWhere')).toHaveText('Sends for level 2, sector C (change on the Report tab).');
  await page.getByRole('button', { name: 'Request medicine' }).click();
  await expect(page.locator('#careSent')).toHaveText(/^Not sent: \S/); // what went wrong, as on Report
  await expect(page.getByRole('button', { name: 'Request medicine' })).not.toHaveAttribute('aria-disabled', 'true');
  await expectSoundLayout(page);
});

test.describe('on a phone that cannot buzz (every iPhone browser)', () => {
  test.beforeEach(async ({ page }) => {
    await stubPlatform(page, { vibrate: false });
    await page.addInitScript(() => { // records each tone cue (app.playCue), with no sound
      const w = window as unknown as { cues: number[][] };
      w.cues = [];
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
        if (type === 'reading') Object.defineProperty(this, 'playCue', { configurable: true, value: async (p: number[]) => void w.cues.push([...p]) });
        return add.call(this, type, ...rest);
      };
    });
    await page.clock.install();
  });
  const cues = (page: Page) => page.evaluate(() => (window as unknown as { cues: number[][] }).cues);

  test('the end of a count is silent unless Alert sound is on', async ({ page }) => {
    await page.goto('/src/phone/#care', { waitUntil: 'domcontentloaded' });
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await expect(page.locator('#screen-care .threat')).toHaveText('Counting makes no sound and sends nothing.');
    await count(page, 45, 1300);
    await expect(page.locator('#result .tc-word')).toHaveText('45 breaths in 60 s · LIVE');
    expect(await cues(page)).toEqual([]);
  });

  test('with Alert sound on, the end of a count plays two short tones, and the threat line says so', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('stratum.alertsound', 'on'));
    await page.goto('/src/phone/#care', { waitUntil: 'domcontentloaded' });
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await expect(page.locator('#screen-care .threat')).toHaveText('Counting sends nothing. Alert sound is on, so the end of the count plays two short tones.');
    await expectSoundLayout(page);
    await count(page, 45, 1300);
    await expect(page.locator('#result .tc-word')).toHaveText('45 breaths in 60 s · LIVE');
    await expect.poll(() => cues(page)).toEqual([[300, 200, 300]]);
  });
});
