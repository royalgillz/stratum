// The gateway: packet to message, the log and board words, the tally rows, the ranked NEED list, and its listening loop.
import { describe, expect, it } from 'vitest';
import { createDecoder, digestPayload, encode, TYPES } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import type { TallyRow } from '../core/tally/tally.ts';
import { changeLine, createGateway, D7, D7_STRINGS, heardAt, needText, offMap, placeGiven, rankNeeds, REJECTED, reportText, toMessage } from './gateway-en.ts';
import * as g from './gateway.ts';

const WORDS = 'abandon ability able about above absent';
const now = Date.UTC(2026, 10, 16, 12, 0);
const payload = { member: 42, code: 0, level: 5, sector: 1, flags: 1, value: 0 };
const ok = (k: KeySet, nonce = 7, type: number = TYPES.OK) => encode(k, { type, minute: Math.floor(now / 60000), nonce, hops: 3, payload });

describe('gateway needText', () => {
  it('names Breath Count requests and codebook needs, with the count when given', () => {
    expect(needText({ code: 0x10, value: 0 })).toBe('Medicine request: Breath Count RED (danger sign)');
    expect(needText({ code: 0x11, value: 52 })).toBe('Medicine request: Breath Count AMBER (fast breathing, 52 a minute)');
    expect(needText({ code: 0x20, value: 3 })).toBe('Needs help: Medicine (3 people)');
    expect(needText({ code: 0x21, value: 1 })).toBe('Needs help: Clean water (1 person)');
    expect(needText({ code: 0x99, value: 0 })).toBe('Needs help: code 153');
  });
});

describe('gateway toMessage', () => {
  it('turns an authenticated family OK into a LIVE message for the demo household, once', async () => {
    const family = (await deriveKeys(WORDS, 'family')) as KeySet;
    const decode = createDecoder([family], await publicKeys());
    const bytes = await ok(family);
    const r = toMessage(await decode(bytes, now), bytes);
    expect(r.note).toBe('Authenticated OK from member 42');
    expect(r.message).toEqual({ at: 0, bytes, heard: { type: TYPES.OK, keySet: 'family', minute: Math.floor(now / 60000), payload, label: 'LIVE' } });
    const again = toMessage(await decode(bytes, now), bytes); // a relayed copy of the same packet
    expect(again.message).toBeUndefined();
    expect(again.note).toMatch(/^Repeat of OK from member 42, heard 2 times/);
  });

  it('says why it rejects: not this family, failed check, damaged, too old; public packets are unverified', async () => {
    const family = (await deriveKeys(WORDS, 'family')) as KeySet;
    const stranger = (await deriveKeys('zoo zone youth young yellow year', 'family')) as KeySet;
    const pub = await publicKeys();
    const decode = createDecoder([family], pub);
    const theirs = await ok(stranger);
    expect(toMessage(await decode(theirs, now), theirs)).toEqual({ note: "Rejected: not this family (another family's packet, or damaged in the air)" });
    const bad = (await ok(family, 9)).map((b, i) => (i === 20 ? b ^ 1 : b)); // the MAC changed
    expect(toMessage(await decode(bad, now), bad)).toEqual({ note: 'Rejected: failed its check (changed after it was sent, or not made with these words)' });
    const short = (await ok(family, 10)).subarray(0, 24);
    expect(toMessage(await decode(short, now), short)).toEqual({ note: 'Rejected: damaged or not a STRATUM packet' });
    const old = await ok(family, 13);
    expect(toMessage(await decode(old, now + 2 * 86_400_000), old)).toEqual({ note: 'Rejected: too old (check the phone clock)' });
    const alert = await ok(pub, 11, TYPES.GRID_ALERT);
    const r = toMessage(await decode(alert, now), alert);
    expect(r.message).toBeUndefined();
    expect(r.note).toBe('Public GRID ALERT from member 42 (unverified: anyone can send this): not a family message, not added to the board');
    const head = await encode(pub, { type: TYPES.LEDGER_HEAD, minute: Math.floor(now / 60000), nonce: 12, hops: 3, payload: digestPayload('0a1b2c3d4e5f') });
    expect(toMessage(await decode(head, now), head)).toEqual({ note: 'Public ledger digest 0a1b2c3d4e5f (unverified: anyone can send this): not a family message' });
    expect(Object.values(REJECTED).sort()).toEqual(['damaged', 'damaged', 'damaged', 'dated ahead', 'failed check', 'not this family', 'too old']);
  });

  it('logs a tapped reply without adding it to the board: it carries no place and must not move the member', async () => {
    const family = (await deriveKeys(WORDS, 'family')) as KeySet;
    const decode = createDecoder([family], await publicKeys());
    for (const [code, label] of [[0x01, 'Heard you'], [0x02, 'On my way']] as const) {
      const bytes = await encode(family, { type: TYPES.OK, minute: Math.floor(now / 60000), nonce: 20 + code, hops: 3, payload: { ...payload, code, level: 0, sector: 0, flags: 0, value: 0x2a07 } });
      expect(toMessage(await decode(bytes, now), bytes)).toEqual({ note: `Reply "${label}" from member 42: not added to the board` });
    }
  });

  it('rejects an authenticated packet whose place is off the District 7 map, and never shows it as a place', async () => {
    const family = (await deriveKeys(WORDS, 'family')) as KeySet;
    const decode = createDecoder([family], await publicKeys());
    for (const [nonce, level] of [[30, 0], [31, 7]] as const) {
      const bytes = await encode(family, { type: TYPES.NEED, minute: Math.floor(now / 60000), nonce, hops: 3, payload: { ...payload, code: 0x20, level } });
      expect(toMessage(await decode(bytes, now), bytes)).toEqual({ note: 'Rejected: NEED from member 42 is off the District 7 map (levels 1 to 6, sectors A to D)' });
    }
    expect(offMap({ ...payload, level: 6, sector: 3 })).toBe(false);
  });
});

describe('gateway reportText', () => {
  const row = (o: Partial<TallyRow>): TallyRow => ({
    type: TYPES.REPORT, code: 0x14, level: 4, sector: 2, packets: 4, senders: 3, people: 0, family: 0, newest: 100, age: 0,
    confirmed: true, oneSource: true, stale: false, ...o,
  });
  it('writes a of b senders, family-keyed senders first, one source, and a stale row as at least N, last heard', () => {
    expect(reportText(row({}), '12:40').detail).toBe(
      'level 4, sector C: 4 reports from 3 senders, confirmed (3 or more senders), one source: with one sender fewer it is unconfirmed, newest sent 12:40');
    expect(reportText(row({ senders: 4, family: 1, oneSource: false }), '12:40').detail).toBe(
      'level 4, sector C: 4 reports from 4 senders (1 authenticated to a family), confirmed (3 or more senders), newest sent 12:40');
    expect(reportText(row({ packets: 2, senders: 2, confirmed: false, oneSource: false }), '12:44').detail).toBe(
      'level 4, sector C: 2 reports from 2 senders, unconfirmed, 2 of 3 senders, newest sent 12:44');
    expect(reportText(row({ packets: 1, senders: 1, confirmed: false, oneSource: false, stale: true, age: 90 }), '11:02').detail).toBe(
      'level 4, sector C: 1 report from at least 1 sender, unconfirmed, 1 of 3 senders, last heard 11:02 · STALE');
  });
  it('marks public alerts unverified and adds the people count to case reports', () => {
    expect(reportText(row({ type: TYPES.ROUTE, code: 0x31 }), '1').what).toBe('Public alert (unverified: anyone can send this): Tunnel flooded or blocked here');
    expect(reportText(row({ code: 0x15, people: 7, senders: 2 }), '1').cases).toMatch(/^Cases heard by sound: 7 people from 2 senders\./);
    expect(reportText(row({}), '1').cases).toBeUndefined();
    expect(heardAt('09:15', false)).toBe('sent 09:15');
  });
  it('says place 0 as place not given, never as a level and sector', () => {
    expect(reportText(row({ level: 0, sector: 0 }), '12:40').detail).toMatch(/^place not given: 4 reports from 3 senders/);
  });
});

describe('gateway rankNeeds', () => {
  it('ranks Breath Count RED, then AMBER, then other needs, oldest first, with the minutes waited', () => {
    const n = (member: number, code: number, minute: number) => ({ member, code, value: 0, minute, level: 5, sector: 1 });
    const ranked = rankNeeds([n(1, 0x20, 100), n(2, 0x11, 130), n(3, 0x10, 140), n(4, 0x21, 90), n(5, 0x10, 120), n(6, 0x22, 90)], 145);
    expect(ranked.map((x) => [x.member, x.urgency, x.waiting])).toEqual([
      [5, 'RED', 25], [3, 'RED', 5], [2, 'AMBER', 15], [4, null, 55], [6, null, 55], [1, null, 45],
    ]);
    expect(rankNeeds([n(1, 0x20, 150)], 145)[0]!.waiting).toBe(0); // dated ahead: not negative
    expect(rankNeeds([], 0)).toEqual([]);
  });
});

describe('gateway changeLine', () => {
  const said = (type: number, code: number, level: number, sector: number) => ({ type, payload: { member: 1, code, level, sector, flags: 0, value: 0 } });
  it('says what changed for a member: first heard, the message, the place, both, or nothing', () => {
    expect(changeLine(undefined, said(TYPES.OK, 0, 5, 1))).toBe('first heard');
    expect(changeLine(said(TYPES.OK, 0, 5, 1), said(TYPES.OK, 0, 5, 1))).toBe('no change');
    expect(changeLine(said(TYPES.OK, 0, 5, 1), said(TYPES.NEED, 0x22, 5, 1))).toBe('was OK, now needs help: Food');
    expect(changeLine(said(TYPES.NEED, 0x10, 5, 1), said(TYPES.OK, 0, 4, 0))).toBe(
      'was medicine request: Breath Count RED (danger sign), now OK; moved from level 5, sector B to level 4, sector A');
  });
});

describe('gateway listening loop (createGateway)', () => {
  const minute = Math.floor(now / 60000);
  const pkt = async (k: KeySet, nonce: number, type: number, p: Partial<typeof payload>) => encode(k, { type, minute, nonce, hops: 3, payload: { ...payload, ...p } });

  it('needs the family words first, then counts, tallies, injects and tracks each member as the page did', async () => {
    const gw = createGateway(), family = (await deriveKeys(WORDS, 'house')) as KeySet, pub = await publicKeys();
    expect(await gw.hear(await ok(family), now)).toEqual({ note: 'Rejected: set the family words first', counted: false, reported: false });
    expect(await gw.useWords('abandon ability', 'house')).toBe('Type all the family words.');
    expect(await gw.useWords('abandon ability able about above xyzzy', 'house')).toBe('"xyzzy" is not one of the family words.');
    expect(await gw.useWords(WORDS, 'house')).toBe('');
    const first = await gw.hear(await ok(family), now);
    expect(first).toMatchObject({ note: 'Authenticated OK from member 42', counted: true, reported: true, message: { heard: { keySet: 'house', label: 'LIVE' } } });
    expect(await gw.hear(await ok(family), now)).toMatchObject({ note: 'Repeat of OK from member 42, heard 2 times: already on the board', reported: false });
    expect((await gw.hear(await pkt(family, 8, TYPES.NEED, { code: 0x20, level: 4, value: 2 }), now)).message).toBeDefined();
    expect(await gw.hear(await pkt(pub, 9, TYPES.REPORT, { member: 7, code: 0x14 }), now)).toMatchObject({ reported: true, counted: true });
    const bad = await ok(family, 10);
    bad[20] ^= 1;
    expect(await gw.hear(bad, now)).toMatchObject({ note: expect.stringMatching(/^Rejected: /), counted: true, reported: false });
    expect(gw.counts).toEqual({ heard: 2, unverified: 1, rejected: 1, repeats: 1 });
    expect([...gw.why.values()]).toEqual([1]);
    expect(gw.reports.map((d) => d.type)).toEqual([TYPES.OK, TYPES.NEED, TYPES.REPORT]); // tally picks the reports
    expect([...gw.needs.values()]).toEqual([{ member: 42, code: 0x20, level: 4, sector: 1, flags: 1, value: 2, minute }]);
    expect(gw.changes.get(42)).toBe('was OK, now needs help: Medicine (2 people); moved from level 5, sector B to level 4, sector B');
  });

  // @spec PKT-012
  it('keeps a report with no place given (place 0) for the site total, and drops one at a damaged or made-up place', async () => {
    const gw = createGateway(), pub = await publicKeys();
    await gw.useWords(WORDS, 'house');
    expect([placeGiven({ level: 0, sector: 0 }), placeGiven({ level: 0, sector: 2 }), placeGiven({ level: 3, sector: 0 })]).toEqual([false, true, true]);
    const at = async (nonce: number, level: number, sector: number) => (await gw.hear(await pkt(pub, nonce, TYPES.REPORT, { level, sector }), now)).reported;
    expect(await at(40, 0, 0)).toBe(true); // place 0: place not given
    expect(await at(41, 6, 3)).toBe(true); // place 24
    expect(await Promise.all([at(42, 7, 0), at(43, 15, 1), at(44, 0, 2), at(45, 3, 9)])).toEqual([false, false, false, false]);
    expect(gw.reports.map((d) => [d.payload.level, d.payload.sector])).toEqual([[0, 0], [6, 3]]);
    // A family message with no place never moves a member: still off the map for the board.
    const family = (await deriveKeys(WORDS, 'house')) as KeySet;
    expect((await gw.hear(await pkt(family, 46, TYPES.NEED, { code: 0x20, level: 0, sector: 0 }), now)).message).toBeUndefined();
  });
});

describe('gateway text table', () => {
  const minute = Math.floor(now / 60000);
  const enc = (k: KeySet, nonce: number, type: number, p: object = {}) => encode(k, { type, minute, nonce, hops: 3, payload: { ...payload, ...p } });

  it('takes every word from the table it is given, so a page with its own table shows none of District 7', () => {
    const neutral: g.GatewayText = (key, vars = {}) => (key === 'place' ? `Room ${vars.n}` : `[${key} ${Object.values(vars).join(' ')}]`);
    const row: TallyRow = { type: TYPES.REPORT, code: 0x15, level: 2, sector: 1, packets: 2, senders: 2, people: 3, family: 1, newest: 1, age: 0, confirmed: false, oneSource: false, stale: false };
    const text = [g.needText({ code: 0x20, value: 2 }, neutral), g.heardAt('09:00', true, neutral), ...Object.values(g.reportText(row, '09:00', neutral)),
      g.totalText({ type: TYPES.REPORT, code: 0x14, packets: 3, unplaced: 1 }, neutral), g.placeText({ level: 0, sector: 0 }, neutral)].join(' ');
    expect(text).toContain('Room 6'); // level 2, sector B is place 6
    expect(text).not.toMatch(/District 7|Breath Count|level 2, sector B|Medicine|senders|reports/i); // no word but the table's
    // A table may name codebook entries itself; one that does not gets the codebook's own label.
    expect(g.needText({ code: 0x20, value: 0 }, (k, v) => (k === 'label' ? `L${v?.code}` : k === 'need' ? `${v?.what}` : k))).toBe('L32');
    expect(g.needText({ code: 0x20, value: 0 }, (k, v) => (k === 'need' ? `${v?.what}` : k))).toBe('Medicine');
  });

  it('asks District 7\'s table only for keys it has', async () => {
    const asked = new Set<string>();
    const spy: g.GatewayText = (key, vars) => { if (key !== 'label') asked.add(key); return D7(key, vars); };
    const gw = g.createGateway(spy), fam = (await deriveKeys(WORDS, 'house')) as KeySet, pub = await publicKeys();
    await gw.hear(await ok(fam), now);
    await gw.useWords('abandon', 'x');
    await gw.useWords('abandon ability able about above xyzzy', 'x');
    await gw.useWords(WORDS, 'house');
    const heard = [await ok(fam), await ok(fam), await enc(fam, 2, TYPES.NEED, { code: 0x20, value: 1, level: 3 }), await enc(fam, 3, TYPES.NEED, { code: 0x20, level: 0, sector: 0 }),
      await enc(fam, 4, TYPES.OK, { code: 0x01, level: 0, sector: 0 }), await enc(fam, 5, TYPES.OK, { level: 9 }), await enc(pub, 6, TYPES.REPORT, { code: 0x14 }),
      await encode(pub, { type: TYPES.LEDGER_HEAD, minute, nonce: 7, hops: 3, payload: digestPayload('0a1b2c3d4e5f') }), new Uint8Array(25)];
    for (const b of heard) await gw.hear(b, now);
    for (const n of [{ code: 0x10, value: 0 }, { code: 0x11, value: 0 }, { code: 0x11, value: 40 }, { code: 0x21, value: 2 }, { code: 0x99, value: 0 }]) g.needText(n, spy);
    for (const o of [{}, { stale: true, senders: 1, packets: 1 }, { confirmed: true, oneSource: true }, { confirmed: true, senders: 4 }, { type: TYPES.ROUTE, code: 0x31 }, { code: 0x99 }, { people: 0 }, { family: 1 }]) {
      g.reportText({ type: TYPES.REPORT, code: 0x15, level: 0, sector: 0, packets: 2, senders: 2, people: 1, family: 0, newest: 1, age: 0, confirmed: false, oneSource: false, stale: false, ...o }, '1', spy);
    }
    g.totalText({ type: TYPES.REPORT, code: 0x14, packets: 1, unplaced: 0 }, spy);
    for (const r of g.REASONS) asked.add(`rejected.${r}`).add(`why.${r}`);
    expect([...asked].filter((k) => !(k in D7_STRINGS))).toEqual([]);
  });

  it('hands back the decoded packet, and listens for public packets only with no key set', async () => {
    const gw = g.createGateway(D7), pub = await publicKeys(), fam = (await deriveKeys(WORDS, 'house')) as KeySet;
    await gw.useKeys([]);
    const report = await enc(pub, 1, TYPES.REPORT, { code: 0x14, level: 0, sector: 0 });
    expect(await gw.hear(report, now)).toMatchObject({ counted: true, reported: true, packet: { type: TYPES.REPORT, public: true, payload: { level: 0, sector: 0 } } });
    const theirs = await gw.hear(await ok(fam), now);
    expect(theirs).toMatchObject({ counted: true, reported: false, note: "Rejected: not this family (another family's packet, or damaged in the air)" });
    expect(theirs.packet).toBeUndefined();
  });
});
