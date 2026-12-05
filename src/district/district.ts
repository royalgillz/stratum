// District 7 page (docs/plan.md "Architecture"): the SIMULATED week from the worker drawn under both rules side by side,
// a timeline with jumps, the hum emitter, and the gateway that turns a real phone's OK, heard by the microphone, into a
// LIVE board entry. Outside src/core.
import { digestPayload, encode, TYPES } from '../core/packet/codec.ts';
import { siteTotals, STALE_AFTER, tally } from '../core/tally/tally.ts';
import { publicKeys } from '../core/packet/keys.ts';
import { sevenDay } from '../core/scenario/seven-day.ts';
import { stressWeek } from '../core/scenario/stress-week.ts';
import { openMic } from '../audio/mic.ts';
import { createModem } from '../audio/modem.ts';
import { icon } from '../shared/icons.ts';
import { isIphoneWeb, setAudioType } from '../shared/platform.ts';
import { GLYPH } from '../shared/tiercard.ts';
import { createGateway, heardAt, needText, rankNeeds, reportText, totalText } from './gateway-en.ts';
import { DEMO, levelRows, mapSvg, RULE, VIEWBOX, type Rule } from './map.ts';
import { LEVEL_NAMES, SECTOR_NOTES } from './names.ts';
import { badges, NOISE, PROBLEMS, show, ZERO_BY_RULE } from './problems.ts';
import { counted, lead, scored, type Cell, type LedgerRow, type MarkerId, type ScriptName, type Snapshot, type ToWorker } from './snapshot.ts';
import { BANDS } from '../core/adapters/p13.ts';
// The 3D view, the chain checks and the packet inspector: kept apart from the page's own imports above.
import { airTimeMs } from '../audio/modem.ts';
import { createDecoder, payloadDigest } from '../core/packet/codec.ts';
import { esc } from '../shared/tiercard.ts';
import { say } from './district-text.ts';
import { placeGiven, type Hearing } from './gateway.ts';
import { split } from './inspector.ts';
import { createIso, dragTurns } from './iso.ts';
import type { LedgerCopy, View } from './snapshot.ts';
import { audit, biggestGap, casesPerOfficial, tamper } from './trust.ts';

const RULES = ['directorate', 'stratum'] as const;
const NOTES: Record<ScriptName, string> = {
  'seven-day': 'Seven-day week: the scripted week of the demo, with seed-varied event times and sizes.',
  'stress-week': "Stress week: built so STRATUM also loses. Supply falls below every life floor for a day, four levels lose their farms, and three of five surface crews lie. Expect STRATUM to lose on surface truth, its heat person-hours to rise far above the seven-day week's, everyone to fall below the food floor once the shared stores run out, and its trials to prove nothing lighter than the Directorate's (a tie on problem 14).",
};
const SCRIPTS = { 'seven-day': sevenDay, 'stress-week': stressWeek };
const DEMO_ID = sevenDay.demo.id;
const letter = (sector: number) => String.fromCharCode(65 + sector);
/** A packet's place in words: level 0 with sector 0 is place 0, which the sender did not give (PKT-012). */
const placeText = (p: { level: number; sector: number }) => (placeGiven(p) ? say('place', { level: p.level, sector: letter(p.sector) }) : say('placeNone'));

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
const send = (m: ToWorker) => worker.postMessage(m);
const query = new URLSearchParams(location.search);
if (query.has('speed')) send({ type: 'speed', n: Math.max(1, Number(query.get('speed')) || 1) }); // test knob: CI plays the week in seconds
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

let shown: Rule = 'directorate', snap: Snapshot | null = null, level = 0; // level 0: no level panel

const hhmm = (sec: number) => `${String(Math.floor(sec / 3600) % 24).padStart(2, '0')}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}`;
const worldTime = (t: number) => `day ${Math.floor(t / 86400) + 1}, ${hhmm(t)}`;
const put = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; }; // live regions speak only on change
const html = (el: HTMLElement, s: string) => { if (el.dataset.html !== s) { el.innerHTML = s; el.dataset.html = s; } }; // the browser re-serialises markup, so compare our own string

// District 7 plays on load (DU23), as a preview: the Play button keeps its name, and the first key press, touch or focus
// move stops it for good (rule 9). Not under reduced motion, in a hidden tab, or with a test knob (a fixed start).
let auto = !query.has('test') && !query.has('speed') && !reduce.matches && document.visibilityState === 'visible';
let settling = false; // the preview stopped, the worker has not said so yet: the button still reads Play
const stopAuto = () => {
  if (!auto) return;
  auto = false;
  settling = true;
  send({ type: 'pause' });
};
for (const ev of ['pointerdown', 'keydown', 'focusin']) addEventListener(ev, stopAuto, { capture: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) stopAuto(); });
if (auto) send({ type: 'play' });

// Run controls
let playLabel = 'Play', userPlaying = false;
$('play').onclick = () => send({ type: playLabel === 'Pause' ? 'pause' : 'play' });
// rng.ts takes the seed as 32 bits: clamp to that, and show the seed the run uses.
const seedIn = () => {
  const box = $<HTMLInputElement>('seed'), n = Math.min(4294967295, Math.max(1, Math.floor(Number(box.value)) || 1));
  box.value = String(n);
  return n;
};
const restart = (script?: ScriptName) => { sought = null; forgetChecks(true); send({ type: 'restart', seed: seedIn(), script }); };
$('restart').onclick = () => restart();
$('step').onclick = () => send({ type: 'step' });
$<HTMLSelectElement>('lapse').onchange = (e) => send({ type: 'lapse', n: Number((e.target as HTMLSelectElement).value) });
for (const k of ['seven-day', 'stress-week'] as const) $(`script-${k}`).onclick = () => restart(k);
for (const p of RULES) {
  $(`show-${p}`).onclick = () => {
    if (shown !== p) forgetChecks(false);
    shown = p;
    for (const q of RULES) $(`show-${q}`).setAttribute('aria-pressed', String(q === p));
    if (snap) render(snap);
  };
}

// The overflow menu: Seed and Sound on a wide screen; on a phone also Step, Speed and Week. It opens in the flow of the page.
const bar = $('bar'), more = $('more');
more.insertAdjacentHTML('afterbegin', icon('settings', 20));
const openMore = (on: boolean) => { bar.classList.toggle('open', on); more.setAttribute('aria-expanded', String(on)); };
more.onclick = () => openMore(!bar.classList.contains('open'));
// The bar's height for district.css (--bar-h): focus and jumps land below it. Set through the CSSOM, which the CSP allows.
new ResizeObserver(() => document.documentElement.style.setProperty('--bar-h', `${bar.offsetHeight}px`)).observe(bar);
bar.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bar.classList.contains('open')) { openMore(false); more.focus(); } });

const glossary = $<HTMLDialogElement>('glossary');
$('glossary-open').onclick = () => glossary.showModal();

// Timeline: a native range in world hours, so arrow keys step an hour and Home and End go to the ends; Page Up and Page
// Down jump between the marks. A jump fast-forwards in the worker; a REAL TIME act is landed on at its start.
const scrub = $<HTMLInputElement>('scrub');
let dragging = false, sought: number | null = null; // a seek the worker has not answered yet: a snapshot from before it must not move the thumb back
const seek = (t: number) => { sought = t; send({ type: 'seek', to: t, play: userPlaying }); };
scrub.addEventListener('pointerdown', () => { dragging = true; });
scrub.addEventListener('input', () => put($('scrubText'), worldTime(Number(scrub.value) * 3600)));
scrub.addEventListener('change', () => { dragging = false; seek(Number(scrub.value) * 3600); });
scrub.addEventListener('keydown', (e) => {
  if (!snap || (e.key !== 'PageUp' && e.key !== 'PageDown')) return;
  e.preventDefault();
  const from = sought ?? snap.ff ?? snap.views.directorate.t, ms = snap.markers;
  const m = e.key === 'PageUp' ? ms.find((x) => x.at > from) : ms.filter((x) => x.at < from).at(-1);
  if (m) seek(m.at);
});
// A jump brings both maps back into view, so the moment it lands on is seen under both rules: at once, not smoothly (a
// smooth scroll was cut short while the seek redrew the page in WebKit), and again once the seek's first frame is drawn.
let landing = false;
const showMaps = () => $('maps').scrollIntoView({ block: 'start' });
const jump = (to: MarkerId) => {
  sought = null;
  landing = true;
  send({ type: 'seek', to, play: true });
  showMaps();
};
// Two copies of the cut jump: in the sticky bar on a wide screen (above the fold at 1366 x 768), under the timeline on a phone.
for (const id of ['jump-cut', 'jump-bar']) $(id).onclick = () => jump('cut');
$('jump-first').onclick = () => jump('first');

// Levels: one level under both rules, from a button or a click on the level in either map.
const levels = document.querySelector<HTMLElement>('.levels')!;
levels.insertAdjacentHTML('beforeend', LEVEL_NAMES.map((n, i) => `<button id="lv-${i + 1}" aria-pressed="false" aria-label="L${i + 1} ${n}">L${i + 1}</button>`).join(''));
const pick = (l: number) => {
  level = level === l ? 0 : l;
  for (let i = 1; i <= 6; i++) $(`lv-${i}`).setAttribute('aria-pressed', String(i === level));
  if (snap) render(snap);
  drawIso();
  if (level) $('levelPanel').scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
};
for (let i = 1; i <= 6; i++) $(`lv-${i}`).onclick = () => pick(i);
$('maps').addEventListener('click', (e) => {
  const g = (e.target as Element).closest<SVGGElement>('[data-level]');
  if (g) pick(Number(g.dataset.level));
});
put($('levelNames'), LEVEL_NAMES.map((n, i) => `L${i + 1} ${n}`).join(', '));
for (const r of RULES) $(`map-${r}`).setAttribute('viewBox', VIEWBOX);

// Map | 3D (iso.ts). The 2D maps are the default and the accessible source: in 3D they leave the screen but not the
// accessibility tree, and an aria-hidden canvas per rule takes each one's place, both turned together.
const iso = createIso(RULES.map((r) => $<HTMLCanvasElement>(`iso-${r}`)));
let in3d = false;
function setView(on3d: boolean) {
  in3d = on3d;
  $('view-map').setAttribute('aria-pressed', String(!on3d));
  $('view-3d').setAttribute('aria-pressed', String(on3d));
  $('maps').classList.toggle('in3d', on3d);
  for (const r of RULES) $(`iso-${r}`).hidden = !on3d;
  $('isoCtl').hidden = !on3d;
  iso.show(on3d);
  drawIso();
}
$('view-map').onclick = () => setView(false);
$('view-3d').onclick = () => setView(true);
const surfaceLine = (v: View) => (v.surface === 'unknown' ? say('iso.surfaceNone') : say('iso.surface', { band: v.surface }));
function drawIso() {
  if (!in3d || !snap) return;
  const s = snap;
  iso.draw(RULES.map((r) => ({ cells: s.views[r].cells, tier: s.views[r].tier, surface: surfaceLine(s.views[r]), level, demo: DEMO })));
  put($('isoView'), say('iso.view', { n: iso.view + 1 }));
}
/** Turns the view: right moves its near side to the right, as a drag to the right does; left the other way. */
const turn = (right: number) => { iso.turn(-right); drawIso(); };
$('turn-left').onclick = () => turn(-1);
$('turn-right').onclick = () => turn(1);
// Q and E act only while a control of the view has focus: a one-letter shortcut never fires from elsewhere (WCAG 2.1.4).
for (const id of ['view', 'isoCtl']) {
  $(id).addEventListener('keydown', (e) => {
    const d = ({ q: -1, e: 1 } as Record<string, number>)[e.key.toLowerCase()];
    if (!in3d || !d || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    turn(d);
  });
}
// A drag sideways turns to the nearest view (never a free camera); a tap picks the level under it, as on the 2D map.
RULES.forEach((r, i) => {
  const cv = $<HTMLCanvasElement>(`iso-${r}`);
  let from: number | null = null;
  cv.addEventListener('pointerdown', (e) => { from = e.clientX; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointercancel', () => { from = null; });
  cv.addEventListener('pointerup', (e) => {
    if (from === null) return;
    const dx = e.clientX - from, n = dragTurns(dx);
    from = null;
    if (n) return turn(n);
    const s = Math.abs(dx) < 8 ? iso.at(i, e.offsetX, e.offsetY) : -1;
    if (s >= 0) pick(Math.floor(s / 4) + 1);
  });
});

// Tabs (WAI-ARIA, automatic activation): Results, Ledger, Phones in this room.
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];
const select = (tab: HTMLButtonElement, focus = false) => {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')!).hidden = !on;
  }
  if (tab.id === 'tab-ledger') void caseRatio();
  if (focus) tab.focus();
};
tabs.forEach((t, i) => {
  t.onclick = () => select(t);
  t.onkeydown = (e) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    select(tabs[(to + tabs.length) % tabs.length]!, true);
  };
});

// The results table: one row per problem, built once; render fills the two figures, so a focused row stays put.
$('metrics').innerHTML = PROBLEMS.map(({ id, title, tier, metric, better }, i) =>
  `<tr id="row-${id}"><th scope="row" tabindex="-1"><b>${i + 1}. ${title}</b><br><span class="metric">${metric}</span>${id === 'p09' ? `<br><b>${NOISE}, see the 30-day run in the coverage matrix</b>` : ''}`
  + `<br><span class="small muted">${better} is better · figure: SIMULATED · Tier: ${badges(tier).map((b) => `<span class="badge">${b}</span>`).join(' ')}</span></th><td></td><td></td></tr>`).join('');
$('chips').innerHTML = PROBLEMS.map(({ id, title }, i) => `<li><button class="pchip" data-id="${id}" aria-label="${i + 1}. ${title}: not scored yet"><span class="ok-ic" aria-hidden="true"></span>${i + 1}</button></li>`).join('');
$('chips').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.pchip');
  if (!b) return;
  select($<HTMLButtonElement>('tab-results'));
  const th = $(`row-${b.dataset.id}`).querySelector('th')!;
  th.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' }); // iOS has no 'center'
  th.focus({ preventScroll: true });
});

// The ledger panel: what each kind measures, in plain words; a kind not listed shows its own name.
const KINDS: Record<string, string> = {
  'water.toc': 'Tap water, organic carbon (mg/L)', cases: 'Outbreak cases', 'cases.both': 'Cases on both lists',
  'surface.band': 'Surface verdict (band)', 'surface.co': 'Surface carbon monoxide (ppm)', 'surface.o3': 'Surface ozone (ppm)', 'surface.so2': 'Surface sulfur dioxide (ppm)',
};
const band = (k: string) => k === 'surface.band';
const num = (k: string, x: number | undefined) => (x === undefined ? 'none' : band(k) ? BANDS[x] ?? String(x) : Number.isInteger(x) ? x.toLocaleString() : x.toFixed(2));
/** A ledger place in words: a level by number and name, level 0 as not given (PKT-012), any other place unnamed. */
const placeOf = (where: string) => {
  const l = /^L(\d)$/.exec(where)?.[1];
  return l === undefined ? '' : l === '0' ? `, ${say('placeNone')}` : `, level ${l} (${LEVEL_NAMES[Number(l) - 1]})`;
};
const what = (kind: string, where: string) => `${KINDS[kind] ?? kind}${placeOf(where)}`;
function ledgerRow({ kind, where, measured: m, official: o }: LedgerRow) {
  const d = m === undefined || o === undefined ? 'none' : `${m - o > 0 ? '+' : ''}${band(kind) ? `${m - o} band${Math.abs(m - o) === 1 ? '' : 's'}` : num(kind, m - o)}`;
  const top = published?.rule === shown && published.kind === kind && published.where === where; // the gap the sound published
  return `<tr${top ? ' class="gap-top"' : ''}><th scope="row">${esc(what(kind, where))}${top ? `<br><b class="small">${say('pub.row')}</b>` : ''}<br><span class="small muted">SIMULATED</span></th><td class="measured">${num(kind, m)}</td><td class="official">${num(kind, o)}</td><td>${d}</td></tr>`;
}

const tierWord = (t: string) => `<span class="tier t-${t}"><span aria-hidden="true">${GLYPH[t as keyof typeof GLYPH]}</span> ${t}</span>`;
const both = (f: (r: Rule) => string) => RULES.map((r) => `<span class="who">${RULE[r]}</span> ${f(r)}`).join('<br>');

function render(s: Snapshot) {
  const v = s.views[shown], moving = s.ff !== null || s.finding !== null;
  if (settling && !s.playing) settling = false;
  userPlaying = s.playing && !auto && !settling;
  // While a jump moves, Play means "keep playing when it lands"; the preview keeps the name Play.
  playLabel = moving ? 'Play' : userPlaying ? 'Pause' : s.done ? 'Week ended' : 'Play';
  put($('play'), playLabel);
  if (s.done && document.activeElement === $('play')) $('restart').focus(); // a disabled button drops focus to the page
  $<HTMLButtonElement>('play').disabled = s.done && !moving;
  // The level-5 act's cut is the Directorate's: STRATUM trims instead.
  const title = s.act.title + (shown === 'stratum' && s.act.title.startsWith('Level 5 goes dark') ? ' (Directorate rule)' : '');
  const pace = s.act.mode === 'realtime' ? 'REAL TIME' : `TIME-LAPSE x${(s.act.scale ?? 3600) * s.lapse}`;
  put($('act'), s.finding ? `Finding ${s.finding}…` : s.ff !== null ? `Fast-forward to ${worldTime(s.ff)}…` : s.done ? 'Week ended · press Restart to replay'
    : `${title} · ${pace}${s.playing ? (auto ? ' · playing on its own: any key or tap stops it' : '') : ' · paused'}`);
  // Why the clock slows: a REAL TIME act plays the sag at the pace a phone hears it (docs/plan.md "Two clocks").
  const acts = SCRIPTS[s.script].acts, next = acts[acts.findIndex((a) => a.atH === s.act.atH) + 1];
  const why = $('actWhy');
  why.hidden = s.done || moving || s.act.mode !== 'realtime';
  put(why, why.hidden ? '' : `REAL TIME: the hum sags at the pace a real phone nearby hears it, so the world clock runs one second per second here.${next ? ` The time-lapse resumes after ${Math.round((next.atH - s.act.atH) * 3600)} s.` : ''}`);
  const clock = $('clock');
  clock.dataset.t = String(v.t);
  put(clock, `World time ${s.done ? `end of day ${SCRIPTS[s.script].days}` : worldTime(v.t)} · grid ${v.f.toFixed(3)} Hz, ${v.tier} · ${RULE[shown]} rule, seed ${s.seed} · SIMULATED`);
  for (const k of ['seven-day', 'stress-week']) $(`script-${k}`).setAttribute('aria-pressed', String(k === s.script));
  put($('scriptNote'), NOTES[s.script]);

  // Both maps at the same world time; the rule shown in the panels below is outlined.
  for (const r of RULES) {
    const { svg, label } = mapSvg(s.views[r], r, s.script === 'seven-day'); // the sector notes hold for the seven-day week only
    html($(`map-${r}`), svg);
    $(`map-${r}`).setAttribute('aria-label', label);
    put($(`risk-${r}`), s.views[r].atRisk.toLocaleString('en-US'));
    $(`fig-${r}`).classList.toggle('shown', r === shown);
  }

  // Timeline
  const end = SCRIPTS[s.script].days * 24;
  scrub.max = String(end);
  if (sought !== null && (s.ff === sought || v.t === sought)) sought = null;
  if (!dragging) scrub.value = String(Math.floor((sought ?? s.ff ?? v.t) / 3600));
  const here = s.markers.find((m) => m.at === v.t);
  scrub.setAttribute('aria-valuetext', `${worldTime(v.t)}${here ? `, ${here.label}` : ''}`);
  if (!dragging) put($('scrubText'), worldTime(v.t));
  const ticks = $('ticks'), key = `${end} ${s.markers.map((m) => m.t).join()}`;
  if (ticks.dataset.key !== key) { // positions set through the CSSOM, which a strict style-src allows (an inline style attribute it would block)
    ticks.dataset.key = key;
    ticks.replaceChildren(...s.markers.map((m) => {
      const el = Object.assign(document.createElement('span'), { className: `tick ${m.id === 'first' || m.id === 'cut' ? m.id : 'ev'}`, title: `${worldTime(m.t)}: ${m.label}` });
      el.style.left = `${(m.t / 3600 / end) * 100}%`;
      return el;
    }));
  }
  const cut = s.markers.find((m) => m.id === 'cut');
  for (const id of ['jump-cut', 'jump-bar']) put($(id), cut ? `Jump to the day-${Math.floor(cut.t / 86400) + 1} cut` : 'Jump to the cut');

  // Level panel
  const panel = $('levelPanel');
  panel.hidden = !level;
  if (level) {
    put($('levelTitle'), `L${level} ${LEVEL_NAMES[level - 1]}, both rules at ${worldTime(v.t)}`);
    html($('levelRows'), levelRows(s.views, level).map(([w, d, x]) => `<tr><th scope="row">${w}</th><td>${d}</td><td>${x}</td></tr>`).join(''));
    const notes = s.script === 'seven-day' ? [0, 1, 2, 3].flatMap((i) => SECTOR_NOTES[(level - 1) * 4 + i] ? [`Sector ${letter(i)}: ${SECTOR_NOTES[(level - 1) * 4 + i]}.`] : []) : [];
    put($('levelNotes'), notes.join(' '));
  }

  // KPI strip: the same three figures under both rules, SIMULATED
  const count = (r: Rule, k: (c: Cell) => boolean) => s.views[r].cells.filter(k).length;
  html($('kpi-grid'), both((r) => tierWord(s.views[r].tier)));
  html($('kpi-power'), both((r) => `<b>${count(r, (c) => c.served === 0)}</b> dark, <b>${count(r, (c) => c.served > 0 && c.served < 0.999)}</b> trimmed`));
  html($('kpi-water'), both((r) => `<b>${count(r, (c) => c.unsafe)}</b> of 24`));

  // The lead sentence (not a live region) and the scored chips
  put($('lead'), `${lead(s.views, shown)} SIMULATED`);
  // Problem 9 is never counted in a week (noise); a scored chip is a plain dot, not a check: scored is not won.
  const done = new Set<string>(counted(v).map((p) => p.id)), noise = scored(v).some((p) => p.id === 'p09');
  put($('scoredN'), `${done.size} of 15`);
  for (const b of document.querySelectorAll<HTMLElement>('.pchip')) {
    const id = b.dataset.id!, on = done.has(id), i = PROBLEMS.findIndex((p) => p.id === id);
    const state = on ? 'scored' : id === 'p09' && noise ? "not counted, a week's outbreak is noise" : 'not scored yet';
    if (b.getAttribute('aria-label') !== `${i + 1}. ${PROBLEMS[i]!.title}: ${state}`) {
      b.classList.toggle('on', on);
      b.setAttribute('aria-label', `${i + 1}. ${PROBLEMS[i]!.title}: ${state}`);
      b.querySelector('.ok-ic')!.textContent = on ? '●' : '';
    }
  }

  // The columns never swap: Directorate left, STRATUM right; the rule shown is marked.
  $('results').dataset.shown = shown;
  for (const p of RULES) html($(`head-${p}`), p === shown ? `${RULE[p]} <b>(shown)</b>` : RULE[p]);
  for (const { id } of PROBLEMS) {
    const row = $(`row-${id}`);
    RULES.forEach((p, i) => {
      const x = s.views[p], r = x.metrics[id], zero = p === 'directorate' && r?.value === 0 && ZERO_BY_RULE[id];
      put(row.children[i + 1] as HTMLElement, x.none[id] ?? (r ? show(r.value, r.unit) + (zero ? ` (${zero})` : '') : 'not yet run'));
    });
  }

  const L = v.ledger;
  html($('ledgerRows'), L.rows.map(ledgerRow).join('') || '<tr><td colspan="4" class="muted">No entries yet. Press Play.</td></tr>');
  const entries = (n: number, what: string) => `${n.toLocaleString()} ${what} entr${n === 1 ? 'y' : 'ies'}`;
  put($('ledgerChain'), `${RULE[shown]} rule: ${entries(L.measured, 'measured')}, ${entries(L.official, 'official')}, each chained to the one before by SHA‑256 · SIMULATED`
    + (L.measured ? '' : ". No measured entries: the head digest is the empty chain's starting value, the same on every run, so it proves nothing yet."));
  html($('digest'), `<b>${L.digest.slice(0, 12)}</b>${L.digest.slice(12)}`);
  // Directorate says, measured: outbreak cases as the STRATUM rule's ledger holds them, whichever rule is shown.
  const cases = s.views.stratum.ledger.rows.find((r) => r.kind === 'cases'), caseText = (n?: number) => (n === undefined ? say('cases.none') : say('cases.n', { n: Math.round(n).toLocaleString() }));
  put($('caseOfficial'), caseText(cases?.official));
  put($('caseMeasured'), caseText(cases?.measured));

  // The family board: each member's latest OK, what changed since the gateway last heard them (LIVE only), and STALE once
  // nothing has come for STALE_AFTER minutes (a LIVE row on the wall clock, a SIMULATED one on the world clock).
  const rows = Object.entries(v.board).map(([member, e]) => {
    const live = e.label === 'LIVE', change = live ? changes.get(Number(member)) : undefined;
    const stale = (live ? Math.floor(Date.now() / 60000) : Math.floor(v.t / 60)) - e.minute >= STALE_AFTER;
    return `<li${stale ? ' class="stale"' : ''}><strong>Member ${member}</strong>: I am OK, ${heardAt(live ? hm(e.minute) : worldTime(e.minute * 60), stale)} · ${placeText(e)} · <span class="chip ${live ? 'live' : 'sim'}">${e.label}</span>${change ? `<div class="change">What changed: ${change}</div>` : ''}</li>`;
  });
  html($('board'), rows.join('') || `<li class="muted">${needs.size ? 'No OK heard from this family yet; its requests are listed below.' : 'Nothing heard from this family yet. Press Listen for phones, in the Heard by sound tile.'}</li>`);
  renderNeeds();

  hum?.set(v.f, soundOn && v.cells[DEMO]!.served > 0); // a dark level hears no hum
}

// The page's own seams: every snapshot the worker posts, and every packet the page hears with what the gateway made of
// it. Each returns the call that stops it.
const snapshotFns = new Set<(s: Snapshot) => void>(), heardFns = new Set<(bytes: Uint8Array, h: Hearing) => void>();
export const onSnapshot = (cb: (s: Snapshot) => void) => (snapshotFns.add(cb), () => void snapshotFns.delete(cb));
export const onHeard = (cb: (bytes: Uint8Array, h: Hearing) => void) => (heardFns.add(cb), () => void heardFns.delete(cb));

worker.onmessage = (e: MessageEvent<Snapshot | { copy: LedgerCopy }>) => {
  if ('copy' in e.data) return tookCopy(e.data.copy);
  // World time going back is a new timeline (a restart, or a seek back, which replays the seed from the start).
  if (snap && e.data.views.directorate.t < snap.views.directorate.t) forgetChecks(true);
  render((snap = e.data));
  for (const f of snapshotFns) f(snap);
  if (landing) requestAnimationFrame(showMaps);
  landing = false;
};
onSnapshot(drawIso);

// The packet inspector: the last packet heard, split byte by byte as a listener without the family's words sees it. Its
// payload opens only when it was sent public, which the public keys alone check.
let listener: ReturnType<typeof createDecoder> | null = null, airMs: Promise<number | null> | null = null;
onHeard((bytes) => void inspect(bytes));
async function inspect(bytes: Uint8Array) {
  if (bytes.length !== 25) return;
  listener ??= createDecoder([], await publicKeys());
  airMs ??= airTimeMs(25).catch(() => null); // the modem's own sound for 25 bytes, measured once
  const r = await listener(bytes, Date.now()), d = 'reject' in r ? null : r, p = d?.payload;
  const open = !d || !p ? null : d.type === TYPES.LEDGER_HEAD ? say('ins.payloadDigest', { digest: payloadDigest(p) })
    : say('ins.payloadOpen', { what: say('ins.payloadWhat', { member: p.member, code: p.code, place: placeText(p), value: p.value }) });
  const bytesOf = (a: number, b: number) => (b - a === 1 ? say('ins.byte', { n: b }) : say('ins.byteRange', { a: a + 1, b }));
  const rows = split(bytes, open).map((f) => `<tr><th scope="row">${f.name}<br><span class="mono">${f.hex}</span><br><span class="small muted">${bytesOf(f.from, f.to)}</span></th>`
    + `<td><b>${say(`ins.${f.listener}`)}</b>: ${esc(f.note)}</td></tr>`).join('');
  const ms = await airMs;
  html($('inspectorBody'), `<table class="ins"><caption>${say('ins.caption')}</caption><thead><tr><th scope="col">${say('ins.fieldHex')}</th>`
    + `<th scope="col">${say('ins.listener')}</th></tr></thead><tbody>${rows}</tbody></table>`
    + (ms === null ? '' : `<p class="small">${say('ins.air', { s: (ms / 1000).toFixed(2) })}</p>`));
}

// Emitter: hum at f and 2f, as judge mode does. In a REAL TIME act f is on the worker's audio clock.
let ctx: AudioContext | null = null, soundOn = false;
let hum: { set(f: number, on: boolean): void } | null = null;
const audio = () => (ctx ??= new AudioContext());
// Web Audio alone is muted by the Silent switch; `playback` plays through it from iOS 17 (not yet tested on an iPhone),
// but WebKit opens no microphone under it: the page plays as `playback` until the gateway listens, then as `auto` (quietly: it says to use a laptop).
const loud = () => { if ($('listen').getAttribute('aria-disabled') !== 'true') setAudioType('playback'); };
let modemP: ReturnType<typeof createModem> | null = null; // one ggwave instance sends and hears, as on the phone
const modem = () => (modemP ??= createModem(audio().sampleRate));

$('sound').onclick = () => {
  soundOn = !soundOn;
  $('sound').setAttribute('aria-pressed', String(soundOn));
  if (!hum) {
    loud();
    const c = audio(); // inside the click: browsers allow sound only after a gesture
    void c.resume();
    const master = new GainNode(c, { gain: 0 });
    master.connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: 1700 })).connect(c.destination); // frequency plan: hum below 1.7 kHz
    const osc = [1, 2].map((h) => {
      const o = new OscillatorNode(c, { frequency: 400 * h });
      o.connect(new GainNode(c, { gain: h === 1 ? 0.03 : 0.06 })).connect(master);
      o.start();
      return o;
    });
    hum = {
      set(f, on) {
        osc.forEach((o, i) => o.frequency.setTargetAtTime(f * (i + 1), c.currentTime, 0.1));
        master.gain.setTargetAtTime(on ? 1 : 0, c.currentTime, 0.05);
      },
    };
  }
  if (snap) render(snap);
};

// Gateway (gateway.ts): the demo family's keys, the real codec, and both runs.
const gateway = createGateway(), { counts, why, reports, needs, changes } = gateway;
async function useWords() {
  put($('wordsErr'), await gateway.useWords($<HTMLInputElement>('words').value, DEMO_ID));
}
const ready = useWords();
$('words').onchange = () => void useWords();

function log(text: string) {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()} · ${text} · LIVE`;
  $('heard').prepend(li);
  while ($('heard').children.length > 20) $('heard').lastElementChild!.remove();
}

// The LIVE tile: what this page has heard by sound. "Packets rejected", never "forgeries": a rejected packet may be
// another family's, damaged in the air, or too old; the tile says which.
let listening = false;
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`;
const renderLive = () => put($('kpi-live'), counts.heard + counts.unverified + counts.rejected + counts.repeats === 0 && !listening
  ? 'Nothing heard yet: listen, then send OK from a phone.'
  : `${n(counts.heard, 'message')} authenticated · ${counts.unverified ? `${counts.unverified} public, unverified · ` : ''}${n(counts.rejected, 'packet')} rejected${why.size ? ` (${[...why].map(([w, k]) => `${k} ${w}`).join(', ')})` : ''} · ${n(counts.repeats, 'repeat')} heard`);
renderLive();

// Heard by sound: every report and public alert, tallied by src/core/tally; this page only renders the rows.
const hm = (minute: number) => new Date(minute * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const nowMinute = () => Math.floor(Date.now() / 60000);
const el = (tag: string, text: string, cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
function renderReports() {
  const rows = tally(reports, nowMinute()).map((t) => {
    const x = reportText(t, hm(t.newest)), li = el('li', '', t.stale ? 'stale' : '');
    li.append(el('strong', x.what), ` · ${x.detail} · `, el('span', 'LIVE', 'chip live'), ...(x.cases ? [el('div', x.cases, 'cases')] : []));
    return li;
  });
  // A report with no place given is in no row (TALLY-008), only in its claim's total for the whole district.
  for (const s of siteTotals(reports)) {
    if (!s.unplaced) continue;
    const li = el('li', '');
    li.append(totalText(s), ' · ', el('span', 'LIVE', 'chip live'));
    rows.push(li);
  }
  if (rows.length) $('reports').replaceChildren(...rows);
}

// Requests ranked by src/district/gateway's rankNeeds (the staff board ranks the same way), each with its wait.
function renderNeeds() {
  const rows = rankNeeds([...needs.values()], nowMinute()).map((x) => {
    const li = el('li', '');
    if (x.urgency) li.append(el('span', `${GLYPH[x.urgency]} `, `tier t-${x.urgency}`)); // the glyph only: needText says RED or AMBER
    li.firstElementChild?.setAttribute('aria-hidden', 'true');
    const change = changes.get(x.member);
    li.append(el('strong', `Member ${x.member}`), `: ${needText(x)}, waiting ${x.waiting} min (sent ${hm(x.minute)}) · ${placeText(x)} · `, el('span', 'LIVE', 'chip live'), ...(change ? [el('div', `What changed: ${change}`, 'change')] : []));
    return li;
  });
  if (rows.length) $('needs').replaceChildren(...rows);
}
// Waits and STALE move with the clock: redraw the LIVE lists each 30 s.
setInterval(() => {
  renderReports();
  if (snap) render(snap);
}, 30_000);

/** The one path every heard packet takes, from the microphone or the test seam: the gateway hears it, the page draws. */
async function heard(bytes: Uint8Array) {
  await ready;
  const r = await gateway.hear(bytes, Date.now());
  for (const f of heardFns) f(bytes, r);
  if (r.counted) renderLive();
  if (r.reported) renderReports();
  if (r.message) {
    send({ type: 'inject', message: r.message });
    if (snap) render(snap);
    else renderNeeds();
  }
  log(r.note);
}

// Busy buttons say so with aria-disabled and ignore taps: a disabled button would drop its focus to the page.
const busy = (b: HTMLElement, on: boolean) => b.setAttribute('aria-disabled', String(on));
const isBusy = (b: HTMLElement) => b.getAttribute('aria-disabled') === 'true';

// Send ledger digest: the shown rule's digest, first 6 bytes, as a public LEDGER_HEAD packet by sound.
const sent: number[][] = []; // test seam: the bytes of each packet played
$('sendDigest').onclick = async () => {
  const btn = $('sendDigest'), status = $('sendStatus'), v = snap?.views[shown];
  if (!v || isBusy(btn)) return;
  if (!v.ledger.measured) return put(status, shown === 'directorate'
    ? "Not sent: the Directorate rule keeps no measured record, only its own figures, so its digest is the empty chain's starting value. Click STRATUM rule at the top, then send."
    : "Not sent: the STRATUM rule has no measured entries yet, so its digest is only the empty chain's starting value. Press Play, wait, then send.");
  busy(btn, true);
  const hexed = v.ledger.digest.slice(0, 12), rule = RULE[shown], run = { rule: shown, seed: snap!.seed, script: snap!.script, no: runNo };
  try {
    loud();
    const c = audio(), resumed = c.resume(); // inside the click: browsers allow sound only after a gesture
    const nonce = crypto.getRandomValues(new Uint32Array(1))[0]! >>> 8; // packet design: a fresh nonce from a secure source
    const bytes = await encode(await publicKeys(), { type: TYPES.LEDGER_HEAD, minute: Math.floor(Date.now() / 60000), nonce, hops: 3, payload: digestPayload(v.ledger.digest) });
    sent.push([...bytes]);
    put(status, `Playing digest ${hexed} of the SIMULATED ${rule} ledger…`);
    await resumed;
    const x = (await modem()).encode(bytes);
    const buf = c.createBuffer(1, x.length, c.sampleRate);
    buf.getChannelData(0).set(x);
    const src = new AudioBufferSourceNode(c, { buffer: buf });
    src.connect(c.destination);
    await new Promise((r) => { src.onended = r; src.start(); });
    put(status, `Sent by sound: digest ${hexed} of the SIMULATED ${rule} ledger. A listening phone shows it in its Family tab inbox.`);
    publish(v, hexed, run);
  } catch {
    put(status, 'Not sent: sound could not play on this device. Try again.');
  }
  busy(btn, false);
};

// The measured record, published: once the digest has played, a receipt names it and the ledger's biggest gap, and that
// row is marked in the table. The Official column stays beside it.
let published: { rule: Rule; seed: number; script: ScriptName; digest: string; kind: string; where: string } | null = null;
function publish(v: View, digest: string, { no, ...run }: { rule: Rule; seed: number; script: ScriptName; no: number }) {
  if (!snap || no !== runNo) return; // restarted or sought back while it played: the receipt was the old timeline's
  const gap = biggestGap(v.ledger.rows);
  published = { ...run, digest, kind: gap?.kind ?? '', where: gap?.where ?? '' };
  copy = null; // the next Verify takes a copy that holds the entry just sent
  const li = (k: string, x: string) => `<li><span>${k}</span><span>${x}</span></li>`;
  html($('published'), `<h3>${say('pub.title')}</h3><ul>${li(say('pub.digest'), `<span class="num">${digest}</span>`)}`
    + li(say('pub.gap'), gap ? esc(say('pub.gapText', { what: what(gap.kind, gap.where), m: num(gap.kind, gap.measured), o: num(gap.kind, gap.official) })) : say('pub.gapNone'))
    + `</ul><p class="foot">${esc(say('pub.foot', { rule: RULE[run.rule], time: worldTime(v.t) }))}</p>`);
  $('published').hidden = false;
  render(snap);
}

// Chain checks (trust.ts) on a copy of the shown rule's ledger, which the worker posts on the first press. Button presses
// only: nothing here runs on its own, and the run's own ledger is never touched.
let copy: LedgerCopy | null = null, wanted: 'verify' | 'tamper' | null = null, tampered = false;
const fresh = () => copy !== null && snap !== null && copy.rule === shown && copy.seed === snap.seed && copy.script === snap.script;
/** Tamper works on the copy in hand; Verify checks it only once tampered, else a copy taken at the press. */
function want(act: 'verify' | 'tamper') {
  if (fresh() && (act === 'tamper' || tampered)) return check(act);
  wanted = act;
  send({ type: 'ledger', rule: shown });
}
function check(act: 'verify' | 'tamper') {
  const c = copy!, card = $('verifyCard'), status = $('trustStatus'), { measured, official } = c.ledger;
  if (!measured.length) {
    card.hidden = true;
    return put(status, c.rule === 'directorate' ? say('trust.none') : say('trust.empty'));
  }
  if (act === 'tamper') {
    const t = tamper(measured, official)!;
    c.ledger.measured = t.entries;
    tampered = true;
    card.hidden = true;
    return put(status, say('trust.tampered', { at: t.at, what: what(t.kind, t.where), from: num(t.kind, t.from), to: num(t.kind, t.to), why: t.official ? say('trust.official') : '' }));
  }
  const sent = published && published.rule === c.rule && published.seed === c.seed && published.script === c.script ? published.digest : undefined;
  const a = audit(measured, 'measured', sent), li = (k: string, x: string) => `<li><span>${k}</span><span>${x}</span></li>`;
  const result = a.broken === null ? say('trust.ok') : say('trust.bad', { at: a.broken, later: a.later });
  const heard = !sent ? say('trust.sentNone') : a.digestAt === null ? say('trust.missing', { digest: sent }) : say('trust.found', { digest: sent, at: a.digestAt });
  html(card, `<h3>${say('trust.title')}</h3><ul>${li(say('trust.checked'), `<span class="num">${a.n.toLocaleString()}</span>`)}`
    + li(say('trust.result'), `<b${a.broken === null ? '' : ' class="broken"'}>${result}</b>`)
    + li(say('trust.head'), `<span class="num">${a.head}</span>`) + li(say('trust.sent'), heard)
    + `</ul><p class="foot">${esc(say('trust.foot', { rule: RULE[c.rule], when: worldTime(c.t), seed: c.seed }))}</p>`);
  card.hidden = false;
  put(status, a.broken === null ? say('trust.intact', { n: a.n.toLocaleString() }) : say('trust.broken', { at: a.broken, later: a.later }));
}
const tookCopy = (c: LedgerCopy) => {
  if (!wanted) return; // asked for before a restart or another rule: not this run's
  copy = c;
  tampered = false;
  const w = wanted;
  wanted = null;
  if (w && fresh()) check(w);
};
$('verify').onclick = () => want('verify');
$('tamper').onclick = () => want('tamper');
$('resetCopy').onclick = () => {
  copy = null;
  wanted = null;
  $('verifyCard').hidden = true;
  put($('trustStatus'), say('trust.reset'));
};
/** A new run (a restart, or a seek back, which replays the seed) or another rule: the copy, the check and the
 *  published record belong to the old one. `runNo` counts timelines, so a digest still playing is not published. */
let runNo = 0;
const forgetChecks = (run: boolean) => {
  copy = null;
  wanted = null;
  $('verifyCard').hidden = true;
  put($('trustStatus'), '');
  if (run) { runNo++; published = null; $('published').hidden = true; }
};

// The 30-day run's case counts (public/evidence/30-day.json), fetched the first time the Ledger tab opens.
let ratioAsked = false;
async function caseRatio() {
  if (ratioAsked) return;
  ratioAsked = true;
  type P09 = { final: { mean: number; values: number[] } };
  const e = await fetch('/evidence/30-day.json', { signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as
    { policies?: { directorate?: { p09?: P09 }; stratum?: { p09?: P09 } } } | null;
  const d = e?.policies?.directorate?.p09?.final, s = e?.policies?.stratum?.p09?.final;
  put($('caseRatio'), d && s ? say('cases.ratio', { seeds: d.values.length, d: Math.round(d.mean * 100), s: Math.round(s.mean * 100), k: casesPerOfficial(d.mean).toFixed(1) }) : say('cases.noFile'));
}

$('listen').onclick = async () => {
  const btn = $('listen'), status = $('listenStatus');
  if (isBusy(btn)) return;
  busy(btn, true);
  put(status, 'Opening the microphone…');
  try {
    setAudioType('auto');
    const c = audio();
    void c.resume(); // inside the click, before any await: WebKit starts a context only from a gesture
    const m = await modem();
    // shortcut: the hum is not lowered while a packet arrives (ggwave reports a packet only once complete); the 1.7 kHz low-pass keeps it out of the packet band
    await openMic(c, (x) => { for (const b of m.receive(x)) void heard(b); });
    listening = true;
    renderLive();
    put(btn, 'Listening');
    put(status, 'Listening. Hold a phone within about 1 m and send OK from its Report tab. Sound only: nothing is recorded.');
  } catch (e) {
    busy(btn, false);
    put(status, `Not listening. ${(e as Error).name === 'ReloadError' ? (e as Error).message : (e as Error).name === 'NotAllowedError' ? 'Microphone permission was refused: allow it for this page, then try again.' : 'The microphone could not be opened (it needs https and a free microphone).'}`);
  }
};

$('gatewayIphone').hidden = !isIphoneWeb();

// Safari does not focus a clicked button: focus it, as other browsers do, so the focus moves above (Restart when the
// week ends) follow a tap as they follow a key, and the Glossary takes focus back when it closes.
addEventListener('click', (e) => (e.target as Element).closest?.('button')?.focus({ preventScroll: true }), { capture: true });

// Test-only seam: CI has no microphone, so ?test feeds 25 decoded bytes into the same path the modem does.
if (query.has('test')) Object.assign(window, { districtTest: { hear: (b: number[]) => heard(new Uint8Array(b)), sent, iso } });
