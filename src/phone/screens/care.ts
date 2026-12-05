// Breath Count (problem 10): a breath counter, not a medical device. Every live count gives the counter-only output
// (the number, no colour, no advice). The WHO-chart classifier (src/core/care/breath.ts) runs only on the Hollow's
// scripted fictional count, "Try Ana's count", labelled SIMULATED (D-16), never beside a live count, and nothing it
// works out leaves the phone: Ana's request is the plain codebook "Medicine" need. Only a profile with the scripted
// count (the Hollow) shows Ana's card; shelter mode has the counter alone. Outside src/core.
import { classify, DISCLAIMER, needRequest, type BreathResult } from '../../core/care/breath.ts';
import { TYPES } from '../../core/packet/codec.ts';
import { esc, tierCard, type CardTier } from '../../shared/tiercard.ts';
import { COUNT_BUZZ, rhythm, tonesOn } from '../alerts.ts';
import { $, app } from '../app.ts';
import { MEDICINE } from '../codebook.ts';
import { codeLabel, t, time } from '../i18n.ts';
import { holdToSend, send } from '../send.ts';
import { playClip } from '../voice.ts';

const MINUTE = 60000;
/** The recorded clip for each Care step, by the care catalogue key whose words it speaks: the count starting, a count
 *  that is valid, and one that is not. Played on the user's own tap (Start, or the count they started ending). */
export const CARE_CLIPS = { start: 'care.counting', valid: 'care.compare', invalid: 'care.missed' } as const;
// shortcut: the core's count checks (breath.ts) copied here, since classify() needs an age; move them to a core count
// export under a BREATH spec when src/core is next opened (LID).
const DEBOUNCE_MS = 250, RATE_MIN = 10, RATE_MAX = 120, GAP_FACTOR = 3;
const RING = 2 * Math.PI * 44; // the count ring's circumference, r = 44 in a 100 x 100 box

/** A live count, checked as a count only (no chart, no age, no advice): taps closer than 250 ms are one double tap; a
 *  count is not valid when it stopped before a minute, has a gap over 3 typical intervals (missed taps), or is under
 *  10 or over 120. */
export function counted(tapsMs: number[], elapsedMs: number): { breaths: number; ignored: number; why?: 'short' | 'gap' | 'odd' } {
  const kept: number[] = [];
  let ignored = 0;
  for (const x of tapsMs) {
    if (x >= MINUTE) break;
    if (!kept.length || x - kept[kept.length - 1] >= DEBOUNCE_MS) kept.push(x);
    else ignored++;
  }
  const breaths = kept.length;
  if (elapsedMs < MINUTE) return { breaths, ignored, why: 'short' };
  if (breaths < RATE_MIN || breaths > RATE_MAX) return { breaths, ignored, why: 'odd' };
  const intervals = kept.slice(1).map((x, i) => x - kept[i]);
  const median = [...intervals].sort((a, b) => a - b)[intervals.length >> 1];
  const gaps = [kept[0], ...intervals, MINUTE - kept[kept.length - 1]];
  return gaps.some((g) => g > GAP_FACTOR * median) ? { breaths, ignored, why: 'gap' } : { breaths, ignored };
}

/** The counter-only result card (HTML): "38 breaths in 60 s · LIVE. Compare with your chart.", grey, with the label in words (no chip); a
 *  count that is not valid shows no number at all. */
export function countCard(c: ReturnType<typeof counted>) {
  const [word, action] = c.why
    ? [t('care.invalid'), `${t(`care.why.${c.why}`)} ${t('care.missed')}`]
    : [`${c.breaths === 1 ? t('care.resultOne') : t('care.result', { n: c.breaths })} · ${app.labelText('LIVE')}`, `${t('care.compare')}${c.ignored ? ` ${t('care.ignored', { n: c.ignored })}` : ''}`];
  return `<div class="tiercard"><p class="tc-word">${esc(word)}</p><p class="tc-action">${esc(action)}</p></div>`;
}

/** Ana's scripted count (fictional): her two-year-old, cough, no danger signs, 46 even breaths in a minute. */
export const ANA = { years: 2, months: 2, taps: Array.from({ length: 46 }, (_, i) => 650 + 1300 * i) };
export const anaResult = (): BreathResult => classify({
  ageMonths: ANA.years * 12 + ANA.months, cough: true, tapsMs: ANA.taps, elapsedMs: MINUTE, label: 'SIMULATED',
  signs: { chestIndrawing: false, unableToDrink: false, vomitsEverything: false, convulsions: false, sleepyOrUnconscious: false },
});

export function mountCare(root: HTMLElement) {
  root.innerHTML = `
    <h2>${t('care.title')}</h2>
    <p id="disclaimer" class="info" role="note">${t('care.disclaimer')}</p>
    <h3>${t('care.countTitle')}</h3>
    <p class="instr">${t('care.how')}</p>
    <div id="countBar" class="countbar">
      <p class="count"><span id="left">${t('care.left', { n: 60 })}</span> · <span id="taps">${t('care.breaths', { n: 0 })}</span> · ${esc(app.labelText('LIVE'))}</p>
      <button id="start">${t('care.start')}</button>
      <button id="stop" hidden>${t('care.stop')}</button>
    </div>
    <button id="tap" class="tap" hidden>
      <svg class="ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle class="ring-bg" cx="50" cy="50" r="44"/><circle id="ringFg" class="ring-fg" cx="50" cy="50" r="44" stroke-dasharray="${RING}" stroke-dashoffset="${RING}" transform="rotate(-90 50 50)"/><text id="ringN" x="50" y="50" dominant-baseline="central" text-anchor="middle">0</text></svg>
      <span>${t('care.tap')}</span>
    </button>
    <p class="muted">${t('care.missed')}</p>
    <p id="announce" class="sr-only" role="status" aria-live="polite"></p>
    <div id="result" class="result" tabindex="-1" hidden></div>
    <p id="careThreat" class="threat muted"></p>
    <section id="ana" class="ana" aria-labelledby="anaTitle">
      <h3 id="anaTitle">${t('care.anaTitle')}</h3>
      <p class="muted">${t('care.anaIntro')}</p>
      <button id="tryAna">${t('care.anaTry')}</button>
      <div id="anaResult" class="result" tabindex="-1" hidden></div>
      <div id="need" hidden>
        <ul class="needs">
          <li>${t('care.needTo')}</li>
          <li id="needFamily"></li>
          <li id="careWhere"></li>
          <li>${t('care.needReal')}</li>
        </ul>
        <button id="request">${t('care.request')}</button>
        <p id="careSent" role="status"></p>
        <button id="careFamily" hidden>${t('care.goFamily')}</button>
      </div>
    </section>`;

  const start = $<HTMLButtonElement>('#start', root), stop = $<HTMLButtonElement>('#stop', root), tap = $<HTMLButtonElement>('#tap', root);
  const announce = $('#announce', root), result = $('#result', root);
  let stopCount = () => {}; // ends a running count

  // Ana's request: who it goes to and what it needs, before the button.
  const lv = () => app.place.level, sc = () => app.place.sector;
  const place = () => ({ level: lv(), sector: String.fromCharCode(65 + Number(sc())) });
  const showNeeds = () => {
    $('#needFamily', root).textContent = t(app.family ? 'care.needFamilyOk' : 'care.needFamilyNo');
    $('#careWhere', root).textContent = lv() && sc() ? t('care.where', place()) : t('care.noPlace');
    // Counting makes no sound, unless the user turned Alert sound on (a phone that cannot buzz): then its end does.
    const threat = t(tonesOn() ? 'care.threatTone' : 'care.threat');
    if ($('#careThreat', root).textContent !== threat) $('#careThreat', root).textContent = threat;
  };
  showNeeds();
  new MutationObserver(showNeeds).observe(root, { attributeFilter: ['hidden'] }); // back from the Report or Family tab
  document.getElementById('settings')?.addEventListener('close', showNeeds); // Alert sound may have changed
  app.on('family', showNeeds);
  // Ana's fictional count only where the profile has the scripted count (the Hollow), never in shelter mode (D-16).
  const careMode = () => ($('#ana', root).hidden = app.profile.care !== 'scripted');
  careMode();
  app.on('profile', careMode);

  const tryAna = $<HTMLButtonElement>('#tryAna', root);
  let ana: BreathResult | null = null; // Ana's scripted result, while it is shown
  start.onclick = () => {
    const taps: number[] = [], t0 = performance.now();
    let said = 60;
    if (tonesOn()) app.audio().catch(() => {}); // sound starts only inside a tap: the end-of-count tone needs it
    result.hidden = true;
    // A live count never sits beside Ana's scripted tier card and its medicine advice.
    $('#anaResult', root).hidden = $('#need', root).hidden = true;
    ana = null;
    tryAna.setAttribute('aria-disabled', 'true'); // not disabled: focus rules hold
    start.hidden = true;
    stop.hidden = false;
    tap.hidden = false;
    $('#taps', root).textContent = t('care.breaths', { n: 0 });
    $('#ringN', root).textContent = '0';
    announce.textContent = t('care.counting');
    tap.focus();
    void playClip(CARE_CLIPS.start); // a recorded step, where one is bundled; nothing plays where none is

    const tick = () => {
      const ms = Math.min(MINUTE, performance.now() - t0), left = Math.ceil((MINUTE - ms) / 1000);
      $('#left', root).textContent = t('care.left', { n: left });
      $('#ringFg', root).setAttribute('stroke-dashoffset', String(RING * (1 - ms / MINUTE)));
      // Screen readers hear the time every 10 s only: a per-second live region would talk over the count.
      if (left < said && left % 10 === 0 && left > 0) {
        said = left;
        announce.textContent = t('care.secondsLeft', { n: left });
      }
      if (left === 0) finish();
    };
    stopCount = () => {
      clearInterval(timer);
      tryAna.removeAttribute('aria-disabled');
      tap.hidden = stop.hidden = true;
      start.hidden = false;
      announce.textContent = ''; // no stale "10 seconds left" left in the page
    };
    const finish = (auto = true) => { // the timer's end, unless Stop was tapped
      stopCount();
      start.textContent = t('care.again');
      const c = counted(taps, performance.now() - t0);
      result.innerHTML = countCard(c);
      result.hidden = false;
      void playClip(c.why ? CARE_CLIPS.invalid : CARE_CLIPS.valid, { auto }); // by itself at the timer's end: rule 10
      rhythm(COUNT_BUZZ); // the alert cue map: a buzz, or the tone where the phone cannot buzz and Alert sound is on
      result.focus(); // the focused tap target is hidden: the card is read out once, from focus
    };
    tap.onclick = () => {
      taps.push(performance.now() - t0);
      $('#taps', root).textContent = taps.length === 1 ? t('care.breath') : t('care.breaths', { n: taps.length });
      $('#ringN', root).textContent = String(taps.length);
    };
    stop.onclick = () => finish(false);
    const timer = setInterval(tick, 200);
    tick();
  };

  // The scripted fictional count: the only place the chart classifies, and every number on it is SIMULATED.
  tryAna.onclick = () => {
    if (tryAna.getAttribute('aria-disabled') === 'true') return; // not during a live count
    ana = anaResult();
    const box = $('#anaResult', root), c = ana.classification;
    const tier: CardTier = c === 'RED' || c === 'AMBER' || c === 'GREEN' ? c : 'NO_HUM';
    box.innerHTML = `<p class="muted">${esc(t('care.anaInputs', { years: ANA.years, months: ANA.months, n: ana.rate ?? 0 }))}</p>` +
      tierCard(tier, tier, ana.card, 'SIMULATED') +
      `<p>${esc(t('care.rate', { n: ana.rate ?? 0, fast: ana.threshold ?? 0, label: ana.label }))}</p><p class="info">${esc(DISCLAIMER)}</p>`;
    box.hidden = false;
    $('#need', root).hidden = !needRequest(ana);
    $('#careSent', root).textContent = $('#careSent', root).className = '';
    $('#careFamily', root).hidden = true;
    showNeeds();
    box.focus();
  };

  $<HTMLButtonElement>('#careFamily', root).onclick = () => (location.hash = 'family'); // phone.ts switches tabs on hashchange
  const request = $<HTMLButtonElement>('#request', root);
  const held = holdToSend(request, (s) => { $('#careSent', root).className = ''; $('#careSent', root).textContent = s; }); // high-risk mode
  request.onclick = async (e) => {
    const btn = e.currentTarget as HTMLButtonElement, sent = $('#careSent', root);
    if (!ana || !needRequest(ana) || btn.getAttribute('aria-disabled') === 'true') return;
    if (!app.family) {
      sent.className = 'err';
      $('#careFamily', root).hidden = false;
      sent.textContent = t('care.noFamily');
      return;
    }
    if (!lv() || !sc()) {
      sent.className = 'err';
      sent.textContent = t('care.noPlace');
      return;
    }
    if (!held.pass(e)) return; // a 1 s hold or a second press
    const unlock = app.audio(); // start sound inside the tap: iOS Safari allows it only there; send() reports a failure
    unlock.catch(() => {});
    btn.setAttribute('aria-disabled', 'true'); // not disabled: focus stays on the button while it sends
    sent.className = '';
    const what = codeLabel({ code: MEDICINE });
    try {
      // The plain "Medicine" need: no tier and no rate from the scripted count goes on air (D-16).
      await send({
        keys: 'family', type: TYPES.NEED,
        payload: { member: app.member, code: MEDICINE, value: 0, flags: 0, level: Number(lv()), sector: Number(sc()) },
      }, {
        unlock,
        waiting: (n) => (sent.textContent = t(n === 1 ? 'report.waiting1' : 'report.waitingN', { what, n })),
        playing: () => (sent.textContent = t('care.sending', place())),
      });
      sent.textContent = t('care.sentAt', { time: time(Date.now()) });
    } catch (err) {
      sent.className = 'err';
      sent.textContent = t('report.notSent', { why: (err as Error).message }); // what happened: dropped, no family key, no sound
    } finally {
      btn.removeAttribute('aria-disabled');
    }
  };
}
