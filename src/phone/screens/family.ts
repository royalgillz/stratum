// The Family screen (create or join a family, the words, the family board, the inbox) and the Protect and About parts
// of Settings (the PIN, the wipe, the privacy notice). Strings: the `family` catalogue. Outside src/core.
import { payloadDigest, TYPES, type Decoded } from '../../core/packet/codec.ts';
import { NEED_CODES } from '../../core/care/breath.ts';
import { generateWords } from '../../core/packet/keys.ts';
import { CONFIRM } from '../../core/tally/tally.ts';
import { icon } from '../../shared/icons.ts';
import { chip, esc } from '../../shared/tiercard.ts';
import { $, app, clock, random, store, type Heard, type StoreSpec } from '../app.ts';
import { CODEBOOK, type Entry } from '../codebook.ts';
import { t, time } from '../i18n.ts';
import { send } from '../send.ts';
import { clearPin, hasPin, isLocked, KEEP_WORDS, lockNow, onLock, setKeepWords, setPin, UNTIL_LEAVE, unlock } from '../vault.ts';

const STALE_MIN = 30, DAY = 86_400_000;
const letter = (sector: number) => String.fromCharCode(65 + sector);
const kind = (type: number) => {
  const name = Object.keys(TYPES).find((k) => TYPES[k as keyof typeof TYPES] === type);
  return name ? t(`family.kind${name}`) : t('family.kindOther', { type });
};

/** A Breath Count request's tier line (RED or AMBER), or null for any other message. */
export function careAlert(d: Decoded) {
  if (d.type !== TYPES.NEED) return null;
  if (d.payload.code === NEED_CODES.BREATH_RED) return { tier: 'RED', text: t('family.careRed') };
  if (d.payload.code === NEED_CODES.BREATH_AMBER) return { tier: 'AMBER', text: t('family.careAmber', { value: d.payload.value }) };
  return null;
}

/** A message in plain words, shared by the board, the inbox and the alert voice. */
export function says(d: Decoded) {
  const e = CODEBOOK.find((x) => TYPES[x.type] === d.type && x.code === d.payload.code);
  const n = e?.count ? d.payload.value : 0; // 0 = count not given
  const people = n ? ` (${t(n === 1 ? 'family.people1' : 'family.peopleN', { n })})` : '';
  if (e && (d.type === TYPES.HOLD_WATER || d.type === TYPES.ROUTE)) return `⚠ ${e.label}`; // a public alert: its own words say what to do
  if (d.type === TYPES.OK) return e && e.code !== 0 ? e.label : kind(d.type); // a tapped reply says its own words
  return careAlert(d)?.text ?? (e ? `${kind(d.type)}: ${e.label}${people}` : kind(d.type));
}

/** A ledger digest's inbox line: its six bytes as hex, to compare with the District 7 screen. Anyone can forge a public packet,
 *  so the line names no sender, and LIVE is the packet's label, not the data's (the digest is of District 7's SIMULATED ledger). */
export const ledgerLine = (d: Decoded) =>
  t('family.ledgerLine', { digest: payloadDigest(d.payload), time: clock(d.minute) }) + (d.duplicate ? ` · ${t('family.heardTimes', { n: d.timesHeard })}` : '');

/** Records a public HOLD WATER or ROUTE alert's sender in `seen` and returns how many different members sent it at
 *  that place; 0 for any other message. Member numbers are chosen by the sender, so one phone can fake many. */
function tally(seen: Map<string, Set<number>>, d: Decoded) {
  if (d.type !== TYPES.HOLD_WATER && d.type !== TYPES.ROUTE) return 0;
  const p = d.payload, key = `${d.type}:${p.code}:${p.level}:${p.sector}`, set = seen.get(key) ?? new Set<number>();
  seen.set(key, set.add(p.member));
  return set.size;
}
/** " · 1 sender, unconfirmed" for a public HOLD WATER or ROUTE alert, "" for any other message (the alert voice). */
export function senders(seen: Map<string, Set<number>>, d: Decoded): string {
  const n = tally(seen, d);
  return n ? ` · ${t(n === 1 ? 'family.sendersOne' : 'family.sendersN', { n })}${n < CONFIRM ? `, ${t('family.unconfirmed')}` : ''}` : '';
}
/** " · heard from 2 phones (can be faked)" for a public HOLD WATER or ROUTE alert, "" for any other message (the inbox). */
export function heardFrom(seen: Map<string, Set<number>>, d: Decoded): string {
  const n = tally(seen, d);
  return n ? ` · ${t(n === 1 ? 'family.heardFrom1' : 'family.heardFromN', { n })}` : '';
}

/** " · power on" or off: power is a field of OK and REPORT only, so a need shows none rather than a value that is not a reading. */
export const power = (d: Decoded) => (d.type === TYPES.OK || d.type === TYPES.REPORT ? ` · ${t(d.payload.flags & 1 ? 'family.powerOn' : 'family.powerOff')}` : '');
const placeOf = (d: Decoded) => t('family.place', { level: d.payload.level, sector: letter(d.payload.sector) });

/** "Grandma (member 202)" with a nickname kept on this phone, else "Member 202"; "(you)" after this phone's own. */
const nickKey = (member: number) => `stratum.nick.${member}`;
function who(member: number) {
  const nick = store.get(nickKey(member));
  const name = nick ? t('family.nickMember', { nick, member }) : t('family.member', { member });
  return member === app.member ? t('family.youMark', { who: name }) : name;
}

/** An inbox line, person and message first: "Member 201: I am OK · sent 12:43, arrived 12:44 · level 3, sector B · power
 *  off". A public packet says anyone could have sent it; `alertTally` is heardFrom's count. The hops byte is outside the
 *  MAC, so "passed on" is marked not verified. */
export function inboxLine({ decoded: d, at }: Heard, from: string, alertTally = '') {
  if (d.type === TYPES.LEDGER_HEAD) return ledgerLine(d);
  const passed = 3 - d.hops; // a phone sends with 3 hops left; each relay takes one
  return `${from}: ${says(d)}${d.public ? ` · ${t('family.unverified')}${alertTally}` : ''}`
    + ` · ${t('family.sentArrived', { sent: clock(d.minute), arrived: time(at) })} · ${placeOf(d)}${power(d)}`
    + (d.duplicate ? ` · ${t('family.heardTimes', { n: d.timesHeard })}` : '')
    + (passed > 0 ? ` · ${t(passed === 1 ? 'family.passedOn1' : 'family.passedOnN', { n: passed })}` : '');
}

export interface Row { h: Heard; ago: number; stale: boolean }

/** Latest packet per member (by the packet's own minute): members not heard lately first, then newest first; repeats of a packet are ignored. */
export function boardRows(heard: Heard[], now: number): Row[] {
  const latest = new Map<number, Heard>();
  for (const h of heard) {
    const d = h.decoded, prev = latest.get(d.payload.member);
    if (!d.duplicate && (!prev || d.minute >= prev.decoded.minute)) latest.set(d.payload.member, h);
  }
  return [...latest.values()]
    .map((h) => {
      const ago = Math.max(0, Math.floor(now / 60000) - h.decoded.minute); // a sender's clock may run ahead
      return { h, ago, stale: ago > STALE_MIN };
    })
    .sort((a, b) => Number(b.stale) - Number(a.stale) || b.h.decoded.minute - a.h.decoded.minute || a.h.decoded.payload.member - b.h.decoded.payload.member);
}

/** The tapped replies (3A.3): every OK code but "I am OK". */
const REPLIES = CODEBOOK.filter((e) => e.type === 'OK' && e.code !== 0x00);
const ON_MY_WAY = REPLIES.find((e) => /on my way/i.test(e.label))?.code;
/** A message's 16-bit reply reference: its sender's member byte, then the last byte of its nonce. */
export const replyRef = (h: Heard) => ((h.decoded.payload.member & 0xff) << 8) | (h.bytes[5] ?? 0);
/** "Heard by 2", or for a NEED with someone coming "heard, 1 on the way"; "" with no replies. `replies`: member -> reply code. */
export function replyLine(need: boolean, replies: Map<number, number> | undefined, onMyWay = ON_MY_WAY) {
  if (!replies?.size) return '';
  const coming = [...replies.values()].filter((c) => c === onMyWay).length;
  return need && coming ? t('family.onTheWay', { n: coming }) : t('family.heardBy', { n: replies.size });
}

/** How long a store keeps what it holds, for About and the privacy notice. */
export function keepsFor(s: StoreSpec) {
  const age = UNTIL_LEAVE.has(s.key) ? t('family.untilLeave') : !Number.isFinite(s.maxAgeMs) ? t('family.untilChanged')
    : s.maxAgeMs % DAY === 0 ? t('family.forDays', { n: s.maxAgeMs / DAY }) : t('family.forHours', { n: Math.round(s.maxAgeMs / 3_600_000) });
  return `${t(s.holds)}: ${age}${s.on.hollow ? '' : `, ${t('family.offByDefault')}`}`;
}

const el = (tag: string, text = '', cls = '') => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
/** A line of text followed by a LIVE chip. */
const live = (tag: string, text: string, cls = '') => {
  const e = el(tag, `${text} `, cls);
  e.insertAdjacentHTML('beforeend', chip('LIVE'));
  return e;
};

/** A PIN form in `box` that unlocks the app; `done` runs once it has. */
function pinForm(box: HTMLElement, done: () => void) {
  box.innerHTML = `<form class="pinform"><label>${t('family.pinLabel')} <input type="password" class="pin" inputmode="numeric" autocomplete="current-password" /></label>
    <button>${t('family.unlock')}</button><p class="err" role="alert"></p></form>`;
  const input = $<HTMLInputElement>('.pin', box), err = $('.err', box);
  $<HTMLFormElement>('form', box).onsubmit = async (ev) => {
    ev.preventDefault();
    const r = await unlock(input.value);
    input.value = '';
    if (r.ok) return done();
    err.textContent = [r.wrong ? t('family.pinWrong') : '', r.waitMs ? t('family.pinWait', { s: Math.ceil(r.waitMs / 1000) }) : ''].join(' ').trim();
    input.focus();
  };
}

export function mountFamily(root: HTMLElement) {
  root.innerHTML = `
    <h2>${t('family.title')}</h2>
    <section id="famLock" class="famcard" aria-labelledby="famLockTitle" hidden>
      <h3 id="famLockTitle">${t('family.lockedTitle')}</h3><p>${t('family.lockedWhy')}</p><div></div>
    </section>
    <div id="famOpen">
      <div id="familyBox"></div>
      <section id="boardSec" aria-labelledby="boardTitle" hidden>
        <h3 id="boardTitle" tabindex="-1">${t('family.boardTitle')}</h3>
        <div id="board"></div>
        <p id="replyStatus" role="status"></p>
      </section>
      <section aria-labelledby="inboxTitle">
        <h3 id="inboxTitle">${t('family.inboxTitle')}</h3>
        <div id="inbox" role="log" aria-labelledby="inboxTitle"><ul class="list"></ul></div>
        <p id="inboxEmpty" class="muted">${t('family.inboxEmpty')}</p>
      </section>
      <button id="leave" hidden>${t('family.leave')}</button>
    </div>
    <p class="info threat">${t('family.threat')}</p>`;
  const box = $('#familyBox', root), board = $('#board', root), inbox = $('#inbox ul', root), status = $('#replyStatus', root);
  const leave = $<HTMLButtonElement>('#leave', root);
  let heard: Heard[] = []; // latest per member only, kept small by boardRows
  const alerts = new Map<string, Set<number>>(); // public alert -> members who sent it
  const replies = new Map<number, Map<number, number>>(); // reply reference -> member -> reply code
  let showWords = false, fresh = false; // the words show once, right after this screen's Create or Join

  function render() {
    // Create, Join, Show, Hide and Leave rebuild this box and destroy the focused control: focus moves to what replaced it.
    const had = root.contains(document.activeElement);
    const words = app.familyWords;
    leave.hidden = !app.family;
    if (!app.family) {
      box.innerHTML = `<section class="famcard famstart" aria-labelledby="startTitle">
        <div class="empty-state">${icon('family', 32)}<h3 id="startTitle">${t('family.startTitle')}</h3><p>${t('family.startWhy')}</p></div>
        <button id="create">${t('family.create')}</button>
        <p class="muted">${t('family.createHint')}</p>
        <p class="or" aria-hidden="true"><span>${t('family.or')}</span></p>
        <form id="joinForm" aria-labelledby="joinTitle">
          <h3 id="joinTitle">${t('family.joinTitle')}</h3>
          <input type="text" id="words" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="${t('family.joinLabel')}" />
          <button id="join">${t('family.join')}</button><p class="err" role="alert"></p>
        </form>
      </section>`;
      $<HTMLButtonElement>('#create', box).onclick = () => void join(generateWords(random(9)).join(' '));
      $<HTMLFormElement>('#joinForm', box).onsubmit = (ev) => {
        ev.preventDefault();
        void join($<HTMLInputElement>('#words', box).value);
      };
      if (had) $('#create', box).focus();
      return;
    }
    if (showWords && words) {
      box.innerHTML = `<section class="famcard wordscard" aria-labelledby="wordsTitle">
        <h3 id="wordsTitle">${t('family.wordsTitle')}</h3>
        <p class="words mono" tabindex="-1" role="group" aria-label="${esc(t('family.wordsSay', { words: words.split(' ').join(', ') }))}">${esc(words)}</p>
        <p>${t('family.wordsHow')}</p>
        <div class="row"><button id="copyWords">${t('family.copy')}</button><button id="readWords">${t('family.readAgain')}</button><button id="hideWords">${t('family.hideWords')}</button></div>
        <p id="wordsNote" class="muted" role="status"></p>
        <label class="check"><input type="checkbox" id="keepWords" /> ${t('family.keepWords')}</label>
        <p id="wordsVoice" class="sr-only" aria-live="polite"></p>
      </section>`;
      const keep = $<HTMLInputElement>('#keepWords', box), note = $('#wordsNote', box), voice = $('#wordsVoice', box);
      keep.checked = store.get(KEEP_WORDS) === 'on';
      keep.onchange = () => setKeepWords(keep.checked);
      $<HTMLButtonElement>('#copyWords', box).onclick = () => navigator.clipboard.writeText(words)
        .then(() => (note.textContent = t('family.copied')), () => (note.textContent = t('family.copyFailed')));
      $<HTMLButtonElement>('#readWords', box).onclick = () => {
        voice.textContent = '';
        requestAnimationFrame(() => (voice.textContent = t('family.wordsSay', { words: words.split(' ').join(', ') })));
      };
      $<HTMLButtonElement>('#hideWords', box).onclick = () => { showWords = false; render(); };
      if (had) $('.words', box).focus();
      return;
    }
    box.innerHTML = words ? `<button id="showWords">${t('family.showWords')}</button>` : `<p class="muted">${t('family.wordsNotKept')}</p>`;
    if (words) $<HTMLButtonElement>('#showWords', box).onclick = () => { showWords = true; render(); };
    if (had) ($('#showWords', box) ?? $('#boardTitle', root)).focus();
  }

  async function join(words: string) {
    fresh = true;
    const err = await app.join(words);
    fresh = false;
    if (!err) return;
    // Only the message changes: the typed words stay, so one typo is fixed without retyping six words.
    $('.err', box).textContent = err;
    $<HTMLInputElement>('#words', box).focus();
  }
  leave.onclick = () => { if (confirm(t('family.leaveConfirm'))) app.leave(); };

  async function reply(e: Entry, h: Heard) {
    const { level, sector } = app.place, to = h.decoded.payload.member, vars = { reply: e.label, member: to };
    if (!level || !sector) return void (status.textContent = t('family.replyNoPlace')); // a guessed place would go on air as false
    const unlock = app.audio(); // sound starts inside the tap (iOS Safari allows it only there)
    unlock.catch(() => {});
    try {
      await send({ keys: 'family', type: TYPES.OK, payload: { member: app.member, code: e.code, level: Number(level), sector: Number(sector), flags: 0, value: replyRef(h) } },
        { unlock, playing: () => (status.textContent = t('family.replySending', vars)) });
      status.textContent = t('family.replyPlayed', { ...vars, time: time(Date.now()) });
    } catch (err) {
      status.textContent = t('family.replyFailed', { why: (err as Error).message });
    }
  }

  function renderBoard() {
    $('#boardSec', root).hidden = !app.family;
    if (!app.family) return;
    const rows = boardRows(heard, Date.now());
    heard = rows.map((r) => r.h);
    // a rebuild must not drop keyboard or screen-reader focus from a button on a row
    const focused = board.contains(document.activeElement) ? document.activeElement?.getAttribute('aria-label') : null;
    board.replaceChildren(el('p', t('family.youAre', { member: app.member })), el('p', t('family.authenticated'), 'muted'));
    if (!rows.length) return void board.append(el('p', t('family.boardEmpty'), 'muted'));
    const others = rows.filter((r) => r.h.decoded.payload.member !== app.member);
    if (others.length) board.append(live('p', t('family.heardSummary', { n: others.filter((r) => !r.stale).length, total: others.length, min: STALE_MIN })));
    const ul = el('ul', '', 'list board');
    for (const { h, ago, stale } of rows) {
      const d = h.decoded, p = d.payload, you = p.member === app.member, alert = careAlert(d);
      const li = el('li', '', stale ? 'stale' : '');
      const body = el('div', '', 'body');
      body.append(el('strong', who(p.member)), el('div', alert?.text ?? says(d), alert ? `msg alert ${alert.tier}` : 'msg'));
      // an old danger request must not look current: stale shows beside it
      if (stale || !alert) body.append(el('div', stale ? t('family.stale', { min: STALE_MIN }) : t('family.recent'), 'when'));
      body.append(live('div', `${t('family.sentArrived', { sent: clock(d.minute), arrived: time(h.at) })} · ${ago === 0 ? t('family.justNow') : t('family.minAgo', { n: ago })} · ${placeOf(d)}${power(d)}`, 'muted'));
      const heardBy = replyLine(d.type === TYPES.NEED, replies.get(replyRef(h)));
      if (heardBy) body.append(el('div', heardBy, 'replies'));
      if (!you && REPLIES.length && (d.type === TYPES.NEED || p.code === 0)) {
        const row = el('div', '', 'row');
        for (const e of REPLIES) {
          const b = el('button', e.label) as HTMLButtonElement;
          b.setAttribute('aria-label', t('family.replyTo', { reply: e.label, member: p.member }));
          b.onclick = () => void reply(e, h);
          row.append(b);
        }
        body.append(row);
      }
      li.append(el('span', '', 'dot'), body);
      if (!you) {
        const btn = el('button', t('family.nickname')) as HTMLButtonElement;
        btn.setAttribute('aria-label', t('family.nicknameFor', { member: p.member }));
        btn.onclick = () => {
          const name = prompt(t('family.nicknameAsk', { member: p.member }), store.get(nickKey(p.member)) ?? '');
          if (name === null) return;
          store.set(nickKey(p.member), name.trim() || null);
          renderBoard();
        };
        li.append(btn);
      }
      ul.append(li);
    }
    board.append(ul);
    if (focused) board.querySelector<HTMLElement>(`[aria-label="${CSS.escape(focused)}"]`)?.focus();
  }

  app.on('family', (k) => {
    heard = [];
    replies.clear();
    showWords = Boolean(k) && fresh;
    renderBoard();
    render();
  });
  app.on('packet', (h: Heard) => {
    const d = h.decoded, p = d.payload;
    const text = inboxLine(h, who(p.member), heardFrom(alerts, d));
    // A repeat (relayed copy) updates its row instead of adding a second one.
    const key = `${d.keySet}:${d.minute}:${d.type}:${p.member}:${p.code}`;
    const old = d.duplicate ? [...inbox.children].find((li) => (li as HTMLElement).dataset.key === key) : undefined;
    const li = d.type === TYPES.LEDGER_HEAD ? el('li', text) : live('li', text); // the digest line carries its own label
    li.dataset.key = key;
    if (old) old.replaceWith(li);
    else inbox.prepend(li);
    inbox.querySelectorAll('li:nth-child(n+101)').forEach((x) => x.remove()); // memory only, and not without end
    $('#inboxEmpty', root).hidden = true;
    if (app.family && d.keySet === app.family.id) { heard.push(h); renderBoard(); }
  });
  app.on('reply', ({ heard: h, ref }) => {
    const m = replies.get(ref) ?? new Map<number, number>();
    replies.set(ref, m.set(h.decoded.payload.member, h.decoded.payload.code));
    renderBoard();
  });
  setInterval(renderBoard, 30_000); // ages and staleness move on without new packets

  // The words show once: leaving the tab hides them, and only Show family words brings them back.
  new MutationObserver(() => { if (root.hidden && showWords) { showWords = false; render(); } }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  // Arriving from a "Go to Family tab" button on another screen: focus lands on Create, after the shell has moved it to
  // the tab. The back button and the tabs (focus on a tab, not in a screen) keep the shell's focus on the tab.
  window.addEventListener('hashchange', () => {
    const from = document.activeElement?.closest('[role=tabpanel]');
    if (location.hash === '#family' && from && from !== root) setTimeout(() => $('#create', box)?.focus());
  });

  // The PIN locks the words, the board, the inbox and every setting but this one and About; never alerts or sending.
  const lockCard = $('#famLock', root), open = $('#famOpen', root);
  const protect = $('#set-protect'), about = $('#set-about');
  function applyLock(on: boolean) {
    lockCard.hidden = !on;
    open.hidden = on;
    if (on) { showWords = false; pinForm($('div', lockCard), () => (app.family ? $('#boardTitle', root) : $('#create', box)).focus()); }
    for (const s of document.querySelectorAll<HTMLElement>('#settings > section')) if (s !== protect && s !== about) s.inert = on;
    renderProtect();
    render();
  }
  onLock(applyLock);
  document.addEventListener('visibilitychange', () => { if (document.hidden) lockNow(); });

  function renderProtect() {
    const had = protect.contains(document.activeElement);
    protect.hidden = false;
    protect.setAttribute('aria-labelledby', 'protectTitle');
    protect.innerHTML = `<h3 id="protectTitle">${t('family.protectTitle')}</h3><div class="pinbox"></div>
      <p class="muted">${t('family.pinLimit')}</p>
      <h4>${t('family.wipeTitle')}</h4><p class="instr">${t('family.wipeWhy')}</p>
      <button id="wipe">${t('family.wipe')}</button>`;
    const pin = $('.pinbox', protect);
    if (isLocked()) {
      pin.innerHTML = `<p class="instr">${t('family.lockedSettings')}</p><div></div>`;
      pinForm($('div', pin), () => $<HTMLButtonElement>('#lockNow', protect).focus());
    } else if (hasPin()) {
      pin.innerHTML = `<p class="instr">${t('family.pinOn')}</p><div class="row"><button id="lockNow">${t('family.lockNow')}</button><button id="pinClear">${t('family.pinClear')}</button></div>`;
      $<HTMLButtonElement>('#lockNow', pin).onclick = () => { lockNow(); $<HTMLInputElement>('.pin', protect).focus(); };
      $<HTMLButtonElement>('#pinClear', pin).onclick = () => { clearPin(); renderProtect(); $('#pinNew', protect).focus(); };
    } else {
      pin.innerHTML = `<p class="instr">${t('family.pinWhy')}</p><form class="pinform"><label>${t('family.pinNew')} <input type="password" id="pinNew" inputmode="numeric" autocomplete="new-password" /></label>
        <button>${t('family.pinSet')}</button><p class="err" role="alert"></p></form>`;
      $<HTMLFormElement>('form', pin).onsubmit = async (ev) => {
        ev.preventDefault();
        if (!(await setPin($<HTMLInputElement>('#pinNew', pin).value))) return void ($('.err', pin).textContent = t('family.pinShort'));
        renderProtect();
        $('#lockNow', protect).focus();
      };
    }
    $<HTMLButtonElement>('#wipe', protect).onclick = async () => {
      if (!confirm(t('family.wipeConfirm'))) return;
      await app.burn();
      location.reload(); // nothing of the old state stays in memory either
    };
    if (had && !protect.contains(document.activeElement)) ($('.pin', protect) ?? $('#lockNow', protect) ?? $('#pinNew', protect))?.focus();
  }

  // About: the privacy notice, with what this phone keeps listed from the registry each time Settings opens.
  const notice = el('div', '', 'privacy');
  notice.innerHTML = `<h4>${t('family.keepsTitle')}</h4><ul class="list keeps"></ul><p class="muted">${t('family.andWipe')}</p>
    <h4>${t('family.outTitle')}</h4><p>${t('family.out')}</p><p>${t('family.noRecord')}</p>
    <h4>${t('family.makerTitle')}</h4><p>${t('family.maker')}</p>
    <p class="info">${t('family.noRely')}</p>
    <p><a class="blocklink" href="https://github.com/royalgillz/stratum/security/advisories/new">${t('family.reportHarm')}</a> ${t('family.reportHarmHow')}</p>
    <p><a class="blocklink" href="https://github.com/royalgillz/stratum/blob/main/docs/privacy.md">${t('family.notice')}</a></p>`;
  about.querySelector('.home-link')?.parentElement?.before(notice);
  const keeps = () => $('.keeps', notice).replaceChildren(...[...app.stores.values()].map((s) => {
    const li = el('li', keepsFor(s));
    li.dataset.store = s.key;
    return li;
  }));
  keeps();
  $('#settingsBtn').addEventListener('click', keeps);

  applyLock(isLocked());
  renderBoard();
}
