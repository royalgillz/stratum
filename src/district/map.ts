// District 7's cross-section as SVG markup: one rule's view, drawn the same way for both rules so the two maps compare
// at a glance. A cell prints text only on an exception (trimmed or cut power, H, F, M, unsafe water, the demo star);
// the normal state is the lamp fill. Depth is drawn inside the SVG (a surface strip, rock that darkens with depth,
// the lift shaft, a side face per level). Pure, so it is unit-tested in Node. Outside src/core.
import { sevenDay } from '../core/scenario/seven-day.ts';
import { STOCK_DAYS } from '../core/world/lightfood/lightfood.ts';
import { LEVEL_NAMES, SECTOR_NOTES } from './names.ts';
import { atRisk, lamp, type Cell, type View } from './snapshot.ts';

export type Rule = 'directorate' | 'stratum';
export const RULE: Record<Rule, string> = { directorate: 'Directorate', stratum: 'STRATUM' };
export const DEMO = (sevenDay.demo.level - 1) * 4 + sevenDay.demo.sector; // both scripts share the demo household
const letter = (sector: number) => String.fromCharCode(65 + sector);

// Geometry in user units: the level axis, four sectors with gaps, a side face on the right; the surface strip and the
// sector letters on top. Map text is 18 units (district.css), so it stays at least 12 px down to a 320 px wide map.
const AX = 30, CW = 104, CH = 46, GAP = 6, D = 8, TOP = 48, XR = AX + 4 * CW + 3 * GAP;
export const VIEWBOX = `0 0 ${XR + D + 4} ${TOP + 6 * (CH + GAP)}`;

/** A tap, drawn on a cell whose water is unsafe; the letter W beside it shows in forced colours instead. */
const tap = (x: number, y: number) =>
  `<path class="tap" transform="translate(${x} ${y})" d="M0 3h11a2 2 0 0 1 2 2v5h-4v-3h-9zM4 0h4v3h-4zM11 12c1.5 2 2.5 3.2 2.5 4.2a2.5 2.5 0 0 1-5 0c0-1 1-2.2 2.5-4.2z"/>`;

function cell(c: Cell, s: number, notes: boolean) {
  const l = Math.floor(s / 4), x = AX + (s % 4) * (CW + GAP), y = TOP + l * (CH + GAP), state = lamp(c), demo = s === DEMO;
  const pct = `${Math.round(c.served * 100)}%`, note = notes ? SECTOR_NOTES[s] : undefined;
  const marks = [c.hot && 'H', c.flooded && 'F', c.medicine && 'M'].filter(Boolean).join(' ');
  const line1 = `${demo ? '★ ' : ''}${state === 'lit' ? '' : pct}`.trim();
  return `<g class="cell ${state}" data-level="${l + 1}"><title>Level ${l + 1} (${LEVEL_NAMES[l]}) sector ${letter(s % 4)}${demo ? ', demo family' : ''}: `
    + `power ${pct}, wet-bulb ${c.wetBulb.toFixed(1)} °C, sump ${Math.round(c.sump * 100)}%, food store ${c.food.toFixed(1)} days`
    + `${c.flooded ? ', flooded' : ''}${c.unsafe ? ', unsafe water' : ''}${c.medicine ? ', medicine sent' : ''}${note ? `. ${note}` : ''}. SIMULATED</title>`
    + `<rect class="fill" x="${x}" y="${y}" width="${CW}" height="${CH}" rx="4"/>`
    // The demo square: 4 units of ink outside a 2-unit ring of page colour, so it reads on any fill in both themes.
    + (demo ? `<rect class="demo-i" x="${x}" y="${y}" width="${CW}" height="${CH}" rx="4"/><rect class="demo-o" x="${x - 3}" y="${y - 3}" width="${CW + 6}" height="${CH + 6}" rx="6"/>` : '')
    + `<rect class="sump" x="${x + CW - 9}" y="${y + CH - c.sump * (CH - 4) - 2}" width="7" height="${c.sump * (CH - 4)}"/>`
    + `<rect class="food-track" x="${x + 2}" y="${y + CH - 5}" width="${CW - 14}" height="3"/>`
    + `<rect class="food" x="${x + 2}" y="${y + CH - 5}" width="${(CW - 14) * Math.min(1, c.food / STOCK_DAYS)}" height="3"/>`
    + (line1 ? `<text x="${x + 6}" y="${y + 19}">${line1}</text>` : '')
    + (marks ? `<text class="marks" x="${x + 6}" y="${y + 38}">${marks}</text>` : '')
    + (c.unsafe ? `${tap(x + CW - 30, y + 20)}<text class="w" x="${x + CW - 30}" y="${y + 38}">W</text>` : '')
    + '</g>';
}

/** The SVG body for one rule's map and its screen-reader summary (the SVG is role=img with this as its label). */
export function mapSvg(v: View, rule: Rule, notes: boolean): { svg: string; label: string } {
  const surface = v.surface === 'unknown' ? 'Surface: no reading yet' : `Surface: ${v.surface} (${rule === 'directorate' ? 'official verdict' : "crews' quorum"})`;
  let out = `<rect class="sky" x="0" y="0" width="${XR + D + 4}" height="24"/><text class="surface" x="6" y="18">${surface}</text>`;
  for (let l = 0; l < 6; l++) {
    const y = TOP + l * (CH + GAP);
    out += `<rect class="rock r${l + 1}" x="${AX - 4}" y="${y - GAP / 2}" width="${XR - AX + 8}" height="${CH + GAP}"/>`
      + `<path class="side" d="M${XR + 1} ${y}l${D} -5v${CH}l-${D} 5z"/><text class="axis" x="0" y="${y + CH / 2 + 6}">L${l + 1}</text>`;
  }
  out += `<rect class="shaft" x="${AX + 2 * CW + GAP}" y="24" width="${GAP}" height="${TOP - 24 + 6 * (CH + GAP)}"/>`; // the lift shaft, surface to L6
  out += [0, 1, 2, 3].map((c) => `<text class="axis" x="${AX + c * (CW + GAP) + CW / 2}" y="42" text-anchor="middle">${letter(c)}</text>`).join('');
  out += v.cells.map((c, s) => cell(c, s, notes)).join('');
  // Count and place: "2 sectors without power (L6 The Sump: C, D)", so a screen reader hears where, not only how many.
  const n = (what: string, k: (c: Cell) => boolean) => {
    const by: string[][] = [[], [], [], [], [], []];
    v.cells.forEach((c, s) => { if (k(c)) by[Math.floor(s / 4)]!.push(letter(s % 4)); });
    const at = by.flatMap((ss, l) => (ss.length ? [`L${l + 1} ${LEVEL_NAMES[l]}: ${ss.join(', ')}`] : [])).join('; ');
    return `${v.cells.filter(k).length} ${what}${at ? ` (${at})` : ''}`;
  };
  const label = `${RULE[rule]} rule, District 7 cross-section, SIMULATED: ${v.atRisk.toLocaleString('en-US')} people at risk; `
    + `${[n('sectors without power', (c) => c.served === 0), n('trimmed', (c) => c.served > 0 && c.served < 0.999), n('flooded', (c) => c.flooded),
      n('with unsafe water', (c) => c.unsafe), n('above the heat limit', (c) => c.hot), n('with an empty food store', (c) => c.food < 0.05)].join(', ')}. `
    + `${surface}. The demo family's sector, L5 B, has ${Math.round(v.cells[DEMO]!.served * 100)}% power.`;
  return { svg: out, label };
}

/** One level under both rules, for the level panel: what, Directorate, STRATUM. */
export function levelRows(views: Record<Rule, View>, level: number): [string, string, string][] {
  const of = (r: Rule) => views[r].cells.slice((level - 1) * 4, level * 4);
  const row = (what: string, f: (cs: Cell[]) => string): [string, string, string] => [what, f(of('directorate')), f(of('stratum'))];
  return [
    row('Power served, mean of 4 sectors', (cs) => `${Math.round((cs.reduce((a, c) => a + c.served, 0) / 4) * 100)}% (${cs.filter((c) => c.served === 0).length} dark)`),
    row('Hottest wet-bulb', (cs) => `${Math.max(...cs.map((c) => c.wetBulb)).toFixed(1)} °C`),
    row('Sectors with unsafe water', (cs) => `${cs.filter((c) => c.unsafe).length} of 4`),
    row('Food store, lowest sector', (cs) => `${Math.min(...cs.map((c) => c.food)).toFixed(1)} days`),
    row('People at risk', (cs) => atRisk(cs).toLocaleString('en-US')),
  ];
}
