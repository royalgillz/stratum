import { afterEach, describe, expect, it, vi } from 'vitest';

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

describe('qrSvg', () => {
  it('is inline SVG markup with no style attribute, holding the text escaped (the placeholder until the encoder lands)', async () => {
    const svg = (await load()).qrSvg('S 1 2 "x" <b>');
    expect(svg).toMatch(/^<svg [^>]*data-qr="S 1 2 &#34;x&#34; &#60;b&#62;"/);
    expect(svg).not.toContain('style=');
  });
});
