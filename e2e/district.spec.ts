import { expect, type Locator, type Page } from '@playwright/test';
import { createDecoder, encode, payloadDigest, TYPES, type Decoded } from '../src/core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../src/core/packet/keys.ts';
import { expectFocusNotObscured, expectSoundLayout, fakeMic, IPHONE_TAB, needs, stubbed, stubPlatform, test } from './layout.ts';

const worldT = async (page: Page) => Number(await page.locator('#clock').getAttribute('data-t'));
const column = (page: Page, n: 2 | 3) => page.locator(`#metrics td:nth-child(${n})`).allTextContents(); // 2: Directorate, 3: STRATUM
const cellsOf = (page: Page, rule: 'directorate' | 'stratum') => page.locator(`#map-${rule} g.cell`);
const narrow = (page: Page) => page.viewportSize()!.width < 700;
const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();

/** Opens the overflow menu (Seed, Sound and Speed everywhere; Step and Week too on a phone) unless it is open. */
async function more(page: Page) {
  const b = page.getByRole('button', { name: 'More' });
  if ((await b.getAttribute('aria-expanded')) === 'false') await b.click();
}

/** Tab key presses only, until the target has focus. */
async function tabTo(page: Page, target: Locator, max = 60) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((e) => e === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('not reached by Tab');
}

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
/** `window.order` from `logOrder`, emptied for the next tap. */
const order = (page: Page) => page.evaluate(() => (window as unknown as { order: string[] }).order.splice(0));
const IPHONE_GATEWAY = 'Use a laptop as the gateway: an iPhone or iPad plays the digest quietly while it listens (not yet tested on an iPhone).';

/** WCAG contrast ratio of two rgb() strings. */
function contrast(a: string, b: string) {
  const lum = (c: string) => {
    const [r, g, bl] = c.match(/\d+/g)!.slice(0, 3).map((x) => {
      const v = Number(x) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** A real-codec OK, made here in Node as a phone makes it, under the given six words. */
async function okBytes(words: string, member: number, type: number = TYPES.OK, code = 0, ago = 0) {
  const keys = (await deriveKeys(words, 'family')) as KeySet;
  const bytes = await encode(keys, {
    type, minute: Math.floor(Date.now() / 60000) - ago, nonce: member * 1000 + code + ago * 7, hops: 3,
    payload: { member, code, level: 5, sector: 1, flags: 1, value: 0 },
  });
  return [...bytes];
}

test.describe('District 7 page', () => {
  test('both rules side by side at the same moment, all six levels above the fold, map text at least 12 px', async ({ page }) => {
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'District 7', level: 1 })).toBeVisible();
    await expect(page.locator('.instr')).toHaveText('Press Play and watch the starred square on level 5: the same week under two rules, at the same moment.');
    await expect(page.getByRole('navigation', { name: 'Pages' })).toHaveCount(0); // the site bar replaces the old nav row
    for (const rule of ['directorate', 'stratum'] as const) {
      await expect(cellsOf(page, rule)).toHaveCount(24, { timeout: 15_000 });
      await expect(page.locator(`#map-${rule}`)).toHaveAttribute('aria-label', new RegExp(`^${rule === 'directorate' ? 'Directorate' : 'STRATUM'} rule, District 7 cross-section, SIMULATED: 0 people at risk;`));
      await expect(page.locator(`#fig-${rule} figcaption`)).toContainText(`${rule === 'directorate' ? 'Directorate' : 'STRATUM'} rule 0 people at risk SIMULATED`);
    }
    const vp = page.viewportSize()!;
    const [d, s] = [(await page.locator('#map-directorate').boundingBox())!, (await page.locator('#map-stratum').boundingBox())!];
    if (narrow(page)) {
      expect(s.y, 'stacked on a phone').toBeGreaterThanOrEqual(d.y + d.height - 1);
    } else {
      expect(Math.abs(s.y - d.y), 'side by side').toBeLessThanOrEqual(1);
      expect(d.x + d.width).toBeLessThanOrEqual(s.x);
      expect(s.y + s.height, 'both maps, all six levels, above the fold').toBeLessThanOrEqual(vp.height);
      if (test.info().project.name === 'laptop') for (const b of [d, s]) expect(b.width, 'about 45% of a 1366 px screen each').toBeGreaterThan(0.4 * vp.width);
    }
    // District 7 is a judge page built for a laptop: under 700 px tall (a 667 px iPhone SE) the first map starts above the
    // fold; taller screens show all of it.
    if (vp.height < 700) expect(d.y, 'the first map starts above the fold').toBeLessThan(vp.height);
    else expect(d.y + d.height, 'the first map above the fold').toBeLessThanOrEqual(vp.height);
    // Every word on both maps is at least 12 px on this screen.
    const smallest = await page.evaluate(() => Math.min(...[...document.querySelectorAll<SVGSVGElement>('.xs svg')].flatMap((svg) => {
      const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, k = Math.min(r.width / vb.width, r.height / vb.height);
      return [...svg.querySelectorAll('text')].filter((t) => getComputedStyle(t).display !== 'none').map((t) => parseFloat(getComputedStyle(t).fontSize) * k);
    })));
    expect(smallest).toBeGreaterThanOrEqual(12);
    await expect(page.locator('#fig-directorate')).toHaveClass(/shown/);
    await expectSoundLayout(page);
  });

  test('Play and Pause; the rule switch moves the panels to the other rule at the same world time, columns fixed', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#act')).toContainText('The network is down · TIME-LAPSE x3600 · paused', { timeout: 15_000 });
    await expect(page.locator('#clock')).toContainText('World time day 1, 00:00');
    await expect(page.locator('#clock')).toContainText('SIMULATED');
    await expect(page.locator('#metrics tr')).toHaveCount(15); // one row per adapter, p01 to p15
    for (const row of await page.locator('#metrics th').allTextContents()) expect(row).toContain('SIMULATED');
    await expect(page.locator('#board')).toContainText('Nothing heard from this family yet');
    await expectSoundLayout(page);

    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#act')).toHaveText('The network is down · TIME-LAPSE x3600');
    // One world hour per real second: by hour 8 the mesh and the bulletin have treated the separated families differently.
    await expect.poll(() => worldT(page), { timeout: 20_000 }).toBeGreaterThan(8 * 3600);
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.locator('#act')).toContainText('paused');
    const t = await worldT(page), directorate = await column(page, 2), stratum = await column(page, 3);
    expect(stratum).not.toEqual(directorate);
    await expect(page.locator('#head-directorate')).toHaveText('Directorate (shown)');
    await expect(page.locator('#head-stratum')).toHaveText('STRATUM');

    await page.getByRole('button', { name: 'STRATUM rule' }).click();
    await expect(page.getByRole('button', { name: 'STRATUM rule' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fig-stratum')).toHaveClass(/shown/);
    await expect(page.locator('#fig-directorate')).not.toHaveClass(/shown/);
    await expect(page.locator('#head-stratum')).toHaveText('STRATUM (shown)');
    await expect(page.locator('#head-directorate')).toHaveText('Directorate');
    await expect(page.locator('#clock')).toContainText('STRATUM rule');
    await expect(page.locator('#lead')).toContainText('This run so far, STRATUM rule shown:');
    expect(await worldT(page)).toBe(t);
    // The columns never swap: Directorate stays left and STRATUM right, whichever rule the panels show.
    expect(await column(page, 2)).toEqual(directorate);
    expect(await column(page, 3)).toEqual(stratum);
    await expectSoundLayout(page);

    await more(page);
    const sound = page.getByRole('button', { name: 'Sound' });
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'true');
  });

  test.describe(() => {
    needs('AudioContext'); // the hum plays through Web Audio

    test('the week plays end to end: level 6 goes dark, the sag shows on the clock and in the hum, and a restart replays', async ({ page }) => {
      test.setTimeout(150_000);
      await page.addInitScript(() => { // every hum target the emitter sets, in order: f, 2f, then the gain
        const calls: number[] = [];
        Object.assign(window, { humCalls: calls });
        const set = AudioParam.prototype.setTargetAtTime;
        AudioParam.prototype.setTargetAtTime = function (v, t, c) { calls.push(v); return set.call(this, v, t, c); };
      });
      const hum = (n: number) => page.evaluate((n) => (window as unknown as { humCalls: number[] }).humCalls.slice(-n), n);
      await page.goto('/src/district/?speed=10', { waitUntil: 'domcontentloaded' }); // test knob: ten real seconds per second
      const cells = cellsOf(page, 'directorate'), clock = page.locator('#clock');
      await expect(cells).toHaveCount(24, { timeout: 15_000 });
      await expect(page.locator('#map-directorate .demo-o')).toHaveCount(1);
      await expect(cells.nth(17).locator('.demo-o')).toHaveCount(1); // index (level - 1) * 4 + sector: level 5, B
      await expect(cells.nth(17).locator('title')).toContainText("Level 5 (Cistern Row) sector B, demo family: power 100%");
      await expect(cells.nth(17).locator('title')).toContainText("Ana Reyes's family lives here (the demo household). SIMULATED");
      await expect(cells.nth(17)).toContainText('★');
      await expect(cells.nth(0).locator('text')).toHaveCount(0); // a lit, quiet sector prints nothing

      await more(page);
      await page.getByRole('button', { name: 'Sound' }).click();
      await page.getByRole('button', { name: 'Play' }).click();
      // Checked in the page every frame: at ?speed these states last about a second, shorter than a Playwright poll under load.
      // The Directorate cuts the deepest level first: in the hour-30 shortfall level 6 C and D go dark.
      await page.waitForFunction(() => [...document.querySelectorAll('#map-directorate g.cell')].flatMap((g, i) => (g.classList.contains('dark') ? [i] : [])).join() === '22,23',
        null, { polling: 'raf', timeout: 30_000 });
      // The audio clock sags inside the REAL TIME act; pause there, from the page, before the act can end.
      await page.waitForFunction(() => {
        const hit = document.getElementById('act')!.textContent === 'The hum sags: under a minute of warning, too short to count · REAL TIME'
          && /Hz, (AMBER|RED) /.test(document.getElementById('clock')!.textContent!);
        if (hit) document.getElementById('play')!.click();
        return hit;
      }, null, { polling: 'raf', timeout: 30_000 });
      const act = page.locator('#act');
      await expect(act).toContainText('The hum sags: under a minute of warning, too short to count · REAL TIME · paused');
      // Why the clock slows, beside the caption: this act lasts 90 world seconds (seven-day.ts)
      await expect(page.locator('#actWhy')).toHaveText('REAL TIME: the hum sags at the pace a real phone nearby hears it, so the world clock runs one second per second here. The time-lapse resumes after 90 s.');
      const f = Number(/grid ([\d.]+) Hz/.exec((await clock.textContent())!)![1]);
      expect(f).toBeLessThanOrEqual(399.95); // AMBER starts at f <= 399.95 (grid.ts), and the page pauses on its first frame
      const [f1, f2, gain] = await hum(3);
      expect(f1).toBeCloseTo(f, 2);
      expect(f2).toBeCloseTo(2 * f, 2);
      expect(gain).toBe(1);

      await page.getByRole('button', { name: 'Play' }).click();
      await expect(page.getByRole('button', { name: 'Week ended' })).toBeDisabled({ timeout: 120_000 });
      await expect(clock).toContainText('World time end of day 7 · ');
      await expect(page.locator('#act')).toHaveText('Week ended · press Restart to replay');
      await expect(page.locator('#actWhy')).toBeHidden();
      // p01: only STRATUM warns, so the Directorate's 0 is marked as set by its rule (p01.ts)
      await expect(page.locator('#metrics tr').first().locator('td')).toHaveText(['0% (no tool, by rule)', /^\d+%$/]);
      await expect(page.locator('#scoredN')).toHaveText('14 of 15'); // problem 9 is never counted in a week: noise
      await expect(page.getByRole('button', { name: "9. Track the real outbreak, route supplies: not counted, a week's outbreak is noise" })).toBeVisible();
      await expectSoundLayout(page); // the week's longest figures
      await page.getByRole('button', { name: 'Sound' }).click();
      await expect.poll(async () => (await hum(1))[0]).toBe(0);

      await page.getByLabel('Seed').fill('2');
      await page.getByRole('button', { name: 'Restart' }).click();
      await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
      await expect(clock).toContainText('World time day 1, 00:00');
      await expect(clock).toContainText('seed 2');
      await expectSoundLayout(page);
    });
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`${scheme}: fifteen metrics by problem with direction, tier and label; the week switch restarts on the stress week`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/src/district/?speed=10', { waitUntil: 'domcontentloaded' });
      const rows = page.locator('#metrics tr');
      await expect(rows).toHaveCount(15, { timeout: 15_000 });
      const heads = await page.locator('#metrics th').allTextContents();
      heads.forEach((h, i) => {
        expect(h).toMatch(new RegExp(`^${i + 1}\\. `)); // grouped by problem number, 1 to 15
        expect(h).toMatch(/(higher|lower) is better/);
        expect(h).toMatch(/(Live|Modelled|Thin|Roadmap)/);
        expect(h).toContain('SIMULATED');
      });
      for (const r of await rows.all()) await expect(r.locator('.badge').first()).toBeVisible();
      await expect(page.locator('#metrics td')).toHaveCount(30); // both policies side by side
      await expect(page.locator('#metrics td', { hasText: 'not yet run' })).toHaveCount(0);
      await expect(page.locator('#map-directorate .surface')).toHaveText('Surface: no reading yet');
      await expect(page.locator('#metrics tr').nth(7).locator('td')).toHaveText(['not started', 'not started']); // no placeholder 0 h
      for (const rule of ['directorate', 'stratum']) await expect(page.locator(`#map-${rule} rect.food-track`)).toHaveCount(24);
      await expect(page.locator('.legend')).toContainText('food store');
      // The one line that matters stays open; the definitions fold under a 44 px summary
      await expect(page.getByText('Where the Directorate has no such tool its figure is 0 by rule, not measured.')).toBeVisible();
      // and it points from this one seed to the 20-seed results
      await expect(page.locator('#metricsTitle ~ p', { hasText: 'One seed, this run so far; the 20-seed results are in the coverage matrix.' }).getByRole('link', { name: 'coverage matrix' })).toHaveAttribute('href', './coverage.html');
      const howTo = page.getByText('How to read this table', { exact: true });
      await expect(howTo).toBeVisible();
      expect((await howTo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const defs = page.getByText(/^Directorate rule: how the district's authority runs things today/);
      await expect(defs).toBeHidden();
      await howTo.click();
      await expect(defs).toBeVisible();

      if (narrow(page)) await more(page); // Week sits in the menu on a phone
      const seven = page.getByRole('button', { name: 'Seven-day week' }), stress = page.getByRole('button', { name: 'Stress week' });
      await expect(seven).toHaveAttribute('aria-pressed', 'true');
      // Pressed reads as a mode switch: filled with the accent, the other button not; each pair has a visible label
      const accent = scheme === 'light' ? 'rgb(26, 79, 160)' : 'rgb(138, 180, 255)';
      await expect(seven).toHaveCSS('background-color', accent);
      await expect(stress).not.toHaveCSS('background-color', accent);
      await expect(page.getByText('Rule:', { exact: true })).toBeVisible();
      await expect(page.getByText('Week:', { exact: true })).toBeVisible();
      await expect(page.locator('#scriptNote')).toContainText('Seven-day week');
      await page.getByRole('button', { name: 'Play' }).click();
      await expect.poll(() => worldT(page), { timeout: 20_000 }).toBeGreaterThan(3600);
      await stress.click();
      await expect(stress).toHaveAttribute('aria-pressed', 'true');
      await expect(seven).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('#scriptNote')).toContainText('Stress week: built so STRATUM also loses.');
      await expect(page.locator('#act')).toContainText('A week below the floor');
      // Played to the end: the longest figures of the week must still fit every screen.
      await expect(page.getByRole('button', { name: 'Week ended' })).toBeDisabled({ timeout: 40_000 });
      await expect(page.locator('#metrics tr').nth(7).locator('td')).toHaveText(['no separations in this script', 'no separations in this script']);
      await expect(page.locator('#map-directorate .surface')).toContainText('(official verdict)');
      await expect(page.locator('#map-stratum .surface')).toContainText("(crews' quorum)");
      await expect(cellsOf(page, 'directorate').nth(17).locator('title')).not.toContainText('Ana Reyes'); // the sector notes hold for the seven-day week only
      await expectSoundLayout(page);
      await page.getByRole('button', { name: 'STRATUM rule' }).click();
      await expectSoundLayout(page);
      await seven.click();
      await expect(seven).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#act')).toContainText(/The network is down|The hum sags/);
    });
  }

  test('a real-codec OK under the demo words reaches the board as LIVE under both rules; another family is rejected and counted by reason', async ({ page }) => {
    test.setTimeout(60_000);
    // ?test exposes only the seam after the microphone and modem: CI has no real microphone.
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await tab(page, 'Phones in this room');
    await expect(page.getByLabel('Family words')).toHaveValue('abandon ability able about above absent');
    await page.waitForFunction(() => 'districtTest' in window);
    await page.getByRole('button', { name: 'Play' }).click();

    const hear = (b: number[]) => page.evaluate((b) => (window as unknown as { districtTest: { hear(b: number[]): Promise<void> } }).districtTest.hear(b), b);
    await hear(await okBytes('abandon ability able about above absent', 42));
    await hear(await okBytes('zoo zone youth young yellow year', 43));
    const log = page.locator('#heard');
    await expect(log).toContainText('Authenticated OK from member 42 · LIVE');
    await expect(log).toContainText("Rejected: not this family (another family's packet, or damaged in the air) · LIVE");
    await expect(log).not.toContainText(/[0-9a-f]{2} [0-9a-f]{2} [0-9a-f]{2}/); // never the bytes
    await expect(page.locator('#kpi-live')).toHaveText('1 message authenticated · 1 packet rejected (1 not this family) · 0 repeats heard');

    const board = page.locator('#board');
    await expect(board).toContainText('Member 42: I am OK, sent', { timeout: 10_000 });
    await expect(board).toContainText('level 5, sector B · LIVE');
    await expect(board).toContainText('What changed: first heard');
    await expect(board).not.toContainText('Member 43');
    await page.getByRole('button', { name: 'STRATUM rule' }).click();
    await expect(board).toContainText('Member 42: I am OK, sent');
    await expect(board.locator('.chip.live')).toHaveText('LIVE');
    // A Breath Count RED request from the same member: in the ranked requests, and the board says what changed, while paused
    await page.getByRole('button', { name: 'Pause' }).click();
    await hear(await okBytes('abandon ability able about above absent', 42, TYPES.NEED, 0x10));
    await expect(log).toContainText('Authenticated NEED from member 42 · LIVE');
    await expect(page.locator('#needs')).toContainText(/Member 42: Medicine request: Breath Count RED \(danger sign\), waiting \d+ min \(sent /);
    await expect(board).toContainText('What changed: was OK, now medicine request: Breath Count RED (danger sign)');
    await expectSoundLayout(page);
  });

  test('Heard by sound: public reports and alerts are tallied by type and place with distinct senders, newest first, LIVE', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => 'districtTest' in window);
    await tab(page, 'Phones in this room');
    const panel = page.locator('#reports');
    await expect(page.getByRole('heading', { name: 'Heard by sound: reports LIVE' })).toBeVisible();
    await expect(panel).toContainText('No reports heard yet.');
    const hear = (b: number[]) => page.evaluate((b) => (window as unknown as { districtTest: { hear(b: number[]): Promise<void> } }).districtTest.hear(b), b);
    const now = Math.floor(Date.now() / 60000);
    /** A public report as the phone's Report tab sends it, made here in Node with the real codec. */
    const report = async (member: number, code: number, o: { type?: number; level?: number; sector?: number; value?: number; ago?: number } = {}) =>
      [...await encode(await publicKeys(), {
        type: o.type ?? TYPES.REPORT, minute: now - (o.ago ?? 0), nonce: member * 1000 + code * 7 + (o.ago ?? 0), hops: 3,
        payload: { member, code, level: o.level ?? 4, sector: o.sector ?? 2, flags: 0, value: o.value ?? 0 },
      })];
    // Fan stopped on L4 C from three different phones, one of them twice: 4 reports, 3 senders, confirmed.
    for (const [m, ago] of [[1, 5], [2, 5], [3, 5], [3, 4]] as const) await hear(await report(m, 0x14, { ago }));
    const again = await report(2, 0x14, { ago: 5 });
    await hear(again); // the same packet heard again (a relay): not counted twice
    // People sick on L2 A from two phones: 3 and 4 people, newest.
    await hear(await report(7, 0x15, { level: 2, sector: 0, value: 3, ago: 1 }));
    await hear(await report(8, 0x15, { level: 2, sector: 0, value: 4 }));
    // A public ROUTE alert on L6 D, the oldest.
    await hear(await report(9, 0x31, { type: TYPES.ROUTE, level: 6, sector: 3, ago: 9 }));
    // A family OK is not a report.
    await hear(await okBytes('abandon ability able about above absent', 42));

    const rows = panel.locator('li');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('People coughing or sick · level 2, sector A: 2 reports from 2 senders, unconfirmed, 2 of 3 senders, newest sent');
    await expect(rows.nth(0)).toContainText('Cases heard by sound: 7 people from 2 senders.');
    await expect(rows.nth(0)).toContainText('needs a clinic list for this sector');
    await expect(rows.nth(1)).toContainText('Fan stopped or air hot · level 4, sector C: 4 reports from 3 senders, confirmed (3 or more senders), one source: with one sender fewer it is unconfirmed, newest sent');
    await expect(rows.nth(1)).not.toContainText('Cases heard');
    await expect(rows.nth(2)).toContainText('Public alert (unverified: anyone can send this): Tunnel flooded or blocked here · level 6, sector D: 1 report from 1 sender, unconfirmed, 1 of 3 senders');
    for (const r of await rows.all()) await expect(r.locator('.chip')).toHaveText('LIVE');
    await expect(panel).not.toContainText('Member 42');
    // The LIVE tile counts every packet: the relayed copy is a repeat, never a rejection; public packets are unverified.
    await expect(page.locator('#kpi-live')).toHaveText('1 message authenticated · 7 public, unverified · 0 packets rejected · 1 repeat heard');
    await expectSoundLayout(page);
  });

  test('requests are ranked RED, then AMBER, then other needs, longest waiting first; old rows say last heard and STALE', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => 'districtTest' in window);
    await tab(page, 'Phones in this room');
    await expect(page.locator('#needs')).toContainText('No requests heard yet.');
    const hear = (b: number[]) => page.evaluate((b) => (window as unknown as { districtTest: { hear(b: number[]): Promise<void> } }).districtTest.hear(b), b);
    const W = 'abandon ability able about above absent';
    // member, code, minutes ago: food 20, AMBER 5, RED 2, RED 10, water 30
    for (const [m, code, ago] of [[50, 0x22, 20], [51, 0x11, 5], [52, 0x10, 2], [53, 0x10, 10], [54, 0x21, 30]] as const) await hear(await okBytes(W, m, TYPES.NEED, code, ago));
    const rows = page.locator('#needs li');
    await expect(rows).toHaveText([
      /Member 53: Medicine request: Breath Count RED \(danger sign\), waiting 1[01] min/,
      /Member 52: Medicine request: Breath Count RED \(danger sign\), waiting [23] min/,
      /Member 51: Medicine request: Breath Count AMBER \(fast breathing\), waiting [56] min/,
      /Member 54: Needs help: Clean water, waiting 3[01] min/,
      /Member 50: Needs help: Food, waiting 2[01] min/,
    ]);
    await expect(rows.nth(0).locator('.tier.t-RED')).toContainText('■');
    await expect(rows.nth(2).locator('.tier.t-AMBER')).toContainText('▲');
    await expect(rows.nth(3).locator('.tier')).toHaveCount(0);

    // An OK last sent 61 minutes ago: on the board as last heard, STALE
    await hear(await okBytes(W, 61, TYPES.OK, 0, 61));
    await expect(page.locator('#board')).toContainText(/Member 61: I am OK, last heard [^·]+ · STALE · level 5, sector B · LIVE/, { timeout: 10_000 });
    // A public report from 70 minutes ago: its count is a floor
    const now = Math.floor(Date.now() / 60000);
    await hear([...await encode(await publicKeys(), { type: TYPES.REPORT, minute: now - 70, nonce: 777, hops: 3, payload: { member: 60, code: 0x14, level: 3, sector: 1, flags: 0, value: 0 } })]);
    const stale = page.locator('#reports li.stale');
    await expect(stale).toContainText(/level 3, sector B: 1 report from at least 1 sender, unconfirmed, 1 of 3 senders, last heard [^·]+ · STALE · LIVE/);
    await expectSoundLayout(page);
  });

  test('the packet inspector takes the last packet heard apart; a packet with no place says place not given and colours no cell', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => 'districtTest' in window);
    await expect(cellsOf(page, 'stratum')).toHaveCount(24, { timeout: 15_000 });
    await tab(page, 'Phones in this room');
    const ins = page.locator('#inspector');
    await expect(ins.getByRole('heading', { name: 'Packet inspector' })).toBeVisible();
    await expect(ins).toContainText('No packet heard yet.');
    const hear = (b: number[]) => page.evaluate((b) => (window as unknown as { districtTest: { hear(b: number[]): Promise<void> } }).districtTest.hear(b), b);
    const maps = () => page.locator('#maps svg').evaluateAll((s) => s.map((x) => x.innerHTML).join(''));
    const before = await maps();
    // Place 0 (level 0, sector 0) from the demo family, made here in Node with the real codec.
    const keys = (await deriveKeys('abandon ability able about above absent', 'family')) as KeySet, now = Math.floor(Date.now() / 60000);
    const noPlace = async (member: number, type: number, code: number, k: KeySet = keys) =>
      [...await encode(k, { type, minute: now, nonce: member * 1000 + code, hops: 2, payload: { member, code, level: 0, sector: 0, flags: 0, value: 3 } })];
    const ok = await noPlace(44, TYPES.OK, 0);
    await hear(ok);
    const table = ins.getByRole('table', { name: 'The last packet heard, byte by byte · LIVE' });
    await expect(table).toBeVisible();
    const rows = table.locator('tbody tr');
    await expect(rows).toHaveCount(7);
    await expect(rows.locator('th')).toHaveText([/^version and type/, /^minute/, /^nonce/, /^group tag/, /^sealed payload/, /^hops left/, /^tag \(MAC\)/]);
    const hex = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join(' ');
    expect((await rows.locator('th .mono').allTextContents()).join(' '), 'every byte once, in order').toBe(hex(ok));
    await expect(rows.nth(0).locator('td')).toHaveText('readable: version 3, type OK');
    await expect(rows.nth(0).locator('th')).toContainText('byte 1');
    await expect(rows.nth(4).locator('th')).toContainText('bytes 11 to 16');
    await expect(rows.nth(4).locator('td')).toHaveText('sealed: only a phone with the family’s six words can read it');
    await expect(rows.nth(5).locator('td')).toHaveText('readable: 2; outside the MAC, so a relay lowers it without the words');
    await expect(rows.nth(6).locator('td')).toHaveText('sealed: checking it needs the words: it proves bytes 1 to 16 were not changed (hops left is outside it)');
    await expect(rows.locator('td')).toHaveText([/^readable/, /^readable/, /^readable/, /^sealed/, /^sealed/, /^readable/, /^sealed/]);
    await expect(ins).toContainText(/On air: \d+\.\d\d s for all 25 bytes, the length of the modem’s own sound for them at 48 kHz · LIVE/);

    // A public report with no place: anyone can read it, so the inspector reads it too.
    await hear(await noPlace(2, TYPES.REPORT, 0x15, await publicKeys()));
    await expect(rows.nth(4).locator('th')).toContainText('payload, sent public');
    await expect(rows.nth(4).locator('td')).toHaveText('readable: sent public, so anyone can read it: member 2, code 21, place not given, value 3');
    await expect(rows.locator('td')).toHaveText(Array(7).fill(/^readable/));
    await expect(page.locator('#reports')).toContainText(/: 1 report at every place, 1 with no place given · LIVE/); // in no row, only the total (TALLY-008)
    expect(await maps(), 'no cell coloured for a place not given').toBe(before);
    await expectSoundLayout(page);
  });

  test.describe(() => {
    needs('AudioContext'); // the digest plays as sound

    test('the ledger shows measured beside official as SIMULATED with its digest, and Send ledger digest plays a LEDGER_HEAD the phone shows', async ({ page, context }) => {
      test.setTimeout(60_000);
      await page.goto('/src/district/?test&speed=10', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => 'districtTest' in window);
      await tab(page, 'Ledger');
      const rows = page.locator('#ledgerRows tr'), digest = page.locator('#digest');
      await expect(page.getByRole('heading', { name: 'Ledger: measured beside official' })).toBeVisible();
      await expect(digest).toHaveText(/^[0-9a-f]{32}$/); // the empty chain's genesis head before any entry
      await page.getByRole('button', { name: 'Play' }).click();
      // Past day 2, 06:00: the Directorate's first water sample is back from the lab, beside STRATUM's hourly sensors.
      await expect.poll(() => worldT(page), { timeout: 20_000 }).toBeGreaterThan(31 * 3600);
      await page.getByRole('button', { name: 'Pause' }).click();
      await expect(rows.first()).toContainText('SIMULATED');
      await expect(page.locator('#ledgerChain')).toContainText('Directorate rule: 0 measured entries'); // today's rule keeps only its own figures
      await expect(page.locator('#ledgerChain')).toContainText("No measured entries: the head digest is the empty chain's starting value, the same on every run, so it proves nothing yet.");
      // An empty chain's digest is a constant: the button says so instead of playing it
      await page.getByRole('button', { name: 'Send ledger digest' }).click();
      await expect(page.locator('#sendStatus')).toHaveText("Not sent: the Directorate rule keeps no measured record, only its own figures, so its digest is the empty chain's starting value. Click STRATUM rule at the top, then send.");
      expect(await page.evaluate(() => (window as unknown as { districtTest: { sent: number[][] } }).districtTest.sent.length)).toBe(0);

      await page.getByRole('button', { name: 'STRATUM rule' }).click();
      const water = rows.filter({ hasText: 'Tap water, organic carbon (mg/L), level' });
      await expect(water).toHaveCount(1);
      await expect(water.locator('th')).toContainText(/level \d \((Gatehouse|Lamplight|Market Gallery|Long Gallery|Cistern Row|The Sump)\)/); // the place by its name
      await expect(water.locator('td')).toHaveText([/^\d+\.\d\d$/, /^\d+\.\d\d$/, /^[+-]?\d+\.\d\d$/]); // measured, official, gap
      // Measured in the warm hue, official in the cool one (tokens.css), the same in the column heads
      await expect(water.locator('td.measured')).toHaveCSS('color', 'rgb(160, 48, 106)');
      await expect(water.locator('td.official')).toHaveCSS('color', 'rgb(74, 95, 120)');
      await expect(page.locator('#ledgerTable th.measured')).toHaveCSS('border-top-color', 'rgb(160, 48, 106)');
      await expect(rows.filter({ hasText: 'Outbreak cases' })).toHaveCount(1);
      for (const row of await rows.locator('th').allTextContents()) expect(row).toContain('SIMULATED');
      await expect(page.locator('#ledgerChain')).toContainText(/STRATUM rule: [\d,]+ measured entries, [\d,]+ official entr(y|ies), each chained to the one before by SHA.256 · SIMULATED/);
      await expect(page.locator('#ledgerChain')).not.toContainText('No measured entries');
      const shown = (await digest.textContent())!;
      expect(shown).toMatch(/^[0-9a-f]{32}$/);
      await expect(digest.locator('b')).toHaveText(shown.slice(0, 12));
      await expectSoundLayout(page);

      await page.getByRole('button', { name: 'Send ledger digest' }).click();
      await page.waitForFunction(() => (window as unknown as { districtTest: { sent: number[][] } }).districtTest.sent.length === 1);
      const bytes = await page.evaluate(() => (window as unknown as { districtTest: { sent: number[][] } }).districtTest.sent[0]!);
      const r = (await createDecoder([], await publicKeys())(new Uint8Array(bytes), Date.now())) as Decoded; // the phone's decoder, here in Node
      expect([r.type, r.public, payloadDigest(r.payload)]).toEqual([TYPES.LEDGER_HEAD, true, shown.slice(0, 12)]);
      await expect(page.locator('#sendStatus')).toContainText(`digest ${shown.slice(0, 12)} of the SIMULATED STRATUM ledger`);

      // The same bytes into a phone page, through the path its microphone feeds: the inbox shows the screen's digest.
      const phone = await context.newPage();
      await phone.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
      await phone.waitForFunction(() => 'phoneTest' in window);
      await phone.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), bytes);
      await expect(phone.locator('#inbox')).toContainText(`Public ledger digest heard: ${shown.slice(0, 12)}, compare it with the screen that sent it · packet LIVE`);
      await expectSoundLayout(phone);
    });
  });

  test('dark mode: the key text and a cut sector are visible, focus shows on the pressed rule button, the layout holds', async ({ page }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/src/district/?speed=10', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(18, 18, 18)');
    await expect(cellsOf(page, 'directorate')).toHaveCount(24, { timeout: 15_000 });
    await page.getByRole('button', { name: 'Play' }).click();
    // Read in the page on the first frame with a cut sector: at ?speed it lasts about a second, and a pause can arrive after it.
    const cut = await page.waitForFunction(() => {
      const text = document.querySelector('#map-directorate g.dark text'), sump = document.querySelector('#map-directorate g.dark rect.sump');
      return text && sump && text.getBoundingClientRect().width > 0 && { fill: getComputedStyle(text).fill, sump: getComputedStyle(sump).stroke, says: text.textContent };
    }, null, { polling: 'raf', timeout: 30_000 }).then((h) => h.jsonValue());
    expect(cut).toEqual({ fill: 'rgb(238, 238, 238)', sump: 'rgb(238, 238, 238)', says: '0%' }); // light text, and the sump bar outlined to match
    await page.getByRole('button', { name: 'Pause' }).click();
    for (const el of [page.getByRole('heading', { name: 'District 7', level: 1 }), page.locator('#act'), page.locator('#clock'),
      page.locator('#map-directorate .axis', { hasText: 'L6' }), page.locator('.legend'), page.locator('#map-directorate g.cell text:not(.w)').first(),
      page.locator('#metrics tr').first(), page.getByRole('button', { name: 'Directorate rule' })]) await expect(el).toBeVisible();

    await page.getByRole('button', { name: 'STRATUM rule' }).focus();
    await page.keyboard.press('Shift+Tab'); // the pressed Directorate button, by keyboard
    const pressed = page.getByRole('button', { name: 'Directorate rule' });
    await expect(pressed).toBeFocused();
    await expect(pressed).toHaveCSS('outline-style', 'solid');
    await expect(pressed).toHaveCSS('outline-color', 'rgb(238, 238, 238)');
    await expectSoundLayout(page);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`${scheme}: the demo square's double stroke reads on every fill, and lamp fills never borrow a tier hue`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
      await expect(cellsOf(page, 'directorate')).toHaveCount(24, { timeout: 15_000 });
      const c = await page.evaluate(() => {
        const css = (sel: string, p: 'stroke' | 'fill') => getComputedStyle(document.querySelector(sel)!)[p];
        return { outer: css('#map-directorate .demo-o', 'stroke'), inner: css('#map-directorate .demo-i', 'stroke'), page: getComputedStyle(document.body).backgroundColor,
          lit: css('#map-directorate g.lit .fill', 'fill'), amber: getComputedStyle(document.documentElement).getPropertyValue('--amber').trim() };
      });
      expect(contrast(c.outer, c.inner), 'ink against the page-colour ring').toBeGreaterThanOrEqual(3);
      expect(contrast(c.outer, c.page), 'ink against the page').toBeGreaterThanOrEqual(3);
      expect(contrast(c.inner, c.lit) >= 3 || contrast(c.outer, c.lit) >= 3, 'one ring against a lit fill').toBe(true);
      for (const fill of ['rgb(28, 28, 28)', 'rgb(110, 102, 86)']) expect(contrast(c.outer, fill) >= 3 || contrast(c.inner, fill) >= 3, `one ring against ${fill}`).toBe(true); // cut, trimmed
      expect(c.lit).toBe('rgb(244, 236, 214)'); // --lamp-on, not the AMBER tier's hue
      expect(c.amber).not.toBe('#f4ecd6');
    });
  }

  test('High Contrast: the pressed rule button keeps a frame, focus still shows on it, and unsafe water shows as the letter W', async ({ page }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    const pressed = page.getByRole('button', { name: 'Directorate rule' });
    await expect(pressed).toHaveAttribute('aria-pressed', 'true');
    await expect(pressed).toHaveCSS('outline-style', 'solid');
    await expect(pressed).toHaveCSS('outline-offset', '-6px');
    await page.getByRole('button', { name: 'STRATUM rule' }).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(pressed).toBeFocused();
    await expect(pressed).toHaveCSS('outline-offset', '3px'); // the focus outline, outside the button
    await expect(pressed).toHaveCSS('border-top-width', '3px'); // the pressed frame, now on the border
    await expect(pressed).toHaveCSS('border-top-style', 'solid');
    // Day 3, 08:00: level 5's water is unsafe after the day-3 contamination (seven-day.ts); the tap gives way to its letter.
    await page.locator('#scrub').fill('56');
    const w = page.locator('#map-directorate text.w').first();
    await expect(w).toBeVisible({ timeout: 30_000 });
    await expect(w).toHaveText('W');
    await expect(page.locator('#map-directorate .tap').first()).toBeHidden();
  });

  test.describe(() => {
    needs('mediaDevices', 'AudioContext');

    test('the gateway opens the microphone from the Heard by sound tile, and a wrong word says so', async ({ page }) => {
      await fakeMic(page);
      await page.goto('/src/district/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#kpi-live')).toHaveText('Nothing heard yet: listen, then send OK from a phone.');
      await page.getByRole('button', { name: 'Listen for phones' }).click();
      await expect(page.locator('#listenStatus')).toHaveText(/^Listening\./, { timeout: 15_000 });
      await expect(page.locator('#kpi-live')).toHaveText('0 messages authenticated · 0 packets rejected · 0 repeats heard');
      await tab(page, 'Phones in this room');
      await page.getByLabel('Family words').fill('abandon ability able about above zzz');
      await page.getByLabel('Family words').press('Enter');
      await page.getByLabel('Family words').blur();
      await expect(page.locator('#wordsErr')).toHaveText('"zzz" is not one of the family words.');
      await expectSoundLayout(page);
    });
  });

  test('on an iPhone (stubbed), the hum plays as playback, resumed inside the tap, and the gateway tile says to use a laptop; not on Android', async ({ page, context, apis }) => {
    await stubPlatform(page, IPHONE_TAB);
    await logOrder(page);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#gatewayIphone')).toHaveText(IPHONE_GATEWAY);
    await more(page);
    await order(page);
    await page.getByRole('button', { name: 'Sound' }).click();
    // Silent mode mutes any other type; the context starts only inside a gesture. No Web Audio here: the type is still set.
    expect(await order(page)).toEqual(apis.AudioContext ? ['click', 'resume playback', 'end playback'] : ['click', 'end playback']);
    await expectSoundLayout(page);

    const android = await context.newPage();
    await stubPlatform(android, { audioSession: false });
    await android.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(android.locator('#kpi-live')).toHaveText('Nothing heard yet: listen, then send OK from a phone.');
    await expect(android.locator('#gatewayIphone')).toBeHidden();
  });

  test.describe(() => {
    needs('mediaDevices', 'AudioContext');

    test('on an iPhone (stubbed), Listen for phones sets the audio session to auto, so the microphone can open, and resumes inside the tap; the hum then never asks for playback', async ({ page }) => {
      await stubPlatform(page, IPHONE_TAB);
      await fakeMic(page);
      await logOrder(page);
      await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
      await more(page);
      await page.getByRole('button', { name: 'Sound' }).click(); // the hum first: playback
      await order(page);
      await page.getByRole('button', { name: 'Listen for phones' }).click();
      expect((await order(page)).slice(0, 3)).toEqual(['click', 'resume auto', 'end auto']);
      await expect(page.locator('#listenStatus')).toHaveText(/^Listening\./, { timeout: 15_000 });
      for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Sound' }).click(); // off and on again while listening
      expect((await stubbed(page)).audioTypes).toEqual(['playback', 'auto']);
      await expectSoundLayout(page);
    });
  });

  test('District 7 plays on load, as a preview: the first key press stops it for good, Play takes over, reduced motion stays still', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/src/district/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#act')).toContainText('The network is down · TIME-LAPSE x3600 · playing on its own: any key or tap stops it', { timeout: 15_000 });
    await expect.poll(() => worldT(page), { timeout: 15_000 }).toBeGreaterThan(3600); // no click: the week moves
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible(); // the preview keeps the button's name
    await page.keyboard.press('Shift'); // any key
    await expect(page.locator('#act')).toContainText('· paused');
    const t = await worldT(page);
    await page.waitForTimeout(1500);
    expect(await worldT(page), 'stopped for good').toBe(t);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect(page.locator('#act')).toHaveText('The network is down · TIME-LAPSE x3600');
    await expect.poll(() => worldT(page), { timeout: 15_000 }).toBeGreaterThan(t);

    // A tap on Play during the preview keeps the week running, now under the user's control.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#act')).toContainText('playing on its own', { timeout: 15_000 });
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect(page.locator('#act')).toHaveText(/^The network is down · TIME-LAPSE x3600$/);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#act')).toContainText('· paused', { timeout: 15_000 });
    await page.waitForTimeout(1500);
    expect(await worldT(page), 'no preview under reduced motion').toBe(0);
  });

  test('the timeline by keyboard only: arrows step an hour, Page Up and Page Down jump between marks, Home and End go to the ends, Jump to the cut', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#ticks .tick.first')).toHaveCount(1, { timeout: 30_000 }); // the pre-pass has found where the maps first differ
    const scrub = page.locator('#scrub');
    await tabTo(page, scrub);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => worldT(page)).toBe(2 * 3600);
    await expect(scrub).toHaveAttribute('aria-valuetext', 'day 1, 02:00');
    await page.keyboard.press('PageUp'); // the next mark: the outbreak at 06:00
    await expect.poll(() => worldT(page)).toBe(6 * 3600);
    await expect(scrub).toHaveAttribute('aria-valuetext', 'day 1, 06:00, Outbreak starts');
    await page.keyboard.press('PageUp'); // the first difference: day 2, 00:01 for seed 1 (district.test.ts finds the same)
    await expect.poll(() => worldT(page), { timeout: 20_000 }).toBe(24 * 3600 + 60);
    await expect(scrub).toHaveAttribute('aria-valuetext', 'day 2, 00:01, The two maps first differ');
    await page.keyboard.press('PageDown');
    await expect.poll(() => worldT(page), { timeout: 20_000 }).toBe(6 * 3600);
    await page.keyboard.press('End');
    await expect(page.locator('#clock')).toContainText('World time end of day 7', { timeout: 60_000 });
    await page.keyboard.press('Home');
    await expect.poll(() => worldT(page), { timeout: 20_000 }).toBe(0);
    await expect(page.locator('#act')).toContainText('paused'); // a keyboard jump keeps the play state

    const cut = page.getByRole('button', { name: 'Jump to the day-4 cut' });
    await expect(cut).toBeVisible({ timeout: 30_000 }); // the pre-pass names the day once it finds the cut
    await tabTo(page, cut);
    await page.keyboard.press('Enter');
    await expect(page.locator('#act')).toHaveText('Level 5 goes dark: deepest first · REAL TIME', { timeout: 30_000 });
    await expect(page.locator('#clock')).toContainText('World time day 4, 03:36'); // the step the demo square goes dark, inside the REAL TIME act
    await expect(cellsOf(page, 'directorate').nth(17)).toHaveClass(/dark/);
    await expect(cellsOf(page, 'stratum').nth(17)).not.toHaveClass(/dark/); // STRATUM trims instead
    await expect(page.locator('#risk-directorate')).not.toHaveText('0');
    await expect(page.locator('#map-directorate')).toBeInViewport(); // the jump brings the maps back into view
    if (!narrow(page)) { // a REAL TIME act adds its why-line under the maps, not above them: the six levels stay above the fold
      await page.evaluate(() => window.scrollTo(0, 0));
      const b = (await page.locator('#map-stratum').boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height);
      await expect(page.locator('#actWhy')).toBeVisible();
    }
    await expectSoundLayout(page);
  });

  test('on a laptop the cut jump is in the sticky bar at load, above the fold, and lands with both maps in view', async ({ page }) => {
    test.skip(narrow(page), 'a phone keeps the jump under the timeline');
    test.setTimeout(60_000);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    const cut = page.locator('#bar').getByRole('button', { name: 'Jump to the day-4 cut' });
    await expect(cut).toBeVisible({ timeout: 30_000 });
    const b = (await cut.boundingBox())!;
    expect(b.y + b.height, 'above the fold at load').toBeLessThanOrEqual(page.viewportSize()!.height);
    const bar = (await page.locator('#bar').boundingBox())!;
    const wide = page.viewportSize()!.width >= 1366; // a laptop and up: one row
    if (wide) expect(bar.height, 'the bar stays one row').toBeLessThanOrEqual(60);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await cut.click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 30_000 }); // Pause shows once the jump lands, as long as the clock below may take
    if (wide) expect((await page.locator('#bar').boundingBox())!.height, 'still one row while playing').toBeLessThanOrEqual(60);
    await expect(page.locator('#clock')).toContainText('World time day 4, 03:36', { timeout: 30_000 });
    for (const rule of ['directorate', 'stratum']) await expect(page.locator(`#map-${rule}`)).toBeInViewport();
    await expectSoundLayout(page);
  });

  test('keyboard focus is never hidden under the sticky bar, walking back from the end of the page', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(cellsOf(page, 'directorate')).toHaveCount(24, { timeout: 15_000 });
    await expectFocusNotObscured(page);
  });

  test('Step, the time-lapse speed (REAL TIME acts stay 1x), Jump to the first difference and the glossary', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(cellsOf(page, 'directorate')).toHaveCount(24, { timeout: 15_000 });
    await more(page); // Step sits in the menu on every screen; the cut jump takes its place in the bar
    await page.getByRole('button', { name: 'Step 1 h' }).click();
    await expect.poll(() => worldT(page)).toBe(3600);
    await expect(page.locator('#act')).toContainText('paused');

    // Focus comes back to Glossary when Escape closes it, after a tap (Safari does not focus a clicked button: the page
    // does) and after a key.
    const glossaryBtn = page.getByRole('button', { name: 'Glossary' });
    const dialog = page.getByRole('dialog', { name: 'Glossary' });
    for (const open of [() => glossaryBtn.click(), () => glossaryBtn.press('Enter')]) {
      await open();
      await expect(dialog).toBeVisible();
      for (const term of ['Tier', 'Hop', 'Ledger', 'Digest', 'REPLAY']) await expect(dialog.locator('dt', { hasText: term })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(glossaryBtn).toBeFocused();
    }

    await page.getByRole('button', { name: 'Jump to the first difference' }).click();
    await expect.poll(() => worldT(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(24 * 3600 + 60);
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible(); // a jump plays from where it lands

    await more(page);
    await page.getByLabel('Time-lapse speed').selectOption('10');
    await expect(page.locator('#act')).toContainText('TIME-LAPSE x36000');
    // The hum sags in a 90 s REAL TIME act from hour 60: the speed select leaves it at 1x.
    await page.locator('#scrub').fill('60');
    const sag = 'The hum sags: under a minute of warning, too short to count · REAL TIME';
    await expect(page.locator('#act')).toHaveText(sag, { timeout: 30_000 });
    const t0 = await worldT(page);
    await page.waitForTimeout(15_000);
    expect(await worldT(page) - t0, 'one world step at most in 15 real seconds: 1x, not 10x').toBeLessThanOrEqual(60);
    await expect(page.locator('#act')).toHaveText(sag);
    await expectSoundLayout(page);
  });

  test('a level under both rules, by keyboard or by a click on the map, with its name and sector notes', async ({ page }) => {
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(cellsOf(page, 'directorate')).toHaveCount(24, { timeout: 15_000 });
    const l5 = page.getByRole('button', { name: 'L5 Cistern Row' }), panel = page.locator('#levelPanel');
    await expect(panel).toBeHidden();
    await tabTo(page, l5);
    await page.keyboard.press('Enter');
    await expect(l5).toHaveAttribute('aria-pressed', 'true');
    await expect(panel).toBeVisible();
    await expect(page.locator('#levelTitle')).toHaveText('L5 Cistern Row, both rules at day 1, 00:00');
    await expect(panel.locator('thead th')).toHaveText(['SIMULATED', 'Directorate', 'STRATUM']);
    await expect(panel.locator('tbody tr')).toHaveCount(5);
    await expect(panel.locator('tbody tr').first()).toHaveText('Power served, mean of 4 sectors100% (0 dark)100% (0 dark)');
    await expect(page.locator('#levelNotes')).toHaveText("Sector B: Ana Reyes's family lives here (the demo household).");
    await page.keyboard.press('Enter');
    await expect(panel).toBeHidden();
    await cellsOf(page, 'stratum').nth(21).click(); // L6 B, on the other map
    await expect(page.locator('#levelTitle')).toHaveText('L6 The Sump, both rules at day 1, 00:00');
    await expect(page.locator('#levelNotes')).toContainText('Sector A: The outbreak starts here on day 1, as in every level 6 sector.');
    await expect(page.locator('.legend')).toBeVisible();
    await page.getByText('How to read the map').click();
    await expect(page.locator('#levelNames')).toHaveText('L1 Gatehouse, L2 Lamplight, L3 Market Gallery, L4 Long Gallery, L5 Cistern Row, L6 The Sump');
    await expectSoundLayout(page);
  });

  test('tiles, the lead sentence and the scored chips follow the run; a chip goes to its row; a Try this list', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/src/district/?test&speed=10', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#scoredN')).toHaveText('0 of 15', { timeout: 15_000 });
    await expect(page.locator('#lead')).toHaveText('This run so far, Directorate rule shown: no problem scored yet. SIMULATED');
    const tiles = page.locator('.kpis .tile');
    await expect(tiles).toHaveCount(4);
    for (const t of await tiles.all()) await expect(t.locator('.chip')).toHaveCount(1); // every tile tagged
    await expect(tiles.last().locator('.chip')).toHaveText('LIVE');
    await expect(tiles.last()).toContainText('Nothing heard yet');
    await expect(tiles.last().getByRole('button', { name: 'Listen for phones' })).toBeVisible();
    await expect(page.locator('#kpi-grid')).toHaveText('Directorate ● GREENSTRATUM ● GREEN'); // one line per rule
    await expect(page.locator('#kpi-grid .t-GREEN')).toHaveCount(2);
    for (const rule of ['directorate', 'stratum']) await expect(page.locator(`#fig-${rule} .risk .chip`)).toHaveText('SIMULATED');
    await expect(page.locator('.try li')).toHaveText([/^Press Play/, /^Switch the rule/, /Stress week/, /^Pick 3D/, /^Listen for phones/]);

    await page.getByRole('button', { name: 'Play' }).click();
    await expect.poll(() => worldT(page), { timeout: 30_000 }).toBeGreaterThan(36 * 3600); // past the first shortfall
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.locator('#lead')).toHaveText(/^This run so far, Directorate rule shown: STRATUM better on \d+ of \d+ scored problems; Directorate better on (none|\d+ \(problems? [\d, and]+\))(; \d+ tied)?(; problem 9 not counted \(a week's outbreak is noise\))?\. SIMULATED$/);
    await expect(page.locator('#lead')).not.toContainText(/Directorate better on [^;]*\b9\b/); // never scored as a loss
    await expect(page.locator('#lead')).not.toHaveAttribute('aria-live', /./); // read on demand, not announced
    const n = Number((await page.locator('#scoredN').textContent())!.split(' ')[0]);
    expect(n).toBeGreaterThan(0);
    await expect(page.locator('.pchips button.on')).toHaveCount(n);
    await expect(page.locator('.pchips button')).toHaveCount(15);
    await expect(page.getByRole('button', { name: '1. Warn before power or air cuts: scored' })).toBeVisible();
    await expect(page.locator('.pchips button.on .ok-ic').first()).toHaveText('●'); // a plain dot: scored is not won
    await expect(page.locator('#kpi-power')).toContainText('Directorate');

    await tab(page, 'Ledger');
    await page.getByRole('button', { name: /^12\. Grow and share neighbourhood food/ }).click();
    await expect(page.getByRole('tab', { name: 'Results' })).toHaveAttribute('aria-selected', 'true');
    const th = page.locator('#row-p12 th');
    await expect(th).toBeFocused();
    await expect(th).toBeInViewport();
    // The chips wrap on a narrow screen instead of scrolling it sideways.
    // Both read in one frame: the chip's smooth scroll to its row may still be moving the page.
    const [first, last] = await page.locator('.pchips button').evaluateAll((bs) => [bs[0]!, bs.at(-1)!].map((b) => b.getBoundingClientRect().top));
    if (page.viewportSize()!.width < 400) expect(last, 'more than one row on a folded phone').toBeGreaterThan(first!);
    await expectSoundLayout(page);
  });

  test('the control bar: one row on a phone with the rule switch under it and a menu, sticky while the page scrolls; tabs by arrow keys', async ({ page }) => {
    await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
    await expect(cellsOf(page, 'directorate')).toHaveCount(24, { timeout: 15_000 });
    const btn = (name: string) => page.getByRole('button', { name, exact: true });
    const box = async (name: string) => (await btn(name).boundingBox())!;
    const moreBtn = page.getByRole('button', { name: 'More' });
    await expect(page.getByLabel('Seed')).toBeHidden(); // Seed and Sound sit in the menu on every screen
    if (narrow(page)) {
      const ys = await Promise.all(['Play', 'Restart', 'More', 'Glossary'].map(async (n) => Math.round((await box(n)).y)));
      expect(new Set(ys).size, 'Play, Restart, More and the glossary on one row').toBe(1);
      expect((await box('Directorate rule')).y).toBeGreaterThan(ys[0]!);
      await expect(page.getByRole('button', { name: 'Seven-day week' })).toBeHidden();
    } else {
      await expect(page.getByRole('button', { name: 'Seven-day week' })).toBeVisible();
    }
    await moreBtn.click();
    await expect(moreBtn).toHaveAttribute('aria-expanded', 'true');
    for (const el of [page.getByLabel('Seed'), btn('Sound'), page.getByLabel('Time-lapse speed'), page.getByRole('button', { name: 'Seven-day week' })]) await expect(el).toBeVisible();
    await expectSoundLayout(page);
    await page.getByLabel('Seed').focus();
    await page.keyboard.press('Escape');
    await expect(moreBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(moreBtn).toBeFocused();
    await expect(page.getByLabel('Seed')).toBeHidden();

    // The bar stays at the top of the screen while the maps and results scroll under it.
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(async () => Math.round((await page.locator('#bar').boundingBox())!.y)).toBe(0);
    await expect(btn('Play')).toBeInViewport();
    await expect(btn('Directorate rule')).toBeInViewport();

    const results = page.getByRole('tab', { name: 'Results' });
    await results.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Ledger' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Ledger' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#panel-ledger')).toBeVisible();
    await expect(page.locator('#panel-results')).toBeHidden();
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Phones in this room' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight'); // wraps to the first
    await expect(results).toBeFocused();
    await expect(results).toHaveAttribute('tabindex', '0');
    await expect(page.getByRole('tab', { name: 'Ledger' })).toHaveAttribute('tabindex', '-1');
    await expectSoundLayout(page);
  });
});
