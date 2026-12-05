// The staff board's rows from fixtures: its own words, the site NEEDs it keeps, the ranked order, STALE, place 0 in the
// site total, and the CSV. The page itself (board.ts) is covered by e2e/board.spec.ts.
import { describe, expect, it } from 'vitest';
import { encode, TYPES, type Decoded } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import { readSite, siteKeys } from '../core/site/site.ts';
import type { SiteCode } from '../core/site/types.ts';
import { createGateway } from '../district/gateway.ts';
import { boardRows, boardText, csv, keepRequest, type Request } from './rows.ts';

const SIX = 'abandon ability able about above absent';
const now = Date.UTC(2026, 11, 4, 20, 0), minute = Math.floor(now / 60000);
const payload = { member: 3, code: 0x20, level: 0, sector: 0, flags: 0, value: 2 };
const heard = (o: Partial<Omit<Decoded, 'payload'>> & { payload?: Partial<Decoded['payload']> }): Decoded => ({
  type: TYPES.NEED, hops: 0, minute, keySet: 'site', public: false, duplicate: false, timesHeard: 1, ...o, payload: { ...payload, ...o.payload },
});
const FICTION = /District 7|Directorate|Hollow|judge|Ana Reyes|Breath Count|Chapman/i;

describe('board text', () => {
  it('names places by the names staff typed, else Place n, and place 0 as place not given', () => {
    const names: string[] = [];
    const tx = boardText(names);
    const rows = () => boardRows([{ ...payload, level: 1, sector: 2, minute, messages: 1 }], [], minute, tx);
    expect(rows()[0]!.place).toBe('Place 3'); // level 1, sector C
    names[3] = '  Room by the stairs ';
    expect(rows()[0]!.place).toBe('Room by the stairs');
    expect(boardRows([{ ...payload, minute, messages: 1 }], [], minute, tx)[0]!.place).toBe('place not given');
    expect(rows()[0]!.what).toBe('Medicine (2 people)'); // the codebook's words through the report catalogue
  });
});

describe('board requests', () => {
  it('keeps site NEEDs only, once per sender, code and place, at a real place or none', () => {
    const requests = new Map<string, Request>();
    expect(keepRequest(requests, heard({}))).toBe(true);
    // A resend keeps its first minute; so does a second resident with the same daily sender number, counted, never dropped.
    expect(keepRequest(requests, heard({ minute: minute + 5 }))).toBe(false);
    expect([...requests.values()][0]).toMatchObject({ minute, messages: 2 });
    expect(keepRequest(requests, heard({ payload: { level: 2, sector: 1 } }))).toBe(true);
    for (const no of [
      heard({ keySet: 'public', public: true }), heard({ keySet: 'family' }), heard({ type: TYPES.OK }), heard({ duplicate: true }),
      heard({ payload: { level: 7 } }), heard({ payload: { level: 0, sector: 2 } }), heard({ payload: { sector: 4, level: 1 } }), undefined,
    ]) expect(keepRequest(requests, no)).toBe(false);
    expect(requests.size).toBe(2);
  });

  it('decodes a NEED sealed with the site key and lists it; a family NEED from the same words stays out', async () => {
    const tx = boardText([]), gw = createGateway(tx), requests = new Map<string, Request>();
    const code = readSite(`${SIX} 4`) as SiteCode;
    await gw.useKeys([await siteKeys(code)]);
    const pkt = (k: KeySet, nonce: number) => encode(k, { type: TYPES.NEED, minute, nonce, hops: 0, payload: { ...payload, level: 1, sector: 3 } });
    const h = await gw.hear(await pkt(await siteKeys(code), 1), now);
    expect(h.note).toBe('For staff: Request from sender 3');
    expect(keepRequest(requests, h.packet)).toBe(true);
    const fam = await gw.hear(await pkt((await deriveKeys(SIX, 'family')) as KeySet, 2), now);
    expect(fam.note).toMatch(/^Rejected: not this site/);
    expect(keepRequest(requests, fam.packet)).toBe(false);
    expect(boardRows(requests.values(), gw.reports, minute, tx).filter((r) => r.kind === 'request').map((r) => r.what)).toEqual(['Medicine (2 people)']);
  });
});

describe('board rows', () => {
  const tx = boardText([]);
  const report = (member: number, at: number, o: Partial<Decoded['payload']> = {}) =>
    heard({ type: TYPES.REPORT, keySet: 'public', public: true, minute: at, payload: { member, code: 0x14, level: 2, sector: 0, value: 0, ...o } });

  it('ranks requests most urgent first, then the longest waiting, flags stale reports and counts place 0 in the totals', () => {
    const requests: Request[] = [
      { member: 1, code: 0x22, value: 0, level: 1, sector: 0, minute: minute - 30, messages: 1 },
      { member: 2, code: 0x10, value: 0, level: 0, sector: 0, minute: minute - 2, messages: 1 }, // Breath Count RED: first
      { member: 4, code: 0x21, value: 1, level: 1, sector: 1, minute: minute - 50, messages: 2 },
    ];
    const reports = [report(5, minute - 90), report(6, minute - 1, { level: 0, sector: 0 }), report(7, minute - 1, { code: 0x15, value: 3 })];
    const rows = boardRows(requests, reports, minute, tx);
    expect(rows.map((r) => [r.kind, r.what])).toEqual([
      ['request', 'Medicine request: danger sign (RED)'], ['request', 'Clean water (1 person)'], ['request', 'Food'],
      ['report', 'People coughing or sick'], ['report', 'Fan stopped or air hot'],
      ['total', 'Fan stopped or air hot'], ['total', 'People coughing or sick'],
    ]);
    expect(rows[0]).toMatchObject({ urgency: 'RED', place: 'place not given', detail: 'waiting 2 min (sent ' + rows[0]!.detail.split('(sent ')[1] });
    expect(rows[2]!.detail).toMatch(/^waiting 30 min .* · Place 1 · sender 1$/);
    expect(rows[1]!.detail).toMatch(/ · sender 4 · 2 messages: sent again, or by another resident with the same sender number today$/);
    expect(rows.find((r) => r.what === 'Fan stopped or air hot' && r.kind === 'report')).toMatchObject({ stale: true, place: 'Place 5' });
    expect(rows.find((r) => r.what === 'Fan stopped or air hot' && r.kind === 'report')!.detail).toMatch(/^Place 5: 1 report from at least 1 sender, unconfirmed, 1 of 3 senders, last heard .* · STALE$/);
    expect(rows.filter((r) => r.kind === 'total').map((r) => r.detail)).toEqual([
      'Fan stopped or air hot: 2 reports at every place, 1 with no place given', 'People coughing or sick: 1 report at every place, 0 with no place given',
    ]);
    expect(rows.find((r) => r.cases)?.cases).toBe('People sick, as reported: 3 people from 1 sender. A count of reports, not of patients.');
    expect(rows.map((r) => Object.values(r).join(' ')).join(' ')).not.toMatch(FICTION);
  });

  it('writes the rows as CSV, each labelled LIVE, with no cell a spreadsheet would run', () => {
    const names = ['', '=HYPERLINK("x")'];
    const text = csv(boardRows([{ member: 1, code: 0x20, value: 0, level: 1, sector: 0, minute, messages: 1 }], [], minute, boardText(names)));
    const [head, row] = text.trimEnd().split('\r\n');
    expect(head).toBe('"kind","what","place","detail","sent","label"');
    expect(row).toMatch(/^"request","Medicine","'=HYPERLINK\(""x""\)",".*","2026-12-04T20:00:00.000Z","LIVE"$/);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(csv([])).toBe('"kind","what","place","detail","sent","label"\r\n');
  });

  it('shows public reports with no site code and never a family message (D-25 (b))', async () => {
    const gw = createGateway(tx);
    await gw.useKeys([]);
    const pub = await publicKeys();
    await gw.hear(await encode(pub, { type: TYPES.REPORT, minute, nonce: 9, hops: 3, payload: { ...payload, code: 0x14, level: 0, sector: 0 } }), now);
    const fam = (await deriveKeys(SIX, 'family')) as KeySet;
    await gw.hear(await encode(fam, { type: TYPES.NEED, minute, nonce: 10, hops: 3, payload }), now);
    expect(gw.counts).toMatchObject({ unverified: 1, rejected: 1, heard: 0 });
    expect(boardRows([], gw.reports, minute, tx).map((r) => r.kind)).toEqual(['total']); // place 0: a total, never a row
  });

  it('lists no public HOLD WATER or ROUTE alert, in rows, totals or the CSV, until steward keys exist (D-10)', async () => {
    const gw = createGateway(tx);
    await gw.useKeys([]);
    const pub = await publicKeys();
    for (const [i, type] of [TYPES.HOLD_WATER, TYPES.ROUTE].entries()) {
      await gw.hear(await encode(pub, { type, minute, nonce: 20 + i, hops: 3, payload: { ...payload, code: 0, level: 2, sector: 1 } }), now);
    }
    expect(gw.reports.length).toBe(2); // heard and counted as public packets
    expect(boardRows([], gw.reports, minute, tx)).toEqual([]);
    expect(csv(boardRows([], gw.reports, minute, tx))).not.toMatch(/Tunnel|Water/);
  });
});
