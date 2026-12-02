// Renders the mark (public/mark.svg: the strata bars with a hum wave through them) to the app icons and the
// link preview card in public/: icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png, og.png.
// Run: node docs/media/src/mark.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pub = new URL('../../../public/', import.meta.url);
const mark = readFileSync(new URL('mark.svg', pub), 'utf8');
// Full bleed for icons the platform crops (maskable, Apple): square corners, the art inside the 80% safe circle.
const bleed = mark.replace('rx="112" ', '').replace('<g id="art" ', '<g id="art" transform="translate(25.6 25.6) scale(0.9)" ');
const sized = (svg, px) => svg.replace('<svg ', `<svg width="${px}" height="${px}" `);

const browser = await chromium.launch();
const shot = async (name, html, w, h, transparent) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<style>html, body { margin: 0; } svg { display: block; }</style>${html}`);
  await page.screenshot({ path: fileURLToPath(new URL(name, pub)), omitBackground: transparent });
  await page.close();
};
await shot('icon-192.png', sized(mark, 192), 192, 192, true);
await shot('icon-512.png', sized(mark, 512), 512, 512, true);
await shot('icon-maskable-512.png', sized(bleed, 512), 512, 512, false);
await shot('apple-touch-icon.png', sized(bleed, 180), 180, 180, false);
await shot('og.png', `
  <div style="width: 1200px; height: 630px; box-sizing: border-box; padding: 0 96px; display: flex; align-items: center; gap: 72px;
              background: #121212; color: #eee; font-family: system-ui, 'Segoe UI', Roboto, sans-serif;">
    ${sized(mark, 300)}
    <div>
      <div style="font-size: 104px; font-weight: 700; letter-spacing: 0.04em; line-height: 1;">STRATUM</div>
      <div style="font-size: 40px; line-height: 1.3; margin-top: 28px;">Tell your family you are OK, by sound, with no network.</div>
      <div style="font-size: 28px; color: #adadad; margin-top: 24px;">Free and open source. Works offline.</div>
    </div>
  </div>`, 1200, 630, false);
await browser.close();
