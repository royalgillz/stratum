// The packet inspector's split (inspector.ts) on the worked v3 vector in docs/packet.md, read from the doc so the
// inspector and the page a reader checks against cannot drift; and the modem's air time for a packet.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { airTimeMs, createModem } from '../audio/modem.ts';
import { split } from './inspector.ts';

const block = readFileSync('docs/packet.md', 'utf8').match(/```vector v3\r?\n([\s\S]*?)```/)![1]!; // vitest runs from the repo root
const v = Object.fromEntries(block.trim().split(/\r?\n/).map((l) => { const [k, ...rest] = l.trim().split(/\s+/); return [k!, rest.join(' ')]; }));
const packet = Uint8Array.from(v.packet!.split(' '), (h) => parseInt(h, 16));

describe('split', () => {
  it('splits the documented v3 packet into its seven fields, end to end, byte by byte', () => {
    const f = split(packet, null);
    expect(f.map((x) => [x.from, x.to])).toEqual([[0, 1], [1, 3], [3, 6], [6, 10], [10, 16], [16, 17], [17, 25]]);
    expect(f.map((x) => x.hex).join(' ')).toBe(v.packet);
    expect(f.map((x) => x.name)).toEqual(['version and type', 'minute', 'nonce', 'group tag', 'sealed payload', 'hops left', 'tag (MAC)']);
    expect(f[0]!.note).toBe('version 3, type OK');
    expect(f[1]!.note).toMatch(new RegExp(`^${Number(v.minute) % 65536}: `)); // the low 16 bits of the minute
    expect(f[2]!.hex).toBe(v.nonce);
    expect(f[3]!.hex).toBe(v.tag);
    expect(f[5]!.note).toMatch(new RegExp(`^${v.hops};`));
    expect(f[6]!.hex).toBe(v.mac);
  });

  it('marks what a listener without the words reads: type, minute, nonce and hops, never the payload or the tags', () => {
    expect(split(packet, null).map((x) => x.listener)).toEqual(['readable', 'readable', 'readable', 'sealed', 'sealed', 'readable', 'sealed']);
    expect(split(packet, null)[4]!.note).toBe('only a phone with the family’s six words can read it');
    const open = split(packet, 'member 7, code 0, place not given, value 0'); // sent public: anyone holds the public keys
    expect(open.every((x) => x.listener === 'readable')).toBe(true);
    expect(open[4]!.note).toBe('member 7, code 0, place not given, value 0');
  });

  it('takes 25 bytes only', () => {
    expect(() => split(packet.slice(0, 24), null)).toThrow(RangeError);
  });
});

describe('airTimeMs', () => {
  it("is the length of the modem's own sound for the bytes", async () => {
    // The browser loads ggwave as a classic script: here it runs as CommonJS (as audio.test.ts loads it).
    const node = (globalThis as any).process, file = new URL('../../public/vendor/ggwave/ggwave.js', import.meta.url), mod = { exports: {} as unknown };
    new Function('require', 'module', 'exports', '__dirname', '__filename', node.getBuiltinModule('fs').readFileSync(file, 'utf8'))(
      node.getBuiltinModule('module').createRequire(file), mod, mod.exports, '.', file.pathname);
    (globalThis as unknown as { ggwave_factory: unknown }).ggwave_factory = mod.exports;
    const ms = await airTimeMs(25);
    expect(ms).toBeCloseTo(((await createModem(48000)).encode(packet).length / 48000) * 1000, 6);
    expect(ms).toBeGreaterThan(500);
    expect(ms).toBeLessThan(10_000);
    expect(await airTimeMs(25, 44100)).toBeGreaterThan(0);
  }, 30_000);
});
