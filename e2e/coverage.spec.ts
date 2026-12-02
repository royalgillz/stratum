import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { allocate } from '../src/core/fairshare/fairshare.ts';
import { BRIEF, PROBLEMS, show } from '../src/district/problems.ts';
import { expectFocusNotObscured, expectSoundLayout } from './layout.ts';

const cards = (page: Page) => page.locator('.cards > li.card');
const card = (page: Page, n: number) => page.locator(`#problem-${n}`);
const evidence = (file: string) => `public/evidence/${file}`; // Playwright runs from the repo root
const seven = JSON.parse(readFileSync(evidence('seven-day.json'), 'utf8'));
const tiers = JSON.parse(readFileSync(evidence('enf-whu.json'), 'utf8')).tiers.absolute;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const loaded = (page: Page) => expect(cards(page)).toHaveCount(15, { timeout: 15_000 }); // the page script comes from the preview server, which stalls under load

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Evidence page, ${scheme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      // The committed evidence files from disk: the page does not wait on the preview server.
      await page.route('**/evidence/*.json', (r) => r.fulfill({ path: evidence(new URL(r.request().url()).pathname.split('/').pop()!) }));
    });

    test('from home; a summary strip and the real-data tiles first, every tile labelled; fifteen cards under the four verbs, ids kept, a flat list after', async ({ page }) => {
      test.setTimeout(60_000); // about 200 checks: fifteen cards, each read in full
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.getByRole('main').getByRole('link', { name: 'See the evidence' }).click();
      await expect(page.getByRole('heading', { name: 'Evidence: the coverage matrix', level: 1 })).toBeVisible();
      await expect(page.locator('header .instr')).toContainText('LIVE on a real phone, REPLAY real recordings played through the code, SIMULATED District 7');
      await loaded(page);
      await expect(page.locator('#status')).toHaveText('');

      // Summary: the cards' verdicts counted from the committed evidence, the losses beside the wins.
      const summary = page.locator('#summary > li');
      await expect(summary).toHaveCount(3);
      await expect(summary.nth(0)).toContainText(/^14 of 14\s+problems where STRATUM did better than the Directorate's rule in the seven-day week, 20 seeds/, { useInnerText: true });
      await expect(summary.nth(1)).toContainText(/^6\s+results against us in the stress week/, { useInnerText: true });
      await expect(summary.nth(2)).toContainText(/^20\s+seeds behind every District 7 result/, { useInnerText: true });
      for (const t of await summary.all()) await expect(t.locator('.chip.sim')).toHaveText('SIMULATED');
      // Real data: LIVE and REPLAY, each with what it checks, its loss, and how high an all-success rate could still be.
      const real = page.locator('#real > li');
      await expect(real).toHaveCount(3);
      await expect(real.nth(0)).toContainText('10 of 10');
      await expect(real.nth(0)).toContainText('From only 10 trials, the failure rate could still be up to 26% at each distance.');
      await expect(real.nth(0).locator('.chip.live')).toHaveText('LIVE');
      await expect(real.nth(1)).toContainText('31.2 mHz');
      await expect(real.nth(1)).toContainText(`Against us: ${tiers.falseEntriesPerHour} false warnings an hour of tiers shown`);
      await expect(real.nth(1)).toContainText('Used for: problem 1');
      await expect(real.nth(2)).toContainText('22 of 22');
      await expect(real.nth(2)).toContainText('by all 6 quality sensors, at precision 0.017 (159 false alarms a week)'); // the declared headline set first
      await expect(real.nth(2)).toContainText('From only 22 events, the miss rate could still be up to 13%.');
      await expect(real.nth(2)).toContainText('chosen on the first half, catch 22 of 22 at precision 0.88');
      await expect(real.nth(2)).toContainText('but caught only 7 of 29 on the first half');
      // What each tile is against and used for folds away; the summary strip keeps the losses in view.
      for (const t of await real.all()) await expect(t.locator('details')).not.toHaveAttribute('open', /.*/);
      await expect(summary.nth(0)).toContainText("In 6 of them the Directorate's figure is set by its stated rule");
      await expect(real.nth(2)).toContainText('Used for: problem 4');
      for (const t of (await real.all()).slice(1)) await expect(t.locator('.chip.replay')).toHaveText('REPLAY');

      // The fifteen problems under the loop's verbs; each card keeps its #problem-N address.
      const groups = page.locator('#groups section.group');
      await expect(groups.locator('h3')).toHaveText(['Hear', 'Prove', 'Pass on', 'Share fairly']);
      const ids = async (i: number) => (await groups.nth(i).locator('li.card').evaluateAll((ls) => ls.map((l) => l.id)));
      expect([await ids(0), await ids(1), await ids(2), await ids(3)]).toEqual([[1], [4, 9, 13, 14], [7, 8, 10], [2, 3, 5, 6, 11, 12, 15]].map((g) => g.map((n) => `problem-${n}`)));
      for (const [i, p] of PROBLEMS.entries()) {
        const c = card(page, i + 1);
        await expect(c.getByRole('heading', { level: 4 })).toHaveText(`${i + 1}. ${p.title}`);
        await expect(c.locator('.badge').first()).toHaveText(/^(Live|Modelled|Thin|Roadmap)$/);
        await expect(c.locator('.verdict')).toContainText(i === 8 ? '30-day run: STRATUM better; stress week:' : 'Seven-day week: STRATUM better; stress week:');
        await expect(c.locator('.db .db-v')).toHaveText([/^Directorate: /, /^STRATUM: /]); // the mini dumbbell, both values named
        await expect(c).toContainText(`${p.better} is better`);
        await expect(c.locator('details blockquote')).toBeHidden(); // folded: title, tier, verdict and mini dumbbell only
        await expect(c.locator('details blockquote')).toHaveText(BRIEF[p.id].asks); // the brief, quoted
        await expect(c.locator('details')).toContainText(`On screen: ${BRIEF[p.id].onScreen}.`);
        await expect(c).toContainText('Mechanism:');
        await expect(c.locator('.label')).toContainText('SIMULATED');
        await expect(c.locator('tbody th').first()).toContainText(i === 8 ? '30-day run, 20 seeds' : 'Seven-day week, 20 seeds');
        await expect(c.locator('tbody th', { hasText: 'Stress week, 20 seeds' })).toHaveCount(1);
      }
      await expect(page.locator('.cards tbody tr:not(.beside)')).toHaveCount(31); // seven-day and stress week for each, and p09's 30-day run
      await expect(card(page, 12).locator('tbody tr', { hasText: 'Stress week' })).toContainText('against STRATUM: the metric reads higher, but every level breaches');
      await expect(card(page, 14).locator('tr.beside', { hasText: 'trial breaches' }).last()).toContainText('4'); // the stress week's cost is on screen
      // Problem 1's air score from the committed evidence: one beside row, the seven-day week's fan stops only.
      const air = seven.policies.directorate.p01.beside.airUnwarnedH;
      await expect(card(page, 1).locator('tr.beside')).toHaveCount(1);
      await expect(card(page, 1).locator('tr.beside')).toContainText(`${air.name}${show(air.mean, air.unit)}${show(seven.policies.stratum.p01.beside.airUnwarnedH.mean, air.unit)}`);
      await expect(card(page, 3).locator('tbody td').nth(1)).toContainText(show(seven.policies.stratum.p03.final.mean, 'person-h'));
      await expect(card(page, 9).locator('tbody tr').nth(1)).toContainText('small outbreak: noise');
      await expect(card(page, 8).locator('tbody tr').nth(1)).toContainText('no separations in this script');
      await expect(card(page, 8).locator('.verdict')).toContainText('stress week: no separations in this script');
      await expect(card(page, 1)).toContainText('REPLAY ENF-WHU, 130 real 50 Hz recordings');
      await expect(card(page, 1).locator('p', { hasText: 'REPLAY ENF-WHU' })).toContainText(`Tiers as shipped, against the grid's own record: where the grid stayed GREEN the tracker showed AMBER or RED on ${pct(tiers.falseAlarmShare)} of readings (${tiers.falseEntriesPerHour} false warnings per hour of tiers shown, lower is better), and it showed GREEN on ${pct(tiers.missShare)} of readings where the grid was AMBER or RED (the grid left GREEN in ${tiers.clipsRefAlert} of the 130 recordings).`);
      await expect(card(page, 4)).toContainText('REPLAY GECCO 2018, held-out half, 22 events');
      await expect(card(page, 4)).toContainText('pH, Redox, conductivity, chosen on the first half, catch 22/22 (from only 22 events, the miss rate could still be up to 13%)'); // not the dataset's "Leit"
      // A Directorate 0 set by its own rule says so (p01: no warning tool; p07: the 06:00 bulletin only)
      await expect(card(page, 1).locator('tbody td').first()).toContainText('0% (no tool, by rule)');
      await expect(card(page, 7).locator('tbody td').first()).toContainText('0% (06:00 bulletin only)');

      // The flat list: every card one link away, in the brief's order, with its verdict.
      const flat = page.locator('#matrix > li');
      await expect(flat).toHaveCount(15);
      await page.getByText("All fifteen, in the brief's order", { exact: true }).click(); // folded, as an appendix
      await expect(flat.first()).toHaveText('1. Warn before power or air cuts: Seven-day week: STRATUM better; stress week: a tie');
      for (const [i, li] of (await flat.all()).entries()) await expect(li.getByRole('link')).toHaveAttribute('href', `#problem-${i + 1}`);
      await expectSoundLayout(page);
    });

    test('glance: a dumbbell per problem, titles 44 px tall, the same as a table; against us as a panel of equal weight, the direction beside every number', async ({ page }) => {
      await page.goto('/src/district/coverage.html', { waitUntil: 'domcontentloaded' });
      await loaded(page);
      await expect(page.getByRole('heading', { name: 'Results at a glance SIMULATED', level: 2 })).toBeVisible();
      const rows = page.locator('#dumbbells > li');
      await expect(rows).toHaveCount(15);
      await expect(page.locator('#dumbbells svg.db-svg')).toHaveCount(15); // every problem scores in the week, so every row is drawn
      for (const [i, row] of (await rows.all()).entries()) {
        const title = row.getByRole('link');
        await expect(title).toHaveText(new RegExp(`^${i + 1}\\. `));
        expect((await title.boundingBox())!.height, 'a 44 px title').toBeGreaterThanOrEqual(44);
        await expect(row).toContainText(/(higher|lower) is better/);
        await expect(row.locator('.db-v')).toHaveText([/^Directorate: /, /^STRATUM: /]);
        await expect(row.locator('b')).toHaveText(/^(Directorate|STRATUM): .*, better$/);
        await expect(row.locator('.mk-best')).toHaveCount(1);
      }
      await expect(rows.nth(2).locator('b')).toHaveText(`STRATUM: ${show(seven.policies.stratum.p03.final.mean, 'person-h')}, better`);
      await expect(rows.nth(8)).toContainText('small outbreak: noise: card 9 has the 30-day run');
      // Labels sit at their values (set from data-x, no style attribute in the markup): the Directorate's 100% label right of STRATUM's.
      const at = (k: number) => rows.nth(2).locator('.db-v').nth(k).evaluate((e) => e.getBoundingClientRect().left);
      expect(await at(0)).toBeGreaterThan(await at(1));
      expect(await page.locator('#dumbbells [style]').count(), 'no inline style in the markup').toBe(await page.locator('#dumbbells .db-v').count());

      // Show as a table
      const table = page.locator('#glance details');
      expect((await table.locator('summary').boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await table.locator('summary').click();
      await expect(table.locator('thead th')).toHaveText(['Problem', 'Directorate', 'STRATUM', 'Better']);
      await expect(table.locator('tbody tr')).toHaveCount(15);
      await expect(table.locator('tbody tr').first()).toHaveText(/^1\. Warn before power or air cuts.*higher is better0%40%STRATUM$/);
      await expect(table.locator('tbody tr').nth(8)).toContainText('small outbreak: noise');
      await expectSoundLayout(page);

      // Against us: the same panel as the glance, the stress week's losses linked to their cards, each with its direction.
      const against = page.locator('#against'), glance = page.locator('#glance');
      const look = (l: typeof against) => l.evaluate((e) => { const s = getComputedStyle(e), h = getComputedStyle(e.querySelector('h2')!); return [s.backgroundColor, s.borderRadius, s.paddingLeft, h.fontSize]; });
      expect(await look(against)).toEqual(await look(glance));
      await expect(page.locator('#losses > li')).toHaveText([
        /^1\. Warn before power or air cuts \(share of power cuts warned at least 10 min ahead, higher is better\): Directorate 0%, STRATUM 0%; a tie, the warning gain is gone$/,
        // docs/coverage.md marks rows 3 and 5 against STRATUM too: a win that lost most of its lead, or its zero
        /^3\. .*, lower is better\): Directorate 178,000 person‑h, STRATUM 139,000 person‑h; STRATUM still better, but its lead shrinks from 86% to 22%$/,
        /^5\. .*, lower is better\): Directorate 28,800 person‑h, STRATUM 20,500 person‑h; STRATUM still better, but its seven-day zero is gone$/,
        /^12\. .*, higher is better\): Directorate 3 days, STRATUM 5 days; against STRATUM: the metric reads higher, but every level breaches the food floor$/,
        /^13\. .*, lower is better\): Directorate 0%, STRATUM 100%; Directorate better, STRATUM's verdict is in the wrong band in every round$/,
        /^14\. .*, lower is better\): .*; a tie, nothing lighter proven, 4 breaches in the planned trial under STRATUM \(Directorate 0\)$/,
      ]);
      await expect(against).toContainText('A sudden plant trip gives no warning: the hum helps only with slow shortfalls.');
      // A link there opens the folded card it points to; closed by the reader, the same link opens it again.
      const p12 = card(page, 12);
      await page.locator('#losses a[href="#problem-12"]').click();
      await expect(p12.locator('details')).toHaveAttribute('open', '');
      await expect(p12.locator('tbody tr', { hasText: 'Stress week' })).toBeVisible();
      await p12.locator('summary').click();
      await expect(p12.locator('details')).not.toHaveAttribute('open', '');
      await page.locator('#losses a[href="#problem-12"]').click();
      await expect(p12.locator('details')).toHaveAttribute('open', '');
      await expectSoundLayout(page);
    });

    test('a sticky section nav: 44 px, in view while reading, every jump lands below it, sideways inside itself on a phone, never the page', async ({ page }) => {
      await page.goto('/src/district/coverage.html#problems', { waitUntil: 'domcontentloaded' });
      await loaded(page);
      const nav = page.getByRole('navigation', { name: 'Sections' });
      const below = async (heading: string) => {
        const h = (await page.getByRole('heading', { name: heading, level: 2 }).boundingBox())!, n = (await nav.boundingBox())!;
        expect(n.y, 'the nav is stuck to the top').toBeLessThanOrEqual(1);
        expect(h.y, `${heading} below the nav`).toBeGreaterThanOrEqual(n.y + n.height - 1);
        expect(h.y + h.height).toBeLessThanOrEqual(page.viewportSize()!.height);
      };
      await below('The fifteen problems'); // arriving on the address: the jump is made again once the evidence fills the page
      const links = nav.getByRole('link');
      await expect(links).toHaveText(['Glance', 'Against us', 'Problems', 'Rules', 'Engines', 'Sweeps']);
      for (const a of await links.all()) expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      for (const [name, heading] of [['Sweeps', 'Sweeps SIMULATED'], ['Against us', 'Results against us SIMULATED'], ['Rules', 'How the rule works']]) {
        await links.filter({ hasText: name }).click();
        await below(heading);
      }
      if (page.viewportSize()!.width < 500) expect(await nav.locator('ul').evaluate((u) => u.scrollWidth > u.clientWidth), 'the nav scrolls inside itself').toBe(true);
      await expectSoundLayout(page);
    });

    test('keyboard focus is never hidden under the sticky section nav, walking back from the end of the page', async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto('/src/district/coverage.html', { waitUntil: 'domcontentloaded' });
      await loaded(page);
      await expectFocusNotObscured(page);
    });

    test("how the rule works: the worked example is allocate()'s own output; the Directorate's inequality; the cut-odds formula", async ({ page }) => {
      await page.goto('/src/district/coverage.html', { waitUntil: 'domcontentloaded' });
      await loaded(page);
      const rules = page.locator('#rules');
      const r = allocate(90, ['A', 'B', 'C'].map((id, i) => ({ id, floor: 5, demand: [10, 50, 60][i]!, debt: 0 })));
      const box = rules.locator('pre.box').first();
      await expect(box).toHaveAttribute('data-shares', ['A', 'B', 'C'].map((id) => r.shares[id]).join(' '));
      await expect(box).toContainText(/share\s+10\s+40\s+40/);
      await expect(rules).toContainText(`B and C rise together to ${r.lambda}`);
      await expect(rules.locator('pre.box').nth(1)).toHaveText('when f ≤ 400 − 1.0 Hz: cut whole sectors, deepest level first,\nuntil load ≤ capacity ÷ (1 + 0.02)');
      await expect(rules.locator('pre.box').nth(2)).toHaveText('odds = (cuts + 1) ÷ (events + 2)');
      await expect(rules).toContainText('Cut in 2 of 3 events: (2 + 1) ÷ (3 + 2) = 60%.');
      await expectSoundLayout(page);
      await page.setViewportSize({ width: 344, height: 800 }); // the narrowest phone the site is laid out for
      await expectSoundLayout(page);
    });

    test('engines and sweeps unchanged: what each engine contributes, a line chart per swept metric; no sideways scroll at 344 px with every disclosure open', async ({ page }) => {
      await page.goto('/src/district/coverage.html', { waitUntil: 'domcontentloaded' });
      await loaded(page);
      const eng = page.locator('#engines');
      await expect(eng.locator('section.engine h3')).toHaveText(['Witness off', 'Mesh off', 'Fair Share off']);
      await expect(eng.locator('[data-engine=witness] li[data-id=p04]')).toContainText('STRATUM 0 person‑h, without Witness 23,300 person‑h: worse without it; change +23,300 person‑h (95%: +22,100 person‑h to +24,500 person‑h)');
      await expect(eng).toContainText('Against STRATUM: the engines barely interact. 15 of the 16 changes'); // only changes whose interval excludes 0
      await expect(eng).toContainText('Cross effects: Fair Share off moves 1. Warn before power or air cuts. No clear change, the interval spans 0: Fair Share off on 9. Track the real outbreak');
      await expect(eng.locator('[data-engine=fairShare] li.cross')).toHaveCount(2);
      await expect(page.getByText('Against STRATUM: the engines barely interact')).toBeVisible(); // the result against us stays open
      await expect(eng.locator('section.engine').first()).toBeHidden(); // the per-engine detail folds

      const sw = page.locator('#sweeps');
      await expect(sw.locator('section.sweep h3')).toHaveText(['Surface crews that falsify their readings', 'Depth of the deep shortfall', 'Size of the outbreak seed', 'Grid inertia', 'Under-reporting']);
      const charts = sw.getByRole('img');
      await expect(charts).toHaveCount(10);
      for (const c of await charts.all()) {
        await expect(c).toHaveAttribute('aria-label', /, SIMULATED\. Directorate .*\. STRATUM .*\./);
        await expect(c.locator('polyline')).toHaveCount(2);
      }
      await expect(sw.locator('[data-sweep=lying-crews] li[data-id=p13]')).toContainText('Against STRATUM: STRATUM not better at 3, 4, 5 crews of 5');
      await expect(sw.locator('[data-sweep=outbreak]')).toContainText("STRATUM's worst is 36% at 5 (best 11% at 40)");
      await expect(sw).not.toContainText('Not run'); // every planned sweep ran
      const table = sw.locator('[data-sweep=outbreak] details');
      expect((await table.locator('summary').boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await table.locator('summary').click();
      await expect(table.locator('tbody tr')).toHaveCount(5);
      await expect(table.locator('tbody tr').first()).toContainText('95%:');
      await expectSoundLayout(page);
      // Every disclosure open (the deep-shortfall heat table has the longest intervals): still no sideways scroll
      await page.locator('details').evaluateAll((ds) => ds.forEach((d) => ((d as HTMLDetailsElement).open = true)));
      await expect(sw.locator('details[open]')).toHaveCount(10);
      await expectSoundLayout(page);
      await page.setViewportSize({ width: 344, height: 800 });
      await expectSoundLayout(page);
    });

    test("arriving on a card's address opens it", async ({ page }) => {
      await page.goto('/src/district/coverage.html#problem-13', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#problem-13 details')).toHaveAttribute('open', '', { timeout: 15_000 });
      await expect(page.locator('#problem-13 table')).toBeVisible();
      await expect(page.locator('#problem-13 h4')).toBeInViewport();
      await page.setViewportSize({ width: 344, height: 800 });
      await expectSoundLayout(page);
    });

    test('a problem with no event in the week says so instead of a row; missing ablation and sweep files say how to make them', async ({ page }) => {
      const week = structuredClone(seven);
      week.script = 'stress-week'; // a script with no separations: problem 8 has no result
      await page.route('**/evidence/seven-day.json', (r) => r.fulfill({ json: week }));
      for (const f of ['ablations', 'sweeps']) await page.route(`**/evidence/${f}.json`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>x</title>' }));
      await page.goto('/src/district/coverage.html', { waitUntil: 'domcontentloaded' });
      await loaded(page);
      const p08 = page.locator('#dumbbells > li[data-id=p08]');
      await expect(p08).toContainText('no separations in this script');
      await expect(p08.locator('svg')).toHaveCount(0);
      await expect(card(page, 8).locator('.verdict')).toContainText('Seven-day week: no separations in this script');
      await expect(page.locator('#engines')).toHaveText('The ablation file was not found: run npm run harness:ablations -- --seeds 20.');
      await expect(page.locator('#sweeps')).toHaveText('The sweep file was not found: run npm run harness:sweeps -- --seeds 20.');
      await expectSoundLayout(page);
    });

    test('an adapter missing from the evidence shows "not yet run"; a stress-week loss shows in its card, the summary and the panel', async ({ page }) => {
      const week = structuredClone(seven);
      delete week.policies.directorate.p15;
      delete week.policies.stratum.p15;
      const stress = structuredClone(week);
      stress.script = 'stress-week';
      stress.policies.stratum.p03.final = { mean: 500, lo: 400, hi: 600, values: [400, 600] }; // STRATUM's heat above zero
      stress.policies.directorate.p03.final = { mean: 0, lo: 0, hi: 0, values: [0, 0] };
      await page.route('**/evidence/seven-day.json', (r) => r.fulfill({ json: week }));
      await page.route('**/evidence/stress-week.json', (r) => r.fulfill({ json: stress }));
      await page.goto('/src/district/coverage.html', { waitUntil: 'domcontentloaded' });
      await loaded(page);
      await expect(card(page, 15).locator('tbody td')).toHaveText(['not yet run', 'not yet run', 'not yet run', 'not yet run']);
      await expect(card(page, 15).locator('.db')).toContainText('not yet run');
      const loss = card(page, 3).locator('tbody tr').nth(1);
      await expect(loss).toContainText('Stress week, 20 seeds');
      await expect(loss).toContainText('Directorate better');
      await expect(loss).toContainText('95%: 400 person‑h to 600 person‑h'); // non-breaking hyphen
      await expect(card(page, 3).locator('.verdict')).toContainText('stress week: Directorate better');
      await expect(page.locator('#summary > li').first()).toContainText('13 of 13');
      await expect(page.locator('#losses li', { hasText: '3. Keep lower levels livable' })).toContainText('Directorate 0 person‑h, STRATUM 500 person‑h; Directorate better');
      await expectSoundLayout(page);
    });

    test('with no stress-week file, the page shows only the seven-day week and does not fail', async ({ page }) => {
      // Vite answers a missing file with its HTML page and status 200.
      await page.route('**/evidence/stress-week.json', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>x</title>' }));
      await page.goto('/src/district/coverage.html', { waitUntil: 'domcontentloaded' });
      await loaded(page);
      await expect(page.getByText(/Stress week/)).toHaveCount(0);
      await expect(page.locator('.cards tbody tr:not(.beside)')).toHaveCount(16); // p09 adds its 30-day run
      await expect(page.locator('#summary > li')).toHaveCount(2);
      await expect(page.locator('#summary > li').first()).toContainText('14 of 14'); // the seven-day count stands alone
      await expect(page.locator('#losses')).toHaveText('The stress-week evidence file was not found: run npm run harness -- --seeds 20 --script stress-week.');
      await expect(page.locator('#status')).toHaveText('');
    });
  });
}
