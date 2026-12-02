import { expect, type Page } from '@playwright/test';

/** Storage with the phone's first-run card already dismissed, so specs start on the screen itself (playwright.config.ts). */
export const seenFirstRun = (origin: string) => ({ cookies: [], origins: [{ origin, localStorage: [{ name: 'stratum.firstrun', value: 'done' }] }] });
/** No storage at all: a first visit. */
export const FIRST_VISIT = { cookies: [], origins: [] };

/** Layout rules every page meets on every viewport (project UI rule). */
export async function expectSoundLayout(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal scroll').toBeLessThanOrEqual(0);

  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, select, input, a[href]')]
      .filter((el) => el.offsetParent !== null)
      // A link inside running text is exempt (WCAG's inline exception); a link that stands alone is a target.
      .filter((el) => el.tagName !== 'A' || getComputedStyle(el).display !== 'inline')
      // A checkbox or radio is tapped through its label, so the label row is the target that must be 44 px.
      .map((el) => ({ el: el.outerHTML.slice(0, 60), r: ((el as HTMLInputElement).type === 'checkbox' || (el as HTMLInputElement).type === 'radio' ? el.closest('label') ?? el : el).getBoundingClientRect() }))
      .filter(({ r }) => r.height < 44 || r.width < 44)
      .map(({ el, r }) => `${el} ${Math.round(r.width)}x${Math.round(r.height)}`));
  expect(small, 'touch targets under 44 px').toEqual([]);
}

/** Walks the page backwards with Shift+Tab, from its last control to its first: every focus stop is on screen and not
 *  under a sticky bar (WCAG 2.4.11), the point at the middle of it being the control itself. */
export async function expectFocusNotObscured(page: Page, max = 150) {
  await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, summary, [tabindex="0"]')]
    .filter((el) => el.offsetParent !== null).at(-1)!.focus());
  const hidden: string[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Shift+Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null; // back past the first control
      const b = el.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 20));
      return { el: `${el.outerHTML.slice(0, 70)} at y ${Math.round(b.top)}`, ok: !!hit && (el.contains(hit) || hit.contains(el)) };
    });
    if (!r) break;
    if (!r.ok) hidden.push(r.el);
  }
  expect(hidden, 'focus stops hidden under a sticky bar or off screen').toEqual([]);
}

/** The QR code to the live phone page: shown with alt text and the address beside it, about 160 px, dark on white in both themes. */
export async function expectQr(page: Page) {
  const ADDR = 'stratum-nine-swart.vercel.app/src/phone/';
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const img = page.getByRole('img', { name: `QR code that opens the phone app at ${ADDR}` });
    await expect(img).toBeVisible();
    await expect(page.locator('.qr code')).toHaveText(ADDR);
    const s = await img.evaluate((e: HTMLImageElement) => ({ ok: e.complete && e.naturalWidth > 0, w: e.getBoundingClientRect().width, bg: getComputedStyle(e).backgroundColor }));
    expect(s.ok, 'the SVG loaded').toBe(true);
    expect(s.w).toBeGreaterThanOrEqual(150);
    expect(s.w).toBeLessThanOrEqual(180);
    expect(s.bg, 'white behind the code').toBe('rgb(255, 255, 255)');
    await expectSoundLayout(page);
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

/** The phone's bottom tab bar: every tab at least 48 px tall and wide, labels fully shown and never overlapping, the
 *  bar inside the screen at the bottom, and the page able to scroll its last line clear of it. */
export async function expectTabBar(page: Page) {
  const r = await page.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect();
    const tabs = [...document.querySelectorAll('[role=tab]')].map((t) => ({ t: box(t), l: box(t.querySelector('.tab-label')!), clip: (t.querySelector('.tab-label') as HTMLElement).scrollWidth > (t.querySelector('.tab-label') as HTMLElement).clientWidth + 1 }));
    const bar = box(document.querySelector('.tabs')!), pad = parseFloat(getComputedStyle(document.body).paddingBottom);
    return { tabs, bar, pad, vw: innerWidth, vh: innerHeight };
  });
  const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  for (const [i, { t, l, clip }] of r.tabs.entries()) {
    expect(t.height, `tab ${i} height`).toBeGreaterThanOrEqual(48);
    expect(t.width, `tab ${i} width`).toBeGreaterThanOrEqual(48);
    expect(clip, `tab ${i} label cut off`).toBe(false);
    expect(l.left >= t.left - 1 && l.right <= t.right + 1, `tab ${i} label inside its tab`).toBe(true);
    for (const o of r.tabs.slice(i + 1)) expect(overlap(l, o.l), 'tab labels overlap').toBe(false);
  }
  expect(Math.round(r.bar.bottom)).toBe(r.vh);
  expect(r.bar.left).toBeGreaterThanOrEqual(0);
  expect(r.bar.right).toBeLessThanOrEqual(r.vw);
  expect(r.pad, 'the page can scroll its end above the bar').toBeGreaterThanOrEqual(r.bar.height);
}
