// Writes docs/media/compare-light.svg and compare-dark.svg from public/evidence/seven-day.json and stress-week.json.
// Run: node docs/media/src/compare.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const ev = (f) => JSON.parse(readFileSync(new URL(`../../../public/evidence/${f}.json`, import.meta.url), 'utf8'));
const week = ev('seven-day'), stress = ev('stress-week');
const mean = (j, rule, p) => j.policies[rule][p].final.mean;
const pct = (v) => `${Math.round(v * 100)}%`;
if (week.label !== 'SIMULATED' || week.days !== 7 || week.seeds.length !== 20) throw new Error('seven-day.json is not the 7-day, 20-seed SIMULATED run');

const LABEL = 'SIMULATED, District 7, 7-day week, 20 seeds';
const charts = [
  { title: 'Worst-off tenth: need met', p: 'p02' },
  { title: 'Power cuts warned 10 min ahead', p: 'p01',
    note: `In the stress week the warning gain is gone (${pct(mean(stress, 'directorate', 'p01'))} vs ${pct(mean(stress, 'stratum', 'p01'))})` },
];
const THEMES = {
  light: { ink: '#111', muted: '#5a5a5a', accent: '#1a4fa0', base: '#8a8f98', track: '#e9ebef' },
  dark: { ink: '#eee', muted: '#adadad', accent: '#8ab4ff', base: '#7d828b', track: '#2a2c31' },
};

const W = 640, X0 = 132, BAR_W = 480, BAR_H = 20;
// A bar with a 4 px rounded data end and a square baseline end.
const bar = (x, y, w, fill) => w <= 0 ? '' : w <= 4
  ? `<rect x="${x}" y="${y}" width="${w.toFixed(1)}" height="${BAR_H}" fill="${fill}"/>`
  : `<path d="M${x} ${y}h${(w - 4).toFixed(1)}a4 4 0 0 1 4 4v${BAR_H - 8}a4 4 0 0 1-4 4h-${(w - 4).toFixed(1)}z" fill="${fill}"/>`;

function svg(t) {
  let y = 0, body = '', desc = [];
  for (const c of charts) {
    const rows = [['Directorate', mean(week, 'directorate', c.p), t.base, 400], ['STRATUM', mean(week, 'stratum', c.p), t.accent, 700]];
    desc.push(`${c.title}. ${rows.map(([n, v]) => `${n} ${pct(v)}`).join(', ')}.`);
    body += `<text x="0" y="${y + 22}" font-size="18" font-weight="600">${c.title}</text>`;
    body += `<text x="0" y="${y + 44}" font-size="13" fill="${t.muted}">${LABEL}</text>`;
    y += 62;
    for (const [name, v, fill, weight] of rows) {
      body += `<text x="${X0 - 12}" y="${y + 15}" font-size="15" font-weight="${weight}" text-anchor="end">${name}</text>`;
      body += `<rect x="${X0}" y="${y}" width="${BAR_W}" height="${BAR_H}" rx="4" fill="${t.track}"/>`;
      body += bar(X0, y, v * BAR_W, fill);
      body += `<text x="${(X0 + v * BAR_W + 8).toFixed(1)}" y="${y + 15}" font-size="15" font-weight="${weight}">${pct(v)}</text>`;
      y += BAR_H + 10;
    }
    body += `<text x="${X0}" y="${y + 6}" font-size="11" fill="${t.muted}">0%</text><text x="${X0 + BAR_W}" y="${y + 6}" font-size="11" fill="${t.muted}" text-anchor="end">100%</text>`;
    y += 14;
    if (c.note) { body += `<text x="0" y="${y + 20}" font-size="14" fill="${t.muted}">${c.note}</text>`; desc.push(`${c.note}.`); y += 26; }
    y += 28;
  }
  const h = y - 28 + 4;
  desc.push(`${LABEL}.`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-labelledby="title desc">
<title id="title">STRATUM against the Directorate's rule, SIMULATED</title>
<desc id="desc">${desc.join(' ')}</desc>
<g font-family="system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" fill="${t.ink}">
${body.replaceAll('><', '>\n<')}
</g>
</svg>
`;
}

for (const [name, t] of Object.entries(THEMES)) writeFileSync(new URL(`../compare-${name}.svg`, import.meta.url), svg(t));
