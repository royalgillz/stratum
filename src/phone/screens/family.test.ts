import { describe, expect, it } from 'vitest';
import { app, clock } from '../app.ts';
import { t, time } from '../i18n.ts';
import { digestPayload, TYPES, type Decoded } from '../../core/packet/codec.ts';
import { NEW_FAMILY_WORDS } from '../family-words.ts';
import { boardRows, createFamily, heardFrom, inboxLine, joinFamily, keepsFor, ledgerLine, power, replyLine, replyRef, says } from './family.ts';

import { STORES } from '../vault.ts';

const T = 29_000_000; // a Unix minute
const pkt = (member: number, minute: number, extra: Partial<Decoded> = {}): Decoded => ({
  type: 0, hops: 3, minute, keySet: 'family', public: false, duplicate: false, timesHeard: 1,
  payload: { member, code: 0, level: 5, sector: 0, flags: 1, value: 0 }, ...extra,
});
/** As heard: the packet, its bytes and when it arrived. */
const h = (d: Decoded, at = d.minute * 60000 + 30_000, bytes = new Uint8Array(25)) => ({ decoded: d, bytes, at });

describe('boardRows', () => {
  it('keeps the latest packet per member by its own minute, newest first', () => {
    const rows = boardRows([pkt(1, T - 5), pkt(2, T - 1), pkt(1, T - 2), pkt(3, T - 9), pkt(1, T - 4)].map((d) => h(d)), T * 60000);
    expect(rows.map((r) => [r.h.decoded.payload.member, r.h.decoded.minute])).toEqual([[2, T - 1], [1, T - 2], [3, T - 9]]);
    expect(rows.map((r) => r.ago)).toEqual([1, 2, 9]);
  });

  it('is not stale at exactly 30 min, and is stale past it', () => {
    const at = (s: number) => boardRows([h(pkt(1, T))], (T + 30) * 60000 + s * 1000)[0];
    expect(at(0)).toMatchObject({ ago: 30, stale: false });
    expect(at(59)).toMatchObject({ ago: 30, stale: false });
    expect(at(60)).toMatchObject({ ago: 31, stale: true });
  });

  it('ignores repeats of a packet, so a repeat of an older one never hides a newer one', () => {
    const rows = boardRows([pkt(1, T, { type: 0 }), pkt(1, T, { type: 1 }), pkt(1, T, { type: 0, duplicate: true, timesHeard: 2 })].map((d) => h(d)), T * 60000);
    expect(rows).toHaveLength(1);
    expect(rows[0].h.decoded.type).toBe(1);
  });

  it('puts members not heard for over 30 min first, so the one to worry about is on top', () => {
    const rows = boardRows([pkt(1, T - 1), pkt(2, T - 45), pkt(3, T - 2)].map((d) => h(d)), T * 60000);
    expect(rows.map((r) => [r.h.decoded.payload.member, r.stale])).toEqual([[2, true], [1, false], [3, false]]);
  });

  it('shows a sender clock running ahead as 0 min ago', () => {
    expect(boardRows([h(pkt(1, T + 2))], T * 60000)[0]).toMatchObject({ ago: 0, stale: false });
  });
});

describe('says', () => {
  it('names messages in plain words, with power only for OK and REPORT', () => {
    const with_ = (type: number, code: number, value = 0) => pkt(1, T, { type, payload: { member: 1, code, level: 5, sector: 0, flags: 0, value } });
    expect(says(with_(0, 0)) + power(with_(0, 0))).toBe('I am OK · power off');
    expect(says(with_(1, 0x20)) + power(with_(1, 0x20))).toBe('Needs help: Medicine');
    expect(says(with_(2, 0x13)) + power(with_(2, 0x13))).toBe('Report: Flooding or route blocked · power off');
    expect(says(with_(1, 0x10))).toBe('■ RED: medicine request (danger sign)'); // a breath code, not the REPORT code 0x10
    expect(says(with_(1, 0x11, 52))).toBe('▲ AMBER: medicine request, 52 breaths per minute');
    expect(says(with_(5, 0))).toBe('Hold water'); // a code this phone does not know: the type alone
    expect(says(with_(5, 0x30)) + power(with_(5, 0x30))).toBe('Water looks or smells wrong: hold, do not drink'); // the board draws its icon
    expect(says(with_(6, 0x31)) + power(with_(6, 0x31))).toBe('Tunnel flooded or blocked here');
    expect(says(with_(2, 0x30))).toBe('Report'); // the alert's code under another type is not the alert
    expect(says(with_(1, 0x20, 5))).toBe('Needs help: Medicine (5 people)'); // the count from the Report dialog
    expect(says(with_(2, 0x15, 1))).toBe('Report: People coughing or sick (1 person)');
    expect(says(with_(2, 0x13, 9))).toBe('Report: Flooding or route blocked'); // a code with no count ignores the value
  });
});

describe('ledgerLine', () => {
  it('shows a ledger digest as its 12 hex characters, the packet LIVE, with no sender claimed, member or place', () => {
    const d = pkt(0, T, { type: TYPES.LEDGER_HEAD, keySet: 'public', public: true, payload: digestPayload('c0ffee00beef') });
    expect(ledgerLine(d)).toMatch(/^Public ledger digest heard: c0ffee00beef, compare it with the screen that sent it · packet LIVE, sent .+ · public$/);
    expect(ledgerLine({ ...d, duplicate: true, timesHeard: 2 })).toMatch(/ · public · heard 2×$/);
  });
});

describe('phones heard sending a public alert', () => {
  it('counts the different members who sent one public alert at one place', () => {
    const seen = new Map<string, Set<number>>();
    const hold = (member: number, sector = 0) => pkt(member, T, { type: TYPES.HOLD_WATER, keySet: 'public', public: true, payload: { member, code: 0x30, level: 5, sector, flags: 0, value: 0 } });
    expect(heardFrom(seen, hold(9))).toBe(' · heard from 1 phone (can be faked)');
    expect(heardFrom(seen, { ...hold(9), duplicate: true, timesHeard: 2 })).toBe(' · heard from 1 phone (can be faked)'); // a relayed copy is not a second phone
    expect(heardFrom(seen, hold(4, 1))).toBe(' · heard from 1 phone (can be faked)'); // another sector is another alert
    expect(heardFrom(seen, hold(4))).toBe(' · heard from 2 phones (can be faked)');
    expect(heardFrom(seen, pkt(1, T, { type: TYPES.REPORT }))).toBe(''); // only the public alerts are counted
  });

  it('counts each UTC day on its own (a public member changes daily), and never this phone\'s own send', () => {
    const seen = new Map<string, Set<number>>();
    const hold = (member: number, minute: number) => pkt(member, minute, { type: TYPES.HOLD_WATER, keySet: 'public', public: true, payload: { member, code: 0x30, level: 5, sector: 0, flags: 0, value: 0 } });
    const midnight = Math.ceil(T / 1440) * 1440;
    expect(heardFrom(seen, hold(9, midnight - 1))).toBe(' · heard from 1 phone (can be faked)');
    expect(heardFrom(seen, hold(17, midnight))).toBe(' · heard from 1 phone (can be faked)'); // the same phone the next day
    expect(heardFrom(seen, hold(30, midnight + 1), true)).toBe(' · heard from 1 phone (can be faked)'); // own: not counted
  });
});

describe('inbox lines', () => {
  const at = (minute: number) => clock(minute);
  const words = (html: string) => html.replace(/<[^>]*>/g, ''); // what the line says, markup aside
  it('puts the person and the message first, then when it was sent and when it arrived, the place and the power', () => {
    const line = inboxLine(h(pkt(201, T)), 'Member 201');
    expect(words(line)).toBe(`Member 201: I am OK · sent ${at(T)}, arrived ${time(T * 60000 + 30_000)} · Level 5, sector A · power on`);
    expect(line).toContain(`sent <bdi>${at(T)}</bdi>, arrived <bdi>${time(T * 60000 + 30_000)}</bdi>`); // times isolated for right to left
    expect(line).toMatch(/^Member 201: <svg [^>]*data-icon="ok"[^>]*aria-hidden="true"/); // the codebook's icon before the words
    expect(words(inboxLine(h(pkt(201, T, { payload: { member: 201, code: 0, level: 0, sector: 0, flags: 1, value: 0 } })), 'Member 201'))).toContain(' · Place not given · ');
  });

  it('counts repeats, and marks a relayed copy as passed on, not verified (the hops byte is outside the MAC)', () => {
    expect(inboxLine(h(pkt(201, T, { hops: 2, duplicate: true, timesHeard: 3 })), 'Member 201'))
      .toMatch(/ · power on · heard 3× · passed on 1 time \(not verified\)$/);
    expect(inboxLine(h(pkt(201, T, { hops: 1 })), 'Member 201')).toMatch(/ · passed on 2 times \(not verified\)$/);
    expect(inboxLine(h(pkt(201, T, { hops: 4 })), 'Member 201')).not.toContain('passed on');
  });

  it('says a public alert is unverified, with how many phones it was heard from, never "3 senders"', () => {
    const seen = new Map<string, Set<number>>();
    const hold = (member: number) => pkt(member, T, { type: TYPES.HOLD_WATER, keySet: 'public', public: true, payload: { member, code: 0x30, level: 5, sector: 0, flags: 0, value: 0 } });
    expect(words(inboxLine(h(hold(9)), 'Member 9', heardFrom(seen, hold(9)))))
      .toMatch(/^Member 9: Water looks or smells wrong: hold, do not drink · unverified: anyone can send this · heard from 1 phone \(can be faked\) · sent /);
    heardFrom(seen, hold(4));
    expect(heardFrom(seen, hold(5))).toBe(' · heard from 3 phones (can be faked)');
    expect(inboxLine(h(pkt(9, T, { type: TYPES.REPORT, public: true, keySet: 'public' })), 'Member 9')).toContain('Report · unverified: anyone can send this · sent');
    expect(heardFrom(seen, pkt(1, T))).toBe('');
  });
});

describe('replies', () => {
  it('refers to a message by the member byte of its sender and the last nonce byte', () => {
    const b = new Uint8Array(25);
    b[5] = 0xcd;
    expect(replyRef(h(pkt(202, T), 0, b))).toBe(0xcacd);
  });

  it('counts distinct replying members; a NEED with someone coming says how many are on the way', () => {
    const ON_MY_WAY = 0x02;
    expect(replyLine(false, undefined, ON_MY_WAY)).toBe('');
    expect(replyLine(false, new Map([[5, 0x01], [6, 0x02]]), ON_MY_WAY)).toBe('Heard by 2 family phones');
    expect(replyLine(true, new Map([[5, 0x01], [6, 0x02], [7, 0x02]]), ON_MY_WAY)).toBe('Heard by 3 family phones, 2 on the way');
    expect(replyLine(true, new Map([[5, 0x02]]), ON_MY_WAY)).toBe('Heard by 1 family phone, 1 on the way');
    expect(replyLine(true, new Map([[5, 0x01]]), ON_MY_WAY)).toBe('Heard by 1 family phone');
  });
});

describe('what this phone keeps', () => {
  it('says for how long each store keeps what it holds, and which are off unless turned on', () => {
    const line = (key: string) => keepsFor(STORES.find((s) => s.key === key)!);
    expect(line('stratum.words')).toBe('Family words, if you choose to keep them: until you leave the family, off unless you turn it on');
    expect(line('stratum.gaps')).toBe('Listening log: when listening stopped and started, when this phone played a sound with the microphone closed, and when the not-listening notice was asked for and posted (latest 20): up to 7 days');
    expect(line('stratum.level')).toBe('Your level (Report): until you change it');
    expect(keepsFor(app.stores.get('stratum.secret')!)).toMatch(/: until you remove everything$/); // nothing else changes it
    expect(keepsFor({ key: 'idb:x/y', holds: 'Plain words from another screen', maxAgeMs: 86_400_000 / 2, on: { hollow: true, shelter: false } })).toBe('Plain words from another screen: up to 12 hours');
    expect(app.stores.get('stratum.member')).toBeDefined();
  });

  it('says which stores are off by default in the profile in use: the listening log is off in shelter mode', () => {
    const gaps = () => keepsFor(STORES.find((s) => s.key === 'stratum.gaps')!);
    app.setProfile('shelter');
    expect(gaps()).toMatch(/: up to 7 days, off unless you turn it on$/);
    app.setProfile('hollow');
    expect(gaps()).toMatch(/: up to 7 days$/);
  });
});

// The setup seam (4A): setup creates or joins a family through the same calls as this screen's Create and Join.
describe('createFamily and joinFamily', () => {
  it('create joins a new family of NEW_FAMILY_WORDS words; join takes six words, and says what is wrong with others', async () => {
    expect(await createFamily()).toBeNull();
    const words = app.familyWords!;
    expect(words.split(' ')).toHaveLength(NEW_FAMILY_WORDS);
    app.leave();
    expect(await joinFamily(` ${words.toUpperCase()} `)).toBeNull();
    expect([app.family?.id, app.familyWords]).toEqual(['family', words]);
    expect(await joinFamily('abandon ability')).toBe(t('family.wordCount'));
    expect(await joinFamily('abandon ability able about above xyzzy')).toMatch(/xyzzy/);
    expect(app.familyWords).toBe(words); // a wrong try keeps the family
    app.leave();
  });

  // FCODE-001: the numbers are the English words' list positions plus one, so either form joins the same family.
  it('joins by the six numbers too, as the same English words, and names a number out of range', async () => {
    expect(await joinFamily('1 2048 3 able 5 6')).toBeNull();
    expect(app.familyWords).toBe('abandon zoo able able above absent');
    expect(await joinFamily('1 2 3 4 5 2049')).toBe('"2049" is not a family number: they go from 1 to 2048.');
    expect(await joinFamily('1 2 3 4 5')).toBe(t('family.wordCount'));
    app.leave();
  });
});
