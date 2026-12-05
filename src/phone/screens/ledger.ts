// Odds tab: each level's odds of being cut at AMBER and RED (problems 1 and 2), from the tiers this phone hears and
// neighbours' power reports, as six rows with a bar; then the reports heard, each with whether things got worse or
// better. Core: src/core/shed (docs/intent/shed/shed-design.md). Outside src/core.
import type { Tier } from '../../core/contracts.ts';
import { TYPES, type Decoded } from '../../core/packet/codec.ts';
import { createShedLedger, type CutOdds, type StressTier } from '../../core/shed/shed.ts';
import type { Reading } from '../../core/tracker/tracker.ts';
import { icon } from '../../shared/icons.ts';
import { esc, GLYPH } from '../../shared/tiercard.ts';
import { $, app, type Heard } from '../app.ts';
import { CODEBOOK } from '../codebook.ts';
import { codeLabel, t } from '../i18n.ts';
import { placeLabel } from '../places.ts';

const LEVELS = [1, 2, 3, 4, 5, 6];
const HEAD = (s: StressTier) => `${GLYPH[s]} ${s}`;

/** One odds row (HTML): the level, a bar, the percentage beside it and its evidence under the bar; "no data yet" (never
 *  50%, an empty bar) with no observed event. `mine`: the level chosen on the Report tab, tinted and tagged. */
export function oddsRow(level: number, { p, cuts, events }: CutOdds, mine: boolean) {
  const pct = Math.round(p * 100);
  return `<li class="odds-row${mine ? ' mine' : ''}"><span class="lvl">${t('odds.level', { level })}${mine ? ` <span class="you">${t('odds.mine')}</span>` : ''}</span>` +
    `<svg class="bar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="bar-bg" width="100" height="10"/>${events ? `<rect class="bar-fg" width="${pct}" height="10"/>` : ''}</svg>` +
    (events ? `<strong class="pct">${pct}%</strong> ` : '') +
    `<span class="cap">${events === 0 ? t('odds.noData') : t(events === 1 ? 'odds.evidenceOne' : 'odds.evidence', { cuts, events })}</span></li>`;
}

export type Badge = 'WORSE' | 'BETTER' | 'CLEARED';
export interface ReportRow { level: number; sector: number; code: number; phones: number; public: boolean; lastAt: number; badge?: Badge }
/** How bad a report says things are, for the badges: a power cut 1 and power back 0; a count of people its count
 *  (1 when not given); any other report 1. */
const severity = (d: Decoded) => (d.payload.code === 0x11 ? 0 : d.payload.code === 0x15 ? d.payload.value || 1 : 1);
/** Power cut and power back are one topic at a place, so "power back" clears a cut. */
const topic = (d: Decoded) => `${d.payload.level}:${d.payload.sector}:${d.payload.code === 0x11 ? 0x10 : d.payload.code}`;

/** The reports heard, one row per place and topic, newest first: the latest report's code, how many phones sent that
 *  topic, when it was last heard (a relayed copy counts as heard again), and a badge when the latest first-hand report
 *  differs from the one before: Worse, Better, or Cleared (back to nothing wrong). Rows never expire. */
export function reportRows(heard: { d: Decoded; at: number }[]): ReportRow[] {
  const rows = new Map<string, ReportRow & { sev?: number; members: Set<number> }>();
  for (const { d, at } of heard) {
    if (d.type !== TYPES.REPORT) continue;
    const k = topic(d), r = rows.get(k) ?? { level: d.payload.level, sector: d.payload.sector, code: d.payload.code, phones: 0, public: d.public, lastAt: at, members: new Set<number>() };
    r.lastAt = Math.max(r.lastAt, at);
    if (!d.duplicate) {
      const s = severity(d);
      if (r.sev !== undefined && s !== r.sev) r.badge = s > r.sev ? 'WORSE' : s === 0 ? 'CLEARED' : 'BETTER';
      else if (r.sev !== undefined) delete r.badge;
      r.sev = s;
      r.code = d.payload.code;
      r.public = d.public;
      r.phones = r.members.add(d.payload.member).size;
    }
    rows.set(k, r);
  }
  return [...rows.values()].sort((a, b) => b.lastAt - a.lastAt).map(({ sev: _s, members: _m, ...r }) => r);
}

/** One report row's line, the place said by placeLabel: "Level 5, sector A: Power cut here · from 3 phones · public, unverified · not re-heard for 4 min". */
export function reportLine(r: ReportRow, now: number) {
  const what = CODEBOOK.some((e) => e.code === r.code) ? codeLabel(r) : `${r.code}`;
  const min = Math.floor((now - r.lastAt) / 60000);
  return [t('odds.reports.row', { place: placeLabel(r.level, r.sector), what }),
    r.phones === 1 ? t('odds.reports.fromOne') : t('odds.reports.from', { n: r.phones }),
    t(r.public ? 'odds.reports.public' : 'odds.reports.family'),
    min < 1 ? t('odds.reports.just') : t('odds.reports.since', { n: min })].join(' · ') + ` · ${app.heardLabel}`;
}

/** One ledger for the page's life (the design keeps no storage), fed by readings and packets. */
export function ledgerView(clock: () => number = Date.now) {
  const ledger = createShedLedger({ label: 'LIVE' });
  const heard: { d: Decoded; at: number }[] = [];
  let now = 0, family = 0, pub = 0;
  const tick = () => (now = Math.max(now, clock())); // the ledger refuses time going backwards
  return {
    reading(r: Reading) {
      if (r.tier) ledger.tier(tick(), r.tier, r.label); // NO HUM and calibrating carry no tier: the ledger keeps the last one
    },
    packet(d: Decoded, at = clock()) {
      if (ledger.report(d, app.heardLabel)) d.public ? pub++ : family++;
      if (d.type === TYPES.REPORT) heard.push({ d, at }); // shortcut: kept for the page's life, as the ledger's reports are
    },
    /** The odds of `level` being cut at tier `s`. */
    odds(level: number, s: StressTier) {
      tick();
      return ledger.odds(level, s, now);
    },
    /** Reports the ledger counted, by key set. */
    reports: () => ({ family, pub }),
    rows: () => reportRows(heard),
    /** One line for the Listen tab: the odds of `level` at tier `s`, the same figures as its row. */
    line(level: number, s: StressTier) {
      const { p, cuts, events, label } = this.odds(level, s);
      if (events === 0) return t('odds.lineNone', { level });
      return t(events === 1 ? 'odds.lineOne' : 'odds.line', { level, cuts, events, tier: s, p: Math.round(p * 100), label });
    },
    /** Six level rows at tier `s`, `mine` tinted, with the caption. */
    html(s: StressTier, mine: number, cur?: Tier) {
      const label = this.odds(1, s).label;
      return `<p class="odds-cap">${esc(t('odds.caption', { tier: HEAD(s), label }))}${s === cur ? ` ${t('odds.now')}` : ''}</p>` +
        `<ul class="odds-rows">${LEVELS.map((l) => oddsRow(l, this.odds(l, s), l === mine)).join('')}</ul>` +
        `<p class="muted">${t('odds.counts', { family, pub, label: app.heardLabel })}</p>`;
    },
  };
}

/** The page's one ledger, shared by this tab and the Listen tab; fed before any screen draws. */
export const shared = ledgerView();
app.on('reading', (r) => shared.reading(r));
app.on('packet', ({ decoded, at }: Heard) => shared.packet(decoded, at));

export function mountLedger(root: HTMLElement) {
  root.innerHTML = `
    <h2>${t('odds.title')}</h2>
    <div id="ledgerOut"></div>
    <p class="muted">${t('odds.intro')}</p>
    <details><summary>${t('odds.how')}</summary><p class="muted">${t('odds.how.body')}</p></details>
    <p class="muted">${t('odds.memory')}</p>`;

  const out = $('#ledgerOut', root);
  let shown = '', pick: StressTier | null = null; // the tier the user chose; else the tier heard (RED), or AMBER

  function render() {
    const cur = app.lastReading?.tier, s = pick ?? (cur === 'RED' ? 'RED' : 'AMBER'), now = Date.now();
    const rows = shared.rows();
    const html = app.listening
      ? `<div class="tierseg" role="group" aria-label="${t('odds.tiers')}">${(['AMBER', 'RED'] as const).map((x) =>
          `<button data-tier="${x}" aria-pressed="${x === s}"><span aria-hidden="true">${GLYPH[x]}</span> ${x}</button>`).join('')}</div>` +
        shared.html(s, Number(app.place.level), cur) +
        `<h3>${t('odds.reports.title')}</h3>` +
        (rows.length ? `<ul class="list report-rows">${rows.map((r) => `<li>${r.badge ? `<span class="badge-${r.badge.toLowerCase()} rbadge">${t(`odds.badge.${r.badge}`)}</span> ` : ''}${esc(reportLine(r, now))}</li>`).join('')}</ul>`
          : `<p class="muted">${t('odds.reports.none')}</p>`)
      : `<div class="empty">${icon('odds', 32)}<p id="ledger-empty">${t('odds.empty')}</p><button id="goListen" class="primary">${t('odds.goListen')}</button></div>`;
    if (html !== shown) out.innerHTML = shown = html;
  }
  // No inline handlers: the CSP blocks those.
  out.onclick = (e) => {
    const el = e.target as HTMLElement;
    if (el.closest('#goListen')) location.hash = 'listen';
    const b = el.closest<HTMLButtonElement>('.tierseg button');
    if (b) {
      pick = b.dataset.tier as StressTier;
      render();
      out.querySelector<HTMLElement>(`.tierseg [data-tier=${pick}]`)?.focus(); // redrawn: focus stays on the choice
    }
  };

  app.on('reading', render);
  app.on('packet', render);
  app.on('listening', render);
  setInterval(() => { if (!root.hidden) render(); }, 30_000); // "not re-heard for N min" moves on
  render();
}
