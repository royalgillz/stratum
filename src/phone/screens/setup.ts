// "Before the next cut" (4A.3): the setup flow, a page of its own until it ends, then the app. One step at a time: the
// language, joining the site (shelter mode), the family, a meeting place, what to know before relying on STRATUM, alerts,
// a PIN, a test with a second phone. Any step can be skipped, and so can the whole of it; how far it got is kept
// (stratum.setup), so a reload goes on from there; Settings runs it again (#set-setup). Outside src/core.
import { canNotify, canVibrate } from '../../shared/platform.ts';
import { esc } from '../../shared/tiercard.ts';
import { requestNotice } from '../alerts.ts';
import { $, app, packetId, store, type RelayMode } from '../app.ts';
import { CODEBOOK, message, refOf } from '../codebook.ts';
import { readCode } from '../../core/familycode/familycode.ts';
import type { FamilyCode } from '../../core/familycode/types.ts';
import { bdi, codeLabel, num, t } from '../i18n.ts';
import { languagePicker } from '../lang-picker.ts';
import { siteInfo } from '../places.ts';
import { createFamily, joinFamily } from './family.ts';
import { holdToSend, send, statusText, type SendStatus } from '../send.ts';
import { joinSite, readSiteCode } from '../site.ts';
import { hasPin, setHighRisk, setPin } from '../vault.ts';

/** How far setup got on this phone: a step's name, `done`, or nothing before the first open is answered. */
export const SETUP = 'stratum.setup';
const MEET = 'stratum.meet', TIME = 'stratum.setuptime';
type Step = 'lang' | 'site' | 'family' | 'meet' | 'safety' | 'alerts' | 'pin' | 'test' | 'end';
const ALL: Step[] = ['lang', 'site', 'family', 'meet', 'safety', 'alerts', 'pin', 'test', 'end'];
/** The steps this phone shows: the language only when there is a choice, the site only in shelter mode. */
const steps = () => ALL.filter((s) => (s !== 'lang' || languagePicker.offered.length > 1) && (s !== 'site' || app.profile.places === 'site'));
const h = (key: string, vars?: Record<string, string | number>) => esc(t(key, vars));

/** Whether setup has started on this phone and not yet ended or been skipped. */
export const setupRunning = () => { const s = store.get(SETUP); return s !== null && s !== 'done'; };

export interface SetupHost {
  /** The page setup draws into while it runs; the app's tabs and screens are hidden meanwhile. */
  root: HTMLElement;
  /** 3iC.1's Add to Home Screen card, shown in place of the notice on an iPhone in a Safari tab; null elsewhere. */
  install: ((level: 'h3' | 'h4', id: string) => string) | null;
  /** Called when setup ends (finished or skipped): the app shows its first tab. */
  done: () => void;
}

/** Starts setup at the first step (or where it stopped), drawn in `host.root`. */
export function runSetup(host: SetupHost, from = store.get(SETUP)) {
  const all = steps(), started = Date.now();
  let i = Math.max(0, all.indexOf(from as Step));
  const { root } = host;

  const draw = () => {
    const step = all[i];
    store.set(SETUP, step);
    const last = i === all.length - 1;
    root.innerHTML = `<section class="setup-step" aria-labelledby="setupTitle">
      <p class="muted">${h('setup.stepOf', { n: i + 1, total: all.length })}</p>
      <h2 id="setupTitle" tabindex="-1">${h(`setup.${step}.title`)}</h2>
      <div class="setup-body">${body(step)}</div>
      <div class="row setup-nav">
        ${i > 0 ? `<button id="setupBack">${h('setup.back')}</button>` : ''}
        <button id="setupNext" class="primary">${h(last ? 'setup.finish' : 'setup.next')}</button>
        ${last ? '' : `<button id="setupSkip" class="linkish">${h('setup.skipAll')}</button>`}
      </div>
    </section>`;
    wire(step);
    $('#setupBack', root)?.addEventListener('click', () => { i--; draw(); });
    $('#setupNext', root).onclick = () => (last ? end() : (i++, draw()));
    $('#setupSkip', root)?.addEventListener('click', end);
    window.scrollTo(0, 0);
    $('#setupTitle', root).focus();
  };

  const end = () => {
    const keep = $<HTMLInputElement>('#keepTime', root);
    if (keep?.checked) store.set(TIME, String(Math.round((Date.now() - started) / 1000)));
    store.set(SETUP, 'done');
    host.done();
  };

  function body(step: Step): string {
    switch (step) {
      case 'lang': return `<p>${h('setup.lang.why')}</p><div id="setupLang"></div>`;
      case 'site': {
        const s = siteInfo();
        return `<p>${h('setup.site.why')}</p><p class="muted">${h('setup.site.none')}</p>
          <p id="siteHeld" class="info"${s ? '' : ' hidden'}>${s ? joined(s.places) : ''}</p>
          <form id="siteForm" class="stack">
            <label for="siteCode">${h('setup.site.code')}</label>
            <input type="text" id="siteCode" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="siteCodeHelp siteErr" />
            <p id="siteCodeHelp" class="muted">${h('setup.site.codeHelp')}</p>
            <label for="siteNames">${h('setup.site.names')}</label>
            <textarea id="siteNames" rows="4" aria-describedby="siteNamesHelp"></textarea>
            <p id="siteNamesHelp" class="muted">${h('setup.site.namesHelp')}</p>
            <label for="siteHarm">${h('setup.site.harm')}</label>
            <input type="text" id="siteHarm" autocomplete="off" maxlength="120" />
            <p class="pubnote">${h('setup.site.forge')}</p>
            <button>${h('setup.site.join')}</button>
            <p id="siteErr" class="err" role="alert"></p>
          </form>`;
      }
      case 'family': return `<p>${h('setup.family.why')}</p>
          <div id="famIn" class="info"${app.family ? '' : ' hidden'}><p>${h('setup.family.in')}</p></div>
          <div id="famForms"${app.family ? ' hidden' : ''}>
            <button id="famMake">${h('setup.family.make')}</button>
            <form id="famJoin" class="stack">
              <label for="famWords">${h('setup.family.words')}</label>
              <input type="text" id="famWords" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="famErr" />
              <button>${h('setup.family.join')}</button>
            </form>
            <p id="famErr" class="err" role="alert"></p>
          </div>`;
      case 'meet': {
        const kept = store.get(MEET) ?? '';
        return `<p>${h('setup.meet.why')}</p>
          <form id="meetForm" class="stack">
            <label for="meetPlace">${h('setup.meet.label')}</label>
            <input type="text" id="meetPlace" maxlength="120" value="${esc(kept)}" />
            <button>${h('setup.meet.save')}</button>
          </form>
          <p id="meetSaved" role="status">${kept ? t('setup.meet.saved', { place: bdi(kept) }) : ''}</p>`;
      }
      case 'safety': {
        const harm = siteInfo()?.harm;
        const modes: [RelayMode, string][] = [['off', 'report.passOff'], ['on', 'report.passOn'], ['receive-only', 'report.passReceive']];
        return `<p class="instr">${h('report.setAudible')}</p>
          <p class="info">${h('family.noRely')}</p>
          ${harm ? `<p>${t('setup.safety.harm', { who: bdi(harm) })}</p>` : ''}
          <p><a class="blocklink" href="https://github.com/royalgillz/stratum/security/advisories/new">${h('family.reportHarm')}</a> ${h('family.reportHarmHow')}</p>
          <fieldset id="setupPass"><legend>${h('setup.safety.pass')}</legend>
            ${modes.map(([m, key]) => `<label class="check"><input type="radio" name="setupPass" value="${m}"${app.relayMode === m ? ' checked' : ''} /> ${h(key)}</label>`).join('')}
          </fieldset>
          <p class="muted">${h('report.passHelp')}</p>
          <label class="check"><input type="checkbox" id="setupRisk"${app.highRisk ? ' checked' : ''} aria-describedby="setupRiskHelp" /> ${h('report.highRisk')}</label>
          <p id="setupRiskHelp" class="muted">${h('report.highRiskHelp')}</p>`;
      }
      case 'alerts': return `${host.install ? `<div class="install">${host.install('h3', 'setupInstall')}</div>`
          : canNotify() ? `<p class="instr">${h(canVibrate() ? 'shell.notice.buzz' : 'shell.notice.noBuzz')}</p>
            <button id="setupNotice">${h('shell.notice.turnOn')}</button><p id="setupNoticeState" role="status"></p>`
          : `<p class="muted">${h('shell.notice.cannot')}</p>`}
          <label class="check"><input type="checkbox" id="setupSpoken" aria-describedby="setupSpokenHelp" /> ${h('setup.alerts.spoken')}</label>
          <p id="setupSpokenHelp" class="muted">${h('setup.alerts.spokenHelp')}</p>
          <p id="setupSpokenOff" class="muted" hidden>${h('setup.alerts.receiveOnly')}</p>`;
      case 'pin': return `<p>${h('setup.pin.why')}</p>
          <p id="pinHas" class="info"${hasPin() ? '' : ' hidden'}>${h('setup.pin.set')}</p>
          <form id="pinForm" class="stack">
            <label for="setupPin">${h('family.pinNew')}</label>
            <input type="password" id="setupPin" autocomplete="new-password" aria-describedby="pinErr" />
            <button>${h('family.pinSet')}</button>
            <p id="pinErr" class="err" role="alert"></p>
          </form>`;
      case 'test': return `<p>${h('setup.test.why')}</p>
          <p id="testNoFamily" class="info"${app.family ? ' hidden' : ''}>${h('setup.test.noFamily')}</p>
          <div class="row"><button id="testListen">${h('setup.test.listen')}</button><span id="testListening" role="status"></span></div>
          <label class="check"><input type="checkbox" id="testPower" checked /> ${h('report.powerOn')}</label>
          <button id="testSend"${app.family ? '' : ' disabled'}>${h('setup.test.send')}</button>
          <p id="testStatus" role="status"></p>`;
      case 'end': return `<p>${h('setup.end.text')}</p>
          <label class="check"><input type="checkbox" id="keepTime" aria-describedby="keepTimeHelp" /> ${h('setup.end.time')}</label>
          <p id="keepTimeHelp" class="muted">${h('setup.end.timeHelp')}</p>`;
    }
  }

  function wire(step: Step) {
    if (step === 'lang') languagePicker.mount($('#setupLang', root), () => draw());
    if (step === 'site') {
      const code = $<HTMLInputElement>('#siteCode', root), err = $('#siteErr', root);
      $<HTMLFormElement>('#siteForm', root).onsubmit = async (ev) => {
        ev.preventDefault();
        const c = readSiteCode(code.value);
        if ('error' in c) { err.textContent = t('setup.siteError', { why: c.error }); code.focus(); return; }
        err.textContent = '';
        await joinSite(c, $<HTMLTextAreaElement>('#siteNames', root).value.split('\n'), $<HTMLInputElement>('#siteHarm', root).value);
        code.value = ''; // the code is not kept on screen once joined
        const held = $('#siteHeld', root);
        held.innerHTML = joined(c.places);
        held.hidden = false;
        held.tabIndex = -1;
        held.focus();
      };
    }
    if (step === 'family') {
      const err = $('#famErr', root);
      const joinedNow = (e: string | null, made = false) => {
        if (e) { err.textContent = t('setup.family.error', { why: e }); return; }
        $('#famForms', root).hidden = true;
        const ok = $('#famIn', root);
        // New words are shown here, to be typed on the other phones now: the English words (lang="en", so a screen reader
        // in another language says them in English) and their numbers, the code for a phone where typing them is hard.
        if (made) {
          const words = app.familyWords ?? '', numbers = (readCode(words) as FamilyCode).numbers.map(num).join(' ');
          ok.innerHTML = `<p>${h('family.wordsTitle')}</p><p class="words mono" dir="auto"><span lang="en">${esc(words)}</span></p>`
            + `<p>${h('family.numbersHow')}</p><p class="nums mono" dir="auto">${numbers}</p><p>${h('setup.family.made')}</p>`;
        }
        ok.hidden = false;
        ok.tabIndex = -1;
        ok.focus();
      };
      $('#famMake', root).onclick = async () => joinedNow(await createFamily(), true);
      $<HTMLFormElement>('#famJoin', root).onsubmit = async (ev) => {
        ev.preventDefault();
        joinedNow(await joinFamily($<HTMLInputElement>('#famWords', root).value));
      };
    }
    if (step === 'meet') {
      const place = $<HTMLInputElement>('#meetPlace', root);
      $<HTMLFormElement>('#meetForm', root).onsubmit = (ev) => {
        ev.preventDefault();
        const v = place.value.trim();
        store.set(MEET, v || null);
        $('#meetSaved', root).innerHTML = v ? t('setup.meet.saved', { place: bdi(v) }) : '';
      };
    }
    if (step === 'safety') {
      for (const r of root.querySelectorAll<HTMLInputElement>('input[name=setupPass]')) r.onchange = () => app.setRelayMode(r.value as RelayMode);
      const risk = $<HTMLInputElement>('#setupRisk', root);
      risk.onchange = async () => {
        await setHighRisk(risk.checked);
        for (const r of root.querySelectorAll<HTMLInputElement>('input[name=setupPass]')) r.checked = r.value === app.relayMode;
      };
    }
    if (step === 'alerts') {
      const btn = $<HTMLButtonElement>('#setupNotice', root);
      if (btn) btn.onclick = async () => { $('#setupNoticeState', root).textContent = t((await requestNotice()) ? 'shell.notice.on' : 'shell.notice.blocked'); };
      const spoken = $<HTMLInputElement>('#setupSpoken', root), quiet = app.relayMode === 'receive-only';
      spoken.checked = app.autoSounds;
      spoken.disabled = quiet;
      $('#setupSpokenOff', root).hidden = !quiet;
      spoken.onchange = () => (app.autoSounds = spoken.checked);
    }
    if (step === 'pin') {
      const pin = $<HTMLInputElement>('#setupPin', root), err = $('#pinErr', root);
      $<HTMLFormElement>('#pinForm', root).onsubmit = async (ev) => {
        ev.preventDefault();
        const ok = await setPin(pin.value);
        err.textContent = ok ? '' : t('family.pinShort');
        if (!ok) return;
        pin.value = '';
        const has = $('#pinHas', root);
        has.hidden = false;
        has.tabIndex = -1;
        has.focus();
      };
    }
    if (step === 'test') wireTest();
  }

  /** The test step: listening starts through Listen's own button (its microphone path, iPhone lines and all); the test
   *  OK goes through the send path, and the status line counts family replies as Report's does ("Heard by 1"). */
  function wireTest() {
    const status = $('#testStatus', root), go = $<HTMLButtonElement>('#testSend', root);
    listenOnce();
    test.last = null;
    showTest();
    $('#testListen', root).onclick = () => { if (!app.listening) document.querySelector<HTMLButtonElement>('#listenBtn')?.click(); };
    let unlock: Promise<unknown> | undefined;
    const hold = holdToSend(go, (s) => (status.textContent = s)); // high-risk mode holds this send too
    go.onclick = async (ev) => {
      if (!hold.pass(ev)) return;
      (unlock = app.audio()).catch(() => {}); // inside the tap, as Report does (iOS Safari)
      const OK = CODEBOOK[0], p = { level: Number(app.place.level) || 0, sector: Number(app.place.sector) || 0 };
      const m = message(OK, { member: app.member, ...p, power: $<HTMLInputElement>('#testPower', root).checked, count: '', to: 'family' });
      go.disabled = true;
      status.textContent = t('report.sendingFamily', { what: codeLabel(OK) });
      try {
        const bytes = await send(m, { unlock });
        test.last = { code: OK.code, type: m.type, keys: 'family', at: Date.now(), replies: [], id: packetId(bytes), ref: refOf(app.member, bytes) };
        showTest();
      } catch (e) {
        status.textContent = t('report.notSent', { why: (e as Error).message });
      } finally {
        go.disabled = !app.family;
      }
    };
  }

  draw();
}

// The test step's status: one set of app listeners, however often the step is drawn.
const test: { last: (SendStatus & { id: string; ref: number }) | null; on: boolean } = { last: null, on: false };
function showTest() {
  const state = document.querySelector('#testListening'), status = document.querySelector('#testStatus');
  if (state) state.textContent = app.listening ? t('setup.test.listening') : '';
  if (status && test.last) status.textContent = statusText(test.last);
}
function listenOnce() {
  if (test.on) return;
  test.on = true;
  app.on('listening', showTest);
  app.on('reply', ({ heard, ref }) => {
    if (test.last?.ref !== ref) return;
    test.last.replies.push({ member: heard.decoded.payload.member, code: heard.decoded.payload.code });
    showTest();
  });
  app.on('selfheard', (s) => { if (test.last?.id === packetId(s.bytes)) { test.last.self = s.result; showTest(); } });
}

const joined = (n: number) => h(n === 1 ? 'setup.site.joined1' : 'setup.site.joined', { n });
