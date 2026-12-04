// Report: "I am OK" first, then where you are, then needs, problems here and public alerts as cards. Every send asks
// in a sheet first, goes through the send path (send.ts) and its status line says only what happened. This screen also
// fills the Settings slot "Sending and passing on". Outside src/core.
import { icon } from '../../shared/icons.ts';
import { saveCsv } from '../../shared/platform.ts';
import { esc } from '../../shared/tiercard.ts';
import { $, app, packetId, SELF_HEAR_CHECK, store, type RelayMode } from '../app.ts';
import { CODEBOOK, message, refOf, type Entry, type KeyChoice } from '../codebook.ts';
import { codeLabel, t } from '../i18n.ts';
import { send as play, sendMode, statusText, type SendStatus } from '../send.ts';

/** Text for markup: a catalogue string, escaped. */
const h = (key: string, vars?: Record<string, string | number>) => esc(t(key, vars));
const GROUPS = [['need', ['NEED']], ['problem', ['REPORT']], ['public', ['HOLD_WATER', 'ROUTE']]] as const;
const LETTER = 'ABCD';
const OK = CODEBOOK[0];
const button = (e: Entry, cls = '') => `<button data-code="${e.code}"${cls && ` class="${cls}"`}>${icon(e.icon)}<span>${esc(codeLabel(e))}</span></button>`;
const segment = (name: string, values: [string, string][]) =>
  `<fieldset class="seg"><legend>${h(`report.${name}`)}</legend><div class="seg-opts">${values
    .map(([v, text]) => `<label><input type="radio" name="${name}" value="${v}" /><span>${text}</span></label>`).join('')}</div></fieldset>`;

export function mountReport(root: HTMLElement) {
  root.innerHTML = `
    <h2>${h('report.title')}</h2>
    <p class="instr">${h('report.intro')}</p>
    <div id="prefill" class="info" hidden>
      <p id="prefillText"></p>
      <div class="row"><button id="prefillOpen">${h('report.prefillOpen')}</button><button id="prefillNo">${h('report.prefillDismiss')}</button></div>
    </div>
    ${button(OK, 'okbtn')}
    <div class="where" role="group" aria-label="${h('report.where')}">
      ${segment('level', [1, 2, 3, 4, 5, 6].map((l) => [String(l), String(l)]))}
      ${segment('sector', [...LETTER].map((s, i) => [String(i), s]))}
    </div>
    <label class="check"><input type="checkbox" id="power" checked /> ${h('report.powerOn')}</label>
    ${GROUPS.map(([g, types]) => `<div class="card ${g}">
      <h3 id="g-${g}">${h(`report.${g}Title`)}</h3><p class="${g === 'public' ? 'instr' : 'muted'}">${h(`report.${g}Note`)}</p>
      <div class="grid" role="group" aria-labelledby="g-${g}">${CODEBOOK.filter((e) => (types as readonly string[]).includes(e.type)).map((e) => button(e)).join('')}</div>
    </div>`).join('')}
    <p id="sent" role="status"></p>
    <dialog id="confirm" aria-labelledby="confirm-title" aria-describedby="where nofamily callBack">
      <form method="dialog">
        <h3 id="confirm-title" tabindex="-1"></h3>
        <p id="where"></p>
        <p id="publicNote" class="pubnote">${h('report.publicNote')}</p>
        <fieldset id="to"><legend>${h('report.sendTo')}</legend>
          <label class="check"><input type="radio" name="to" value="family" /> ${h('report.toFamily')}</label>
          <label class="check"><input type="radio" name="to" value="public" /> ${h('report.toPublic')}</label>
        </fieldset>
        <p id="nofamily"></p>
        <label id="countRow">${h('report.count')} <input type="number" id="count" min="1" max="65535" step="1" inputmode="numeric" /></label>
        <p id="callBack" class="instr">${h('report.callBack')}</p>
        <p class="muted">${h('report.volume')}</p>
        <div class="row"><button value="send" id="go">${h('report.sendNow')}</button><button value="family" id="goFamily" formnovalidate>${h('report.goFamily')}</button><button value="cancel" formnovalidate>${h('report.cancel')}</button></div>
      </form>
    </dialog>`;

  // Level and sector: no default (a guessed place would go on air as a false location), remembered once chosen.
  const radios = (name: string) => [...root.querySelectorAll<HTMLInputElement>(`input[name=${name}]`)];
  for (const [name, key] of [['level', 'level'], ['sector', 'sector']] as const) {
    for (const r of radios(name)) {
      r.checked = r.value === app.place[key];
      r.onchange = () => store.set(`stratum.${key}`, (app.place[key] = r.value));
    }
  }

  const sent = $('#sent', root), dlg = $<HTMLDialogElement>('#confirm', root), title = $('#confirm-title', dlg);
  const power = $<HTMLInputElement>('#power', root), count = $<HTMLInputElement>('#count', root);
  const radio = (k: KeyChoice) => $<HTMLInputElement>(`input[value=${k}]`, dlg);
  const go = $<HTMLButtonElement>('#go', dlg);
  const powerOn = (e: Entry) => e.power ?? power.checked;
  let entry: Entry | undefined;
  let unlock: ReturnType<typeof app.audio> | undefined;
  let busy = false;
  go.onclick = () => { (unlock = app.audio()).catch(() => {}); }; // start sound inside the tap (iOS Safari allows it only there); send() reports a failure

  function open(e: Entry, value?: number) {
    entry = e;
    // Default key set: the entry's first choice that this phone can use (public always, family once joined).
    const k = e.keys.find((x) => x === 'public' || app.family);
    radio('family').disabled = !app.family || !e.keys.includes('family');
    radio('public').disabled = !e.keys.includes('public');
    if (k) radio(k).checked = true;
    $('#to', dlg).hidden = e.keys.length < 2;
    title.innerHTML = `${icon(e.icon)}<span>${esc(codeLabel(e))}</span>`;
    const { level, sector } = app.place, placed = level !== '' && sector !== '';
    // Power is a field of OK and REPORT only; a need or an alert does not carry it.
    const vars = { level, sector: LETTER[Number(sector)], power: t(powerOn(e) ? 'report.on' : 'report.off') };
    $('#where', dlg).textContent = placed ? t(e.type === 'OK' || e.type === 'REPORT' ? 'report.placedPower' : 'report.placed', vars) : t('report.noPlace');
    $('#publicNote', dlg).hidden = e.type !== 'HOLD_WATER' && e.type !== 'ROUTE';
    const note = e.keys.length < 2 && e.keys[0] === 'public' ? 'report.onlyPublic'
      : app.family ? (e.keys.length < 2 ? 'report.onlyFamily' : '') : k ? 'report.noFamilyPublic' : 'report.noFamilyNone';
    $('#nofamily', dlg).textContent = note && t(note);
    go.hidden = go.disabled = !k || !placed; // disabled too, so Enter cannot submit it
    $('#goFamily', dlg).hidden = Boolean(k);
    $('#countRow', dlg).hidden = !e.count;
    count.value = e.count && value ? String(value) : '';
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
    if (dlg.returnValue === 'send' && entry) void send(entry, $<HTMLInputElement>('input[name=to]:checked', dlg).value as KeyChoice);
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

  async function send(e: Entry, to: KeyChoice) {
    const m = message(e, { member: app.member, level: Number(app.place.level), sector: Number(app.place.sector), power: power.checked, count: count.value, to });
    const vars = { what: codeLabel(e) };
    setBusy(true);
    last = null;
    line('');
    try {
      const bytes = await play(m, {
        unlock,
        waiting: (n) => line(t(n === 1 ? 'report.waiting1' : 'report.waitingN', { ...vars, n })),
        // Said before the tones, then nothing until they end (a screen reader talking over them could garble the data).
        playing: () => line(t(m.keys === 'family' ? 'report.sendingFamily' : 'report.sendingPublic', vars)),
      });
      if (e.power !== undefined) power.checked = e.power; // the box shows what this phone last reported
      last = { code: e.code, type: m.type, keys: m.keys, at: Date.now(), replies: [], id: packetId(bytes), ref: refOf(m.payload.member, bytes) };
      show();
    } catch (err) {
      line(t('report.notSent', { why: (err as Error).message }), true);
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
    const e = CODEBOOK.find((x) => x.code === p.code && !x.reply);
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

/** Settings, "Sending and passing on": the Pass on mode every automatic sound obeys, the self-hear check and the
 *  heard-packet log. */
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
    <div id="selfHearRow"${SELF_HEAR_CHECK ? '' : ' hidden'}>
      <label class="check"><input type="checkbox" id="selfHearOn"${closed ? ' disabled aria-describedby="selfHearClosed"' : ''} /> ${h('report.selfHear')}</label>
      <p class="muted">${h('report.selfHearHelp')}</p>
      <p class="muted" id="selfHearClosed"${closed ? '' : ' hidden'}>${h('report.selfHearClosed')}</p>
    </div>
    <label class="check"><input type="checkbox" id="logOn" /> ${h('report.logKeep')}</label>
    <p class="muted">${h('report.logHelp')}</p>
    <button id="logGet">${h('report.logGet')}</button>`;
  const self = $<HTMLInputElement>('#selfHearOn', slot), log = $<HTMLInputElement>('#logOn', slot);
  const pass = [...slot.querySelectorAll<HTMLInputElement>('input[name=passon]')];
  const refresh = () => {
    for (const r of pass) r.checked = r.value === app.relayMode;
    self.checked = !closed && app.selfHear; // shown off, not changed: the setting stays as the user left it
    log.checked = app.keepLog;
  };
  for (const r of pass) r.onchange = () => app.setRelayMode(r.value as RelayMode);
  self.onchange = () => (app.selfHear = self.checked);
  log.onchange = () => (app.keepLog = log.checked);
  $('#logGet', slot).onclick = () => void saveCsv(`stratum-heard-${new Date().toISOString().slice(0, 10)}.csv`, app.exportHeardLog());
  refresh();
  document.querySelector('#settingsBtn')?.addEventListener('click', refresh); // Listen can change Pass on too
  slot.hidden = false;
}
