// Listen: an instrument, not a paragraph. "Your level" on top (one line: the worst of four things this phone checks,
// opening to the four), then the
// tier card (shared tier card and gauge): status chips, the tier word, the state in plain words, what to do now, the
// gauge, the deviation over time, why the tier began, and the Start or Stop toggle. Outside src/core.
import type { FanReading, FanState } from '../../core/air/fan.ts';
import { TYPES } from '../../core/packet/codec.ts';
import type { Reading } from '../../core/tracker/tracker.ts';
import { GAUGE_MAX, gauge, needle } from '../../shared/gauge.ts';
import { esc } from '../../shared/tiercard.ts';
import { VIBRATE_KEY, who } from '../alerts.ts';
import { $, app, clock, offlineCopy, store, type Heard, type Noise, type Paused } from '../app.ts';
import { addGap, gapCsv, gapLine, gaps, type Gap } from '../gaps.ts';
import { t, time } from '../i18n.ts';
import { devText, doNow, plainState, replayDetails, replaySummary, replayText, tierWord, type DoState, type HumState } from '../tiers.ts';
import { shared } from './ledger.ts';

/** Writes only on change: #tier is a live region, and rewriting the same text makes screen readers say it again. */
const put = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };
/** As `put`, with a leading tier shape ("▲ AMBER") hidden from screen readers, which would name the shape. */
const putShaped = (el: HTMLElement, s: string) => {
  if (el.textContent !== s) el.innerHTML = esc(s).replace(/^(\p{So}) /u, '<span aria-hidden="true">$1</span> ');
};

const FAN_LOG_MAX = 36000; // one hour at 10 readings a second
const GAP_SEEN_S = 60; // the gap line stays until it has been on screen this long, or is tapped
export const STRIP_S = 300, STRIP_W = 300, STRIP_H = 60; // the strip chart: the last 5 minutes

/** One point of the strip chart: when (Unix ms) and the deviation in mHz, or null for no reading (a break). */
export interface Point { at: number; mHz: number | null }
/** SVG path of the deviation over the STRIP_S seconds up to `now`: x is time, y is mHz below normal on the gauge's
 *  0 to 250 scale (held on it, so y = 0 is normal), with a break wherever there was no reading. */
export function stripPath(points: Point[], now: number) {
  let d = '', pen = false;
  for (const p of points) {
    const x = STRIP_W - ((now - p.at) / 1000) * (STRIP_W / STRIP_S);
    if (x < 0 || p.mHz === null) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${+x.toFixed(1)} ${+((needle(p.mHz) / GAUGE_MAX) * STRIP_H).toFixed(1)}`;
    pen = true;
  }
  return d;
}

export type LevelWord = 'SAFE' | 'UNKNOWN' | 'WATCH' | 'ACT';
/** "Your level": the worst of the hum, this level's cut odds (only under strain, and only past even odds), the fan and
 *  a family need. Each row is 0 fine, 1 unknown, 2 be ready, 3 act now. Never SAFE while the hum is not heard as a
 *  tier: not listening, paused, calibrating or NO HUM count as unknown. `dots`: each row's shape, unknown (1) for a row
 *  with nothing known yet (no level chosen, no odds data, no steady fan heard) though the word counts it as fine. */
export function yourLevel(hum: HumState | 'IDLE', odds: { p: number; events: number } | null, fan: FanState | null, need: boolean) {
  const h = hum === 'GREEN' ? 0 : hum === 'AMBER' ? 2 : hum === 'RED' ? 3 : 1;
  const rows = [h, h >= 2 && odds && odds.events > 0 && odds.p >= 0.5 ? h : 0, fan === 'STOPPED' ? 3 : fan ? 0 : 1, need ? 2 : 0];
  const known = [true, Boolean(odds && odds.events > 0), fan === 'RUNNING' || fan === 'STOPPED', true];
  return { word: (['SAFE', 'UNKNOWN', 'WATCH', 'ACT'] as const)[Math.max(...rows)] as LevelWord, rows, dots: rows.map((r, i) => (known[i] ? r : 1)) };
}

/** The browser's microphone error, in plain words with a next step; `button`: the label to tap again. */
function micError(e: unknown, button = t('listen.start')) {
  if (!navigator.mediaDevices) return t('listen.mic.https');
  if ((e as Error).name === 'ReloadError') return (e as Error).message;
  if ((e as Error).name === 'NotAllowedError') return t('listen.mic.refused', { button });
  return t('listen.mic.busy');
}

/** Keeps the screen on while listening, where the browser can; a refusal (low battery, say) changes nothing else. */
async function keepAwake() {
  if (!('wakeLock' in navigator)) return;
  try { await navigator.wakeLock.request('screen'); } catch { /* not allowed now: listening goes on */ }
}

const ROWS = ['hum', 'odds', 'fan', 'family'] as const;

export function mountListen(root: HTMLElement) {
  root.innerHTML = `
    <h2>${t('listen.title')}</h2>
    <div role="status"><button id="gap" class="notice" hidden><span id="gapText"></span><span class="muted">${t('listen.gapHide')}</span></button></div>
    <details id="yourLevel" class="yourlevel" hidden>
      <summary><span id="levelTitle">${t('listen.level.title')}: <span id="levelWord"></span></span><span class="sevdots" aria-hidden="true">${ROWS.map((r) => `<span id="dot-${r}" class="dot"></span>`).join('')}</span></summary>
      <div class="level-rows">${ROWS.map((r) => `<button id="row-${r}" class="level-row"><span class="dot" aria-hidden="true"></span><span></span></button>`).join('')}</div>
      <p class="muted">${t('listen.level.note')}</p>
    </details>
    <section id="tierCard" class="tiercard listen-card" tabindex="-1" aria-labelledby="tier">
      <ul class="schips" aria-label="${t('listen.chips')}">
        <li id="chipListen" class="schip"><span class="dot" aria-hidden="true"></span><span></span></li>
        <li id="chipRelay" class="schip"></li>
        <li id="chipOffline" class="schip" hidden>${t('listen.chip.offline')}</li>
        <li id="chipNoise" class="schip noisy" hidden>${t('listen.chip.noise')}</li>
      </ul>
      <p id="tier" class="tc-word idle" role="status" aria-live="polite">${t('listen.idle')}</p>
      <p id="state" class="tc-action"></p>
      <p id="doNow"></p>
      <p id="intro" class="muted">${t('listen.intro')}</p>
      <div id="gaugeBox" hidden></div>
      <svg id="strip" class="strip" viewBox="0 0 ${STRIP_W} ${STRIP_H}" preserveAspectRatio="none" aria-hidden="true" focusable="false" hidden>
        <path class="s-line" d="M0 ${(50 / GAUGE_MAX) * STRIP_H}H${STRIP_W}M0 ${(150 / GAUGE_MAX) * STRIP_H}H${STRIP_W}"/><path id="stripPath" class="s-dev" d=""/>
      </svg>
      <p id="dev"></p>
      <p id="why" class="muted" hidden></p>
      <button id="listenBtn">${t('listen.start')}</button>
      <p id="relayCount" role="status" aria-live="polite"></p>
      <p class="threat muted">${t('listen.threat')}</p>
    </section>
    <p id="fan" role="status" aria-live="polite" tabindex="-1"></p>
    <p id="replay" class="muted">${esc(replaySummary())}</p>
    <details id="replayMore"><summary>${t('listen.replay.more')}</summary><p class="muted">${esc(replayText())}</p><p class="muted">${esc(replayDetails())}</p></details>
    <details id="wordsMore"><summary>${t('listen.words.title')}</summary><p class="muted">${t('listen.words.body')}</p></details>
    <p id="micinfo" class="muted"></p>
    <details id="gapMore"><summary>${t('listen.log.title')}</summary>
      <p class="muted">${t('listen.log.body')}</p>
      <button id="gapSave">${t('listen.log.save')}</button>
    </details>`;
  const btn = $<HTMLButtonElement>('#listenBtn', root), card = $('#tierCard', root), tierEl = $('#tier', root), dev = $('#dev', root);
  const fanEl = $('#fan', root), gapEl = $<HTMLButtonElement>('#gap', root);

  // What the card knows: the hum state, the last reading, the fan, the latest family need, and why the tier began.
  let hum: HumState | 'IDLE' = 'IDLE', reading: Reading | null = null, fan: FanState | null = null, heardTier = false;
  let need: { who: string; at: number } | null = null, why = '', busy = false, relayed = 0, seen = 0, onScreen = false;
  const points: Point[] = [];

  // The Start, Stop or Resume button: its label says what a tap does (no pressed state as well: "Stop listening,
  // pressed" reads as if stopping were on). It is never disabled, so focus stays on it.
  const showBtn = () => {
    const on = app.listening;
    btn.textContent = !on ? t('listen.start') : app.paused ? t('listen.resume') : t('listen.stop');
    btn.dataset.act = !on ? 'start' : app.paused ? 'resume' : 'stop';
    if (busy) btn.setAttribute('aria-disabled', 'true');
    else btn.removeAttribute('aria-disabled');
  };

  const chips = () => {
    const c = $('#chipListen', root);
    c.dataset.on = String(app.listening && !app.paused);
    put(c.lastElementChild as HTMLElement, t(!app.listening ? 'listen.chip.off' : app.paused ? 'listen.chip.paused' : 'listen.chip.listening'));
    put($('#chipRelay', root), t(app.relaying ? 'listen.chip.relayOn' : 'listen.chip.relayOff'));
    const rc = $('#relayCount', root);
    rc.hidden = !app.relaying;
    put(rc, !app.listening ? t('listen.relayIdle') : relayed === 1 ? t('listen.relayedOne') : t('listen.relayed', { n: relayed }));
  };

  /** The level's cut odds now: at the tier heard, or at AMBER (the next strain) otherwise. */
  const oddsNow = () => {
    const level = Number(app.place.level), at = hum === 'RED' ? 'RED' : 'AMBER';
    return level ? { level, at, ...shared.odds(level, at) } : null;
  };

  const level = () => {
    const box = $('#yourLevel', root);
    box.hidden = !app.listening && hum === 'IDLE' && !box.dataset.seen;
    if (box.hidden) return;
    box.dataset.seen = '1'; // once listening has started it stays: after a Stop it reads Unknown
    const o = oddsNow(), { word, dots } = yourLevel(hum, o, fan, !!need && Date.now() - need.at < 30 * 60_000);
    box.dataset.level = word;
    put($('#levelWord', root), t(`listen.level.${word}`));
    const humWhat = hum === 'IDLE' ? t('listen.row.humOff') : hum === 'PAUSED' ? t('listen.row.humPaused') : hum === 'CALIBRATING' ? t('listen.row.humCal') : `${tierWord(hum)} · ${reading?.label ?? 'LIVE'}`;
    const text = [
      t('listen.row.hum', { what: humWhat }),
      t('listen.row.odds', { what: !o ? t('listen.row.oddsPlace') : o.events === 0 ? t('listen.row.oddsNone', { level: o.level }) : t('listen.row.oddsSome', { level: o.level, p: Math.round(o.p * 100), tier: o.at, label: o.label }) }),
      t('listen.row.fan', { what: fan ? t(`listen.row.fan${fan}`) : t('listen.row.fanOff') }),
      t('listen.row.family', { what: need ? t('listen.row.familyNeed', { who: need.who, time: time(need.at) }) : t('listen.row.familyNone') }),
    ];
    ROWS.forEach((r, i) => {
      const b = $(`#row-${r}`, root);
      b.dataset.sev = $(`#dot-${r}`, root).dataset.sev = String(dots[i]);
      putShaped(b.lastElementChild as HTMLElement, text[i]);
    });
  };

  /** Draws the card for the state now; the gauge and strip only while a reading can come. */
  const draw = () => {
    const tierNow = hum === 'GREEN' || hum === 'AMBER' || hum === 'RED';
    card.dataset.tier = tierNow ? hum : '';
    const big = tierNow || hum === 'NO_HUM' || hum === 'STOPPED';
    tierEl.classList.toggle('idle', !big);
    if (hum !== 'IDLE') putShaped(tierEl, tierWord(hum));
    put($('#state', root), hum === 'IDLE' ? '' : plainState(hum));
    put($('#doNow', root), big ? doNow(hum as DoState) : '');
    $('#intro', root).hidden = app.listening;
    const live = app.listening && !app.paused;
    $('#gaugeBox', root).hidden = !live;
    $('#strip', root).toggleAttribute('hidden', !live); // an SVG element has no hidden property
    if (live) {
      const html = gauge(tierNow && reading?.deviationMHz !== undefined ? reading.deviationMHz : null, '');
      if ($('#gaugeBox', root).innerHTML !== html) $('#gaugeBox', root).innerHTML = html;
      $('#stripPath', root).setAttribute('d', stripPath(points, Date.now()));
    }
    const w = $('#why', root);
    w.hidden = !tierNow || !why;
    put(w, tierNow ? why : '');
    chips();
    showBtn();
    level();
  };

  // A tier begins: one pulse ring at AMBER and RED (none under reduced motion), and why, from the values then.
  const enter = (r: Reading) => {
    if (r.tier === 'AMBER' || r.tier === 'RED') {
      card.classList.remove('pulse');
      void card.offsetWidth;
      card.classList.add('pulse');
    }
    const o = Number(app.place.level) && r.tier !== 'GREEN' ? shared.line(Number(app.place.level), r.tier as 'AMBER' | 'RED') : '';
    const r2 = shared.reports();
    why = t('listen.why', { time: time(Date.now()), what: [devText(r.deviationMHz!, r.label), o, t('listen.reports', r2)].filter(Boolean).join('; ') });
  };

  app.on('reading', (r: Reading) => {
    const prev = hum;
    reading = r;
    if (r.tier) heardTier = true;
    hum = r.state === 'CALIBRATING' ? 'CALIBRATING' : r.state === 'NO_HUM' ? (heardTier ? 'STOPPED' : 'NO_HUM') : r.tier ?? 'NO_HUM';
    points.push({ at: Date.now(), mHz: r.tier ? r.deviationMHz ?? null : null });
    while (points.length && Date.now() - points[0].at > STRIP_S * 1000) points.shift();
    if (r.tier && r.tier !== prev) enter(r);
    put(dev, r.tier ? devText(r.deviationMHz!, r.label) : hum === 'CALIBRATING' ? '' : t('listen.failsClosed'));
    dev.classList.toggle('words', !r.tier); // a sentence, not a reading: not in the reading's mono face
    draw();
  });
  app.on('paused', (p: Paused) => {
    hum = 'PAUSED';
    heardTier = false; // the gap breaks the run: a NO HUM after it is not a hum that stopped
    fan = null;
    points.push({ at: Date.now(), mHz: null });
    put(dev, t('listen.stopped', { time: clock(Math.floor(p.at / 60000)), why: t(`listen.reason.${p.why}`) }));
    dev.classList.add('words');
    fanEl.className = '';
    put(fanEl, t('listen.fan.paused'));
    gapEl.hidden = true;
    draw();
  });
  app.on('resumed', (g: Gap) => {
    addGap(g);
    hum = 'CALIBRATING';
    put(dev, t('listen.again'));
    dev.classList.add('words');
    put($('#gapText', root), gapLine(g));
    gapEl.hidden = false;
    seen = 0;
    draw();
  });
  app.on('listening', (on) => {
    // After a Stop: "Not listening", not "Not listening yet".
    if (!on) { hum = 'IDLE'; fan = null; reading = null; heardTier = false; put(tierEl, t('listen.chip.off')); put(dev, ''); put(fanEl, ''); fanEl.className = ''; }
    draw();
  });
  app.on('relayed', () => { relayed++; chips(); });
  app.on('relaying', chips);
  app.on('noise', (n: Noise) => ($('#chipNoise', root).hidden = !n.noisy));
  app.on('arrival', ({ decoded: d, at }: Heard) => {
    if (d.type === TYPES.NEED) { need = { who: who(d.payload.member), at }; level(); }
  });
  app.on('packet', level); // a report can change this level's odds
  // The Pass on setting lives in Settings (lane 3A's slot): read it again when the sheet closes.
  document.getElementById('settings')?.addEventListener('close', chips);
  navigator.serviceWorker?.ready.then(() => offlineCopy(30_000)).then((c) => ($('#chipOffline', root).hidden = !c?.ready), () => {});

  // The four rows open what they sum up: the card, the Odds tab, the fan line, the Family tab.
  const go: Record<(typeof ROWS)[number], () => void> = {
    hum: () => card.focus(), odds: () => (location.hash = 'ledger'), fan: () => fanEl.focus(), family: () => (location.hash = 'family'),
  };
  for (const r of ROWS) $(`#row-${r}`, root).onclick = go[r];

  btn.onclick = async () => {
    if (btn.getAttribute('aria-disabled') === 'true') return;
    const stop = app.listening && !app.paused, resuming = app.listening;
    busy = true;
    showBtn();
    try {
      if (stop) await app.stop();
      else if (resuming) await app.resume();
      else {
        const s = await app.listen();
        put($('#micinfo', root), s.echoCancellation || s.noiseSuppression || s.autoGainControl ? t('listen.micKept') : '');
      }
      if (app.listening) void keepAwake();
    } catch (e) {
      if (resuming) put(dev, t('listen.stillPaused', { why: micError(e, t('listen.resume')) }));
      else {
        tierEl.classList.add('idle');
        put(tierEl, t('listen.notListening', { why: micError(e) }));
        put(dev, '');
      }
    }
    busy = false;
    draw();
  };
  // The browser drops the wake lock when the page is hidden: take it again on return.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && app.listening) void keepAwake(); });

  const fanLog: string[] = [];
  app.on('fan', (r: FanReading) => {
    if (fanEl.className !== r.state) fanEl.className = r.state;
    put(fanEl, `${t(`listen.fan.${r.state}`)} · ${r.label}`);
    if (fan !== r.state) { fan = r.state; level(); }
    fanLog.push([new Date().toISOString(), r.t.toFixed(2), r.levelDb.toFixed(1), r.baselineDb.toFixed(1), r.floorDb.toFixed(1), r.runningDb?.toFixed(1) ?? '', r.steady, r.state].join(','));
    if (fanLog.length > FAN_LOG_MAX) fanLog.shift();
  });
  $('#gapSave', root).onclick = () => save('listening', gapCsv(gaps()));
  mountSettings(() => ['time,t_s,level_db,baseline_db,floor_db,running_db,steady,state', ...fanLog].join('\n'));

  // Not hearing is never shown as a reading, so a silenced microphone never reads NO HUM, and the fan line waits too.
  // On hearing again, the gap line (above the card, so it is seen) says what was missed until it has been on screen for
  // 60 s in all, or is tapped.
  new IntersectionObserver(([e]) => (onScreen = e.isIntersecting)).observe(gapEl);
  setInterval(() => { if (!gapEl.hidden && onScreen && !document.hidden && ++seen >= GAP_SEEN_S) gapEl.hidden = true; }, 1000);
  gapEl.onclick = () => (gapEl.hidden = true);
  draw();
}

/** Saves text as a dated CSV download. */
function save(name: string, csv: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `stratum-${name}-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
  a.click();
}

/** The Listen section of Settings (#set-listen): Vibrate, what each buzz means, and the fan test log. */
function mountSettings(fanCsv: () => string) {
  const slot = document.getElementById('set-listen');
  if (!slot) return;
  slot.setAttribute('aria-labelledby', 'set-listen-title');
  slot.innerHTML = `<h3 id="set-listen-title">${t('settings.listen.title')}</h3>
    <label class="check row-check"><input type="checkbox" id="vibrateOn" /> ${t('settings.listen.vibrate')}</label>
    <details id="feelMore"><summary>${t('settings.listen.feel')}</summary><ul class="feel">
      ${['Amber', 'Red', 'Fan', 'Need', 'Sent', 'Count', 'None'].map((k) => `<li>${t(`settings.listen.feel${k}`)}</li>`).join('')}
    </ul><p class="muted">${t('settings.listen.feelAgain')}</p></details>
    <details id="fanMore"><summary>${t('settings.listen.fanLog')}</summary>
      <p class="muted">${t('settings.listen.fanBody')}</p>
      <button id="fanSave">${t('settings.listen.fanSave')}</button>
    </details>`;
  slot.hidden = false;
  const vibrateOn = $<HTMLInputElement>('#vibrateOn', slot);
  vibrateOn.checked = store.get(VIBRATE_KEY) !== 'off';
  vibrateOn.onchange = () => store.set(VIBRATE_KEY, vibrateOn.checked ? null : 'off');
  $('#fanSave', slot).onclick = () => save('fan', fanCsv());
}

