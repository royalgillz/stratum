// District 7's ledger checks: the case cards above the ledger, Verify, Tamper one entry and Reset on a copy of the shown
// rule's measured ledger (src/district/trust.ts), and the receipt once the digest has played by sound.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, needs, test } from './layout.ts';

const worldT = async (page: Page) => Number(await page.locator('#clock').getAttribute('data-t'));
const entries = async (page: Page) => Number((await page.locator('#ledgerChain').textContent())!.match(/([\d,]+) measured entr/)![1]!.replace(/,/g, ''));

/** Plays the week at ?speed=10 past day 3's midnight count, under the STRATUM rule, and pauses on the Ledger tab. */
async function stratumLedger(page: Page, days = 2.1) {
  test.setTimeout(120_000);
  await page.goto('/src/district/?test&speed=10', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => 'districtTest' in window);
  await page.getByRole('button', { name: 'STRATUM rule' }).click();
  await page.getByRole('tab', { name: 'Ledger' }).click();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => worldT(page), { timeout: 60_000 }).toBeGreaterThan(days * 86400);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
}

test('Directorate says and measured: outbreak cases from the STRATUM ledger above the table, with the 30-day ratio', async ({ page }) => {
  await stratumLedger(page, 3.2);
  await page.getByRole('button', { name: 'Directorate rule' }).click(); // the cards stay on the STRATUM ledger
  const says = page.locator('.say.official'), measured = page.locator('.say.measured');
  await expect(page.getByRole('heading', { name: "Outbreak cases in the STRATUM rule's ledger, at the latest midnight count" })).toBeVisible();
  await expect(says).toContainText(/^Directorate says [\d,]+ cases SIMULATED$/);
  await expect(measured).toContainText(/^Measured [\d,]+ cases SIMULATED$/);
  const n = async (l: typeof says) => Number((await l.locator('.num').textContent())!.match(/[\d,]+/)![0].replace(/,/g, ''));
  expect(await n(measured), 'the estimate finds cases the clinic list misses').toBeGreaterThan(await n(says));
  await expect(says).toHaveCSS('color', 'rgb(74, 95, 120)'); // --official
  await expect(measured).toHaveCSS('color', 'rgb(160, 48, 106)'); // --measured
  await expect(page.locator('#caseRatio')).toHaveText(/^District 7's 30-day run, 20 seeds: the official count was off by 80% on average, STRATUM's estimate by 8%\. About 5\.1 real cases for every case on the official list · SIMULATED$/);
  // Above the ledger table
  const [cards, table] = await Promise.all([page.locator('.says').boundingBox(), page.locator('#ledgerTable').boundingBox()]);
  expect(cards!.y + cards!.height).toBeLessThanOrEqual(table!.y);
  await expectSoundLayout(page);
});

test('Verify, Tamper one entry and Reset work on a copy: the break is found at its entry, the run is never changed', async ({ page }) => {
  await stratumLedger(page);
  const status = page.locator('#trustStatus'), card = page.locator('#verifyCard');
  await expect(status).toHaveText(''); // nothing runs before a press
  await expect(card).toBeHidden();
  const n = await entries(page), digest = (await page.locator('#digest').textContent())!;
  expect(n).toBeGreaterThan(10);

  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(status).toHaveText(`Chain intact: ${n.toLocaleString('en-US')} measured entries, each recomputed from the one before · SIMULATED`);
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading')).toHaveText('Chain check');
  await expect(card).toContainText(`Entries checked${n.toLocaleString('en-US')}`);
  await expect(card).toContainText('Resultintact');
  await expect(card).toContainText(`Head digest, recomputed${digest}`); // the same digest the page shows
  await expect(card).toContainText('Digest sent by soundnone sent from this run yet');
  await expect(card.locator('.foot')).toHaveText(/^The STRATUM rule's measured ledger: this page's copy, taken at day \d, \d\d:\d\d, seed 1\. The run itself is never changed\. SIMULATED$/);

  const at = Math.floor((n - 1) / 2) + 1;
  await page.getByRole('button', { name: 'Tamper one entry' }).click();
  await expect(status).toHaveText(new RegExp(`^Entry #${at} of the copy edited: .+, .+ changed to .+\\. Press Verify\\.$`));
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(status).toHaveText(`CHAIN BROKEN at #${at}, ${n - at} later entries untrusted · SIMULATED`);
  await expect(card).toContainText(`ResultCHAIN BROKEN at #${at}, ${n - at} later entries untrusted`);
  await expect(card.locator('.broken')).toHaveCSS('font-weight', '700');
  await expect(card).not.toContainText(`Head digest, recomputed${digest}`);
  await expect(page.locator('#digest')).toHaveText(digest); // the run's own ledger is untouched
  await expectSoundLayout(page);

  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(status).toHaveText("Copy discarded: Verify takes a fresh copy of the run's ledger.");
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(status).toHaveText(/^Chain intact: /);

  // After the run plays on, Verify checks a copy taken at the new press, not the last one.
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => entries(page), { timeout: 60_000 }).toBeGreaterThan(n);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  const later = await entries(page);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(status).toHaveText(`Chain intact: ${later.toLocaleString('en-US')} measured entries, each recomputed from the one before · SIMULATED`);
  await expect(card).toContainText(`Head digest, recomputed${(await page.locator('#digest').textContent())!}`);

  await page.getByRole('button', { name: 'Directorate rule' }).click();
  await expect(status).toHaveText(''); // another rule: the old check is put away
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(status).toHaveText('Nothing to check: the Directorate rule keeps no measured record, only its own figures. Click STRATUM rule at the top.');
  await expect(card).toBeHidden();
});

test.describe(() => {
  needs('AudioContext'); // the digest plays as sound

  test('once the digest plays: a receipt names it and the biggest gap, the row is marked, and Verify finds it until the history before it is rewritten', async ({ page }) => {
    await stratumLedger(page);
    const digest = (await page.locator('#digest').textContent())!.slice(0, 12), banner = page.locator('#published');
    await expect(banner).toBeHidden();
    await page.getByRole('button', { name: 'Send ledger digest' }).click();
    await expect(page.locator('#sendStatus')).toContainText('Sent by sound', { timeout: 30_000 });
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('heading')).toHaveText('Measured record published by sound');
    await expect(banner).toContainText(`Digest${digest}`);
    await expect(banner).toContainText(/Biggest gap.+: measured .+, official .+/);
    await expect(banner.locator('.foot')).toHaveText(/^The SIMULATED STRATUM ledger, played by sound at day \d, \d\d:\d\d\. The Official column stays beside the measured one below\.$/);
    const top = page.locator('#ledgerRows tr.gap-top');
    await expect(top).toHaveCount(1);
    await expect(top.locator('th')).toContainText('biggest gap, published by sound');
    await expect(top.locator('td.official')).toBeVisible(); // the Official column stays
    await expect(page.locator('#ledgerTable th.official')).toHaveText('Official');

    const card = page.locator('#verifyCard'), n = await entries(page);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(card).toContainText(`Digest sent by sound${digest} found at #${n}: nothing before it was cut or rewritten`);
    await page.getByRole('button', { name: 'Tamper one entry' }).click();
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(card).toContainText(`Digest sent by sound${digest} is not in this chain: history cut or rewritten`);
    await expectSoundLayout(page);

    await page.getByRole('button', { name: 'Restart' }).click(); // a new run: the receipt was the old one's
    await expect(banner).toBeHidden();
    await expect(page.locator('#ledgerRows tr.gap-top')).toHaveCount(0);

    // A digest still playing when the run restarts was the old run's: no receipt once it ends.
    await page.getByRole('button', { name: 'Play' }).click();
    await expect.poll(() => entries(page), { timeout: 60_000 }).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
    await page.getByRole('button', { name: 'Send ledger digest' }).click();
    await expect(page.locator('#sendStatus')).toContainText('Playing digest');
    await page.getByRole('button', { name: 'Restart' }).click();
    await expect(page.locator('#sendStatus')).toContainText('Sent by sound', { timeout: 30_000 });
    await expect(banner).toBeHidden();
    await expect(page.locator('#ledgerRows tr.gap-top')).toHaveCount(0);
  });
});
