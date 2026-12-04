import { afterEach, describe, expect, it, vi } from 'vitest';
import { canNotify, canShareFiles, canVibrate, canWakeLock, hasAudioSession, hasIosAudio, hasServiceWorker, isIphoneWeb, isNative, isStandalone, saveCsv, setAudioType } from './platform.ts';

/** The navigator of each kind of browser, as far as these checks look. */
const share = { canShare: (d?: ShareData) => Boolean(d?.files?.length), share: async () => {} };
const ANDROID = { vibrate: () => true, wakeLock: {}, serviceWorker: {}, maxTouchPoints: 5, ...share };
const IPHONE = { audioSession: { type: 'auto' }, wakeLock: {}, serviceWorker: {}, maxTouchPoints: 5, ...share };
const MAC_SAFARI = { audioSession: { type: 'auto' }, serviceWorker: {}, maxTouchPoints: 0 };
/** Firefox on Android, should it ship the audio session (it has one in preview): it buzzes. */
const FIREFOX_ANDROID = { ...ANDROID, audioSession: { type: 'auto' } };
const BARE = { maxTouchPoints: 0 };

const use = (nav: object, win: object = {}) => {
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('window', win);
};

describe('platform checks: by feature, never by user agent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('an Android phone buzzes, keeps the screen on, shares files and is not an iPhone', () => {
    use(ANDROID);
    expect([canVibrate(), hasAudioSession(), canWakeLock(), canShareFiles(), hasServiceWorker(), isIphoneWeb()]).toEqual([true, false, true, true, true, false]);
  });

  it('an iPhone browser has an audio session on a touch screen and cannot buzz', () => {
    use(IPHONE);
    expect([canVibrate(), hasAudioSession(), canWakeLock(), canShareFiles(), isNative(), isIphoneWeb()]).toEqual([false, true, true, true, false, true]);
  });

  it('the native app has iPhone sound but is not an iPhone browser; Safari on a Mac and a browser that buzzes have neither', () => {
    use(IPHONE, { Capacitor: { isNativePlatform: () => true } });
    expect([isNative(), hasIosAudio(), isIphoneWeb()]).toEqual([true, true, false]);
    use(MAC_SAFARI);
    expect([hasAudioSession(), hasIosAudio(), isIphoneWeb()]).toEqual([true, false, false]);
    use(FIREFOX_ANDROID);
    expect([hasAudioSession(), hasIosAudio(), isIphoneWeb()]).toEqual([true, false, false]);
  });

  it('a browser with none of them says no to each, and never throws', () => {
    use(BARE);
    expect([canVibrate(), hasAudioSession(), canWakeLock(), canShareFiles(), hasServiceWorker(), isNative(), isIphoneWeb()]).toEqual([false, false, false, false, false, false, false]);
    use({ ...BARE, canShare: () => false }); // shares links, not files
    expect(canShareFiles()).toBe(false);
  });

  it('notices exist where Notification does', () => {
    expect(canNotify()).toBe(false); // Node, as an iPhone tab
    vi.stubGlobal('Notification', class {});
    expect(canNotify()).toBe(true);
  });

  it('standalone is the Home Screen app: display mode standalone, or fullscreen as an installed iOS app reads', () => {
    for (const [mode, standalone] of [['browser', false], ['standalone', true], ['fullscreen', true]] as const) {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.split(',').some((part) => part.includes(`display-mode: ${mode})`)) }));
      expect(isStandalone(), mode).toBe(standalone);
    }
  });

  it('setAudioType sets the session type, and does nothing without one', () => {
    use(IPHONE);
    setAudioType('playback');
    expect(IPHONE.audioSession.type).toBe('playback');
    setAudioType('auto');
    expect(IPHONE.audioSession.type).toBe('auto');
    use(ANDROID);
    expect(() => setAudioType('playback')).not.toThrow();
  });
});

describe('saveCsv', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** A page whose links are recorded; `shareDoes`: what the share sheet does (undefined: no file sharing); `nav`: the
   *  rest of the navigator (an iPhone by default). */
  function page(shareDoes?: () => Promise<void>, nav: object = IPHONE) {
    const shared: File[][] = [], links: { href: string; download: string }[] = [];
    vi.stubGlobal('navigator', { ...nav, ...(shareDoes ? { canShare: share.canShare, share: (d: ShareData) => (shared.push(d.files!), shareDoes()) } : { canShare: undefined, share: undefined }) });
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', { createElement: () => ({ href: '', download: '', click() { links.push({ href: this.href, download: this.download }); } }) });
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void revoked.push(u));
    return { shared, links, revoked };
  }

  it('on Android and desktop downloads through a link as before, though the browser could share the file', async () => {
    const p = page(async () => {}, ANDROID);
    await saveCsv('log.csv', 'x');
    expect([p.shared.length, p.links]).toEqual([0, [{ href: 'blob:csv', download: 'log.csv' }]]);
  });

  it('on an iPhone or iPad goes to the share sheet as a CSV file where files can be shared', async () => {
    const p = page(async () => {});
    await saveCsv('log.csv', 'a,b\n1,2');
    expect(p.shared).toHaveLength(1);
    expect([p.shared[0][0].name, p.shared[0][0].type, await p.shared[0][0].text()]).toEqual(['log.csv', 'text/csv', 'a,b\n1,2']);
    expect(p.links).toEqual([]);
  });

  it('a share sheet the user closes is done: no download as well', async () => {
    const p = page(() => Promise.reject(new DOMException('closed', 'AbortError')));
    await saveCsv('log.csv', 'x');
    expect([p.shared.length, p.links.length]).toEqual([1, 0]);
  });

  it('a refused share, or no file sharing, downloads through a link, revoked after 10 s', async () => {
    vi.useFakeTimers();
    let p = page(() => Promise.reject(new DOMException('no gesture', 'NotAllowedError')));
    await saveCsv('log.csv', 'x');
    expect(p.links).toEqual([{ href: 'blob:csv', download: 'log.csv' }]);
    p = page();
    await saveCsv('fan.csv', 'y');
    expect(p.links).toEqual([{ href: 'blob:csv', download: 'fan.csv' }]);
    vi.advanceTimersByTime(9_999);
    expect(p.revoked).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(p.revoked).toEqual(['blob:csv', 'blob:csv']); // both links' files
  });
});
