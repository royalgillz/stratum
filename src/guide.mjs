#!/usr/bin/env node
// The picture guide for residents (partner pack): the phone app in shelter mode, one picture per step with a caption,
// written to docs/partner-pack/guide/<lang>/ as NN-<step>.png and index.md. Two phones in one browser, each in memory
// (?memory: nothing on disk) and joined by the trainer's bridge (?bridge=: no sound), so the pictures say SIMULATED
// where a real phone says it heard by sound. Run at release, with the field build served:
//   npm run build:field
//   npx vite preview --outDir dist-field --port 4180          (in another terminal; stop it afterwards)
//   node src/guide.mjs [--url http://localhost:4180] [--lang en] [--out docs/partner-pack/guide]
// The captions are the board catalogue's guide.* strings and name what to tap in the phone's own words, so a language
// gets its guide once its catalogues are reviewed.
import { chromium } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: {
  url: { type: 'string', default: 'http://localhost:4180' }, lang: { type: 'string', default: 'en' }, out: { type: 'string', default: 'docs/partner-pack/guide' },
} });
const catalogue = async (ns) => (await import(pathToFileURL(resolve('src/phone/i18n', o.lang, `${ns}.ts`)).href)).default;
const [board, family, report, shell] = await Promise.all(['board', 'family', 'report', 'shell'].map(catalogue));
const words = {
  family: shell['tab.family'], report: shell['tab.report'], settings: shell.settings, create: family.create, joinTitle: family.joinTitle,
  join: family.join, leave: family.leave, wipeTitle: family.wipeTitle, wipe: family.wipe, ok: report['code.0'], send: report.sendNow,
};
const caption = (key) => board[`guide.${key}`].replace(/\{(\w+)\}/g, (_, k) => words[k]);

const dir = join(o.out, o.lang), steps = [];
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, reducedMotion: 'reduce', serviceWorkers: 'block' });
  // ?memory keeps nothing on disk, so Family warns that the keys are not kept; a resident's phone keeps them and never
  // shows that warning, so the pictures leave it out (a constructed sheet: the page's CSP refuses a style element).
  await ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('#keysNote { display: none !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }));
  const url = `${o.url}/src/phone/?memory&bridge=${randomBytes(6).toString('hex')}&profile=shelter${o.lang === 'en' ? '' : `&lang=${o.lang}`}`;
  const a = await ctx.newPage(), b = await ctx.newPage();
  const tab = async (p, name) => {
    await p.getByRole('tab', { name }).waitFor();
    const ok = p.getByRole('button', { name: shell['firstRun.ok'] });
    if (await ok.isVisible()) await ok.click();
    await p.getByRole('tab', { name }).click();
  };
  /** A picture of the page, or of one part of it, with the caption `key`. */
  const shot = async (key, target) => {
    const file = `${String(steps.length + 1).padStart(2, '0')}-${key}.png`;
    await target.screenshot({ path: join(dir, file) });
    steps.push([key, file]);
  };
  for (const p of [a, b]) await p.goto(url);

  await tab(a, words.family);
  await shot('open', a);
  await a.getByRole('button', { name: words.create }).click();
  const familyCode = (await a.locator('.words').innerText()).trim().split(/\s+/).join(' ');
  await shot('create', a);
  await a.getByRole('button', { name: family.hideWords }).click();
  steps.push(['paper', null]);
  await tab(b, words.family);
  await b.getByLabel(family.joinLabel).fill(familyCode);
  await shot('join', b);
  await b.getByRole('button', { name: words.join }).click();
  await b.getByRole('button', { name: words.leave }).waitFor();
  await tab(b, words.report);
  for (const [group, value] of [['level', '1'], ['sector', '0']]) {
    const radio = b.locator(`input[name=${group}][value="${value}"]`);
    if (await radio.count()) await radio.check({ force: true }); // a place, where the phone asks for one
  }
  await b.getByRole('button', { name: words.ok }).click();
  await shot('send', b);
  await b.getByRole('button', { name: words.send }).click();
  await tab(a, words.family);
  await a.locator('#board').getByText(words.ok).first().waitFor();
  await a.locator('#board').scrollIntoViewIfNeeded();
  await shot('board', a);
  steps.push(['staff', null]);
  await a.locator('#settingsBtn').click();
  const wipe = a.locator('[aria-labelledby=wipeTitle]');
  await wipe.scrollIntoViewIfNeeded();
  await shot('protect', wipe);
  steps.push(['remove', null]);
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: words.leave }).scrollIntoViewIfNeeded();
  await shot('leave', a);
} finally {
  await browser.close();
}

writeFileSync(join(dir, 'index.md'), [
  `# ${board['guide.title']}`, '', board['guide.intro'], '',
  ...steps.flatMap(([key, file], i) => [`## ${i + 1}`, '', ...(file ? [`![](${file})`, ''] : []), caption(key), '']),
].join('\n'));
console.log(`guide: ${steps.length} steps, ${steps.filter(([, f]) => f).length} pictures in ${dir}`);
