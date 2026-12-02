// Coverage matrix page (the evidence): a summary strip, the real-data tiles, the dumbbells as the glance, the results
// against us, the fifteen problems under the loop's verbs, the rule on small numbers, engines and sweeps, all read from
// the evidence files the harness writes. Outside src/core.
import type { Evidence, Summary } from '../../harness/summary.ts';
import type { Label } from '../core/contracts.ts';
import { sevenDay } from '../core/scenario/seven-day.ts';
import { stressWeek } from '../core/scenario/stress-week.ts';
import type { Script } from '../core/scenario/types.ts';
import { chip } from '../shared/tiercard.ts';
import { dumbbell, engines, fewTrials, rules, sweep, type Ablations, type Sweeps } from './charts.ts';
import { badges, BRIEF, GROUPS, noEvent, NOISE, PROBLEMS, SET_BY_RULE, show, winner, ZERO_BY_RULE, type Problem } from './problems.ts';

const SCRIPTS: Record<string, Script> = { 'seven-day': sevenDay, 'stress-week': stressWeek };
const timedOut: string[] = [];
/** An evidence file, or null when it is missing or not JSON (a static server may answer a missing file with a page). */
const get = <T>(file: string): Promise<T | null> =>
  fetch(`/evidence/${file}`, { signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? r.json() : null))
    .catch((e: Error) => (e.name === 'TimeoutError' && timedOut.push(file), null));

interface Rate { events: number; caught: number; precision: number; falseAlarmsPerWeek: number }
interface Gecco { headline: string; results: Record<string, { kinds: string[]; firstHalf: Rate; heldOut: Rate }> }
interface Enf {
  withHum: { clips: number; noHumShare: number; clipMedians: { clips: number; medianMHz: number; over500: number } };
  tiers: { absolute: { falseAlarmShare: number; falseEntriesPerHour: number; missShare: number; clipsRefAlert: number } };
  noGrid: { whole: { clips: number; noHumShare: number } };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const num = (p: Problem) => PROBLEMS.indexOf(p) + 1;
const card = (p: Problem) => `<a href="#problem-${num(p)}">${num(p)}. ${p.title}</a>`;
/** The metric and its direction, beside every number that reads one way. */
const dir = (p: Problem) => `${p.metric}, ${p.better} is better`;
const kindsOf = (k: string[]) => k.map((x) => (x === 'Leit' ? 'conductivity' : x)).join(', '); // Leit: the dataset's German column name

/** `rule`: why a 0 is set by the Directorate's rule, printed beside it. */
function figure(s: Summary | undefined, rule?: string): string {
  if (!s) return 'not yet run';
  const { mean, lo, hi } = s.final;
  return show(mean, s.unit) + (rule && mean === 0 ? ` (${rule})` : '') + (show(lo, s.unit) !== show(hi, s.unit) ? `<br><span class="muted">95%: ${show(lo, s.unit)} to ${show(hi, s.unit)}</span>` : '');
}

/** One run's row; `note` replaces the verdict when the run cannot settle it. */
function results(name: string, e: Evidence | null, p: Problem, note = ''): string {
  if (!e?.policies) return '';
  const head = `<th scope="row">${name}, ${e.seeds.length} seeds`;
  const none = noEvent(p.id, SCRIPTS[e.script]?.events ?? [], e.days * 86400);
  if (none) return `<tr>${head}</th><td colspan="2">${none}</td></tr>`;
  const d = e.policies.directorate?.[p.id], s = e.policies.stratum?.[p.id];
  const better = d && s ? winner(p.better, d.final.mean, s.final.mean) : null;
  const verdict = note || (better ? (better === 'tie' ? 'tie' : `${better} better`) : '');
  // The figures the designs report beside the metric (often its cost), one row each under the run.
  const beside = Object.entries(d?.beside ?? {}).map(([k, b]) => `<tr class="beside"><th scope="row" class="muted">beside it: ${b.name}</th>`
    + `<td>${show(b.mean, b.unit)}</td><td>${s?.beside?.[k] ? show(s.beside[k].mean, b.unit) : 'not yet run'}</td></tr>`).join('');
  return `<tr>${head}<br><span class="muted">${verdict}</span></th><td>${figure(d, ZERO_BY_RULE[p.id])}</td><td>${figure(s)}</td></tr>${beside}`;
}

// p12 in the stress week: STRATUM's floor holds longer on the cut-off levels, but every level breaches (docs/coverage.md row 12).
const STRESS_NOTE: Partial<Record<Problem['id'], string>> = { p09: NOISE, p12: 'against STRATUM: the metric reads higher, but every level breaches the food floor' };
function rows(p: Problem): string {
  const week = results('Seven-day week', seven, p, p.id === 'p09' ? NOISE : '') || '<tr><th scope="row">Seven-day week</th><td>not yet run</td><td>not yet run</td></tr>';
  return (p.id === 'p09' ? results('30-day run', thirty, p) : '') + week + results('Stress week', stress, p, STRESS_NOTE[p.id]);
}

/** "22/22", with how high the miss rate could still be when every event was caught. */
const caught = (r: Rate) => `${r.caught}/${r.events}${r.caught === r.events ? ` (${fewTrials(r.events, 'miss rate', 'events')})` : ''}`;

function replay(id: string, enf: Enf | null, gecco: Gecco | null): string {
  if (id === 'p01') {
    if (!enf) return `<p class="small">${chip('REPLAY')} ENF-WHU score file not found.</p>`;
    const w = enf.withHum, c = w.clipMedians, t = enf.tiers.absolute;
    return `<p class="small">${chip('REPLAY')} ENF-WHU, ${w.clips} real 50 Hz recordings: median of per-clip median errors ${c.medianMHz} mHz; ${c.over500} of the ${c.clips} clips with a median (${w.clips - c.clips} had none) are over 500 mHz (locked onto another tone); NO HUM on ${pct(w.noHumShare)} of readings with hum; NO HUM correct on ${pct(enf.noGrid.whole.noHumShare)} of readings from ${enf.noGrid.whole.clips} whole no-grid recordings. `
      + `Tiers as shipped, against the grid's own record: where the grid stayed GREEN the tracker showed AMBER or RED on ${pct(t.falseAlarmShare)} of readings (${t.falseEntriesPerHour} false warnings per hour of tiers shown, lower is better), and it showed GREEN on ${pct(t.missShare)} of readings where the grid was AMBER or RED (the grid left GREEN in ${t.clipsRefAlert} of the ${w.clips} recordings).</p>`;
  }
  if (id === 'p04') {
    const q = gecco?.results[gecco.headline], k = gecco?.results.picked;
    if (!q || !k) return `<p class="small">${chip('REPLAY')} GECCO 2018 score file not found.</p>`;
    const h = q.heldOut, m = k.heldOut;
    return `<p class="small">${chip('REPLAY')} GECCO 2018, held-out half, ${h.events} events, detector not tuned: the ${q.kinds.length} quality sensors catch ${caught(h)} at precision ${h.precision.toFixed(3)} (${Math.round(h.falseAlarmsPerWeek)} false alarms a week); ${kindsOf(k.kinds)}, chosen on the first half, catch ${caught(m)} at precision ${m.precision.toFixed(2)} (${m.falseAlarmsPerWeek.toFixed(2)} false alarms a week) but caught only ${k.firstHalf.caught}/${k.firstHalf.events} on the first half.</p>`;
  }
  return '';
}

const [seven, thirty, stress, enf, gecco, ablations, sweeps] = await Promise.all([
  get<Evidence>('seven-day.json'), get<Evidence>('30-day.json'), get<Evidence>('stress-week.json'), get<Enf>('enf-whu.json'), get<Gecco>('gecco.json'),
  get<Ablations>('ablations.json'), get<Sweeps>('sweeps.json'),
]);
const $ = (id: string) => document.getElementById(id)!;

/** One run's verdict on one problem: the winner by the problem's direction, or null when the run has no result (`note` says why). */
const verdict = (e: Evidence, p: Problem, note = '') => {
  const d = e.policies.directorate?.[p.id], s = e.policies.stratum?.[p.id];
  if (note || !d || !s || noEvent(p.id, SCRIPTS[e.script]?.events ?? [], e.days * 86400)) return { note, d, s, w: null };
  return { note, d, s, w: winner(p.better, d.final.mean, s.final.mean) };
};
const said = (w: string | null) => (w === 'tie' ? 'a tie' : `${w} better`);

// What each stress-week loss means, in words the rows do not print.
const AGAINST: Partial<Record<Problem['id'], string>> = { p01: 'the warning gain is gone', p13: "STRATUM's verdict is in the wrong band in every round", p14: 'nothing lighter proven' };
/** STRATUM's lead over the Directorate as a share of the Directorate's figure, or null when there is none to shrink. */
const lead = (e: Evidence | null, p: Problem) => {
  const d = e?.policies?.directorate?.[p.id]?.final.mean, s = e?.policies?.stratum?.[p.id]?.final.mean;
  return d && s !== undefined && winner(p.better, d, s) === 'STRATUM' ? Math.abs(d - s) / Math.abs(d) : null;
};
/** A stress-week win that lost a seven-day zero or most of a seven-day lead (the docs/coverage.md rule for "against STRATUM"). */
function shrunk(p: Problem): string {
  const was = lead(seven, p), now = lead(stress, p);
  if (was === null || now === null) return '';
  if (seven!.policies.stratum?.[p.id]?.final.mean === 0 && stress!.policies.stratum![p.id]!.final.mean > 0) return 'STRATUM still better, but its seven-day zero is gone';
  return now < was / 2 ? `STRATUM still better, but its lead shrinks from ${Math.round(was * 100)}% to ${Math.round(now * 100)}%` : '';
}
const stressNote = (p: Problem) => (STRESS_NOTE[p.id]?.startsWith('against') ? STRESS_NOTE[p.id]! : shrunk(p));

// The seven-day week as the cards score it: problem 9's small outbreak is noise there (its 30-day run scores it).
const scored = seven?.policies ? PROBLEMS.map((p) => ({ p, ...verdict(seven, p, p.id === 'p09' ? NOISE : '') })).filter((x) => x.w) : [];
const won = scored.filter((x) => x.w === 'STRATUM');
// Every stress-week row STRATUM does not win, or wins with its zero or most of its lead gone.
const lost = stress?.policies ? PROBLEMS.map((p) => ({ p, ...verdict(stress, p, stressNote(p)) }))
  .filter((x) => x.d && x.s && (x.note || (x.w && x.w !== 'STRATUM'))) : [];

/** A stat tile: the number, one line of what it is, short lines under it; `folded` lines (what it is against and what it
 *  is used for) go in a closed disclosure, so the strip stays short. */
const tile = (big: string, label: string, src: Label, more: string[] = [], folded: string[] = []) =>
  `<li class="tile"><p class="t-num">${big}</p><p class="t-label">${label}</p>${more.map((m) => `<p class="small">${m}</p>`).join('')}`
  + (folded.length ? `<details class="small"><summary>${folded.some((m) => m.startsWith('<b>Against us')) ? 'Against us, and what it is used for' : 'What it is used for'}</summary>${folded.map((m) => `<p>${m}</p>`).join('')}</details>` : '')
  + `${chip(src)}</li>`;
const ruled = scored.filter((x) => SET_BY_RULE.includes(x.p.id) && x.w === 'STRATUM').length;
$('summary').innerHTML = [
  seven?.policies ? tile(`${won.length} of ${scored.length}`, `problems where STRATUM did better than the Directorate's rule in the seven-day week, ${seven.seeds.length} seeds`, 'SIMULATED',
    [`In ${ruled} of them the Directorate's figure is set by its stated rule (no warnings, a fixed verdict, the 06:00 bulletin), so the gap shows the mechanism, not a measured gain.`,
      "Problem 9's outbreak is too small to score in a week: <a href=\"#problem-9\">its 30-day run</a> scores it."]) : '',
  stress?.policies ? tile(String(lost.length), `results <a href="#against">against us</a> in the stress week, a week built to find where STRATUM loses, ${stress.seeds.length} seeds`, 'SIMULATED') : '',
  seven ? tile(String(seven.seeds.length), 'seeds behind every District 7 result: the same week run with that many different random draws, as means with 95% intervals', 'SIMULATED') : '',
].join('');

// Real data: the phone test (LIVE, docs/device-results.md, Part K) and the two public datasets (REPLAY), each with what it checks and its result against us.
const real = [tile('10 of 10', 'family OKs checked against the family key by the District 7 gateway at 1 m, and 10 of 10 at 3 m, on a Galaxy Z Fold 7 (Nov 20 2026)', 'LIVE',
  [`${cap(fewTrials(10))} at each distance.`], ['Used for: problems 7 and 8, messages and families by sound.'])];
if (enf) {
  const w = enf.withHum, t = enf.tiers.absolute;
  real.push(tile(`${w.clipMedians.medianMHz} mHz`, `typical error of the hum tracker on ${w.clips} recordings of a real 50 Hz grid (ENF-WHU; the median of each recording's median error, lower is better)`, 'REPLAY',
    [], [`<b>Against us:</b> ${t.falseEntriesPerHour} false warnings an hour of tiers shown, and NO HUM on ${pct(w.noHumShare)} of readings that had hum.`,
      'Used for: problem 1, the hum tracker and its tiers on a real grid. The Hollow runs at 400 Hz, so take it as a guide.']));
}
const gq = gecco?.results[gecco.headline], gk = gecco?.results.picked;
if (gq && gk) {
  const h = gq.heldOut, m = gk.heldOut;
  // The declared headline set first (gecco.json's headline: all quality sensors), then the set picked on the first half.
  real.push(tile(`${h.caught} of ${h.events}`, `water-quality events caught in the held-out half of GECCO 2018 by all ${gq.kinds.length} quality sensors, at precision ${h.precision.toFixed(3)} (${Math.round(h.falseAlarmsPerWeek)} false alarms a week)`, 'REPLAY',
    h.caught === h.events ? [`${cap(fewTrials(h.events, 'miss rate', 'events'))}.`] : [], [
      `<b>Against us:</b> at precision ${h.precision.toFixed(3)}, most of its alarms are false. ${cap(kindsOf(gk.kinds))}, chosen on the first half, catch ${m.caught} of ${m.events} at precision ${m.precision.toFixed(2)} (${m.falseAlarmsPerWeek.toFixed(2)} false alarms a week), but caught only ${gk.firstHalf.caught} of ${gk.firstHalf.events} on the first half.`,
      "Used for: problem 4, Witness's change detector on real drinking-water data."]));
}
$('real').innerHTML = real.join('');

// The glance: the seven-day week as one dumbbell row per problem (each row prints its verdict), and the same as a table.
const week = PROBLEMS.map((p) => {
  const d = seven?.policies?.directorate?.[p.id], s = seven?.policies?.stratum?.[p.id];
  const none = !seven || !d || !s ? 'not yet run' : noEvent(p.id, SCRIPTS[seven.script]?.events ?? [], seven.days * 86400);
  return { p, d, s, none };
});
$('dumbbells').innerHTML = week.map(({ p, d, s, none }) =>
  dumbbell(p, none ?? { d: d!.final.mean, s: s!.final.mean, unit: s!.unit }, p.id === 'p09' && !none ? `${NOISE}: card 9 has the 30-day run` : '')).join('');
$('table').innerHTML = `<table><thead><tr><th scope="col">Problem</th><th scope="col">Directorate</th><th scope="col">STRATUM</th><th scope="col">Better</th></tr></thead><tbody>`
  + week.map(({ p, d, s, none }) => `<tr><th scope="row">${num(p)}. ${p.title}<br><span class="muted">${dir(p)}</span></th>`
    + (none ? `<td colspan="3">${none}</td>` : `<td>${show(d!.final.mean, d!.unit)}</td><td>${show(s!.final.mean, s!.unit)}</td><td>${p.id === 'p09' ? NOISE : winner(p.better, d!.final.mean, s!.final.mean)}</td>`) + '</tr>').join('')
  + '</tbody></table>';

$('losses').innerHTML = stress?.policies ? lost.map((x) => {
  const b = x.s!.beside?.breaches?.mean; // p14: the planned trial's breaches, the cost the tie hides
  return `<li>${card(x.p)} (${dir(x.p)}): Directorate ${show(x.d!.final.mean, x.d!.unit)}, STRATUM ${show(x.s!.final.mean, x.s!.unit)}; ${x.note || said(x.w)}${AGAINST[x.p.id] ? `, ${AGAINST[x.p.id]}` : ''}${b ? `, ${b} breaches in the planned trial under STRATUM (Directorate ${x.d!.beside?.breaches?.mean ?? 0})` : ''}</li>`;
}).join('') : '<li>The stress-week evidence file was not found: run npm run harness -- --seeds 20 --script stress-week.</li>';

/** A card's one-line verdict: the run that scores it, then the stress week. */
function verdictLine(p: Problem): string {
  const main = p.id === 'p09' ? thirty : seven, name = p.id === 'p09' ? '30-day run' : 'Seven-day week';
  const one = (e: Evidence | null, note = '') => {
    if (!e?.policies) return '';
    const x = verdict(e, p, note);
    return x.note || (x.w ? said(x.w) : noEvent(p.id, SCRIPTS[e.script]?.events ?? [], e.days * 86400) ?? 'not yet run');
  };
  return [main && `${name}: <b>${one(main)}</b>`, stress?.policies && `stress week: <b>${one(stress, STRESS_NOTE[p.id] === NOISE ? NOISE : stressNote(p))}</b>`].filter(Boolean).join('; ');
}
/** A card's mini dumbbell, from the run that scores it. */
function mini(p: Problem): string {
  const e = p.id === 'p09' ? thirty : seven, d = e?.policies?.directorate?.[p.id], s = e?.policies?.stratum?.[p.id];
  if (!e || !d || !s) return dumbbell(p, 'not yet run', '', true);
  const none = noEvent(p.id, SCRIPTS[e.script]?.events ?? [], e.days * 86400);
  return dumbbell(p, none ?? { d: d.final.mean, s: s.final.mean, unit: s.unit }, '', true);
}
const problem = (p: Problem) => `<li class="card" id="problem-${num(p)}" data-id="${p.id}">
  <h4>${num(p)}. ${p.title}</h4>
  <p class="tiers">${badges(p.tier).map((b) => `<span class="badge">${b}</span>`).join(' ')} <span class="small muted">${p.tier}</span></p>
  <p class="verdict small">${verdictLine(p)}</p>
  <p class="small muted">${dir(p)}</p>
  ${mini(p)}
  <details class="small"><summary>Mechanism, figures and label</summary>
  <p><b>The brief:</b></p><blockquote>${BRIEF[p.id].asks}</blockquote>
  <p><b>On screen:</b> ${BRIEF[p.id].onScreen}.</p>
  ${replay(p.id, enf, gecco)}
  <p><b>Mechanism:</b> ${p.mechanism}</p>
  <p><b>Metric:</b> ${dir(p)}</p>
  <table>
    <thead><tr><th scope="col">District 7 ${chip('SIMULATED')}</th><th scope="col">Directorate</th><th scope="col">STRATUM</th></tr></thead>
    <tbody>${rows(p)}</tbody>
  </table>
  <p class="label"><b>Label:</b> ${p.labels}</p>
  </details>
</li>`;
$('groups').innerHTML = GROUPS.map((g, i) => `<section class="group" aria-labelledby="group-${i}"><h3 id="group-${i}">${g.verb}</h3>`
  + `<p class="small">${g.what}. Problem${g.ids.length > 1 ? 's' : ''} ${g.ids.map((id) => PROBLEMS.findIndex((p) => p.id === id) + 1).join(', ')}.</p>`
  + `<ul class="cards">${g.ids.map((id) => problem(PROBLEMS.find((p) => p.id === id)!)).join('')}</ul></section>`).join('');
// The flat list, in the brief's order: every card one link away, with its verdict.
$('matrix').innerHTML = PROBLEMS.map((p) => `<li>${card(p)}: ${verdictLine(p).replace(/<\/?b>/g, '')}</li>`).join('');

$('rules').insertAdjacentHTML('beforeend', rules());
$('engines').innerHTML = ablations?.conditions ? engines(ablations)
  : '<p class="small">The ablation file was not found: run npm run harness:ablations -- --seeds 20.</p>';
$('sweeps').innerHTML = sweeps?.sweeps ? sweeps.sweeps.map((w) => sweep(w, sweeps.seeds.length)).join('')
  + (sweeps.skipped?.length ? `<p class="small">Not run, because each needs a model constant changed rather than the script: ${sweeps.skipped.map((k) => k.why).join(' ')}</p>` : '')
  : '<p class="small">The sweep file was not found: run npm run harness:sweeps -- --seeds 20.</p>';
// The dumbbell labels' places (charts.ts leaves them in data-x: a strict CSP blocks style attributes in markup).
for (const v of document.querySelectorAll<HTMLElement>('.db-v[data-x]')) v.style.setProperty('--x', v.dataset.x!);

// On a phone the section nav scrolls sideways, and the browser leaves a focused link cut off at its edge: show it whole.
$('sections').addEventListener('focusin', (e) => (e.target as Element).scrollIntoView({ block: 'nearest', inline: 'nearest' }));

// A link to a card (glance, against us, the flat list, engines) opens its folded body.
const openCard = (h: string) => { if (/^#problem-\d+$/.test(h)) document.querySelector(`${h} details`)?.setAttribute('open', ''); };
openCard(location.hash); addEventListener('hashchange', () => openCard(location.hash));
// A link to a card the reader closed leaves the hash unchanged (no hashchange), so the click opens it too.
addEventListener('click', (e) => openCard((e.target as Element).closest?.('a')?.getAttribute('href') ?? ''));
$('status').textContent = [
  seven ? '' : 'The seven-day evidence file was not found: run npm run harness -- --seeds 20.',
  timedOut.length ? `Timed out loading ${timedOut.join(', ')}: reload to try again.` : '',
].filter(Boolean).join(' ');
// Arriving on an address with a section or card: the browser jumped before the evidence filled the page, so jump again.
if (/^#[\w-]+$/.test(location.hash)) document.querySelector(location.hash)?.scrollIntoView();
