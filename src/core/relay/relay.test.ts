import { describe, expect, it } from 'vitest';
import { createDecoder, encode, TYPES, type Decoded, type EncodeInput, type Reject } from '../packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../packet/keys.ts';
import { rng as seeded } from '../rng.ts';
import { readSite, siteKeys } from '../site/site.ts';
import type { SiteCode } from '../site/types.ts';
import { createRelay, type TrackerView } from './relay.ts';

const MIN = 29_000_000;
const T = MIN * 60_000 + 30_000; // mid-minute, in ms
const A = (await deriveKeys('abandon ability able about above absent', 'A')) as KeySet;
const PUB = await publicKeys();
const NO_HUM = { state: 'NO_HUM' } as const;

const pkt = (over: Partial<EncodeInput> = {}): EncodeInput => ({
  type: TYPES.OK, minute: MIN, nonce: 0x123456, hops: 3,
  payload: { member: 7, code: 2, level: 5, sector: 3, flags: 1, value: 1234 },
  ...over,
});
// Rng stub returning the given values in turn, counting calls.
const stub = (...vals: number[]) => {
  const f = Object.assign(() => { f.calls++; return vals.shift() ?? 0; }, { calls: 0 });
  return f;
};
const hex = (b: Uint8Array) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');

// Decode with a phone that holds family A (member) or no family (stranger), then return what hear() needs.
async function heard(over: Partial<EncodeInput> = {}, keys = A, member = true) {
  const bytes = await encode(keys, pkt(over));
  return { bytes, decoded: await createDecoder(member ? [A] : [], PUB)(bytes, T) };
}
const hear = (r: ReturnType<typeof createRelay>, h: { bytes: Uint8Array; decoded: Decoded | Reject }, now = T, tracker: TrackerView = NO_HUM) =>
  r.hear(h.bytes, h.decoded, tracker, now);
// A foreign type 0 packet with its own identity for each i (0 to 65,535).
const fill = (i: number) => {
  const b = new Uint8Array(25);
  b[0] = 0x30; b[16] = 1; b[3] = i >> 8; b[4] = i & 255; b[5] = 0xee;
  return { bytes: b, decoded: { reject: 'unknown-tag' as const } };
};

describe('relay', () => {
  // @spec RELAY-001
  it('forwards verified and foreign unknown-tag packets of types 0 to 3, nothing else', async () => {
    const r = createRelay(stub());
    const foreign = await heard({}, A, false);
    expect(foreign.decoded).toEqual({ reject: 'unknown-tag' });
    expect(hear(r, foreign)).toMatchObject({ atMs: T });
    expect(hear(r, await heard({ type: TYPES.NEED, nonce: 1 }, A, false))).not.toBeNull();
    expect(hear(r, await heard({ type: TYPES.CODEBOOK, nonce: 6 }, A, false))).not.toBeNull(); // highest foreign type
    expect(hear(r, await heard({ type: TYPES.GRID_ALERT, nonce: 2 }, A, false))).toBeNull(); // public-only type, unknown tag: forged
    expect(hear(r, await heard({ type: 9, nonce: 3 }, A, false))).toBeNull(); // undefined type
    expect(hear(r, await heard({ nonce: 4, minute: MIN - 2 * 24 * 60 }))).toBeNull(); // stale

    // The same bytes, first rejected (say for clock skew), then verified: the reject was not counted.
    const good = await heard({ nonce: 5 });
    expect(hear(r, { bytes: good.bytes, decoded: { reject: 'mac' } })).toBeNull();
    expect(hear(r, { bytes: good.bytes, decoded: { reject: 'future' } })).toBeNull();
    expect(hear(r, good)).not.toBeNull();
  });

  // @spec RELAY-002
  it('identifies a packet by all bytes but byte 16 and keeps the 4,096 most recent identities', async () => {
    const r = createRelay(stub(0.9, 0.9, 0.9));
    const h = await heard({ hops: 4 });
    const first = hear(r, h) as { id: string };
    const zeroed = h.bytes.slice();
    zeroed[16] = 0;
    expect(first.id).toBe(hex(zeroed));
    expect(first.id).toMatch(/^[0-9a-f]{50}$/);

    const forged = h.bytes.slice();
    forged[24] ^= 1; // other MAC: a different identity, so it does not suppress the real one
    expect(hear(r, { bytes: forged, decoded: { reject: 'unknown-tag' } })).toMatchObject({ send: expect.any(Uint8Array) });

    const copy = h.bytes.slice();
    copy[16] = 2; // same message, fewer hops left
    expect(hear(r, { bytes: copy, decoded: h.decoded }, T + 1000)).toEqual({ cancel: first.id });

    // A fresh relay: h, then 4,095 other identities fill it to exactly 4,096.
    const lru = createRelay(stub());
    expect(hear(lru, h)).not.toBeNull();
    for (let i = 0; i < 4095; i++) hear(lru, fill(i));
    expect(hear(lru, h, T + 60_000)).toBeNull(); // still held at 4,096, and now the most recently heard
    hear(lru, fill(4095)); // evicts fill(0), the least recently heard, not h, the first inserted
    expect(hear(lru, h, T + 60_000)).toBeNull();
    expect(hear(lru, fill(0), T + 60_000)).toMatchObject({ send: expect.any(Uint8Array) }); // evicted, so heard as new
  });

  // @spec RELAY-003
  it('sends a new copy with byte 16 lowered by one and leaves the heard bytes alone', async () => {
    const r = createRelay(stub(0.5));
    const h = await heard({ hops: 3 });
    const before = h.bytes.slice();
    const a = hear(r, h) as { send: Uint8Array };
    expect(a.send).not.toBe(h.bytes);
    expect(a.send).toHaveLength(25);
    expect(a.send[16]).toBe(2);
    expect([...a.send.subarray(0, 16), ...a.send.subarray(17)]).toEqual([...before.subarray(0, 16), ...before.subarray(17)]);
    expect(h.bytes).toEqual(before);

    const raised = hear(createRelay(stub()), await heard({ hops: 200, nonce: 9 })) as { send: Uint8Array };
    expect(raised.send[16]).toBe(3); // clamped to 4, then lowered
  });

  // @spec RELAY-004
  it('never relays at hops 0 but counts the hearing', async () => {
    const rand = stub();
    const r = createRelay(rand);
    const h = await heard({ hops: 0 });
    expect(hear(r, h)).toBeNull();
    const fresh = h.bytes.slice();
    fresh[16] = 3;
    expect(hear(r, { bytes: fresh, decoded: h.decoded })).toBeNull(); // second hearing: silent
    expect(rand.calls).toBe(0);
  });

  // @spec RELAY-005
  it('draws one random value per scheduled send and backs off in 3 s slots', async () => {
    const draws = [0, 0.24, 0.25, 0.5, 0.74, 0.99]; // 0.24 and 0.74 round up but floor down
    const slots = [0, 0, 1, 2, 2, 3];
    const rand = stub(...draws);
    const r = createRelay(rand);
    for (let n = 0; n < draws.length; n++) {
      expect(hear(r, await heard({ nonce: 1 + n }))).toMatchObject({ atMs: T + slots[n] * 3000 });
    }
    expect(rand.calls).toBe(6);
    hear(r, await heard({ nonce: 3 }));
    hear(r, await heard({ nonce: 40, hops: 0 }));
    hear(r, await heard({ type: 9, nonce: 60 }, A, false)); // not forwardable
    expect(rand.calls).toBe(6);
  });

  // @spec RELAY-006
  it('cancels a pending send when a copy is heard before it fires, and stays silent after', async () => {
    const r = createRelay(stub(0.5, 0));
    const h = await heard();
    const { id } = hear(r, h) as { id: string };
    expect(hear(r, h, T + 1000)).toEqual({ cancel: id });
    expect(hear(r, h, T + 2000)).toBeNull(); // nothing left to cancel
    expect(hear(r, h, T + 9000)).toBeNull();

    const g = await heard({ nonce: 7 });
    hear(r, g); // fires at T (slot 0)
    expect(hear(r, g, T)).toBeNull(); // heard at the send time: it may already be on air, so no cancel
  });

  // @spec RELAY-006
  it('tells a queue whether a send that waited past its time is still wanted as it leaves', async () => {
    const r = createRelay(stub(0.5)); // slot 2: due at T + 6000
    const h = await heard();
    const { id } = hear(r, h) as { id: string };
    expect(r.wanted(id, T + 6000)).toBe(true);
    expect(hear(r, h, T + 7000)).toBeNull(); // after its time: no cancel, the send may be on air
    expect(r.wanted(id, T + 7000)).toBe(true); // leaving at the same moment: not heard before it
    expect(r.wanted(id, T + 7001)).toBe(false); // still queued after the copy was heard: drop it
    expect(r.wanted('00'.repeat(25), T)).toBe(true); // an identity not held

    const c = createRelay(stub(0.5));
    const g = await heard({ nonce: 8 });
    const sent = hear(c, g) as { id: string };
    expect(hear(c, g, T + 1000)).toEqual({ cancel: sent.id });
    expect(c.wanted(sent.id, T + 6000)).toBe(false); // cancelled, and not wanted either
  });

  // @spec RELAY-007
  it('relays a grid alert whatever the tracker reads, like any public packet', async () => {
    const alert = await heard({ type: TYPES.GRID_ALERT, nonce: 1 }, PUB);
    const readings = [
      { state: 'LIVE', tier: 'GREEN' }, { state: 'LIVE', tier: 'AMBER' }, { state: 'LIVE', tier: 'RED' }, { state: 'LIVE' },
      { state: 'CALIBRATING' }, NO_HUM, { state: 'PAUSED' },
    ] as TrackerView[];
    const actions = readings.map((tracker) => hear(createRelay(stub(0.5)), alert, T, tracker));
    for (const a of actions) expect(a).toEqual(actions[0]);
    expect(actions[0]).toMatchObject({ atMs: T + 6000 });

    // A second hearing stays silent whatever the reading, as for any packet.
    const r = createRelay(stub(0));
    expect(hear(r, alert, T, { state: 'PAUSED' })).not.toBeNull();
    expect(hear(r, alert, T + 1000, NO_HUM)).toBeNull();
  });

  // @spec RELAY-008
  it('never relays an echo of its own packet', async () => {
    const r = createRelay(stub());
    const h = await heard();
    r.own(h.bytes);
    const echo = h.bytes.slice();
    echo[16] = 2;
    expect(hear(r, { bytes: echo, decoded: h.decoded })).toBeNull();
    expect(() => r.own(new Uint8Array(24))).toThrow(RangeError);
    expect(() => r.own(new Uint8Array(26))).toThrow(RangeError);
  });

  // @spec RELAY-009
  it('is deterministic from its Rng and rejects a bad clock or random value', async () => {
    const run = async () => {
      const r = createRelay(seeded(42, 'relay'));
      const out = [];
      for (let n = 0; n < 5; n++) out.push(hear(r, await heard({ nonce: n })));
      return out;
    };
    expect(await run()).toEqual(await run());

    const h = await heard();
    expect(() => hear(createRelay(stub()), h, NaN)).toThrow(RangeError);
    expect(() => hear(createRelay(stub(1)), h)).toThrow(RangeError);
    expect(() => hear(createRelay(stub(-0.1)), h)).toThrow(RangeError);
    expect(() => hear(createRelay(stub(NaN)), h)).toThrow(RangeError);

    // A throw changes no count: the same packet is then heard for the first time.
    const r = createRelay(stub(1, 0.5));
    expect(() => hear(r, h)).toThrow(RangeError);
    expect(() => hear(r, h, NaN)).toThrow(RangeError);
    expect(hear(r, h)).toMatchObject({ atMs: T + 6000 });

    // A forwardable result paired with bytes that are not 25 long.
    const foreign = { reject: 'unknown-tag' as const };
    const short = createRelay(stub());
    for (const n of [24, 26]) {
      const b = new Uint8Array(n);
      b.set(h.bytes.subarray(0, Math.min(n, 25)));
      expect(() => hear(short, { bytes: b, decoded: foreign })).toThrow(RangeError);
      expect(() => hear(short, { bytes: b, decoded: h.decoded })).toThrow(RangeError);
    }
    expect(hear(short, { bytes: h.bytes.subarray(0, 24), decoded: { reject: 'length' } })).toBeNull();

    // A length throw inserts nothing: h plus 4,095 others still fit in 4,096, so h is not evicted.
    const lru = createRelay(stub());
    expect(hear(lru, h)).not.toBeNull();
    const long = new Uint8Array(26);
    long.set(h.bytes);
    expect(() => hear(lru, { bytes: long, decoded: foreign })).toThrow(RangeError);
    for (let i = 0; i < 4095; i++) hear(lru, fill(i));
    expect(hear(lru, h, T + 60_000)).toBeNull(); // still counted
  });

  // @spec RELAY-010
  it('passes on at most 5 unchecked packets in any 60 s and never holds back the family\'s own', async () => {
    const rand = stub();
    const r = createRelay(rand);
    const pub = (nonce: number, type: number = TYPES.REPORT) => heard({ type, nonce }, PUB);
    const foreign = (nonce: number) => heard({ nonce }, A, false);
    // Public packets (anyone can make them) and foreign ones (nobody here can check them) share the limit.
    const five = [await pub(1), await foreign(2), await pub(3), await foreign(4), await pub(5, TYPES.GRID_ALERT)];
    five.forEach((p, i) => expect(hear(r, p, T + i * 1000)).not.toBeNull());
    const sixth = await foreign(6);
    expect(hear(r, sixth, T + 59_000)).toBeNull(); // held back: no draw, but counted
    expect(rand.calls).toBe(5);
    expect(hear(r, sixth, T + 120_000)).toBeNull(); // a later hearing never sends
    // Packets verified under the phone's own family key set pass and do not count.
    for (let n = 0; n < 3; n++) expect(hear(r, await heard({ nonce: 100 + n }), T + 59_000)).not.toBeNull();
    // The window slides: at T + 60 s the send heard at T has left it, the four after it have not.
    expect(hear(r, await pub(7), T + 60_000)).not.toBeNull();
    expect(hear(r, await pub(8), T + 60_000)).toBeNull();
    expect(hear(r, await pub(9), T + 61_001)).not.toBeNull();
  });

  // @spec RELAY-010
  it('counts packets verified under the site key set as unchecked: everyone at the site holds the code', async () => {
    const r = createRelay(stub());
    const site = await siteKeys(readSite('abandon ability able about above absent 4') as SiteCode);
    const decode = createDecoder([A, site], PUB);
    const sends = [];
    for (let n = 0; n < 6; n++) {
      const bytes = await encode(site, pkt({ type: TYPES.NEED, nonce: 200 + n }));
      const decoded = await decode(bytes, T);
      expect(decoded).toMatchObject({ keySet: 'site', public: false });
      sends.push(hear(r, { bytes, decoded }, T + n * 1000));
    }
    expect(sends.filter((s) => s !== null)).toHaveLength(5);
    expect(sends[5]).toBeNull();
  });
});
