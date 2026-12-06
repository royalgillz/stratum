import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { packetText } from '../core/ptext/ptext.ts';
import { alignment, dataCodewords, dataWords, formatBits, qrModules, reedSolomon, symbol, versionBits } from './qr-encode.ts';

/** qr.ts afresh (canScan works its answer out once per page). */
const load = async () => { vi.resetModules(); return import('./qr.ts'); };

/** A phone page for qr.ts in Node: the scan dialog and the camera record what happens in `log`; the barcode detector
 *  (unless `detector` is false) reads `formats` and finds `codes`, one per look (null: nothing in the picture).
 *  `iphone` sets what an iPhone tab shows a page, as IPHONE_TAB in e2e/layout.ts does: an audio session, touch, no buzz. */
function phone(o: { detector?: boolean; formats?: string[]; codes?: (string | null)[]; iphone?: boolean; camera?: boolean } = {}) {
  const log: string[] = [], on = new Map<string, () => void>();
  const parts = { video: { srcObject: null, play: async () => {} }, button: { onclick: null as (() => void) | null } };
  const dialog = {
    className: '', innerHTML: '', oncancel: null, setAttribute() {}, querySelector: (s: 'video' | 'button') => parts[s],
    showModal: () => log.push('dialog open'), close: () => log.push('dialog closed'), remove() {},
  };
  const doc = { hidden: false, body: { append() {} }, createElement: () => dialog,
    addEventListener: (e: string, f: () => void) => on.set(e, f), removeEventListener: (e: string) => on.delete(e) };
  vi.stubGlobal('document', doc);
  const getUserMedia = async (c: { video: { facingMode: string } }) => {
    log.push(`camera ${c.video.facingMode}`);
    return { getTracks: () => [{ stop: () => log.push('camera off') }] };
  };
  vi.stubGlobal('navigator', { maxTouchPoints: o.iphone ? 5 : 0, ...(o.iphone && { audioSession: { type: 'auto' } }),
    ...(o.camera !== false && { mediaDevices: { getUserMedia } }) });
  const codes = [...(o.codes ?? [])];
  vi.stubGlobal('BarcodeDetector', o.detector === false ? undefined : class {
    static getSupportedFormats = async () => o.formats ?? ['ean_13', 'qr_code'];
    async detect() { const c = codes.shift(); return c == null ? [] : [{ rawValue: c }]; }
  });
  return { log, cancel: () => parts.button.onclick!(), hide: () => { doc.hidden = true; on.get('visibilitychange')!(); } };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('canScan', () => {
  it('is true with a detector that reads QR codes and a camera; false with no detector, no qr_code format, no camera, or on an iPhone', async () => {
    phone();
    expect(await (await load()).canScan()).toBe(true);
    for (const o of [{ detector: false }, { formats: ['ean_13'] }, { camera: false }, { iphone: true }]) {
      phone(o);
      expect(await (await load()).canScan(), JSON.stringify(o)).toBe(false);
    }
  });
});

describe('scanQr', () => {
  const scan = async (p: ReturnType<typeof phone>, kind: 'P' | 'F' | 'S', after = (_: ReturnType<typeof phone>) => {}) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { scanQr, SCAN_MS } = await load();
    const r = scanQr(kind);
    await vi.advanceTimersByTimeAsync(SCAN_MS);
    after(p);
    await vi.advanceTimersByTimeAsync(4 * SCAN_MS);
    return r;
  };

  it('opens the rear camera in a dialog, looks until it finds a code, and gives the text after the kind; the camera closes', async () => {
    const p = phone({ codes: [null, null, 'P 7ZQ4M 0K2AB R'] });
    expect(await scan(p, 'P')).toBe('7ZQ4M 0K2AB R');
    expect(p.log).toEqual(['camera environment', 'dialog open', 'camera off', 'dialog closed']);
  });

  it('says wrong-kind for a code of another kind, or not one of ours, and closes the camera', async () => {
    for (const code of ['F 101 102 103 104 105 106', 'https://example.org/', 'P']) {
      const p = phone({ codes: [code] });
      expect(await scan(p, 'P'), code).toBe('wrong-kind');
      expect(p.log.at(-2)).toBe('camera off');
    }
  });

  it('gives null on Cancel and when the page hides, with the camera off', async () => {
    for (const how of ['cancel', 'hide'] as const) {
      const p = phone({ codes: [] });
      expect(await scan(p, 'F', (x) => x[how]()), how).toBeNull();
      expect(p.log).toEqual(['camera environment', 'dialog open', 'camera off', 'dialog closed']);
    }
  });

  it('carries each kind as plain text: a site code\'s place names come back one a line', async () => {
    const { qrText } = await load();
    expect(qrText.packet('7ZQ4M R')).toBe('P 7ZQ4M R');
    expect(qrText.family([101, 102, 103, 104, 105, 106])).toBe('F 101 102 103 104 105 106');
    const site = qrText.site([1, 2, 3, 4, 5, 6], 2, ['Hall', 'Kitchen']);
    expect(site).toBe('S 1 2 3 4 5 6 2\nHall\nKitchen');
    expect(await scan(phone({ codes: [site] }), 'S')).toBe('1 2 3 4 5 6 2\nHall\nKitchen');
  });
});

/** Modules from SVG path runs: `M`, `m` and `h` (segno draws a row's dark runs as strokes `h` long at y + 0.5) or `v`
 *  and `z` (qrSvg's filled runs), after a quiet zone of 4. */
function modules(d: string, size: number) {
  const m = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  let x = 0, y = 0;
  for (const [, op, a, b] of d.matchAll(/([Mmhvz])(-?[\d.]+)?(?: (-?[\d.]+))?/g)) {
    if (op === 'M') [x, y] = [Number(a), Number(b)];
    else if (op === 'm') [x, y] = [x + Number(a), y + Number(b)];
    else if (op === 'h' && Number(a) > 0) for (let i = 0; i < Number(a); i++) m[Math.floor(y) - 4][x - 4 + i] = true;
    if (op === 'h') x += Number(a);
  }
  return m;
}
const URL = 'https://stratum-nine-swart.vercel.app/src/phone/';

describe('QR encoder (D-24)', () => {
  it('draws public/qr-phone.svg module for module from the same codewords: version 4-M, two blocks, mask 2', () => {
    // segno 1.6.6 made the file once, offline (CREDITS.md; the command is beside the image in index.html).
    const segno = modules(readFileSync('public/qr-phone.svg', 'utf8').match(/class="qrline"[^>]* d="([^"]+)"/)![1], 33);
    const { version, words } = dataWords(URL);
    expect([version, words.length]).toEqual([4, 64]);
    // The 48 bytes, the mode, the count and the terminator end on a byte boundary at 50 codewords. segno then adds a
    // whole 0 byte before the pad codewords, where ISO/IEC 18004 7.4.10 adds none; a reader stops at the terminator,
    // so both read the same. From segno's codewords, this encoder draws segno's symbol, its choice of mask included.
    expect(words.slice(49, 53)).toEqual([0xf0, 0xec, 0x11, 0xec]); // "/" ends in 1111, then the terminator 0000
    const theirs = [...words.slice(0, 50), 0];
    while (theirs.length < 64) theirs.push(theirs.length % 2 ? 0xec : 0x11);
    expect(symbol(4, theirs)).toEqual(segno);
    expect(qrModules(URL)).toHaveLength(33);
  });

  it('gives the standard\'s worked values: Reed-Solomon, format and version information, data capacities', () => {
    // ISO/IEC 18004 Annex I: "01234567" at version 1-M, its 16 data codewords and 10 error correction codewords.
    expect(reedSolomon([16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17], 10)).toEqual([165, 36, 212, 193, 237, 54, 199, 135, 44, 85]);
    expect(formatBits(5)).toBe(0b100000011001110); // Annex C: level M, mask 101
    expect(versionBits(7)).toBe(0x07c94); // Annex D: version 7, and the table's last row
    expect(versionBits(40)).toBe(0x28c69);
    // Table 7, level M: data codewords per version.
    expect([1, 4, 7, 10, 15, 20, 27, 40].map(dataCodewords)).toEqual([16, 64, 124, 216, 415, 669, 1128, 2334]);
  });

  it('draws every alignment pattern at the standard\'s centres, those on a timing line too, and the version information twice', () => {
    expect([2, 7, 14, 32, 36, 40].map(alignment)).toEqual([[6, 18], [6, 22, 38], [6, 26, 46, 66], [6, 34, 60, 86, 112, 138], [6, 24, 50, 76, 102, 128, 154], [6, 30, 58, 86, 114, 142, 170]]);
    for (const v of [2, 7, 14, 32, 40]) {
      const m = symbol(v, new Array<number>(dataCodewords(v)).fill(0)), size = 17 + 4 * v, at = alignment(v), far = size - 7;
      for (const y of at) {
        for (const x of at) {
          if ((x === 6 && (y === 6 || y === far)) || (x === far && y === 6)) continue;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) expect(m[y + dy][x + dx], `${v} ${x},${y}`).toBe(Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
      if (v < 7) continue;
      const bits = (at: (i: number) => boolean) => Array.from({ length: 18 }, (_, i) => Number(at(i)) << i).reduce((a, b) => a | b);
      expect(bits((i) => m[Math.floor(i / 3)][size - 11 + (i % 3)]), `${v} top right`).toBe(versionBits(v));
      expect(bits((i) => m[size - 11 + (i % 3)][Math.floor(i / 3)]), `${v} bottom left`).toBe(versionBits(v));
    }
  });

  it('takes the smallest version that holds the text as UTF-8 in byte mode, and refuses more than version 40 holds', () => {
    const v = (n: number) => dataWords('x'.repeat(n)).version;
    expect([62, 63, 180, 181, 213, 214, 2331].map(v)).toEqual([4, 5, 9, 10, 10, 11, 40]); // the count takes 16 bits from 10
    expect(() => dataWords('x'.repeat(2332))).toThrow(RangeError);
    expect(dataWords('Ж').words.slice(0, 3)).toEqual([0x40, 0x2d, 0x09]); // 0100, count 2, then 0xd0 0x96
    // A packet's code (kind P, 51 bytes) fits version 4.
    expect(qrModules(`P ${packetText(new Uint8Array(25).fill(0xa5))}`)).toHaveLength(33);
  });
});

describe('qrSvg', () => {
  it('is inline SVG with fill attributes and no style attribute: a white square, the quiet zone, the modules as one black path', async () => {
    const text = 'P 7ZQ4M', svg = (await load()).qrSvg(text);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 29 29" shape-rendering="crispEdges"><rect width="29" height="29" fill="#fff"\/><path fill="#000" d="[^"]+"\/><\/svg>$/);
    expect(svg).not.toMatch(/style|data:/);
    expect(modules(svg.match(/ d="([^"]+)"/)![1], 21)).toEqual(qrModules(text));
  });
});
