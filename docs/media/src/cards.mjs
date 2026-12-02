// Renders docs/media/src/<card>.html to docs/media/cards/<card>.png, 1600 x 900.
// Run: node docs/media/src/cards.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = new URL('./', import.meta.url);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
for (const name of ['hear', 'mesh', 'care', 'ledger', 'district']) {
  await page.goto(new URL(`${name}.html`, here).href);
  // An <img> cannot take the page's colour (inside one, the icons' currentColor is their own blue), so put the SVG markup in its place.
  const src = await page.getAttribute('.icon img', 'src');
  await page.$eval('.icon img', (img, svg) => { img.outerHTML = svg; }, readFileSync(new URL(src, here), 'utf8'));
  // Nothing may be clipped: every box and every line of text stays inside the card.
  const out = await page.evaluate(() => [...document.body.querySelectorAll('*')]
    .filter((e) => { const r = e.getBoundingClientRect(); return r.right > 1600 || r.bottom > 900 || e.scrollWidth > e.clientWidth + 1; })
    .map((e) => e.outerHTML.slice(0, 60)));
  if (out.length) throw new Error(`${name}: outside the card: ${out.join(' | ')}`);
  await page.screenshot({ path: fileURLToPath(new URL(`../cards/${name}.png`, here)) });
}
await browser.close();
