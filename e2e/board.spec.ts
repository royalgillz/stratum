import { expect, type Page } from '@playwright/test';
import { encode, TYPES } from '../src/core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../src/core/packet/keys.ts';
import { readSite, siteKeys } from '../src/core/site/site.ts';
import type { SiteCode } from '../src/core/site/types.ts';
import { expectFocusNotObscured, expectSoundLayout, IPHONE_TAB, stubbed, stubPlatform, test } from './layout.ts';

// The staff board (src/board/): a site code created or typed, the forgeability line, site NEEDs decoded and ranked,
// public reports with STALE and one-source flags, place 0 in the site total, and the CSV. CI has no microphone, so
// ?test's boardTest.hear feeds 25 bytes into the path the modem feeds.

const FORGE = 'Anyone who has the site code can read the requests sent to staff, and can send a false one.';
const minute = () => Math.floor(Date.now() / 60000);
const hear = (page: Page, bytes: Uint8Array) => page.evaluate((b) => (window as unknown as { boardTest: { hear(b: number[]): Promise<void> } }).boardTest.hear(b), [...bytes]);
const need = async (k: KeySet, nonce: number, p: { member: number; code: number; level?: number; sector?: number; value?: number }, ago = 0) =>
  encode(k, { type: TYPES.NEED, minute: minute() - ago, nonce, hops: 0, payload: { level: 0, sector: 0, flags: 0, value: 0, ...p } });
const report = async (nonce: number, p: { member: number; code: number; level?: number; sector?: number; value?: number }, ago = 0) =>
  encode(await publicKeys(), { type: TYPES.REPORT, minute: minute() - ago, nonce, hops: 3, payload: { level: 1, sector: 0, flags: 0, value: 0, ...p } });

test.describe('staff board', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/src/board/?test', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'STRATUM: Staff board' })).toBeVisible();
  });

  test('opens with no site code: public reports only, the forgeability line, and a layout that fits in both themes', async ({ page }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await expect(page.getByText(FORGE)).toBeVisible();
      await expect(page.getByText('No site code yet. Without one, this board hears only public reports')).toBeVisible();
      await expect(page.getByText('Create a site code, or type one, to hear requests sent to staff.')).toBeVisible();
      await expect(page.getByText('This board keeps nothing')).toBeVisible();
      await expectSoundLayout(page);
    }
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => !/^stratum\.(firstrun|setup|profile|lang)$/.test(k)))).toEqual([]);
  });

  test('creates a site code shown as words and numbers with its place count, and names each place', async ({ page }) => {
    await page.getByLabel('Places at this site (0 to 24)').fill('3');
    await page.getByRole('button', { name: 'Create a site code' }).click();
    await expect(page.getByRole('heading', { name: 'Give this code to every phone at this site' })).toBeFocused();
    const words = (await page.locator('#codeWords').textContent())!.split(' '), numbers = (await page.locator('#codeNumbers').textContent())!;
    expect(words).toHaveLength(7);
    expect(words.at(-1)).toBe('3');
    const fromNumbers = readSite(numbers) as SiteCode, fromWords = readSite(words.join(' ')) as SiteCode;
    expect(fromNumbers).toEqual(fromWords); // the numbers line is the same code
    await expect(page.getByText('Places: 3')).toBeVisible();
    await expect(page.getByText(FORGE)).toBeVisible();
    await page.getByLabel('Place 2', { exact: true }).fill('Kitchen');
    await expect(page.getByLabel('Place 3', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Place 4', { exact: true })).toHaveCount(0);
    await expectSoundLayout(page);

    // A NEED a phone sends to staff under this code is decoded, at the place's typed name.
    await hear(page, await need(await siteKeys(fromWords), 1, { member: 9, code: 0x22, level: 1, sector: 1 }));
    await expect(page.locator('#needs li')).toHaveText(/^Food · waiting 0 min \(sent .+\) · Kitchen · sender 9 · heard here \(LIVE\)$/);
    await expect(page.locator('#last')).toContainText('For staff: Request from sender 9');
  });

  test('takes a typed code in words or numbers, says what is wrong with a bad one, and decodes and ranks site NEEDs', async ({ page }) => {
    const code = page.getByLabel('Six site words or numbers, then the place count');
    for (const [typed, err] of [
      ['abandon ability able', 'Type six words or numbers, then the number of places.'],
      ['abandon ability able about above zzz 2', '"zzz" is not one of the site words.'],
      ['1 2 3 4 5 2049 2', '2049 is not a word number: they run from 1 to 2048.'],
      ['1 2 3 4 5 6 25', 'End with the number of places, from 0 to 24.'],
    ] as const) {
      await code.fill(typed);
      await code.press('Enter');
      await expect(page.getByRole('alert')).toContainText(err);
    }
    await code.fill('1 2 3 4 5 6 4');
    await page.getByRole('button', { name: 'Use this code' }).click();
    await expect(page.locator('#codeWords')).toHaveText('abandon ability able about above absent 4');
    await expect(page.getByText('No requests heard yet.')).toBeVisible();

    const site = await siteKeys(readSite('1 2 3 4 5 6 4') as SiteCode);
    await hear(page, await need(site, 1, { member: 1, code: 0x21, level: 1, sector: 0, value: 2 }, 40));
    await hear(page, await need(site, 2, { member: 2, code: 0x10 }, 5)); // Breath Count RED: ranked first
    await hear(page, await need(site, 3, { member: 3, code: 0x22, level: 1, sector: 3 }, 10));
    await hear(page, await need(site, 1, { member: 1, code: 0x21, level: 1, sector: 0, value: 2 }, 40)); // the same packet again: a repeat
    const family = (await deriveKeys('abandon ability able about above absent', 'family')) as KeySet;
    await hear(page, await need(family, 4, { member: 5, code: 0x20 })); // a family NEED from the same words: not for staff
    const rows = page.locator('#needs li');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toHaveText(/^■ Medicine request: danger sign \(RED\) · waiting 5 min .* · place not given · sender 2 · heard here \(LIVE\)$/);
    await expect(rows.nth(1)).toHaveText(/^Clean water \(2 people\) · waiting 40 min .* · Place 1 · sender 1/);
    await expect(rows.nth(2)).toHaveText(/^Food · waiting 10 min .* · Place 4 · sender 3/);
    await expect(rows.nth(0).locator('.glyph')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('#counts')).toHaveText('For staff: 3 · public: 0 · rejected: 1 · repeats: 1 (1 not this site) · heard here (LIVE)');
    await expectSoundLayout(page);
  });

  test('tallies public reports with STALE and one-source flags, and counts place 0 only in the site total', async ({ page }) => {
    for (const m of [1, 2, 3]) await hear(page, await report(m, { member: m, code: 0x14, level: 2, sector: 1 }));
    await hear(page, await report(4, { member: 4, code: 0x13 }, 90)); // over an hour old: STALE
    await hear(page, await report(5, { member: 5, code: 0x14, level: 0, sector: 0 })); // no place given
    const reports = page.locator('#reports li');
    await expect(reports).toHaveCount(2);
    await expect(reports.nth(0)).toContainText('Place 6: 3 reports from 3 senders, confirmed (3 or more senders), one source: with one sender fewer it is unconfirmed');
    await expect(reports.nth(1)).toHaveClass('stale');
    await expect(reports.nth(1)).toContainText('from at least 1 sender, unconfirmed, 1 of 3 senders, last heard');
    await expect(reports.nth(1)).toContainText('· STALE');
    await expect(page.locator('#reports')).not.toContainText('place not given');
    await expect(page.locator('#totals li')).toHaveText([ // by code: 0x13, then 0x14
      'Flooding or route blocked: 1 report at every place, 0 with no place given · heard here (LIVE)',
      'Fan stopped or air hot: 4 reports at every place, 1 with no place given · heard here (LIVE)',
    ]);
    await expect(page.locator('#counts')).toContainText('public: 5');
    await expectSoundLayout(page);
  });

  test('lists no public HOLD WATER or ROUTE alert until steward keys exist (D-10), in the page or the CSV', async ({ page }) => {
    const pub = await publicKeys();
    for (const [i, type] of [TYPES.HOLD_WATER, TYPES.ROUTE].entries()) {
      await hear(page, await encode(pub, { type, minute: minute(), nonce: 30 + i, hops: 3, payload: { member: 10, code: 0, level: 2, sector: 1, flags: 0, value: 0 } }));
    }
    await expect(page.locator('#counts')).toContainText('public: 2');
    await expect(page.locator('#reports li, #totals li')).toHaveCount(0);
    await expect(page.locator('#last')).toBeEmpty();
    await expect(page.locator('body')).not.toContainText(/Tunnel|Water looks/);
    const csv = await page.evaluate(() => (window as unknown as { boardTest: { csv(): string } }).boardTest.csv());
    expect(csv).not.toMatch(/Tunnel|Water/);
  });

  test('saves the lists as a CSV, each row labelled LIVE', async ({ page }) => {
    await hear(page, await report(1, { member: 1, code: 0x14 }));
    const csv = await page.evaluate(() => (window as unknown as { boardTest: { csv(): string } }).boardTest.csv());
    expect(csv.split('\r\n')[0]).toBe('"kind","what","place","detail","sent","label"');
    expect(csv).toContain('"report","Fan stopped or air hot","Place 1"');
    expect(csv.trimEnd().split('\r\n').slice(1).every((l) => l.endsWith(',"LIVE"'))).toBe(true);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as CSV' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^stratum-board-\d{4}-\d\d-\d\d-\d\d-\d\d\.csv$/);
    await expect(page.locator('#csvStatus')).toHaveText(`Saved ${download.suggestedFilename()}.`);
  });

  test('every control is reachable by keyboard and never hidden', async ({ page }) => {
    await page.getByLabel('Places at this site (0 to 24)').fill('2');
    await page.getByLabel('Places at this site (0 to 24)').press('Enter');
    await expect(page.getByRole('heading', { name: 'Give this code to every phone at this site' })).toBeFocused();
    await expectFocusNotObscured(page);
  });
});

test('on an iPhone Safari tab (stubbed, not yet tested on an iPhone) the CSV goes to the share sheet', async ({ page }) => {
  await stubPlatform(page, IPHONE_TAB);
  await page.goto('/src/board/?test', { waitUntil: 'domcontentloaded' });
  await hear(page, await report(1, { member: 1, code: 0x14 }));
  await page.getByRole('button', { name: 'Save as CSV' }).click();
  await expect(page.locator('#csvStatus')).toContainText('Saved stratum-board-');
  expect((await stubbed(page)).shared.flatMap((s) => s.files.map((f) => f.name))).toEqual([expect.stringMatching(/^stratum-board-.*\.csv$/)]);
  await expectSoundLayout(page);
});

test.describe('staff board, right to left', () => {
  test('pseudo-rtl: the page reads right to left and still fits', async ({ page }) => {
    await page.goto('/src/board/?lang=pseudo-rtl', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('#places').fill('4');
    await page.locator('#createForm button').click();
    await expect(page.locator('#codeTitle')).toBeFocused();
    // The code reads in typing order on a right-to-left page: the numbers left to right, as English words would be.
    for (const line of ['#codeWords', '#codeNumbers']) await expect(page.locator(line)).toHaveJSProperty('dir', 'auto');
    const [first, left] = await page.locator('#codeNumbers').evaluate((p) => {
      const r = document.createRange();
      r.setStart(p.firstChild!, 0);
      r.setEnd(p.firstChild!, 1);
      return [r.getBoundingClientRect().x, p.getBoundingClientRect().x];
    });
    expect(first! - left!).toBeLessThan(2); // the first number starts the line at the left, wrapped or not
    await expectSoundLayout(page);
  });
});
