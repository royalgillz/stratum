// District 7's 3D view (src/district/iso.ts): a Map | 3D switch with the 2D map as the default; in 3D an aria-hidden
// canvas per rule, the 2D maps still in the accessibility tree; four views turned by buttons, Q and E on the view's
// controls, or a drag; a tap picks a level; still under reduced motion and while the page is hidden.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, test } from './layout.ts';

const RULES = ['directorate', 'stratum'] as const;
const narrow = (page: Page) => page.viewportSize()!.width < 700;
interface IsoSeam { view: number; frames: number; builds: number; at(i: number, x: number, y: number): number }
const iso = (page: Page) => page.evaluate(() => {
  const i = (window as unknown as { districtTest: { iso: IsoSeam } }).districtTest.iso;
  return { view: i.view, frames: i.frames, builds: i.builds };
});

/** The switch is in the bar on a wide screen and under More on a phone, as the week is. */
async function view(page: Page, name: 'Map' | '3D') {
  const more = page.getByRole('button', { name: 'More' });
  if (narrow(page) && (await more.getAttribute('aria-expanded')) === 'false') await more.click();
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true }).click();
}

/** Plays the seven-day week's hum sag (a REAL TIME act from hour 60: the hum leaves GREEN some seconds in) and pauses
 *  it there, so the grid's tier holds at AMBER or RED. */
async function toUnsteadyGrid(page: Page) {
  test.setTimeout(120_000);
  await page.locator('#scrub').fill('60');
  await expect(page.locator('#act')).toContainText('The hum sags', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('#kpi-grid')).toContainText(/AMBER|RED/, { timeout: 45_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/src/district/?test', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#map-stratum g.cell')).toHaveCount(24, { timeout: 15_000 });
});

test('the Map | 3D switch is there and the 2D map is the default', async ({ page }) => {
  const group = page.getByRole('group', { name: 'View' });
  if (narrow(page)) await page.getByRole('button', { name: 'More' }).click();
  await expect(group.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(group.getByRole('button', { name: '3D', exact: true })).toHaveAttribute('aria-pressed', 'false');
  for (const r of RULES) {
    await expect(page.locator(`#map-${r}`)).toBeVisible();
    await expect(page.locator(`#iso-${r}`)).toBeHidden();
  }
  await expect(page.locator('#isoCtl')).toBeHidden();
  await expect(page.locator('.try li').nth(3)).toHaveText('Pick 3D beside the week (under More on a phone) and turn the district with Q and E.');
});

test('3D shows both rules as aria-hidden canvases, keeps the maps for screen readers, and goes back to the map', async ({ page }) => {
  const labels = await Promise.all(RULES.map((r) => page.locator(`#map-${r}`).getAttribute('aria-label')));
  await view(page, '3D');
  for (const [i, r] of RULES.entries()) {
    const cv = page.locator(`#iso-${r}`);
    await expect(cv).toBeVisible();
    await expect(cv).toHaveAttribute('aria-hidden', 'true');
    const box = (await cv.boundingBox())!;
    expect(box.width, 'a canvas as wide as its figure').toBeGreaterThan(150);
    expect(box.height).toBeGreaterThan(150);
    await expect(page.getByRole('img', { name: labels[i]! }), 'the 2D map still read out').toHaveCount(1);
    await expect(page.locator(`#fig-${r} figcaption .chip.sim`)).toHaveText('SIMULATED');
  }
  await expect(page.locator('#isoView')).toHaveText('View 1 of 4');
  await expect(page.locator('#isoCtl')).toContainText('The map, the level table and the results stay the full record.');
  await expectSoundLayout(page);

  await view(page, 'Map');
  for (const r of RULES) {
    await expect(page.locator(`#map-${r}`)).toBeVisible();
    await expect(page.locator(`#iso-${r}`)).toBeHidden();
  }
  await expect(page.locator('#isoCtl')).toBeHidden();
});

test('3D turns a quarter at a time: buttons, Q and E on its controls only, and a drag sideways', async ({ page }) => {
  await view(page, '3D');
  const status = page.locator('#isoView');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await expect(status).toHaveText('View 4 of 4');
  await page.getByRole('button', { name: 'Turn left' }).click();
  await page.getByRole('button', { name: 'Turn left' }).click();
  await expect(status).toHaveText('View 2 of 4');
  await expect(page.getByRole('button', { name: 'Turn left' })).toHaveAttribute('aria-keyshortcuts', 'Q');

  await page.getByRole('button', { name: 'Turn left' }).focus();
  await page.keyboard.press('e');
  await expect(status).toHaveText('View 1 of 4');
  await page.keyboard.press('q');
  await expect(status).toHaveText('View 2 of 4');
  // Elsewhere on the page a letter is only a letter (WCAG 2.1.4).
  await page.locator('#scrub').focus();
  await page.keyboard.press('q');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('e');
  await expect(status).toHaveText('View 2 of 4');

  await page.locator('#iso-stratum').scrollIntoViewIfNeeded();
  const box = (await page.locator('#iso-stratum').boundingBox())!;
  const y = box.y + Math.min(box.height / 2, page.viewportSize()!.height - box.y - 20);
  await page.mouse.move(box.x + 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 20 + Math.min(130, box.width - 40), y, { steps: 4 });
  await page.mouse.up();
  await expect(status).toHaveText('View 1 of 4'); // a drag to the right turns as Turn right does
  await page.mouse.move(box.x + 60, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 75, y, { steps: 2 });
  await page.mouse.up();
  await expect(status, 'a short drag does not turn').toHaveText('View 1 of 4');
});

test('a tap on a level in 3D picks it, as on the map', async ({ page }) => {
  await view(page, '3D');
  const cv = page.locator('#iso-stratum');
  await expect.poll(async () => (await iso(page)).frames).toBeGreaterThan(0);
  // A point on one of level 3's sectors, found through the page's own hit test.
  const at = await cv.evaluate((el) => {
    const t = (window as unknown as { districtTest: { iso: IsoSeam } }).districtTest.iso;
    for (let y = 0; y < el.clientHeight; y += 4) for (let x = 0; x < el.clientWidth; x += 4) {
      const s = t.at(1, x, y);
      if (s >= 8 && s < 12) return { x, y };
    }
    return null;
  });
  expect(at, 'level 3 is drawn').not.toBeNull();
  await cv.click({ position: at! });
  await expect(page.locator('#lv-3')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#levelPanel')).toContainText('L3');
});

test('3D pulses only while the grid is unsteady and the page is visible', async ({ page }) => {
  await view(page, '3D');
  await toUnsteadyGrid(page);
  const moving = async () => {
    const a = (await iso(page)).frames;
    await page.waitForTimeout(1000);
    return (await iso(page)).frames - a;
  };
  expect(await moving(), 'the hum tier pulses').toBeGreaterThan(3); // and the pause's last snapshot has landed
  const built = (await iso(page)).builds;
  expect(await moving()).toBeGreaterThan(3);
  expect((await iso(page)).builds, 'a pulse frame redraws no static layer').toBe(built);
  await page.getByRole('button', { name: 'Turn right' }).click();
  await expect.poll(async () => (await iso(page)).builds, { message: 'a turn redraws each canvas once' }).toBe(built + 2);
  expect(await moving()).toBeGreaterThan(3);
  expect((await iso(page)).builds).toBe(built + 2);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(100);
  expect(await moving(), 'no frames while hidden').toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await moving(), 'back when shown').toBeGreaterThan(3);
  await view(page, 'Map');
  await page.waitForTimeout(100);
  expect(await moving(), 'no frames under the map').toBe(0);
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('3D holds still: one frame per change, none in between', async ({ page }) => {
    await view(page, '3D');
    await toUnsteadyGrid(page);
    // The pause's last snapshot paints once; after that nothing moves.
    let a = -1;
    for (let i = 0; i < 10 && a !== (await iso(page)).frames; i++) {
      a = (await iso(page)).frames;
      await page.waitForTimeout(500);
    }
    expect(a).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    expect((await iso(page)).frames, 'no frame without a change').toBe(a);
    await page.getByRole('button', { name: 'Turn right' }).click();
    await expect.poll(async () => (await iso(page)).frames).toBe(a + 1); // a turn paints once
    await page.waitForTimeout(500);
    expect((await iso(page)).frames).toBe(a + 1);
  });
});

test('3D in dark mode keeps the layout', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await view(page, '3D');
  await expect(page.locator('#iso-stratum')).toBeVisible();
  await expectSoundLayout(page);
});

test('3D at 200% zoom on a phone (195 px wide): the canvases scroll inside their pair, as the maps do, never the page', async ({ page }) => {
  await page.setViewportSize({ width: 195, height: 422 });
  await view(page, '3D');
  await expect(page.locator('#iso-directorate')).toBeVisible();
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await expect.poll(wide).toBe(0);
  expect((await page.locator('#iso-directorate').boundingBox())!.width, 'its words kept readable').toBeGreaterThanOrEqual(340);
});
