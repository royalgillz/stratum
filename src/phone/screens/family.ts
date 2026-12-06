// The Family screen (create or join a family, the words, the family board, the inbox) and the Protect and About parts
// of Settings (the PIN, the wipe, the privacy notice). Strings: the `family` catalogue. Outside src/core.
import { payloadDigest, TYPES, type Decoded } from '../../core/packet/codec.ts';
import { NEED_CODES } from '../../core/care/breath.ts';
import { readCode } from '../../core/familycode/familycode.ts';
import type { FamilyCode } from '../../core/familycode/types.ts';
import { generateWords } from '../../core/packet/keys.ts';
import { icon } from '../../shared/icons.ts';
import { isIphoneWeb, isStandalone } from '../../shared/platform.ts';
import { chip, esc } from '../../shared/tiercard.ts';
import { $, app, clock, random, store, type Heard, type StoreSpec } from '../app.ts';
import { CODEBOOK, ON_MY_WAY, refOf, type Entry } from '../codebook.ts';
import { NEW_FAMILY_WORDS } from '../family-words.ts';
import { bdi, codeLabel, num, t, time } from '../i18n.ts';
import { languagePicker } from '../lang-picker.ts';
import { placeLabel } from '../places.ts';
import { holdToSend, reply as sendReply } from '../send.ts';
import { clearPin, hasPin, isLocked, KEEP_WORDS, lockNow, onLock, setKeepWords, setPin, UNTIL_LEAVE, unlock } from '../vault.ts';

const STALE_MIN = 30, DAY = 86_400_000;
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

/** The codebook entry a message carries, if any. */
const entryOf = (d: Decoded) => CODEBOOK.find((x) => TYPES[x.type] === d.type && x.code === d.payload.code);
/** The entry's icon (src/shared/icons.ts) for the board and the inbox, beside the words; '' for a message with none. */
const pic = (d: Decoded) => { const e = entryOf(d); return e ? icon(e.icon, 20) : ''; };

/** A message in plain words, shared by the board, the inbox and the alert voice. */
export function says(d: Decoded) {
  const e = entryOf(d);
  const n = e?.count ? d.payload.value : 0; // 0 = count not given
  const people = n ? ` (${t(n === 1 ? 'family.people1' : 'family.peopleN', { n })})` : '';
  if (e && (d.type === TYPES.HOLD_WATER || d.type === TYPES.ROUTE)) return codeLabel(e); // a public alert: its own words say what to do
  if (d.type === TYPES.OK) return e && e.code !== 0 ? codeLabel(e) : kind(d.type); // a tapped reply says its own words
  return careAlert(d)?.text ?? (e ? `${kind(d.type)}: ${codeLabel(e)}${people}` : kind(d.type));
}

/** A ledger digest's inbox line: its six bytes as hex, to compare with the screen that sent it (District 7 today).
 *  Anyone can forge a public packet, so the line names no sender, and LIVE is the packet's label, not the data's
 *  (the digest is of District 7's SIMULATED ledger). */
export const ledgerLine = (d: Decoded) =>
  t('family.ledgerLine', { digest: payloadDigest(d.payload), time: clock(d.minute), label: app.heardLabel }) + (d.duplicate ? ` · ${t('family.heardTimes', { n: d.timesHeard })}` : '');

/** Records a public HOLD WATER or ROUTE alert's sender in `seen` and returns how many different members sent it at
 *  that place that day; 0 for any other message. Member numbers are chosen by the sender, so one phone can fake many;
 *  a phone's public member changes each day, so each day is counted on its own. `own`: this phone's send heard back,
 *  not counted (as the banner does not count it). */
function tally(seen: Map<string, Set<number>>, d: Decoded, own: boolean) {
  if (d.type !== TYPES.HOLD_WATER && d.type !== TYPES.ROUTE) return 0;
  const p = d.payload, key = `${Math.floor(d.minute / 1440)}:${d.type}:${p.code}:${p.level}:${p.sector}`, set = seen.get(key) ?? new Set<number>();
  seen.set(key, own ? set : set.add(p.member));
  return set.size;
}
/** " · heard from 2 phones (can be faked)" for a public HOLD WATER or ROUTE alert, "" for any other message (the inbox). */
export function heardFrom(seen: Map<string, Set<number>>, d: Decoded, own = false): string {
  const n = tally(seen, d, own);
  return n ? ` · ${t(n === 1 ? 'family.heardFrom1' : 'family.heardFromN', { n })}` : '';
}

/** " · power on" or off: power is a field of OK and REPORT only, so a need shows none rather than a value that is not a reading. */
export const power = (d: Decoded) => (d.type === TYPES.OK || d.type === TYPES.REPORT ? ` · ${t(d.payload.flags & 1 ? 'family.powerOn' : 'family.powerOff')}` : '');
const placeOf = (d: Decoded) => placeLabel(d.payload.level, d.payload.sector);
/** "sent 12:43, arrived 12:44", each time isolated so a right-to-left line keeps them in order. */
const sentArrived = (minute: number, at: number) => t('family.sentArrived', { sent: bdi(clock(minute)), arrived: bdi(time(at)) });

/** "Grandma (member 202)" with a nickname kept on this phone, else "Member 202"; "(you)" after this phone's own. HTML:
 *  the nickname is escaped and isolated (bdi), so a name in another script does not reorder the words around it. */
const nickKey = (member: number) => `stratum.nick.${member}`;
function who(member: number) {
  const nick = store.get(nickKey(member));
  const name = nick ? t('family.nickMember', { nick: bdi(nick), member }) : t('family.member', { member });
  return member === app.member ? t('family.youMark', { who: name }) : name;
}

/** An inbox line (HTML), person and message first: "Member 201: I am OK · sent 12:43, arrived 12:44 · Level 3, sector B ·
 *  power off", the message's icon before its words. A public packet says anyone could have sent it; `alertTally` is
 *  heardFrom's count. The hops byte is outside the MAC, so "passed on" is marked not verified. `from`: who(), HTML. */
export function inboxLine({ decoded: d, at }: Heard, from: string, alertTally = '') {
  if (d.type === TYPES.LEDGER_HEAD) return ledgerLine(d);
  const passed = 3 - d.hops; // a phone sends with 3 hops left; each relay takes one
  return `${from}: ${pic(d)}${says(d)}${d.public ? ` · ${t('family.unverified')}${alertTally}` : ''}`
    + ` · ${sentArrived(d.minute, at)} · ${placeOf(d)}${power(d)}`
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

/** The tapped replies (3A.3): "Heard you" and "On my way". */
const REPLIES = CODEBOOK.filter((e) => e.reply);
/** A message's 16-bit reply reference: its sender's member byte, then the last byte of its nonce. */
export const replyRef = (h: Heard) => refOf(h.decoded.payload.member, h.bytes);
/** "Heard by 2 family phones", or for a NEED with someone coming "Heard by 2 family phones, 1 on the way" (the Report
 *  tab's words for the same fact); "" with no replies. `replies`: member -> reply code. */
export function replyLine(need: boolean, replies: Map<number, number> | undefined, onMyWay = ON_MY_WAY) {
  if (!replies?.size) return '';
  const n = replies.size, m = [...replies.values()].filter((c) => c === onMyWay).length;
  return t(`family.heardBy${n === 1 ? '1' : 'N'}${need && m ? 'Way' : ''}`, { n, m });
}

/** Kept until the user removes everything: nothing else changes or deletes it. */
const UNTIL_WIPE = new Set(['stratum.secret']);
/** How long a store keeps what it holds, for About and the privacy notice. */
export function keepsFor(s: StoreSpec) {
  const age = UNTIL_LEAVE.has(s.key) ? t('family.untilLeave') : UNTIL_WIPE.has(s.key) ? t('family.untilWipe') : !Number.isFinite(s.maxAgeMs) ? t('family.untilChanged')
    : s.maxAgeMs % DAY === 0 ? t('family.forDays', { n: s.maxAgeMs / DAY }) : t('family.forHours', { n: Math.round(s.maxAgeMs / 3_600_000) });
  return `${t(s.holds)}: ${age}${app.keptByDefault(s.key) ? '' : `, ${t('family.offByDefault')}`}`;
}

const el = (tag: string, text = '', cls = '') => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
/** As `el`, with a leading symbol ("⚠ Not heard...") hidden from screen readers, which would name the shape. */
const shaped = (tag: string, text: string, cls = '') => {
  const e = el(tag, text, cls), m = text.match(/^(\p{So}️?) /u);
  if (!m) return e;
  const sign = el('span', m[1]);
  sign.setAttribute('aria-hidden', 'true');
  e.replaceChildren(sign, ` ${text.slice(m[0].length)}`);
  return e;
};
/** A line (HTML from the catalogue, with any outside text through bdi()) followed by its label: LIVE, or SIMULATED on
 *  the trainer's bridge (app.heardLabel); a chip in the Hollow, plain words in shelter mode (D-03). */
const live = (tag: string, html: string, cls = '') => {
  const e = el(tag, '', cls);
  e.innerHTML = `${html} ${app.profile.fiction ? chip(app.heardLabel) : `· ${esc(app.labelText(app.heardLabel))}`}`;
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

/** Joins the family the six words or their numbers name (FCODE-001: the numbers are the English words' list positions
 *  plus one), as Join on this screen does (and setup, 4A): null once joined, else what is wrong, in the UI language.
 *  The words show on this screen only after its own Create or Join. */
export async function joinFamily(typed: string) {
  const c = readCode(typed);
  if ('error' in c) {
    return c.error === 'word-count' ? t('family.wordCount') : c.error === 'unknown-word' ? t('family.notAWord', { word: c.word })
      : t('family.notANumber', { number: c.number, max: 2048 });
  }
  return app.join(c.words.join(' '));
}
/** Starts a new family from NEW_FAMILY_WORDS fresh random words (11 random bits a word, in whole bytes), as Create on
 *  this screen does; then app.familyWords holds them. */
export const createFamily = () => joinFamily(generateWords(random(Math.ceil((NEW_FAMILY_WORDS * 11) / 8))).join(' '));

export function mountFamily(root: HTMLElement) {
  root.innerHTML = `
    <h2>${t('family.title')}</h2>
    <section id="famLock" class="famcard" aria-labelledby="famLockTitle" hidden>
      <h3 id="famLockTitle">${t('family.lockedTitle')}</h3><p>${t('family.lockedWhy')}</p><div></div>
    </section>
    <div id="famOpen">
      <p id="keysNote" class="err" hidden>${t('family.keysNotKept')}</p>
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
  // Safari does not focus a clicked button: focus it, as other browsers do, so a rebuild after Create, Join, Show, Hide
  // or Leave moves focus on from the control tapped, for VoiceOver and Switch Control as for a key (3iC.6).
  root.addEventListener('click', (e) => (e.target as Element).closest?.('button')?.focus({ preventScroll: true }), { capture: true });
  // In a Safari tab on an iPhone the family belongs in the Home Screen app, which keeps its own copy (3iC.2); never blocking.
  const homeFirst = isIphoneWeb() && !isStandalone()
    ? `<p class="info">${t('family.homeFirst')} <button data-settings="set-install">${t('shell.install.open')}</button></p>` : '';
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
        <div class="empty">${icon('family', 32)}<h3 id="startTitle">${t('family.startTitle')}</h3><p>${t('family.startWhy')}</p>
          ${homeFirst}<button id="create" class="primary">${t('family.create')}</button><p class="muted">${t('family.createHint')}</p></div>
        <p class="or" aria-hidden="true"><span>${t('family.or')}</span></p>
        <form id="joinForm" aria-labelledby="joinTitle">
          <h3 id="joinTitle">${t('family.joinTitle')}</h3>
          <input type="text" id="words" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="${t('family.joinLabel')}" />
          <button id="join">${t('family.join')}</button><p class="err" role="alert"></p>
        </form>
      </section>`;
      $<HTMLButtonElement>('#create', box).onclick = () => void join();
      $<HTMLFormElement>('#joinForm', box).onsubmit = (ev) => {
        ev.preventDefault();
        void join($<HTMLInputElement>('#words', box).value);
      };
      if (had) $('#create', box).focus();
      return;
    }
    if (showWords && words) {
      const numbers = (readCode(words) as FamilyCode).numbers.map(num); // the words this phone joined with
      box.innerHTML = `<section class="famcard wordscard" aria-labelledby="wordsTitle">
        <h3 id="wordsTitle">${t('family.wordsTitle')}</h3>
        <p class="words mono" tabindex="-1" dir="auto"><span lang="en">${esc(words)}</span></p>
        <p class="numslabel">${t('family.numbersHow')}</p>
        <p class="nums mono" dir="auto">${numbers.join(' ')}</p>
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
        requestAnimationFrame(() => (voice.innerHTML = t('family.wordsSay', { words: `<span lang="en">${esc(words.split(' ').join(', '))}</span>` }))); // read in English, in any UI language
      };
      $<HTMLButtonElement>('#hideWords', box).onclick = () => { showWords = false; render(); };
      if (had) $('.words', box).focus();
      return;
    }
    box.innerHTML = words ? `<button id="showWords">${t('family.showWords')}</button>` : `<p class="muted">${t('family.wordsNotKept')}</p>`;
    if (words) $<HTMLButtonElement>('#showWords', box).onclick = () => { showWords = true; render(); };
    if (had) ($('#showWords', box) ?? $('#boardTitle', root)).focus();
  }

  /** Create (no words) or Join (the words typed). */
  async function join(words?: string) {
    fresh = true;
    const err = await (words === undefined ? createFamily() : joinFamily(words));
    fresh = false;
    if (!err) return;
    // Only the message changes: the typed words stay, so one typo is fixed without retyping six words.
    $('.err', box).textContent = err;
    $<HTMLInputElement>('#words', box).focus();
  }
  leave.onclick = () => { if (confirm(t('family.leaveConfirm'))) app.leave(); };

  // While a reply is on its way the reply buttons keep focus but do nothing (aria-disabled): no repeated taps queue copies.
  let replying = false;
  const setReplying = (on: boolean) => {
    replying = on;
    for (const b of board.querySelectorAll('[data-reply]')) on ? b.setAttribute('aria-disabled', 'true') : b.removeAttribute('aria-disabled');
  };
  async function reply(e: Entry, h: Heard) {
    if (replying) return;
    const vars = { reply: codeLabel(e), member: h.decoded.payload.member };
    const unlock = app.audio(); // sound starts inside the tap (iOS Safari allows it only there)
    unlock.catch(() => {});
    setReplying(true);
    try {
      // With no place chosen on Report the reply gives none (level 0), never a guessed one.
      await sendReply(h, e.code, {
        unlock,
        waiting: (n) => (status.textContent = t(n === 1 ? 'report.waiting1' : 'report.waitingN', { what: codeLabel(e), n })),
        playing: () => (status.textContent = t('family.replySending', vars)),
      });
      status.textContent = t('family.replyPlayed', { ...vars, time: time(Date.now()) });
    } catch (err) {
      status.textContent = t('family.replyFailed', { why: (err as Error).message });
    } finally {
      setReplying(false);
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
      const name = el('strong');
      name.innerHTML = who(p.member);
      const msg = shaped('div', alert?.text ?? says(d), alert ? `msg alert ${alert.tier}` : 'msg');
      msg.insertAdjacentHTML('afterbegin', pic(d));
      body.append(name, msg);
      // an old danger request must not look current: stale shows beside it
      if (stale || !alert) body.append(shaped('div', stale ? t('family.stale', { min: STALE_MIN }) : t('family.recent'), 'when'));
      body.append(live('div', `${sentArrived(d.minute, h.at)} · ${ago === 0 ? t('family.justNow') : t('family.minAgo', { n: ago })} · ${placeOf(d)}${power(d)}`, 'muted'));
      const heardBy = replyLine(d.type === TYPES.NEED, replies.get(replyRef(h)));
      if (heardBy) body.append(live('div', heardBy, 'replies'));
      // The replies and the nickname share one row under the message, so the message keeps the row's full width.
      if (!you) {
        const row = el('div', '', 'row');
        if (REPLIES.length && (d.type === TYPES.NEED || p.code === 0)) for (const e of REPLIES) {
          const b = el('button', codeLabel(e)) as HTMLButtonElement;
          b.setAttribute('aria-label', t('family.replyTo', { reply: codeLabel(e), member: p.member }));
          b.dataset.reply = '';
          if (replying) b.setAttribute('aria-disabled', 'true');
          const held = holdToSend(b, (s) => (status.textContent = s)); // high-risk mode: a 1 s hold or a second press
          b.onclick = (ev) => { if (held.pass(ev)) void reply(e, h); };
          row.append(b);
        }
        const btn = el('button', t('family.nickname')) as HTMLButtonElement;
        btn.setAttribute('aria-label', t('family.nicknameFor', { member: p.member }));
        btn.onclick = () => {
          const name = prompt(t('family.nicknameAsk', { member: p.member }), store.get(nickKey(p.member)) ?? '');
          if (name === null) return;
          store.set(nickKey(p.member), name.trim() || null);
          renderBoard();
        };
        row.append(btn);
        body.append(row);
      }
      li.append(el('span', '', 'dot'), body);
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
    // A site message is for shelter staff, and anyone with the site code can send one: never in the family's inbox.
    if (d.keySet === 'site') return;
    const text = inboxLine(h, who(p.member), heardFrom(alerts, d, Boolean(h.own)));
    // A repeat (relayed copy) updates its row instead of adding a second one.
    const key = `${d.keySet}:${d.minute}:${d.type}:${p.member}:${p.code}`;
    const old = d.duplicate ? [...inbox.children].find((li) => (li as HTMLElement).dataset.key === key) : undefined;
    const li = d.type === TYPES.LEDGER_HEAD ? el('li') : live('li', text);
    if (d.type === TYPES.LEDGER_HEAD) li.innerHTML = text; // the digest line carries its own label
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
  // The keys could not be stored (no IndexedDB, or it failed): the family lasts only until the page reloads.
  app.on('keysKept', (kept) => ($('#keysNote', root).hidden = kept));
  app.on('family', (k) => { if (!k) $('#keysNote', root).hidden = true; });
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
  const protect = $('#set-protect'), about = $('#set-about'), wipeSlot = $('#set-wipe');
  function applyLock(on: boolean) {
    lockCard.hidden = !on;
    open.hidden = on;
    if (on) { showWords = false; pinForm($('div', lockCard), () => (app.family ? $('#boardTitle', root) : $('#create', box)).focus()); }
    // Locked sections are inert, and hidden (family.css): the alert history goes with them, and nothing looks live but dead.
    for (const s of document.querySelectorAll<HTMLElement>('#settings > section')) if (s !== protect && s !== about && s !== wipeSlot) s.inert = on;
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
      <p class="muted">${t('family.pinLimit')}</p>`;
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
    if (had && !protect.contains(document.activeElement)) ($('.pin', protect) ?? $('#lockNow', protect) ?? $('#pinNew', protect))?.focus();
  }

  // Settings, Language: the picker (lang-picker.ts), first in the sheet.
  const langSlot = $('#set-lang');
  langSlot.setAttribute('aria-labelledby', 'set-lang-title');
  langSlot.innerHTML = `<h3 id="set-lang-title">${t('family.langTitle')}</h3><div></div>`;
  // shortcut: a reload redraws every screen in the new language, and listening must be started again; redraw in place
  // if changing language mid-shift turns out to matter.
  languagePicker.mount($('div', langSlot), () => location.reload());
  langSlot.hidden = false;

  // The wipe: last in the sheet, so scrolling to a setting never passes it first. Open while locked too. On an iPhone it
  // says the other copy (Safari's or the Home Screen app's) stays until removed there too.
  const both = isIphoneWeb() ? ` ${t('family.wipeBoth')}` : '';
  wipeSlot.setAttribute('aria-labelledby', 'wipeTitle');
  wipeSlot.innerHTML = `<h3 id="wipeTitle">${t('family.wipeTitle')}</h3><p class="instr">${t('family.wipeWhy')}${both}</p>
    <button id="wipe">${t('family.wipe')}</button>`;
  wipeSlot.hidden = false;
  $<HTMLButtonElement>('#wipe', wipeSlot).onclick = async () => {
    if (!confirm(`${t('family.wipeConfirm')}${both}`)) return;
    await app.burn();
    location.reload(); // nothing of the old state stays in memory either
  };

  // About: the privacy notice, with what this phone keeps listed from the registry each time Settings opens.
  const notice = el('div', '', 'privacy');
  notice.innerHTML = `<h4>${t('family.keepsTitle')}</h4><ul class="list keeps"></ul><p class="muted">${t('family.andWipe')}</p>
    <h4>${t('family.outTitle')}</h4><p>${t('family.out')}</p><p>${t('family.noRecord')}</p>
    <h4>${t('family.makerTitle')}</h4><p>${t('family.maker')}</p>
    <p class="info">${t('family.noRely')}</p>
    <p><a class="blocklink" href="https://github.com/royalgillz/stratum/security/advisories/new">${t('family.reportHarm')}</a> ${t('family.reportHarmHow')}</p>
    <p><a class="blocklink" href="https://github.com/royalgillz/stratum/blob/main/docs/privacy.md">${t('family.notice')}</a></p>`;
  about.querySelector('.home-link')?.parentElement?.before(notice);
  // A retired store (maximum age 0) keeps nothing, so it is not listed.
  const keeps = () => $('.keeps', notice).replaceChildren(...[...app.stores.values()].filter((s) => s.maxAgeMs > 0).map((s) => {
    const li = el('li', keepsFor(s));
    li.dataset.store = s.key;
    return li;
  }));
  keeps();
  $('#settingsBtn').addEventListener('click', keeps);

  applyLock(isLocked());
  renderBoard();
}
