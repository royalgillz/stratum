// The site bar on the four web pages, and the icons, theme colour and preview image on all five.
import { expect, test } from '@playwright/test';
import { expectSoundLayout } from './layout.ts';

const PAGES = [
  ['/', 'STRATUM'],
  ['/src/district/judge.html', 'Story'],
  ['/src/district/', 'District 7'],
  ['/src/district/coverage.html', 'Evidence'],
] as const;
const LINKS = [['Story', '/src/district/judge.html'], ['District 7', '/src/district/'], ['Evidence', '/src/district/coverage.html'], ['Phone app', '/src/phone/'], ['GitHub', 'https://github.com/royalgillz/stratum']];

test.describe('site bar', () => {
  for (const [path, here] of PAGES) {
    test(`${path}: the mark links home, every page is one tap away, "${here}" is marked current`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      const bar = page.getByRole('navigation', { name: 'Site' });
      await expect(bar).toBeVisible();
      expect(await bar.evaluate((e) => e === document.body.firstElementChild), 'first on the page').toBe(true);
      const box = (await bar.boundingBox())!;
      expect(box.y).toBeLessThanOrEqual(8);
      expect(box.height).toBeGreaterThanOrEqual(56);
      await expect(bar.getByRole('link', { name: 'STRATUM' })).toHaveAttribute('href', '/');

      const menu = bar.getByRole('button', { name: 'Pages' });
      const narrow = page.viewportSize()!.width < 640;
      if (narrow) {
        // A phone: the mark and one button; the links open in the flow of the page and Esc puts them away.
        expect(box.height).toBeLessThanOrEqual(64);
        await expect(bar.getByRole('link', { name: 'Story' })).toBeHidden();
        await expect(menu).toHaveAttribute('aria-expanded', 'false');
        await menu.click();
        await expect(menu).toHaveAttribute('aria-expanded', 'true');
      } else {
        await expect(menu).toBeHidden();
        expect(box.height, 'one row').toBeLessThanOrEqual(64);
      }
      const links = bar.getByRole('list').getByRole('link');
      await expect(links).toHaveText(LINKS.map(([name]) => name));
      for (const [i, [, href]] of LINKS.entries()) await expect(links.nth(i)).toHaveAttribute('href', href);
      await expect(bar.locator('[aria-current=page]')).toHaveCount(1);
      await expect(bar.locator('[aria-current=page]')).toHaveText(here);
      for (const a of await bar.getByRole('link').all()) expect((await a.boundingBox())!.height, await a.innerText()).toBeGreaterThanOrEqual(44);
      await expect(bar.locator('svg.icon')).toHaveCount(2); // menu and GitHub: icons beside a label
      for (const svg of await bar.locator('svg').all()) await expect(svg).toHaveAttribute('aria-hidden', 'true');
      await expectSoundLayout(page);
      if (narrow) {
        await links.first().focus();
        await page.keyboard.press('Escape');
        await expect(menu).toHaveAttribute('aria-expanded', 'false');
        await expect(menu).toBeFocused();
        await expect(links.first()).toBeHidden();
      }
    });
  }

  test('one frame: the bar spans the window and its mark sits at the same place on every page', async ({ page }) => {
    const at: number[] = [];
    for (const [path] of PAGES) {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      const bar = page.getByRole('navigation', { name: 'Site' });
      const box = (await bar.boundingBox())!, width = await page.evaluate(() => document.documentElement.clientWidth);
      expect(Math.round(box.x), `${path}: from the left edge`).toBe(0);
      expect(Math.round(box.width), `${path}: to the right edge`).toBe(width);
      at.push(Math.round((await bar.getByRole('link', { name: 'STRATUM' }).boundingBox())!.x));
      await expectSoundLayout(page);
    }
    expect(new Set(at).size, `the mark at ${at.join(', ')}`).toBe(1);
  });

  test('the phone app keeps its own header: no site bar there', async ({ page }) => {
    await page.goto('/src/phone/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#tab-listen')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Site' })).toHaveCount(0);
  });

  for (const path of [...PAGES.map(([p]) => p), '/src/phone/']) {
    test(`${path}: favicon, touch icon, theme colour for both themes and the preview image, each file served`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      const head = await page.evaluate(() => ({
        icon: document.querySelector('link[rel=icon]')?.getAttribute('href'),
        touch: document.querySelector('link[rel=apple-touch-icon]')?.getAttribute('href'),
        theme: [...document.querySelectorAll('meta[name=theme-color]')].map((m) => `${m.getAttribute('media')} ${m.getAttribute('content')}`),
        og: document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
      }));
      expect(head).toEqual({
        icon: '/mark.svg', touch: '/apple-touch-icon.png',
        theme: ['(prefers-color-scheme: light) #1a4fa0', '(prefers-color-scheme: dark) #121212'],
        og: 'https://stratum-nine-swart.vercel.app/og.png',
      });
      for (const file of ['/mark.svg', '/apple-touch-icon.png', '/og.png']) expect((await page.request.get(file)).status(), file).toBe(200);
    });
  }
});
