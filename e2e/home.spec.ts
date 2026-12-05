// The home page (index.html) on every viewport.
import { expect, type Page } from '@playwright/test';
import { expectQr, expectSoundLayout, test } from './layout.ts';

const tier = (page: Page) => page.locator('#hp .tiercard');
/** Block links (not inline text links) must be 44 px tall too: the layout check exempts every link. */
async function expectTallLinks(page: Page, selector: string) {
  for (const a of await page.locator(selector).filter({ visible: true }).all()) expect((await a.boundingBox())!.height, await a.innerText()).toBeGreaterThanOrEqual(44);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`${scheme}: one screen says what it is, names the fictional city and the real situations, and offers three ways in and the source`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText('Tell your family you are OK, with no network.');
    const words = (await h1.innerText()).split(/\s+/).length;
    expect(words).toBeGreaterThanOrEqual(6);
    expect(words).toBeLessThanOrEqual(9);
    await expect(page.locator('.lede')).toHaveText('A free phone app that passes short family messages by sound, for shelters, metro stations and basements when a grid strike cuts the power and the network. Its demo city, the Hollow, is fictional.');
    const main = page.getByRole('main');
    const ways = [
      main.getByRole('link', { name: 'Watch the 90-second story' }), main.getByRole('link', { name: 'Open the phone app' }),
      main.getByRole('link', { name: 'See the evidence' }), main.getByRole('link', { name: 'Source code on GitHub' }),
    ];
    const hrefs = ['/src/district/judge.html', '/src/phone/', '/src/district/coverage.html', 'https://github.com/royalgillz/stratum'];
    const fold = page.viewportSize()!.height;
    for (const [i, a] of ways.entries()) {
      await expect(a).toHaveAttribute('href', hrefs[i]!);
      const box = (await a.boundingBox())!;
      expect(box.y + box.height, `${hrefs[i]} above the fold`).toBeLessThanOrEqual(fold);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // The story is the filled button; the other two are quieter.
    expect(await ways[0]!.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    // The drawn phone, labelled SIMULATED, with the fictional family named beside it; beside the words where there is room.
    const phone = page.getByRole('img', { name: /^A drawing of the phone app in the story: .* SIMULATED\.$/ });
    await expect(phone).toBeVisible();
    await expect(page.locator('.hero-fig figcaption')).toHaveText('In the story, Ana Reyes and her mother are a fictional demo family. A drawing, not a reading SIMULATED');
    if (page.viewportSize()!.width >= 700) {
      const box = (await phone.boundingBox())!;
      expect(box.y + box.height, 'the whole drawn phone above the fold').toBeLessThanOrEqual(fold);
    }
    // The three verbs as labelled columns, each icon beside its word.
    await expect(page.locator('.verbs h3')).toHaveText(['Hear', 'Pass on', 'Share fairly']);
    for (const h of await page.locator('.verbs h3').all()) await expect(h.locator('svg.icon')).toHaveAttribute('aria-hidden', 'true');
    // Each term explained where it first appears; no problem numbers; no developer spikes.
    for (const gloss of ["the grid's hum (the faint sound that mains power makes)", 'life floors first (the least each person needs to live)', 'District 7 is a simulated district of 6 levels by 4 sectors',
      "the Directorate's (the Hollow's fictional government", '20 seeds (the same week run with 20 different random draws)', 'the stress week, a week built to find where STRATUM loses',
      'Witness (the hum tracker and a ledger of what people measured), Mesh (messages by sound) and Fair Share (the sharing rule)']) await expect(main).toContainText(gloss);
    expect(await main.innerText()).not.toMatch(/\bproblems? \d|\bfifteen problems\b/i);
    await expect(page.locator('a[href*="/spikes/"]')).toHaveCount(0);
    await expect(page.getByText('Developer spikes')).toHaveCount(0);
    await expect(page.locator('.verbs')).toContainText('37.3 false warnings an hour on recorded grids REPLAY'); // the real-grid loss beside the demo's warning
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light dark');
    await expectTallLinks(page, '.go-row a, .gh-row a, .pages a.go, .open-app a, footer a');
    await expectSoundLayout(page);
  });
}

test('the drawn phone loops GREEN, AMBER, RED and an arriving OK; a key press stops it, its button plays it again, and it rests while the page is hidden', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const btn = page.getByRole('button', { name: 'Pause the drawing' });
  await expect(btn).toBeVisible();
  await expect(tier(page)).toHaveAttribute('data-tier', 'AMBER', { timeout: 6_000 });
  await expect(tier(page)).toContainText('AMBER');
  await expect(tier(page)).toHaveAttribute('data-tier', 'RED', { timeout: 6_000 });
  await expect(page.locator('.hp-inbox')).toContainText("I am OK · Ana's mother, level 3", { timeout: 6_000 });
  const hero = () => page.locator('.hero').evaluate((e) => e.getBoundingClientRect().height);
  const withOk = await hero();
  await expect(page.locator('#hp .gauge-text')).toHaveText('190 mHz below normal · SIMULATED');
  await expect(tier(page)).toHaveAttribute('data-tier', 'GREEN', { timeout: 6_000 }); // it loops
  await expect(page.locator('.hp-inbox')).toHaveText('No messages yet');
  expect(Math.abs(await hero() - withOk), 'the page below does not jump when the OK arrives').toBeLessThan(1);

  // The first key press stops it for good (house rule for anything that plays by itself).
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Play the drawing' })).toBeVisible();
  const held = await tier(page).getAttribute('data-tier');
  await page.waitForTimeout(3_000);
  await expect(tier(page)).toHaveAttribute('data-tier', held!);
  await page.getByRole('button', { name: 'Play the drawing' }).click();
  await expect(btn).toBeVisible();
  await expect(tier(page)).not.toHaveAttribute('data-tier', held!, { timeout: 9_000 });

  // Hidden: nothing moves; shown again: it carries on.
  const hide = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  const frame = await page.locator('#hp').innerHTML();
  await page.waitForTimeout(3_000);
  expect(await page.locator('#hp').innerHTML()).toBe(frame);
  await hide(false);
  await expect.poll(() => page.locator('#hp').innerHTML(), { timeout: 6_000 }).not.toBe(frame);
});

test('reduced motion: one still frame holds the whole story, nothing moves, no Pause button', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(tier(page)).toHaveAttribute('data-tier', 'RED');
  await expect(page.locator('.hp-inbox')).toContainText('I am OK');
  await expect(page.getByRole('button', { name: /the drawing$/ })).toBeHidden();
  const frame = await page.locator('#hp').innerHTML();
  await page.waitForTimeout(3_000);
  expect(await page.locator('#hp').innerHTML()).toBe(frame);
  expect(await page.locator('.arrive').evaluate((e) => getComputedStyle(e).animationDuration)).toBe('0s');
  expect(await page.locator('#hp .g-needle').evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0s');
});

test('results: the LIVE phone test before any simulated number; the loss tile beside the two wins, every tile labelled', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const proof = page.locator('.proof');
  await expect(proof.getByRole('heading', { name: 'Tested on a real phone LIVE' })).toBeVisible();
  await expect(proof).toContainText('10 of 10 at 1 m and 10 of 10 at 3 m. From only 10 trials, the failure rate could still be up to 26%.');
  await expect(proof).toContainText('Not tested on a device yet: a relay through a third phone.');
  const img = proof.getByRole('img', { name: /^The test phone's Family board: .* labelled LIVE\.$/ });
  await img.scrollIntoViewIfNeeded(); // loading="lazy": the scroll starts the load, which ends on its own time
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);

  const tiles = page.locator('.stats > li');
  await expect(tiles).toHaveCount(3);
  await expect(tiles.nth(0)).toContainText(/^40% vs 0%\s+of power cuts warned at least 10 minutes ahead/, { useInnerText: true });
  await expect(tiles.nth(1)).toContainText(/^85% vs 66%\s+of need met for the worst-off tenth/, { useInnerText: true });
  await expect(tiles.nth(2)).toContainText(/^Against us\s+0% vs 0%\s+of power cuts warned in the stress week.*the warning gain is gone\./i, { useInnerText: true });
  for (const t of await tiles.all()) await expect(t.locator('.chip.sim')).toHaveText('SIMULATED');
  expect((await proof.boundingBox())!.y, 'LIVE before SIMULATED').toBeLessThan((await tiles.first().boundingBox())!.y);
  // Beside: the same size, and each tile in the same row as the one before it or straight under it.
  const boxes = await Promise.all((await tiles.all()).map((t) => t.boundingBox()));
  for (const [i, b] of boxes.entries()) {
    expect(Math.abs(b!.width - boxes[0]!.width)).toBeLessThanOrEqual(1);
    if (i) expect(Math.abs(b!.y - boxes[i - 1]!.y) < 1 || b!.y - (boxes[i - 1]!.y + boxes[i - 1]!.height) <= 16, `tile ${i + 1} beside tile ${i}`).toBe(true);
  }
  const size = (i: number) => tiles.nth(i).locator('.t-num').evaluate((e) => getComputedStyle(e).fontSize);
  expect(await size(2)).toBe(await size(0));
  await expectSoundLayout(page);
});

test('ablation bars from ablations.json: everything on against one engine off, every bar with its value; a missing file says so', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const parts = page.locator('#parts > li.part');
  await expect(parts).toHaveCount(4, { timeout: 15_000 });
  await expect(page.locator('#parts')).toHaveAttribute('aria-busy', 'false');
  await expect(parts.locator('h3')).toHaveText(['Witness off: warnings', 'Mesh off: messages', 'Fair Share off: need met', 'Fair Share off: warnings']);
  await expect(parts.nth(0).locator('.bar')).toHaveText(['All on40%', 'Witness off0%']);
  await expect(parts.nth(3).locator('.bar')).toHaveText(['All on40%', 'Fair Share off15%']);
  await expect(parts.nth(3)).toContainText('Against us: not one of Fair Share\'s own problems');
  for (const svg of await parts.locator('svg').all()) await expect(svg).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByRole('heading', { name: 'What each part adds SIMULATED' })).toBeVisible();
  await expectSoundLayout(page);

  await page.route('**/evidence/ablations.json', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>x</title>' }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#parts')).toHaveText('The ablation file did not load: the same figures are on the evidence page.');
});

test('page cards with drawn thumbnails; the phone app as a QR code from 640 px and a button below 640 px; a footer with makers, contact, security, licence, source and docs', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const cards = page.locator('.pages > li');
  await expect(cards.getByRole('link')).toHaveText(['The 90-second story (judge mode)', 'District 7', 'The evidence (coverage matrix)']);
  for (const c of await cards.all()) await expect(c.locator('svg.thumb')).toHaveAttribute('aria-hidden', 'true');
  // iPhone beside Android, untested until the iPhone run (FT-25) is in docs/device-results.md.
  await expect(page.locator('.app')).toContainText('Android, in Chrome, or iPhone (Safari, iOS 16.4 or later; not yet tested on an iPhone).');
  await expect(page.locator('.app')).toContainText('on an iPhone: Share, then Add to Home Screen');
  const open = page.locator('.app').getByRole('link', { name: 'Open the app' });
  if (page.viewportSize()!.width >= 640) {
    await expect(open).toBeHidden();
    await expectQr(page);
  } else {
    await expect(page.locator('.app .qr')).toBeHidden();
    await expect(open).toBeVisible();
    await expect(open).toHaveAttribute('href', '/src/phone/');
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const foot = page.getByRole('contentinfo');
  await expect(foot).toContainText('Made by one person');
  const links = foot.getByRole('link');
  await expect(links).toHaveText(['Source code', 'MIT licence', 'Docs', 'Contact: open an issue', 'Report a security problem privately', 'The maker on GitHub']);
  const repo = 'https://github.com/royalgillz/stratum';
  for (const [i, href] of [repo, `${repo}/blob/main/LICENSE`, `${repo}/tree/main/docs`, `${repo}/issues`, `${repo}/security/advisories/new`, 'https://github.com/royalgillz'].entries()) await expect(links.nth(i)).toHaveAttribute('href', href);
  await expectTallLinks(page, 'footer a');
  await expectSoundLayout(page);
});
