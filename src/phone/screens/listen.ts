// Listen: an instrument, not a paragraph. "Your level" on top (one line: the worst of four things this phone checks,
// opening to the four), then the
// tier card (shared tier card and gauge): status chips, the tier word, the state in plain words, what to do now, the
// gauge, the deviation over time, why the tier began, and the Start or Stop toggle, with what stops when an iPhone
// locks its screen. Also the Listen section of Settings and the logs a device run saves. In a profile that listens to
// the power line (shelter mode) the card is the power line monitor instead: heard or not heard, research only, never a
// tier or a warning (docs/intent/mains/mains-design.md). Pocket mode's button and the line it shows, and the battery
// log's line and Save (pocket.ts). Outside src/core.
import type { FanReading, FanState } from '../../core/air/fan.ts';
import { powerLooksOff } from '../../core/mains/mains.ts';
import type { MainsConfig, MainsReading } from '../../core/mains/types.ts';
import { TYPES } from '../../core/packet/codec.ts';
import type { Reading } from '../../core/tracker/tracker.ts';
import { GAUGE_MAX, gauge, needle } from '../../shared/gauge.ts';
import { canVibrate, canWakeLock, isIphoneWeb, isNative, isStandalone, saveCsv } from '../../shared/platform.ts';
import { esc } from '../../shared/tiercard.ts';
import { ALERT_SOUND_KEY, tonesOn, VIBRATE_KEY, who } from '../alerts.ts';
import { $, app, clock, NOT_ALLOWED_AFTER_OPEN, offlineCopy, store, VERSION, type Heard, type Noise, type Paused } from '../app.ts';
import { addGap, csvHead, gapCsv, gapLine, gaps, planned, readings, type Gap } from '../gaps.ts';
import { t, time } from '../i18n.ts';
import { createMonitor, research } from '../mains.ts';
import { battery, batteryRows, createPocket, FAN_HZ, POCKET_FAN_HZ, watchBattery } from '../pocket.ts';
import { listensToMains } from '../profile.ts';
import { devText, doNow, plainState, replayDetails, replaySummary, replayText, tierWord, type DoState, type HumState } from '../tiers.ts';
import { shared } from './ledger.ts';

/** The codebook's "Power cut here" (codebook.ts), suggested when the power looks off. */
const POWER_CUT = 0x10;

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

/** What the browser offers for the microphone: `mediaDevices` at all, a secure (https) page, an iPhone or iPad browser. */
export interface MicEnv { mediaDevices: boolean; secure: boolean; safari: boolean }
const micEnv = (): MicEnv => ({ mediaDevices: Boolean(navigator.mediaDevices), secure: window.isSecureContext, safari: isIphoneWeb() });

/** The browser's microphone error, in plain words with a next step; `button`: the label to tap again. No
 *  `mediaDevices` on an https page on an iPhone: the browser itself gives no microphone (an app's built-in browser,
 *  say); elsewhere the https line, as before. */
export function micError(e: unknown, button = t('listen.start'), env: MicEnv = micEnv()) {
  if (!env.mediaDevices) return t(env.secure && env.safari ? 'listen.mic.noBrowser' : 'listen.mic.https');
  const name = (e as Error | undefined)?.name, msg = (e as Error | undefined)?.message;
  if (name === 'ReloadError' || msg === t('report.tooOld')) return msg!; // too old: no Web Audio or no WebAssembly (3iA.7)
  if (name === NOT_ALLOWED_AFTER_OPEN) return t('listen.mic.afterOpen'); // refused after an earlier open worked (3iA.5)
  if (name === 'NotAllowedError') return t('listen.mic.refused', { button });
  return t('listen.mic.busy');
}

/** What Listen says under Start listening about a locked screen, by where it runs (a catalogue key, or '' for none):
 *  the Home Screen app stops listening; a Safari tab may not (not yet tested on an iPhone). Other phones: nothing
 *  here (Settings, When listening stops, says it). */
export const lockKey = (iphone: boolean, installed: boolean) => (!iphone ? '' : installed ? 'listen.lock.app' : 'listen.lock.tab');

/** Where STRATUM runs, for the head of each saved CSV. */
export const target = () =>
  isNative() ? 'native app' : isIphoneWeb() ? (isStandalone() ? 'Home Screen app' : 'Safari tab') : isStandalone() ? 'installed app' : 'browser tab';

/** The screen wake lock while listening: `held`, `refused`, `missing` (no API), or `not asked` before listening. */
export type Awake = 'held' | 'refused' | 'missing' | 'not asked';
/** Whether Listen says to set Auto-Lock to Never, and with which line (a catalogue key, or '' for none): on an iPhone
 *  or iPad while listening, in the Home Screen app always (before iOS 18.4 its wake lock is granted but the screen still
 *  locks, and a page cannot tell the version), in a Safari tab where the wake lock is refused or missing. */
export const awakeKey = (iphone: boolean, installed: boolean, listening: boolean, a: Awake) =>
  !iphone || !listening ? '' : installed ? 'listen.wakeLockApp' : a === 'refused' || a === 'missing' ? 'listen.wakeLock' : '';
/** The wake lock as the head of each CSV gives it: in the Home Screen app on an iPhone a granted lock is not known to
 *  hold (before iOS 18.4 it does not). */
export const awakeCsv = (a: Awake, iphoneApp: boolean) => (a === 'held' && iphoneApp ? 'held-unconfirmed' : a);
let awake: Awake = 'not asked';
/** Keeps the screen on while listening, where the browser can; a refusal (low battery, say) changes nothing else
 *  but the line that says so (an iPhone) and the head of each CSV. */
async function keepAwake(): Promise<Awake> {
  if (!canWakeLock()) return (awake = 'missing');
  try {
    await navigator.wakeLock.request('screen');
    return (awake = 'held');
  } catch {
    return (awake = 'refused'); // not allowed now: listening goes on
  }
}

const ROWS = ['hum', 'odds', 'fan', 'family'] as const;

export function mountListen(root: HTMLElement) {
  root.innerHTML = `
    <h2 id="listenTitle"></h2>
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
      <p id="intro" class="muted"></p>
      <div id="gaugeBox" hidden></div>
      <svg id="strip" class="strip" viewBox="0 0 ${STRIP_W} ${STRIP_H}" preserveAspectRatio="none" aria-hidden="true" focusable="false" hidden>
        <path class="s-line" d="M0 ${(50 / GAUGE_MAX) * STRIP_H}H${STRIP_W}M0 ${(150 / GAUGE_MAX) * STRIP_H}H${STRIP_W}"/><path id="stripPath" class="s-dev" d=""/>
      </svg>
      <p id="dev"></p>
      <p id="why" class="muted" hidden></p>
      <div id="powerOff" class="info" hidden>
        <p id="powerOffText" role="status"></p>
        <div class="row"><button id="powerOffReport">${t('listen.mains.offReport')}</button><button id="powerOffNo">${t('listen.mains.offNo')}</button></div>
      </div>
      <button id="listenBtn">${t('listen.start')}</button>
      <button id="pocketBtn" hidden>${t('listen.pocket.button')}</button>
      <p id="pocketTab" class="muted" hidden>${t('listen.pocket.tab')}</p>
      <p id="noBattery" class="muted" hidden></p>
      <p id="lockLine" class="muted" hidden></p>
      <p id="awakeLine" class="awake" role="status" hidden></p>
      <p id="micWarn" class="awake" role="status" hidden></p>
      <p id="relayCount" role="status" aria-live="polite"></p>
      <p id="listenThreat" class="threat muted"></p>
    </section>
    <p id="fan" role="status" aria-live="polite" tabindex="-1"></p>
    <section id="research" class="research" aria-labelledby="researchTitle" hidden>
      <h3 id="researchTitle">${t('listen.research.title')}</h3>
      <p class="muted">${t('listen.research.body')}</p>
      <div class="row"><button id="markBtn">${t('listen.research.mark')}</button><button id="researchSave">${t('listen.research.save')}</button></div>
      <p id="marked" role="status"></p>
    </section>
    <p id="replay" class="muted">${esc(replaySummary(app.labelText('REPLAY')))}</p>
    <details id="replayMore"><summary>${t('listen.replay.more')}</summary><p class="muted">${esc(replayText(app.labelText('REPLAY')))}</p><p class="muted">${esc(replayDetails())} <span id="replayNote"></span></p></details>
    <details id="wordsMore"><summary>${t('listen.words.title')}</summary><p id="wordsBody" class="muted"></p></details>
    <p id="micinfo" class="muted"></p>
    <details id="gapMore"><summary>${t('listen.log.title')}</summary>
      <p class="muted">${t('listen.log.body')}</p>
      <button id="gapSave">${t('listen.log.save')}</button>
    </details>
    <p id="batteryLost" class="awake" role="status" hidden>${t('listen.battery.lost')}</p>
    <details id="batteryMore"><summary>${t('listen.battery.title')}</summary>
      <p class="muted">${t('listen.battery.body')}</p>
      <p id="batteryNone" class="muted" hidden></p>
      <button id="batterySave">${t('listen.battery.save')}</button>
    </details>`;
  const btn = $<HTMLButtonElement>('#listenBtn', root), card = $('#tierCard', root), tierEl = $('#tier', root), dev = $('#dev', root);
  const fanEl = $('#fan', root), gapEl = $<HTMLButtonElement>('#gap', root);
  // On an iPhone (a Safari tab or the Home Screen app): what stops with the screen locked, and Listen's offline chip
  // says the copy lasts only while STRATUM is used (Safari deletes a site's files after 7 days of Safari use with no tap
  // or key in it).
  const iphone = isIphoneWeb(), installed = isStandalone(), lock = $('#lockLine', root), lockText = lockKey(iphone, installed);
  lock.textContent = lockText && t(lockText);
  lock.hidden = !lockText;
  $('#chipOffline', root).textContent = t(iphone && !installed ? 'listen.chip.offlineWeekly' : 'listen.chip.offline');
  /** Listening makes no sound, unless the user turned Alert sound on (a phone that cannot buzz). */
  const threat = () => put($('#listenThreat', root), t(tonesOn() ? 'listen.threatTone' : 'listen.threat'));
  threat();
  let micKept = '';
  /** The micinfo line says microphone processing was kept; the warnings in the microphone's own report (a Bluetooth
   *  microphone, samples at another rate) go in the card, under the Start button, said once as they change. */
  const micInfo = () => {
    put($('#micinfo', root), micKept);
    const warn = $('#micWarn', root), text = app.listening ? app.micReport().warnings.join(' ') : '';
    put(warn, text);
    warn.hidden = !text;
  };

  // What the card knows: the hum state, the last reading, the fan, the latest family need, and why the tier began.
  let hum: HumState | 'IDLE' = 'IDLE', reading: Reading | null = null, fan: FanState | null = null, heardTier = false;
  let need: { who: string; at: number } | null = null, why = '', busy = false, relayed = 0, seen = 0, onScreen = false;
  const points: Point[] = [];

  // The power line monitor, in a profile that listens to mains: what it said last (looking, heard or not heard), the
  // probe, the charger, and when the hum was lost and the charger stopped (seconds), for "power looks off".
  let mains = listensToMains(app.profile), said: 'looking' | 'heard' | 'not' | null = null, heardNow: MainsReading | null = null;
  let charging: boolean | null = null, noBattery = false, lostAt: number | null = null, stoppedAt: number | null = null;
  let offAt: number | null = null;
  const monitor = createMonitor((c) => (app.trackerConfig = c));
  /** Power looks off (MAINS-004): asked once for each time the charger stopped, never sent. */
  const checkOff = () => {
    const off = powerLooksOff(lostAt, stoppedAt);
    if (!off || off.at === offAt) return;
    offAt = off.at;
    $('#powerOff', root).hidden = false;
    put($('#powerOffText', root), `${t('listen.mains.off', { time: time(off.at * 1000) })} ${t('listen.mains.offAsk')}`);
  };
  let watching = false;
  /** Follows the charger where the browser says; where it cannot (every iPhone target), Listen says so. */
  const watchCharger = () => {
    if (watching) return;
    watching = true;
    void battery().then((b) => {
      if (!b) {
        noBattery = true;
        put($('#noBattery', root), t(isIphoneWeb() ? 'listen.mains.noBatteryIphone' : 'listen.mains.noBattery'));
        return draw();
      }
      charging = b.charging;
      b.addEventListener('chargingchange', () => {
        const was = charging;
        charging = b.charging;
        if (mains && app.listening && was && !charging) { stoppedAt = Date.now() / 1000; checkOff(); }
      });
    });
  };
  /** A reading in the power line monitor: the probe, then heard or not heard (MAINS-003), and its research log row. */
  const onMains = (r: Reading) => {
    const s = monitor.reading(r), now = Date.now();
    if (!s) return;
    heardNow = s.probing ? null : s.m;
    said = s.probing ? (s.ended ? 'not' : 'looking') : s.m.heard ? 'heard' : 'not';
    if (!s.probing && s.lost) { lostAt = now / 1000; checkOff(); }
    const m = heardNow?.heard ? heardNow : null, config: MainsConfig | null = s.probing ? null : s.config;
    put(dev, m ? t('listen.mains.detail', { h: m.config.h, f0: m.config.f0, snr: m.snrDb.toFixed(0), label: app.labelText(m.label) }) : '');
    dev.classList.add('words'); // a sentence with its numbers, not the tier card's reading
    research.log(now, said === 'heard' ? 'heard' : said === 'not' ? 'not heard' : 'looking', { hz: m?.hz, snrDb: m?.snrDb, config, charging });
    draw();
  };

  // The Start, Stop or Resume button: its label says what a tap does (no pressed state as well: "Stop listening,
  // pressed" reads as if stopping were on). It is never disabled, so focus stays on it.
  const showBtn = () => {
    const on = app.listening;
    btn.textContent = !on ? t('listen.start') : app.paused ? t('listen.resume') : t('listen.stop');
    btn.dataset.act = !on ? 'start' : app.paused ? 'resume' : 'stop';
    if (busy) btn.setAttribute('aria-disabled', 'true');
    else btn.removeAttribute('aria-disabled');
  };

  // Pocket mode: a black page with one dim line, from Listen's own state: listening or why not, the tier in the Hollow
  // or the power line heard or not in shelter (never a tier, MAINS-003), passing on, the time, and its label.
  const pocketBtn = $<HTMLButtonElement>('#pocketBtn', root);
  const pocketText = () => {
    const p = app.paused, on = app.listening && !p;
    const heard = !on ? '' : mains ? t(said === 'heard' && heardNow?.heard ? 'listen.pocket.heard' : said === 'not' ? 'listen.pocket.notHeard' : 'listen.mains.looking')
      : hum === 'IDLE' || hum === 'PAUSED' ? '' : t(`listen.word.${hum === 'STOPPED' ? 'NO_HUM' : hum}`);
    return [!app.listening ? t('listen.chip.off') : p ? t('listen.pocket.paused', { why: t(`listen.reason.${p.why}`) }) : t('listen.chip.listening'),
      heard, app.relaying ? t('listen.pocket.relayed', { n: relayed }) : '', time(Date.now()), app.labelText('LIVE')].filter(Boolean).join(' · ');
  };
  /** Where the screen may lock and stop listening: a refused or missing wake lock, or the Home Screen app on an iPhone. */
  const pocketWarn = () => (awake === 'refused' || awake === 'missing' || (iphone && installed) ? t(iphone ? 'listen.pocket.mayLockIphone' : 'listen.pocket.mayLock') : '');
  const pocket = createPocket(() => ({ text: pocketText(), warn: pocketWarn() }), () => {
    app.fanHz = FAN_HZ;
    logRow();
    pocketBtn.focus();
    draw();
  });
  // The battery log: Listen's part of each row, and a line when the last write was not kept.
  const { row: logRow, has: hasLevel } = watchBattery(() => ({ pocket: pocket.on, wakeLock: awakeCsv(awake, iphone && installed) }), () => ($('#batteryLost', root).hidden = batteryRows.kept));
  void hasLevel.then((ok) => {
    const none = $('#batteryNone', root);
    none.textContent = ok ? '' : t(iphone ? 'listen.battery.noneIphone' : 'listen.battery.none');
    none.hidden = ok;
  });
  pocketBtn.onclick = () => {
    pocket.enter();
    app.fanHz = POCKET_FAN_HZ;
    logRow();
    void keepAwake().then(() => { logRow(); draw(); }); // taken again: the screen stays on, black
  };

  const chips = () => {
    const c = $('#chipListen', root);
    c.dataset.on = String(app.listening && !app.paused);
    put(c.lastElementChild as HTMLElement, t(!app.listening ? 'listen.chip.off' : app.paused ? 'listen.chip.paused' : 'listen.chip.listening'));
    put($('#chipRelay', root), t(app.relaying ? 'listen.chip.relayOn' : 'listen.chip.relayOff'));
    const rc = $('#relayCount', root);
    rc.hidden = !app.relaying;
    put(rc, !app.listening ? t('listen.relayIdle') : t(relayed === 1 ? 'listen.relayedOne' : 'listen.relayed', { n: relayed, label: app.labelText(app.heardLabel) }));
  };

  /** The level's cut odds now: at the tier heard, or at AMBER (the next strain) otherwise. */
  const oddsNow = () => {
    const level = Number(app.place.level), at = hum === 'RED' ? 'RED' : 'AMBER';
    return level ? { level, at, ...shared.odds(level, at) } : null;
  };

  const level = () => {
    const box = $('#yourLevel', root);
    box.hidden = mains || (!app.listening && hum === 'IDLE' && !box.dataset.seen); // no level from the power line monitor
    if (box.hidden) return;
    box.dataset.seen = '1'; // once listening has started it stays: after a Stop it reads Unknown
    const o = oddsNow(), { word, dots } = yourLevel(hum, o, fan, !!need && Date.now() - need.at < 30 * 60_000);
    box.dataset.level = word;
    put($('#levelWord', root), t(`listen.level.${word}`));
    const humWhat = hum === 'IDLE' ? t('listen.row.humOff') : hum === 'PAUSED' ? t('listen.row.humPaused') : hum === 'CALIBRATING' ? t('listen.row.humCal') : `${tierWord(hum)} · ${app.labelText(reading?.label ?? 'LIVE')}`;
    const text = [
      t('listen.row.hum', { what: humWhat }),
      t('listen.row.odds', { what: !o ? t('listen.row.oddsPlace') : o.events === 0 ? t('listen.row.oddsNone', { level: o.level }) : t('listen.row.oddsSome', { level: o.level, p: Math.round(o.p * 100), tier: o.at, label: o.label }) }),
      t('listen.row.fan', { what: fan ? t(`listen.row.fan${fan}`, { label: app.labelText('LIVE') }) : t('listen.row.fanOff') }),
      t('listen.row.family', { what: need ? t('listen.row.familyNeed', { who: need.who, time: time(need.at) }) : t('listen.row.familyNone') }),
    ];
    ROWS.forEach((r, i) => {
      const b = $(`#row-${r}`, root);
      b.dataset.sev = $(`#dot-${r}`, root).dataset.sev = String(dots[i]);
      putShaped(b.lastElementChild as HTMLElement, text[i]);
    });
  };

  /** The power line monitor's card: what it hears in words, research only; no tier, no gauge, nothing to do. */
  const drawMains = () => {
    card.dataset.tier = '';
    tierEl.classList.add('idle'); // a sentence, never an alarm-sized word
    if (app.listening) {
      put(tierEl, hum === 'PAUSED' ? t('listen.word.PAUSED') : said === 'heard' && heardNow?.heard
        ? t('listen.mains.heard', { hz: heardNow.hz.toFixed(2), label: app.labelText(heardNow.label) }) : t(said === 'not' ? 'listen.state.NO_HUM' : 'listen.mains.looking'));
    }
    put($('#state', root), t('listen.mains.note'));
    $('#state', root).classList.add('note'); // a standing note, smaller than what is heard
    put($('#doNow', root), '');
    $('#gaugeBox', root).hidden = true;
    $('#strip', root).toggleAttribute('hidden', true);
    $('#why', root).hidden = true;
    $('#noBattery', root).hidden = !noBattery;
    $('#research', root).hidden = !research.on;
  };

  /** Draws the card for the state now; the gauge and strip only while a reading can come. */
  const draw = () => {
    $('#intro', root).hidden = app.listening;
    if (!mains) drawTiers();
    else drawMains();
    chips();
    showBtn();
    level();
    // An iPhone whose screen may lock: say so, and how to stop it, while listening (each CSV's head logs it too). Written
    // as it shows, so the status line says it once.
    const awakeText = awakeKey(iphone, installed, app.listening, awake), line = $('#awakeLine', root);
    put(line, awakeText && t(awakeText));
    line.hidden = !awakeText;
    pocketBtn.hidden = !app.listening;
    $('#pocketTab', root).hidden = !app.listening || !iphone || installed;
    pocket.draw();
    micInfo();
  };
  /** The Hollow's tier card. */
  const drawTiers = () => {
    $('#noBattery', root).hidden = $('#powerOff', root).hidden = $('#research', root).hidden = true;
    const tierNow = hum === 'GREEN' || hum === 'AMBER' || hum === 'RED';
    card.dataset.tier = tierNow ? hum : '';
    const big = tierNow || hum === 'NO_HUM' || hum === 'STOPPED';
    tierEl.classList.toggle('idle', !big);
    if (hum !== 'IDLE') putShaped(tierEl, tierWord(hum));
    put($('#state', root), hum === 'IDLE' ? '' : plainState(hum));
    $('#state', root).classList.remove('note');
    put($('#doNow', root), big ? doNow(hum as DoState) : '');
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
    why = t('listen.why', { time: time(Date.now()), what: [devText(r.deviationMHz!, app.labelText(r.label)), o, t('listen.reports', { ...r2, label: app.labelText(app.heardLabel) })].filter(Boolean).join('; ') });
  };

  app.on('reading', (r: Reading) => {
    // The power line monitor: the tracker's tier never shows or reaches the readings log (MAINS-003).
    if (mains) return void (readings.reading({ ...r, tier: undefined, deviationMHz: undefined }), onMains(r));
    const prev = hum;
    reading = r;
    readings.reading(r);
    if (r.tier) heardTier = true;
    hum = r.state === 'CALIBRATING' ? 'CALIBRATING' : r.state === 'NO_HUM' ? (heardTier ? 'STOPPED' : 'NO_HUM') : r.tier ?? 'NO_HUM';
    points.push({ at: Date.now(), mHz: r.tier ? r.deviationMHz ?? null : null });
    while (points.length && Date.now() - points[0].at > STRIP_S * 1000) points.shift();
    if (r.tier && r.tier !== prev) enter(r);
    put(dev, r.tier ? devText(r.deviationMHz!, app.labelText(r.label)) : hum === 'CALIBRATING' ? '' : t('listen.failsClosed'));
    dev.classList.toggle('words', !r.tier); // a sentence, not a reading: not in the reading's mono face
    draw();
  });
  app.on('paused', (p: Paused) => {
    readings.state(`PAUSED (${p.why})`);
    if (mains) research.log(p.at, `paused ${p.why}`, { charging }, true);
    hum = 'PAUSED';
    heardTier = false; // the gap breaks the run: a NO HUM after it is not a hum that stopped
    fan = null;
    points.push({ at: Date.now(), mHz: null });
    // The microphone did not open again after a sound this phone played: why, with the next step, at once.
    put(dev, app.reopenError ? t('listen.stillPaused', { why: micError(app.reopenError, t('listen.resume')) })
      : t('listen.stopped', { time: clock(Math.floor(p.at / 60000)), why: t(`listen.reason.${p.why}`) }));
    dev.classList.add('words');
    fanEl.className = '';
    put(fanEl, t('listen.fan.paused'));
    gapEl.hidden = true;
    draw();
  });
  app.on('resumed', (g: Gap) => {
    addGap(g); // a planned close too: the log keeps it with its reason
    readings.state('LISTENING');
    if (planned(g)) return; // no gap line, so nothing is said
    hum = 'CALIBRATING';
    put(dev, t('listen.again'));
    dev.classList.add('words');
    put($('#gapText', root), gapLine(g));
    gapEl.hidden = false;
    seen = 0;
    draw();
  });
  app.on('listening', (on) => {
    readings.state(on ? 'LISTENING' : 'STOPPED');
    // After a Stop: "Not listening", not "Not listening yet".
    if (!on) { hum = 'IDLE'; fan = null; reading = null; heardTier = false; put(tierEl, t('listen.chip.off')); put(dev, ''); put(fanEl, ''); fanEl.className = ''; }
    // The power line monitor probes afresh at each Start; a Stop ends the research log's run of rows.
    said = heardNow = lostAt = stoppedAt = null;
    if (on && mains) { said = 'looking'; monitor.start(); }
    if (!on && mains) research.log(Date.now(), 'stopped', { charging }, true);
    draw();
  });
  app.on('relayed', () => { relayed++; chips(); pocket.draw(); });
  app.on('relaying', chips);
  app.on('noise', (n: Noise) => ($('#chipNoise', root).hidden = !n.noisy));
  app.on('arrival', ({ decoded: d, at }: Heard) => {
    if (d.type === TYPES.NEED) { need = { who: who(d.payload.member), at }; level(); }
  });
  app.on('packet', level); // a report can change this level's odds
  // The Pass on and Alert sound settings live in Settings: read them again when the sheet closes.
  document.getElementById('settings')?.addEventListener('close', () => { chips(); threat(); });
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
        micKept = s.echoCancellation || s.noiseSuppression || s.autoGainControl ? t('listen.micKept') : '';
        micInfo();
      }
      if (app.listening) { await keepAwake(); logRow(); }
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
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && app.listening) void keepAwake().then(() => { logRow(); draw(); }); });

  const fanLog: string[] = [];
  app.on('fan', (r: FanReading) => {
    if (fanEl.className !== r.state) fanEl.className = r.state;
    put(fanEl, `${t(`listen.fan.${r.state}`)} · ${app.labelText(r.label)}`);
    if (fan !== r.state) { fan = r.state; level(); }
    fanLog.push([new Date().toISOString(), r.t.toFixed(2), r.levelDb.toFixed(1), r.baselineDb.toFixed(1), r.floorDb.toFixed(1), r.runningDb?.toFixed(1) ?? '', r.steady, r.state].join(','));
    if (fanLog.length > FAN_LOG_MAX) fanLog.shift();
  });
  $('#gapSave', root).onclick = () => save('listening', gapCsv(gaps()));
  $('#batterySave', root).onclick = () => save('battery', batteryRows.csv());
  const fanCsv = () => ['time,t_s,level_db,baseline_db,floor_db,running_db,steady,state', ...fanLog].join('\n');

  // Power looks off: the user checks a "Power cut here" report on the Report tab and sends it, or not; nothing is sent here.
  $('#powerOffReport', root).onclick = () => {
    $('#powerOff', root).hidden = true;
    app.emit('prefill', { code: POWER_CUT, why: t('listen.mains.offWhy', { time: time((offAt ?? 0) * 1000) }) });
    location.hash = 'report';
  };
  $('#powerOffNo', root).onclick = () => { $('#powerOff', root).hidden = true; card.focus(); };
  // Research mode: a numbered mark in the log for the tester to write down, and the log saved as CSV.
  $('#markBtn', root).onclick = () => put($('#marked', root), t('listen.research.marked', { n: research.mark(Date.now()), time: time(Date.now()) }));
  $('#researchSave', root).onclick = () => save('research', research.csv());

  /** The profile's way of listening: the Hollow's tier card or the power line monitor; its words, its Settings section,
   *  and a fresh probe if it starts listening to the power line while listening. */
  const mode = () => {
    mains = listensToMains(app.profile);
    put($('#listenTitle', root), t(mains ? 'listen.mains.title' : 'listen.title'));
    $('#intro', root).innerHTML = t(mains ? 'listen.mains.intro' : 'listen.intro');
    $('#wordsBody', root).innerHTML = t(mains ? 'listen.mains.words' : 'listen.words.body');
    put($('#replayNote', root), t(mains ? 'listen.replay.mains' : 'listen.replay.hollow', { label: app.labelText('REPLAY') }));
    if (mains) watchCharger();
    said = heardNow = null;
    if (mains && app.listening) { said = 'looking'; monitor.start(); }
    mountSettings(fanCsv, () => { threat(); draw(); }, mains);
    draw();
  };
  app.on('profile', mode);

  // Not hearing is never shown as a reading, so a silenced microphone never reads NO HUM, and the fan line waits too.
  // On hearing again, the gap line (above the card, so it is seen) says what was missed until it has been on screen for
  // 60 s in all, or is tapped.
  new IntersectionObserver(([e]) => (onScreen = e.isIntersecting)).observe(gapEl);
  setInterval(() => {
    if (!gapEl.hidden && onScreen && !document.hidden && ++seen >= GAP_SEEN_S) gapEl.hidden = true;
    micInfo(); // the microphone's report fills in while listening (a Bluetooth microphone, the measured rate)
  }, 1000);
  gapEl.onclick = () => (gapEl.hidden = true);
  mode();
}

/** Saves a dated CSV, headed by one `#` line from the microphone's report: through the share sheet where it takes
 *  files (an iPhone has no Downloads folder to open), else as a download. */
function save(name: string, csv: string) {
  const head = csvHead(app.micReport(), { target: target(), wakeLock: awakeCsv(awake, isIphoneWeb() && isStandalone()), version: VERSION });
  void saveCsv(`stratum-${name}-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`, `${head}\n${csv}`);
}

/** The Listen section of Settings (#set-listen): Vibrate where the phone can buzz, else Alert sound (off unless turned
 *  on); what each alert feels or sounds like (no hum tier with the power line monitor, `mains`, which never warns);
 *  research mode there; the fan test log and the readings log. `changed`: Alert sound or research mode changed. */
function mountSettings(fanCsv: () => string, changed: () => void, mains: boolean) {
  const slot = document.getElementById('set-listen');
  if (!slot) return;
  const buzz = canVibrate(), feel = (buzz ? ['Amber', 'Red', 'Fan', 'Need', 'Sent', 'Count', 'None'] : ['Amber', 'Red', 'Fan', 'Need', 'Count', 'None'])
    .filter((k) => !mains || (k !== 'Amber' && k !== 'Red'));
  const again = `settings.listen.${buzz ? 'feel' : 'tone'}Again${mains ? 'Mains' : ''}`;
  slot.setAttribute('aria-labelledby', 'set-listen-title');
  slot.innerHTML = `<h3 id="set-listen-title">${t('settings.listen.title')}</h3>
    ${buzz ? `<label class="check row-check"><input type="checkbox" id="vibrateOn" /> ${t('settings.listen.vibrate')}</label>` : `
    <p class="instr">${t('settings.listen.noBuzz')}</p>
    <label class="check row-check"><input type="checkbox" id="alertSoundOn" /> ${t('settings.listen.alertSound')}</label>
    <p class="muted">${t('settings.listen.alertSoundBody')}${isIphoneWeb() ? ` ${t('settings.listen.alertSoundIphone')}` : ''}</p>`}
    <details id="feelMore"><summary>${t('settings.listen.feel')}</summary>
      ${buzz ? '' : `<p>${t(isIphoneWeb() ? 'settings.listen.feelIphone' : 'settings.listen.feelNoBuzz')}</p>`}
      <ul class="feel">${feel.map((k) => `<li>${t(`settings.listen.${buzz ? 'feel' : 'tone'}${k}`)}</li>`).join('')}</ul>
      <p class="muted">${t(again)}<span id="screenOn"> ${t(isIphoneWeb() ? 'settings.listen.screenOnIphone' : 'settings.listen.screenOn')}</span></p>
    </details>
    ${mains ? `<label class="check row-check"><input type="checkbox" id="researchOn" /> ${t('settings.listen.research')}</label>
    <p class="muted">${t('settings.listen.researchBody')}</p>` : ''}
    <details id="fanMore"><summary>${t('settings.listen.fanLog')}</summary>
      <p class="muted">${t('settings.listen.fanBody')}</p>
      <button id="fanSave">${t('settings.listen.fanSave')}</button>
    </details>
    <details id="readingsMore"><summary>${t('settings.listen.readingsLog')}</summary>
      <p class="muted">${t('settings.listen.readingsBody')}</p>
      <button id="readingsSave">${t('settings.listen.readings')}</button>
    </details>`;
  slot.hidden = false;
  // "The screen stays on while listening" only where the wake lock exists and has not been refused; never in the Home
  // Screen app on an iPhone, where before iOS 18.4 it is granted and the screen locks all the same (Listen says so).
  const screenOn = () => ($('#screenOn', slot).hidden = !canWakeLock() || awake === 'refused' || (isIphoneWeb() && isStandalone()));
  screenOn();
  $('#feelMore', slot).addEventListener('toggle', screenOn);
  if (buzz) {
    const vibrateOn = $<HTMLInputElement>('#vibrateOn', slot);
    vibrateOn.checked = store.get(VIBRATE_KEY) !== 'off';
    vibrateOn.onchange = () => store.set(VIBRATE_KEY, vibrateOn.checked ? null : 'off');
  } else {
    const soundOn = $<HTMLInputElement>('#alertSoundOn', slot);
    soundOn.checked = store.get(ALERT_SOUND_KEY) === 'on';
    soundOn.onchange = () => { store.set(ALERT_SOUND_KEY, soundOn.checked ? 'on' : null); changed(); };
  }
  const researchOn = slot.querySelector<HTMLInputElement>('#researchOn');
  if (researchOn) {
    researchOn.checked = research.on;
    researchOn.onchange = () => { research.on = researchOn.checked; researchOn.checked = research.on; changed(); }; // high-risk mode refuses it
  }
  $('#fanSave', slot).onclick = () => save('fan', fanCsv());
  $('#readingsSave', slot).onclick = () => save('readings', readings.csv());
}

