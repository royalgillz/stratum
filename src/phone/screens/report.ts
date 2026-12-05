// Report: "I am OK" first, then where you are (optional), then needs, problems here and, in the Hollow, public alerts
// as cards. Every send asks in a sheet first, goes through the send path (send.ts) and its status line says only what
// happened. A phone that joined a site can send a need to shelter staff, or to its family and staff both. This screen
// also fills the Settings slot "Sending and passing on". Outside src/core.
import { icon } from '../../shared/icons.ts';
import { saveCsv } from '../../shared/platform.ts';
import { esc } from '../../shared/tiercard.ts';
import { $, app, FIELD, packetId, SELF_HEAR_CHECK, store, type RelayMode } from '../app.ts';
import { CODEBOOK, message, refOf, type Entry, type KeyChoice } from '../codebook.ts';
import { bdi, codeLabel, t } from '../i18n.ts';
import { addOwnPlace, fromWire, ownPlaces, placeLabel, placeList, removeOwnPlace, toWire } from '../places.ts';
import { holdToSend, send as play, sendMode, statusText, type SendStatus } from '../send.ts';
import { setHighRisk } from '../vault.ts';

/** Text for markup: a catalogue string, escaped. */
const h = (key: string, vars?: Record<string, string | number>) => esc(t(key, vars));
const GROUPS = [['need', ['NEED']], ['problem', ['REPORT']], ['public', ['HOLD_WATER', 'ROUTE']]] as const;
const LETTER = 'ABCD';
const OK = CODEBOOK[0];
/** Who a send goes to: a key set, or `both`, two packets, one to the family and one to shelter staff. */
type To = KeyChoice | 'both';
const TO: To[] = ['family', 'site', 'both', 'public'];
const SENDING = { family: 'report.sendingFamily', site: 'report.sendingSite', public: 'report.sendingPublic' } as const;
const button = (e: Entry, cls = '') => `<button data-code="${e.code}"${cls && ` class="${cls}"`}>${icon(e.icon)}<span>${esc(codeLabel(e))}</span></button>`;
const segment = (name: string, values: [string, string][]) =>
  `<fieldset class="seg"><legend>${h(`report.${name}`)}</legend><div class="seg-opts">${values
    .map(([v, text]) => `<label><input type="radio" name="${name}" value="${v}" /><span>${text}</span></label>`).join('')}</div></fieldset>`;

/** The place in force as it goes on air: level and sector numbers, place 0 when none is chosen. */
const placed = () => ({ level: Number(app.place.level) || 0, sector: Number(app.place.sector) || 0 });
/** Chooses a place (level and sector as on air; place 0 clears it): kept in app.place, and on the phone across reloads. */
function choose(level: number, sector: number) {
  const none = level === 0;
  app.place = { level: none ? '' : String(level), sector: none ? '' : String(sector) };
  store.set('stratum.level', app.place.level || null);
  store.set('stratum.sector', app.place.sector || null);
}

export function mountReport(root: HTMLElement) {
  const prof = app.profile, sitePlaces = prof.places === 'site';
  const groups = GROUPS.filter(([g]) => g !== 'public' || prof.publicAlerts);
  root.innerHTML = `
    <h2>${h('report.title')}</h2>
    <p class="instr">${h('report.intro')}</p>
    <div id="prefill" class="info" hidden>
      <p id="prefillText"></p>
      <div class="row"><button id="prefillOpen">${h('report.prefillOpen')}</button><button id="prefillNo">${h('report.prefillDismiss')}</button></div>
    </div>
    ${button(OK, 'okbtn')}
    ${sitePlaces ? `<div class="where where-site">
      <label for="place">${h('report.placeLabel')}</label>
      <select id="place"></select>
      <details id="own"><summary>${h('report.ownTitle')}</summary>
        <p class="muted">${h('report.ownHelp')}</p>
        <ul id="ownList" class="list"></ul>
        <form id="ownForm" class="ownform"><label for="ownName">${h('report.ownName')}</label><input type="text" id="ownName" maxlength="40" autocomplete="off" /><button>${h('report.ownAdd')}</button></form>
        <p id="ownErr" class="err" role="alert"></p>
      </details>
    </div>` : `<div class="where" role="group" aria-label="${h('report.where')}">
      ${segment('level', [1, 2, 3, 4, 5, 6].map((l) => [String(l), String(l)]))}
      ${segment('sector', [...LETTER].map((s, i) => [String(i), s]))}
      <button id="placeClear" class="placeclear">${h('report.placeClear')}</button>
    </div>`}
    <label class="check"><input type="checkbox" id="power" checked /> ${h('report.powerOn')}</label>
    ${groups.map(([g, types]) => `<div class="card ${g}">
      <h3 id="g-${g}">${h(`report.${g}Title`)}</h3><p class="${g === 'public' ? 'instr' : 'muted'}">${h(`report.${g}Note`)}</p>
      <div class="grid" role="group" aria-labelledby="g-${g}">${CODEBOOK.filter((e) => (types as readonly string[]).includes(e.type) && prof.codes.includes(e.code)).map((e) => button(e)).join('')}</div>
    </div>`).join('')}
    <p id="sent" role="status"></p>
    <dialog id="confirm" aria-labelledby="confirm-title" aria-describedby="where nofamily callBack">
      <form method="dialog">
        <h3 id="confirm-title" tabindex="-1"></h3>
        <p id="where"></p>
        <p id="publicNote" class="pubnote">${h('report.publicNote')}</p>
        <fieldset id="to"><legend>${h('report.sendTo')}</legend>
          ${TO.map((k) => `<label class="check"><input type="radio" name="to" value="${k}" /> ${h(`report.to.${k}`)}</label>`).join('')}
        </fieldset>
        <p id="siteNote" class="pubnote">${h('report.siteNote')}</p>
        <p id="bothNote" class="muted">${h('report.bothNote')}</p>
        <p id="nofamily"></p>
        <label id="countRow">${h('report.count')} <input type="number" id="count" min="1" max="65535" step="1" inputmode="numeric" /></label>
        <p id="callBack" class="instr">${h('report.callBack')}</p>
        <p class="muted">${h('report.volume')}</p>
        <p id="holdHint" class="instr">${h('report.holdHint')}</p>
        <p id="holdSay" class="muted" role="status"></p>
        <div class="row"><button value="send" id="go">${h('report.sendNow')}</button><button value="family" id="goFamily" formnovalidate>${h('report.goFamily')}</button><button value="cancel" formnovalidate>${h('report.cancel')}</button></div>
      </form>
    </dialog>`;

  if (sitePlaces) mountSitePlaces(root);
  else {
    // Level and sector: no default (a guessed place would go on air as a false location), remembered once chosen; with
    // none chosen, or after "No place", a message says place not given (place 0).
    const radios = [...root.querySelectorAll<HTMLInputElement>('.seg input')];
    const sync = () => { for (const r of radios) r.checked = r.value === app.place[r.name as 'level' | 'sector']; };
    for (const r of radios) {
      r.onchange = () => {
        app.place = { ...app.place, [r.name]: r.value };
        store.set(`stratum.${r.name}`, r.value);
      };
    }
    $('#placeClear', root).onclick = () => { choose(0, 0); sync(); };
    sync();
  }

  const sent = $('#sent', root), dlg = $<HTMLDialogElement>('#confirm', root), title = $('#confirm-title', dlg);
  const power = $<HTMLInputElement>('#power', root), count = $<HTMLInputElement>('#count', root);
  const radio = (k: To) => $<HTMLInputElement>(`input[value=${k}]`, dlg);
  const go = $<HTMLButtonElement>('#go', dlg), say = $('#holdSay', dlg);
  const powerOn = (e: Entry) => e.power ?? power.checked;
  const hold = holdToSend(go, (s) => (say.textContent = s));
  let entry: Entry | undefined;
  let unlock: ReturnType<typeof app.audio> | undefined;
  let busy = false;
  // Sound starts inside the tap (iOS Safari allows it only there); send() reports a failure. In high-risk mode a press
  // that only arms the button sends nothing.
  go.onclick = (ev) => { if (hold.pass(ev)) (unlock = app.audio()).catch(() => {}); };

  /** The notes under "Send to" follow the choice: who can read a message to shelter staff, and that "both" is two. */
  const notes = () => {
    const to = $<HTMLInputElement>('input[name=to]:checked', dlg)?.value;
    $('#siteNote', dlg).hidden = to !== 'site' && to !== 'both';
    $('#bothNote', dlg).hidden = to !== 'both';
  };
  $('#to', dlg).onchange = notes;

  function open(e: Entry, value?: number) {
    entry = e;
    // Who it can go to: the entry's key sets that this phone holds (public always, family once joined, the site once
    // joined); both needs the two. Without a site the choice is as it always was.
    const can: Record<To, boolean> = {
      family: e.keys.includes('family') && Boolean(app.family), public: e.keys.includes('public'),
      site: e.keys.includes('site') && Boolean(app.site), both: false,
    };
    can.both = can.family && can.site;
    for (const k of TO) {
      const shown = k === 'site' || k === 'both' ? e.keys.includes('site') && Boolean(app.site) : e.keys.includes(k as KeyChoice);
      radio(k).closest('label')!.hidden = !shown;
      radio(k).disabled = !can[k];
    }
    // Default: the entry's first choice that this phone can use, as before.
    const k = e.keys.find((x) => can[x]);
    for (const x of TO) radio(x).checked = x === k;
    $('#to', dlg).hidden = TO.filter((x) => !radio(x).closest('label')!.hidden).length < 2;
    notes();
    title.innerHTML = `${icon(e.icon)}<span>${esc(codeLabel(e))}</span>`;
    const p = placed();
    // Power is a field of OK and REPORT only; a need or an alert does not carry it.
    const vars = { place: placeLabel(p.level, p.sector), power: t(powerOn(e) ? 'report.on' : 'report.off') };
    $('#where', dlg).textContent = t(e.type === 'OK' || e.type === 'REPORT' ? 'report.placedPower' : 'report.placed', vars);
    $('#publicNote', dlg).hidden = e.type !== 'HOLD_WATER' && e.type !== 'ROUTE';
    const note = e.keys.length < 2 && e.keys[0] === 'public' ? 'report.onlyPublic'
      : app.family ? (e.keys.length < 2 ? 'report.onlyFamily' : '') : k ? 'report.noFamilyPublic' : 'report.noFamilyNone';
    $('#nofamily', dlg).textContent = note && t(note);
    go.hidden = go.disabled = !k; // disabled too, so Enter cannot submit it
    $('#goFamily', dlg).hidden = Boolean(k);
    $('#countRow', dlg).hidden = !e.count;
    count.value = e.count && value ? String(value) : '';
    $('#holdHint', dlg).hidden = !app.highRisk;
    say.textContent = '';
    hold.reset();
    dlg.returnValue = '';
    dlg.showModal();
    dlg.scrollTop = 0;
    title.focus(); // the sheet opens at its heading, not part-way down its text
  }

  root.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-code]');
    if (b && !busy) open(CODEBOOK.find((x) => x.code === Number(b.dataset.code))!);
  });

  dlg.onclose = () => {
    if (dlg.returnValue === 'family') location.hash = '#family'; // phone.ts switches tabs on hashchange
    if (dlg.returnValue === 'send' && entry) void send(entry, $<HTMLInputElement>('input[name=to]:checked', dlg).value as To);
  };

  // While a send is on its way the buttons stay focusable but do nothing (aria-disabled): focus never drops to the page.
  const setBusy = (on: boolean) => {
    busy = on;
    for (const b of root.querySelectorAll('[data-code]')) on ? b.setAttribute('aria-disabled', 'true') : b.removeAttribute('aria-disabled');
  };
  const line = (text: string, err = false) => { sent.className = err ? 'err' : ''; sent.textContent = text; };
  let last: (SendStatus & { id: string; ref: number }) | null = null;
  // One write per turn: the "Played" line and a same-moment self-hear result reach screen readers as one update.
  let pend = 0;
  const show = () => { if (!pend) pend = window.setTimeout(() => { pend = 0; if (last) line(statusText(last)); }); };

  async function send(e: Entry, to: To) {
    const p = placed(), both = to === 'both';
    const vars = { what: codeLabel(e) };
    setBusy(true);
    last = null;
    line('');
    // "Both" is two packets, one after the other: the family's first (its replies are what the status counts).
    let first: Uint8Array | undefined, m: ReturnType<typeof message> | undefined;
    try {
      for (const [i, k] of (both ? ['family', 'site'] as const : [to as KeyChoice]).entries()) {
        const out = message(e, { member: app.member, level: p.level, sector: p.sector, power: power.checked, count: count.value, to: k });
        const bytes = await play(out, {
          unlock,
          waiting: (n) => line(t(n === 1 ? 'report.waiting1' : 'report.waitingN', { ...vars, n })),
          // Said before the tones, then nothing until they end (a screen reader talking over them could garble the data).
          playing: () => line(t(both ? `report.sendingBoth${i + 1}` : SENDING[out.keys], vars)),
        });
        if (!first) { first = bytes; m = out; }
      }
      if (e.power !== undefined) power.checked = e.power; // the box shows what this phone last reported
      last = { code: e.code, type: m!.type, keys: m!.keys, both, at: Date.now(), replies: [], id: packetId(first!), ref: refOf(m!.payload.member, first!) };
      show();
    } catch (err) {
      // "Both", the family's packet played and the staff one failed: say the one that went out.
      line(t(first ? 'report.notSentStaff' : 'report.notSent', { ...vars, why: (err as Error).message }), true);
    } finally {
      setBusy(false);
    }
  }

  // What comes back after a send: this phone hearing itself, a neighbour's relay, family replies.
  app.on('selfheard', (s) => { if (last && packetId(s.bytes) === last.id) { last.self = s.result; show(); } });
  app.on('echo', ({ heard, hops }) => {
    if (!last || packetId(heard.bytes) !== last.id || (last.echo && last.echo.hops <= hops)) return;
    last.echo = { hops, at: heard.at };
    show();
  });
  app.on('reply', ({ heard, ref }) => {
    if (last?.keys !== 'family' || ref !== last.ref) return;
    last.replies.push({ member: heard.decoded.payload.member, code: heard.decoded.payload.code });
    show();
  });

  // A report another screen suggests: shown here for the user to check, never sent without their tap.
  const pre = $('#prefill', root);
  let suggested: { e: Entry; value?: number } | null = null;
  app.on('prefill', (p) => {
    const e = CODEBOOK.find((x) => x.code === p.code && !x.reply && prof.codes.includes(x.code));
    if (!e) return;
    suggested = { e, value: p.value };
    $('#prefillText', root).textContent = t('report.prefill', { what: codeLabel(e), why: p.why });
    pre.hidden = false;
  });
  const done = () => { pre.hidden = true; $<HTMLButtonElement>('.okbtn', root).focus(); };
  $('#prefillOpen', root).onclick = () => { const s = suggested; done(); if (s && !busy) open(s.e, s.value); };
  $('#prefillNo', root).onclick = done;

  mountSendSettings(document.querySelector('#set-send'));
}

/** Shelter mode's place picker: no place, the site's places, then the family's own, which the family adds here. */
function mountSitePlaces(root: HTMLElement) {
  const sel = $<HTMLSelectElement>('#place', root), list = $('#ownList', root), name = $<HTMLInputElement>('#ownName', root), err = $('#ownErr', root);
  const draw = () => {
    const p = placed(), n = fromWire(p.level, p.sector);
    sel.innerHTML = `<option value="0">${h('report.placeNoneOption')}</option>${placeList().map((x) => `<option value="${x.n}">${esc(x.name)}</option>`).join('')}`;
    sel.value = String(n);
    if (sel.value !== String(n)) { sel.value = '0'; choose(0, 0); } // a place this phone no longer has
    list.innerHTML = ownPlaces().map(([m, s]) => `<li>${bdi(s)} <button data-own="${m}" aria-label="${h('report.ownRemove', { name: s })}">${h('report.ownRemoveShort')}</button></li>`).join('');
  };
  sel.onchange = () => { const w = toWire(Number(sel.value)); choose(w.level, w.sector); };
  list.onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-own]');
    if (!b) return;
    removeOwnPlace(Number(b.dataset.own));
    draw();
    name.focus(); // the removed row's button is gone
  };
  $<HTMLFormElement>('#ownForm', root).onsubmit = (ev) => {
    ev.preventDefault();
    if (!name.value.trim()) return;
    const n = addOwnPlace(name.value);
    err.textContent = n ? '' : t('report.ownFull');
    if (n) name.value = '';
    draw();
  };
  app.on('site', draw); // joining or leaving a site changes the list
  draw();
}

/** Settings, "Sending and passing on": the Pass on mode every automatic sound obeys, high-risk mode, the self-hear
 *  check and the heard-packet log. */
function mountSendSettings(slot: HTMLElement | null) {
  if (!slot) return;
  const modes: [RelayMode, string][] = [['off', 'report.passOff'], ['on', 'report.passOn'], ['receive-only', 'report.passReceive']];
  const closed = sendMode() !== 'open'; // the microphone closes for each send: the check cannot run, so its box is off
  slot.setAttribute('aria-labelledby', 'set-send-title');
  slot.innerHTML = `<h3 id="set-send-title">${h('report.setTitle')}</h3>
    <p class="instr">${h('report.setAudible')}</p>
    <fieldset id="passOn" aria-describedby="passHelp"><legend>${h('report.passLegend')}</legend>
      ${modes.map(([m, key]) => `<label class="check"><input type="radio" name="passon" value="${m}" /> ${h(key)}</label>`).join('')}
    </fieldset>
    <p id="passHelp" class="muted">${h('report.passHelp')}</p>
    <label class="check"><input type="checkbox" id="highRisk" aria-describedby="highRiskHelp" /> ${h('report.highRisk')}</label>
    <p id="highRiskHelp" class="muted">${h('report.highRiskHelp')}${FIELD ? ` ${h('report.highRiskName')}` : ''}</p>
    <div id="selfHearRow"${SELF_HEAR_CHECK ? '' : ' hidden'}>
      <label class="check"><input type="checkbox" id="selfHearOn"${closed ? ' disabled aria-describedby="selfHearClosed"' : ''} /> ${h('report.selfHear')}</label>
      <p class="muted">${h('report.selfHearHelp')}</p>
      <p class="muted" id="selfHearClosed"${closed ? '' : ' hidden'}>${h('report.selfHearClosed')}</p>
    </div>
    <label class="check"><input type="checkbox" id="logOn" aria-describedby="logHelp" /> ${h('report.logKeep')}</label>
    <p class="muted" id="logHelp">${h('report.logHelp')}</p>
    <p class="muted" id="logRisk">${h('report.logHighRisk')}</p>
    <button id="logGet">${h('report.logGet')}</button>`;
  const self = $<HTMLInputElement>('#selfHearOn', slot), log = $<HTMLInputElement>('#logOn', slot), risk = $<HTMLInputElement>('#highRisk', slot);
  const pass = [...slot.querySelectorAll<HTMLInputElement>('input[name=passon]')];
  const refresh = () => {
    for (const r of pass) r.checked = r.value === app.relayMode;
    self.checked = !closed && app.selfHear; // shown off, not changed: the setting stays as the user left it
    risk.checked = app.highRisk;
    log.checked = app.keepLog;
    log.disabled = app.highRisk; // no log in high-risk mode, whatever was chosen
    $('#logRisk', slot).hidden = !app.highRisk;
  };
  for (const r of pass) r.onchange = () => app.setRelayMode(r.value as RelayMode);
  risk.onchange = async () => { await setHighRisk(risk.checked); refresh(); };
  self.onchange = () => (app.selfHear = self.checked);
  log.onchange = () => (app.keepLog = log.checked);
  $('#logGet', slot).onclick = () => void saveCsv(`stratum-heard-${new Date().toISOString().slice(0, 10)}.csv`, app.exportHeardLog());
  refresh();
  document.querySelector('#settingsBtn')?.addEventListener('click', refresh); // Listen and setup can change these too
  slot.hidden = false;
}
