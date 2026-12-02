import type { FanReading } from '../../core/air/fan.ts';
import type { Reading } from '../../core/tracker/tracker.ts';
import { VIBRATE_KEY } from '../alerts.ts';
import { $, app, clock, store, type Paused } from '../app.ts';
import { addGap, gapCsv, gapLine, gaps, WHY_TEXT, type Gap } from '../gaps.ts';
import { shared } from './ledger.ts';
import { CALIBRATING_TEXT, devText, REPLAY_DETAILS, REPLAY_SUMMARY, REPLAY_TEXT, TIER_TEXT } from '../tiers.ts';

/** Writes only on change: #tier is a live region, and rewriting the same text makes screen readers say it again. */
const put = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };

// The air line: a prompt to check, not a diagnosis (docs/intent/air/fan-design.md).
const FAN_TEXT = {
  LISTENING: 'Fan: listening for a steady fan',
  RUNNING: 'Fan: running',
  STOPPED: 'FAN STOPPED: the air may stop moving. Check the fan and the vents, and move to moving air if you feel unwell.',
} as const;
const FAN_LOG_MAX = 36000; // one hour at 10 readings a second
const GAP_SEEN_S = 60; // the gap line stays until it has been on screen this long, or is tapped

/** The browser's microphone error, in plain words with a next step; `button`: the label to tap again. */
function micError(e: unknown, button = 'Start listening') {
  if (!navigator.mediaDevices) return 'This page must be opened over https to use the microphone.';
  if ((e as Error).name === 'ReloadError') return (e as Error).message;
  if ((e as Error).name === 'NotAllowedError') return `Microphone permission was refused. Allow the microphone for this page in the browser settings, then tap ${button} again.`;
  return 'The microphone could not be opened. Close other apps using it and try again.';
}

/** Keeps the screen on while listening, where the browser can; a refusal (low battery, say) changes nothing else. */
async function keepAwake() {
  if (!('wakeLock' in navigator)) return;
  try { await navigator.wakeLock.request('screen'); } catch { /* not allowed now: listening goes on */ }
}
// The browser drops the lock when the page is hidden: take it again on return. Listening has no stop, so the lock ends with the page.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && app.listening) void keepAwake(); });

export function mountListen(root: HTMLElement) {
  root.innerHTML = `
    <h2>Listen to the grid</h2>
    <p class="muted">Listens for the Hollow's 400 Hz grid hum. <span class="try-it">To try it, play judge mode (from the home page) with Sound on, on a laptop or a second phone, and hold this phone about 30 cm from its speaker.</span> Uses the microphone on this phone only. Nothing is recorded or uploaded.</p>
    <button id="listenBtn">Start listening</button>
    <p id="tier" class="idle" role="status" aria-live="polite">Not listening yet</p>
    <p id="dev"></p>
    <div role="status"><button id="gap" class="notice" hidden><span id="gapText"></span><span class="muted">Tap to hide</span></button></div>
    <p id="odds" hidden></p>
    <p id="fan" role="status" aria-live="polite"></p>
    <p id="replay" class="muted">${REPLAY_SUMMARY}</p>
    <details id="replayMore"><summary>How sure is this?</summary><p class="muted">${REPLAY_TEXT}</p><p class="muted">${REPLAY_DETAILS}</p></details>
    <p id="micinfo" class="muted"></p>
    <details id="fanMore"><summary>Fan test log (for testers)</summary>
      <p class="muted">For testing the fan alert: saves this session's fan readings (time, level, state) as a CSV file. Nothing is uploaded.</p>
      <button id="fanSave">Save fan log</button>
    </details>
    <details id="gapMore"><summary>Listening log</summary>
      <p class="muted">When this phone stopped checking the hum (screen off, app in background, microphone silenced or stopped, sound interrupted) and started again, the last 20 times. Kept on this phone only and saved as a CSV file. Nothing is uploaded.</p>
      <button id="gapSave">Save listening log</button>
    </details>
    <label class="check"><input type="checkbox" id="relayOn" /> Pass on messages for others</label>
    <p id="relayCount" role="status" aria-live="polite">Relaying starts when you tap Start listening.</p>
    <p class="muted">With no network, phones carry each other's messages a few metres at a time; this phone never decodes other families' messages, it only repeats them.</p>
    <label class="check"><input type="checkbox" id="vibrateOn" /> Vibrate on alerts</label>
    <p class="muted">A different pattern for each alert: one long buzz at AMBER; three short and three long at RED; long, short, long for a fan stop; two short taps for a family need; three short taps for a public water or route alert. RED and a fan stop buzz again every 30 s until you tap Seen. The screen stays on while listening. Phones without a vibration motor (and iPhones) skip the buzz; the alert still shows and is read out by a screen reader.</p>`;
  const btn = $<HTMLButtonElement>('#listenBtn', root);

  const relayOn = $<HTMLInputElement>('#relayOn', root);
  relayOn.checked = app.relaying;
  relayOn.onchange = () => {
    app.relaying = relayOn.checked;
    store.set('stratum.relay', relayOn.checked ? null : 'off');
  };
  const vibrateOn = $<HTMLInputElement>('#vibrateOn', root);
  vibrateOn.checked = store.get(VIBRATE_KEY) !== 'off';
  vibrateOn.onchange = () => store.set(VIBRATE_KEY, vibrateOn.checked ? null : 'off');
  let relayed = 0;
  // Relaying runs only while the microphone is open, so the count appears only from then on.
  const showRelayed = () => ($('#relayCount', root).textContent = `Passed on ${relayed} message${relayed === 1 ? '' : 's'} this session · LIVE`);
  app.on('listening', showRelayed);
  app.on('relayed', () => { relayed++; showRelayed(); });

  // The button says what a tap does: start, nothing while listening, or resume while paused.
  const showBtn = () => {
    btn.disabled = app.listening && !app.paused;
    btn.textContent = !app.listening ? 'Start listening' : app.paused ? 'Resume listening' : 'Listening';
  };
  for (const e of ['listening', 'paused', 'resumed'] as const) app.on(e, showBtn);
  btn.onclick = async () => {
    btn.disabled = true;
    const resuming = app.listening;
    try {
      if (resuming) await app.resume();
      else {
        const s = await app.listen();
        $('#micinfo', root).textContent = s.echoCancellation || s.noiseSuppression || s.autoGainControl
          ? 'Warning: this browser kept some microphone processing on; readings may be less accurate.'
          : '';
      }
      void keepAwake();
    } catch (e) {
      if (resuming) put($('#dev', root), `Still paused. ${micError(e, 'Resume listening')}`);
      else {
        $('#tier', root).className = 'idle';
        $('#tier', root).textContent = `Not listening. ${micError(e)}`;
        $('#dev', root).textContent = '';
      }
    }
    showBtn();
  };

  const fanLog: string[] = [];
  app.on('fan', (r: FanReading) => {
    const fan = $('#fan', root);
    if (fan.className !== r.state) fan.className = r.state;
    put(fan, `${FAN_TEXT[r.state]} · ${r.label}`);
    fanLog.push([new Date().toISOString(), r.t.toFixed(2), r.levelDb.toFixed(1), r.baselineDb.toFixed(1), r.floorDb.toFixed(1), r.runningDb?.toFixed(1) ?? '', r.steady, r.state].join(','));
    if (fanLog.length > FAN_LOG_MAX) fanLog.shift();
  });
  const save = (name: string, csv: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `stratum-${name}-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
    a.click();
  };
  $('#fanSave', root).onclick = () => save('fan', ['time,t_s,level_db,baseline_db,floor_db,running_db,steady,state', ...fanLog].join('\n'));
  $('#gapSave', root).onclick = () => save('listening', gapCsv(gaps()));

  // Not hearing is never shown as a reading, so a silenced microphone never reads NO HUM, and the fan line waits too.
  // On hearing again, the gap line says what was missed until it has been on screen for 60 s in all, or is tapped.
  const gapEl = $<HTMLButtonElement>('#gap', root);
  let seen = 0, onScreen = false;
  new IntersectionObserver(([e]) => (onScreen = e.isIntersecting)).observe(gapEl);
  setInterval(() => { if (!gapEl.hidden && onScreen && !document.hidden && ++seen >= GAP_SEEN_S) gapEl.hidden = true; }, 1000);
  gapEl.onclick = () => (gapEl.hidden = true);
  app.on('paused', (p: Paused) => {
    $('#tier', root).className = '';
    put($('#tier', root), 'PAUSED: not listening');
    put($('#dev', root), `Stopped ${clock(Math.floor(p.at / 60000))}. Reason: ${WHY_TEXT[p.why]}.`);
    $('#fan', root).className = '';
    put($('#fan', root), 'Fan: paused');
    $('#odds', root).hidden = gapEl.hidden = true;
  });
  app.on('resumed', (g: Gap) => {
    addGap(g);
    put($('#tier', root), 'Listening again: checking the hum…');
    put($('#dev', root), '');
    put($('#gapText', root), gapLine(g));
    gapEl.hidden = false;
    seen = 0;
  });

  app.on('reading', (r: Reading) => {
    const tier = $('#tier', root), dev = $('#dev', root), odds = $('#odds', root);
    // Under strain, this phone's level's cut odds from the Ledger tab (level chosen on the Report tab).
    const level = Number(app.place.level);
    odds.hidden = !(level && (r.tier === 'AMBER' || r.tier === 'RED'));
    if (!odds.hidden) put(odds, shared.line(level, r.tier as 'AMBER' | 'RED'));
    const cls = r.state === 'NO_HUM' ? 'NO_HUM' : r.tier ?? '';
    if (tier.className !== cls) tier.className = cls;
    if (r.state === 'NO_HUM') {
      put(tier, TIER_TEXT.NO_HUM);
      put(dev, 'No 400 Hz grid hum heard. A normal room reads NO HUM: play judge mode with Sound on, nearby.');
    } else if (r.state === 'CALIBRATING') {
      put(tier, 'Calibrating…');
      put(dev, `${CALIBRATING_TEXT} Keep the phone still.`);
    } else if (r.tier) {
      put(tier, TIER_TEXT[r.tier]);
      put(dev, devText(r.deviationMHz!, r.label));
    }
  });
}
