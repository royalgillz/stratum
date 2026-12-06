import { expect, test as base, type Page } from '@playwright/test';

/** The phone's storage every spec starts with (playwright.config.ts), so it opens on the screen itself: the first-run
 *  card dismissed, and the first open answered (setup done, the Hollow, English). Setup (4A.3), the stored profile
 *  (4A.1) and the stored language (4B.1) read these names; FIRST_VISIT starts with none. */
export const STARTED: Record<string, string> = { 'stratum.firstrun': 'done', 'stratum.setup': 'done', 'stratum.profile': 'hollow', 'stratum.lang': 'en' };
/** Storage with STARTED in it, for `origin`. */
export const started = (origin: string) => ({ cookies: [], origins: [{ origin, localStorage: Object.entries(STARTED).map(([name, value]) => ({ name, value })) }] });
/** No storage at all: a first visit. */
export const FIRST_VISIT = { cookies: [], origins: [] };

/** Where a spec's phone pages start: a profile (`?profile=`, app.ts) and a language (`?lang=`, phone.ts; for now the
 *  test seams `pseudo` and `pseudo-rtl`). Per spec with test.use({ start: { lang: 'pseudo-rtl' } }), or for a whole
 *  run with PW_PROFILE and PW_LANG; every goto to a phone page then carries them, unless its URL sets its own. */
export interface Start { profile?: 'hollow' | 'shelter'; lang?: string }
const atStart = (url: string, start: Start) => {
  const u = new URL(url, 'http://localhost');
  if (!u.pathname.startsWith('/src/phone/')) return url;
  for (const [k, v] of Object.entries(start)) if (v && !u.searchParams.has(k)) u.searchParams.set(k, v);
  return /^https?:/.test(url) ? u.href : `${u.pathname}${u.search}${u.hash}`;
};
const env = process.env;

/** Browser APIs a spec may need that a browser build can lack: Playwright's WebKit on Windows has no microphone and no
 *  Web Audio, no camera stream for fakeCamera (`camera`: media devices and a canvas's captureStream), and no
 *  Notification at phone sizes. */
export type Api = 'mediaDevices' | 'AudioContext' | 'Notification' | 'camera';

/** Playwright's `test` with `start` (above) and `apis`: which of those this project's browser has, probed once per
 *  worker on a page of a secure origin with the project's mobile and touch settings (WebKit drops Notification on a
 *  mobile page). */
export const test = base.extend<{ start: Start }, { apis: Record<Api, boolean> }>({
  start: [{ profile: env.PW_PROFILE as Start['profile'], lang: env.PW_LANG }, { option: true }],
  // WebKit on a Mac moves Tab only between text fields unless Option is held (or Full Keyboard Access is on), as Safari
  // does there; a keyboard user on a Mac presses Option+Tab, so these tests do too.
  page: async ({ page, browserName, start }, use) => {
    if (browserName === 'webkit' && process.platform === 'darwin') {
      const press = page.keyboard.press.bind(page.keyboard);
      page.keyboard.press = (key, options) => press(/^(Shift\+)?Tab$/.test(key) ? `Alt+${key}` : key, options);
    }
    const goto = page.goto.bind(page);
    page.goto = (url, options) => goto(atStart(url, start), options);
    await use(page);
  },
  apis: [async ({ browser }, use, info) => {
    const { isMobile, hasTouch } = info.project.use;
    // No permissions: a spec's test.use({ permissions }) reaches this context too, and WebKit refuses clipboard-write.
    const context = await browser.newContext({ isMobile, hasTouch, permissions: [] });
    const page = await context.newPage();
    await page.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>probe</title>' }));
    await page.goto('http://localhost/'); // answered above: no server needed, and localhost is a secure context
    const apis = await page.evaluate(() => ({
      mediaDevices: 'mediaDevices' in navigator, AudioContext: typeof AudioContext === 'function', Notification: typeof Notification === 'function',
      camera: 'mediaDevices' in navigator && typeof HTMLCanvasElement.prototype.captureStream === 'function',
    }));
    await context.close();
    await use(apis);
  }, { scope: 'worker' }],
});

/** Skips the tests of this file or describe block where the browser lacks an API they need. Checked by feature, never
 *  by project name, so a WebKit build that has the API (WebKit on a Mac) runs them. Specs that call it import `test`
 *  from this file. */
export const needs = (...want: Api[]) => test.skip(({ apis }) => want.some((a) => !apis[a]), `needs ${want.join(', ')}, which this browser lacks`);

/** A synthetic microphone for every spec that opens one, in place of Chromium's fake device (a Chromium flag): a faint
 *  room (noise about 75 dB under full scale, still above the app's digital-silence step), with a steady fan (`fan`, noise at full
 *  level) or the district's hum (`hum`: 400 Hz and a stronger 800 Hz, far louder than the room) on it. Controls on
 *  `window.mic`: `fan(on)`, `hum(on)`, `silence(on)` (digital silence, as from a muted microphone), `track` (the latest
 *  one) and `opens` (how many times a page opened it). Needs `mediaDevices` and `AudioContext` (`needs`); where they
 *  are missing it does nothing. Add it before any init script that wraps `AudioContext` or `getUserMedia`. */
export const fakeMic = (page: Page, o: { fan?: boolean; hum?: boolean } = {}) => page.addInitScript((o) => {
  if (typeof AudioContext !== 'function' || typeof MediaDevices !== 'function') return;
  const AC = AudioContext; // the browser's own, even when a spec wraps the global later
  const mic = { opens: 0, track: null as MediaStreamTrack | null, fan(on: boolean) { void on; }, hum(on: boolean) { void on; }, silence(on: boolean) { void on; } };
  Object.assign(window, { mic });
  MediaDevices.prototype.getUserMedia = async () => {
    mic.opens++;
    const c = new AC();
    await c.resume();
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, s = 1; i < d.length; i++) d[i] = ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.2; // fixed noise
    const noise = new AudioBufferSourceNode(c, { buffer: buf, loop: true });
    const all = new GainNode(c), fan = new GainNode(c, { gain: o.fan ? 1 : 0 }), hum = new GainNode(c, { gain: o.hum ? 1 : 0 });
    noise.connect(fan).connect(all);
    noise.connect(new GainNode(c, { gain: 0.003 })).connect(all); // the room
    for (const [hz, gain] of [[400, 0.03], [800, 0.06]]) {
      const tone = new OscillatorNode(c, { frequency: hz });
      tone.connect(new GainNode(c, { gain })).connect(hum);
      tone.start();
    }
    hum.connect(all);
    const out = c.createMediaStreamDestination();
    all.connect(out);
    noise.start();
    Object.assign(mic, {
      track: out.stream.getAudioTracks()[0],
      fan: (on: boolean) => (fan.gain.value = on ? 1 : 0),
      hum: (on: boolean) => (hum.gain.value = on ? 1 : 0),
      silence: (on: boolean) => (all.gain.value = on ? 0 : 1),
    });
    return out.stream;
  };
}, o);

/** `window.mic`, the controls of `fakeMic`. */
export interface FakeMic { opens: number; track: MediaStreamTrack; fan(on: boolean): void; hum(on: boolean): void; silence(on: boolean): void }

/** A camera and a barcode detector for the scan specs (src/phone/qr.ts): `BarcodeDetector` lists `qr_code` and finds
 *  `value` in every picture; a video `getUserMedia` request gets a canvas's track, and any other request goes on to the
 *  microphone (fakeMic's, so add this after it). Every scan spec calls this or noDetector, so no result depends on
 *  whether the browser has a detector of its own. No camera permission is asked: the stub answers first. The camera
 *  needs `camera` (`needs`): Playwright's WebKit on Windows has no media streams, so there only the detector is set. */
export const fakeCamera = (page: Page, value: string) => page.addInitScript((value) => {
  Object.assign(window, { BarcodeDetector: class {
    static async getSupportedFormats() { return ['qr_code']; }
    async detect() { return [{ rawValue: value, format: 'qr_code' }]; }
  } });
  if (typeof MediaDevices !== 'function' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return;
  const own = MediaDevices.prototype.getUserMedia;
  MediaDevices.prototype.getUserMedia = function (c?: MediaStreamConstraints) {
    if (!c?.video) return own.call(this, c);
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
    canvas.getContext('2d')!.fillRect(0, 0, 320, 240);
    return Promise.resolve(canvas.captureStream(1));
  };
}, value);

/** No barcode detector, as in Safari and Firefox: scanning is not offered. */
export const noDetector = (page: Page) => page.addInitScript(() => { delete (window as { BarcodeDetector?: unknown }).BarcodeDetector; });

/** What the app reads about the platform (src/shared/platform.ts), set before the page loads, so a WebKit or Chromium
 *  project can stand in for an iPhone, its Home Screen app or the native app. An option left out keeps the browser's own;
 *  `false` removes the feature. What the page did with the stubs is on `window.platformStub` (`stubbed`). */
export interface PlatformStub {
  /** `navigator.vibrate`; true: a stub that records each pattern in `buzz`. */
  vibrate?: boolean;
  /** `Notification`; a permission: a stub class with it, granting on request and recording each notice in `notices`. */
  notification?: false | NotificationPermission;
  /** `navigator.audioSession` (WebKit only); true: a stub, type `auto`, recording each type set in `audioTypes`. */
  audioSession?: boolean;
  /** `navigator.wakeLock`; true: granted (`wakeLocks` counts the requests); `refused`: rejected with NotAllowedError. */
  wakeLock?: boolean | 'refused';
  /** `navigator.canShare` and `share` with files; true: stubs that record each share in `shared` (title, text, files). */
  canShareFiles?: boolean;
  /** `navigator.serviceWorker` (the native app has none). */
  serviceWorker?: boolean;
  /** `window.Capacitor.isNativePlatform()` answers true: the native app. */
  native?: boolean;
  /** `navigator.maxTouchPoints`. */
  touchPoints?: number;
  /** What `matchMedia('(display-mode: ...)')` matches: a tab is `browser`; an installed iOS app reads `fullscreen`. */
  displayMode?: 'browser' | 'standalone' | 'fullscreen';
}
/** What the page did with the stubs. */
export interface Stubbed {
  buzz: number[][];
  notices: { title: string; body?: string }[];
  audioTypes: string[];
  wakeLocks: number;
  shared: { title?: string; text?: string; files: { name: string; type: string; text: string }[] }[];
}

/** An iPhone in a Safari tab, as far as a page can tell: no buzz, no Notification, an audio session, touch, file
 *  sharing and a wake lock; not installed. */
export const IPHONE_TAB: PlatformStub = { vibrate: false, notification: false, audioSession: true, wakeLock: true, canShareFiles: true, touchPoints: 5, displayMode: 'browser' };
/** The same iPhone in the Home Screen app: it reads as fullscreen, and Notification exists, not yet allowed. */
export const IPHONE_APP: PlatformStub = { ...IPHONE_TAB, displayMode: 'fullscreen', notification: 'default' };

/** Sets the platform features in `o` before every page of this test loads (example: `await stubPlatform(page, IPHONE_TAB)`). */
export const stubPlatform = (page: Page, o: PlatformStub) => page.addInitScript((o) => {
  const rec: Stubbed = { buzz: [], notices: [], audioTypes: [], wakeLocks: 0, shared: [] };
  Object.assign(window, { platformStub: rec });
  const nav = Navigator.prototype as unknown as Record<string, unknown>;
  const value = (key: string, v: unknown) => Object.defineProperty(nav, key, { configurable: true, writable: true, value: v });
  const getter = (key: string, get: () => unknown) => Object.defineProperty(nav, key, { configurable: true, get });
  if (o.vibrate === false) delete nav.vibrate;
  if (o.vibrate) value('vibrate', (p: number | number[]) => (rec.buzz.push([p].flat()), true));
  const w = window as unknown as Record<string, unknown>;
  if (o.notification === false) delete w.Notification;
  else if (o.notification) {
    const permission = o.notification;
    w.Notification = class {
      static permission: NotificationPermission = permission;
      static async requestPermission() { return (this.permission = 'granted'); }
      onclick: (() => void) | null = null;
      constructor(title: string, opts?: NotificationOptions) { rec.notices.push({ title, body: opts?.body }); }
      close() {}
    };
  }
  if (o.audioSession === false) delete nav.audioSession;
  if (o.audioSession) {
    let type = 'auto';
    const session = Object.defineProperties(new EventTarget(), {
      type: { get: () => type, set: (v: string) => { rec.audioTypes.push(v); type = v; } },
      state: { get: () => 'inactive' },
      onstatechange: { value: null, writable: true },
    });
    getter('audioSession', () => session);
  }
  if (o.wakeLock === false) delete nav.wakeLock;
  else if (o.wakeLock) {
    const refused = o.wakeLock === 'refused';
    getter('wakeLock', () => ({
      async request() {
        rec.wakeLocks++;
        if (refused) throw new DOMException('Wake lock refused', 'NotAllowedError');
        const lock = Object.assign(new EventTarget(), { type: 'screen', released: false, onrelease: null,
          async release() { lock.released = true; lock.dispatchEvent(new Event('release')); } });
        return lock;
      },
    }));
  }
  if (o.canShareFiles === false) { delete nav.canShare; delete nav.share; }
  if (o.canShareFiles) {
    value('canShare', (d?: ShareData) => Boolean(d));
    value('share', async (d: ShareData = {}) => {
      rec.shared.push({ title: d.title, text: d.text, files: await Promise.all((d.files ?? []).map(async (f) => ({ name: f.name, type: f.type, text: await f.text() }))) });
    });
  }
  if (o.serviceWorker === false) delete nav.serviceWorker;
  if (o.native) w.Capacitor = { isNativePlatform: () => true };
  if (o.touchPoints !== undefined) getter('maxTouchPoints', () => o.touchPoints);
  if (o.displayMode) {
    const own = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => {
      const asked = [...q.matchAll(/display-mode:\s*([a-z-]+)/g)].map((m) => m[1]), r = own(q);
      return asked.length ? Object.defineProperty(r, 'matches', { value: asked.includes(o.displayMode!) }) : r;
    };
  }
}, o);

/** What the page did with `stubPlatform`'s stubs so far. */
export const stubbed = (page: Page) => page.evaluate(() => (window as unknown as { platformStub: Stubbed }).platformStub);

/** Layout rules every page meets on every viewport (project UI rule). */
export async function expectSoundLayout(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal scroll').toBeLessThanOrEqual(0);

  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, select, input, a[href]')]
      .filter((el) => el.offsetParent !== null)
      // A link inside running text is exempt (WCAG's inline exception); a link that stands alone is a target.
      .filter((el) => el.tagName !== 'A' || getComputedStyle(el).display !== 'inline')
      // A checkbox or radio is tapped through its label, so the label row is the target that must be 44 px.
      .map((el) => ({ el: el.outerHTML.slice(0, 60), r: ((el as HTMLInputElement).type === 'checkbox' || (el as HTMLInputElement).type === 'radio' ? el.closest('label') ?? el : el).getBoundingClientRect() }))
      .filter(({ r }) => r.height < 44 || r.width < 44)
      .map(({ el, r }) => `${el} ${Math.round(r.width)}x${Math.round(r.height)}`));
  expect(small, 'touch targets under 44 px').toEqual([]);
}

/** Walks the page backwards with Shift+Tab, from its last control to its first: every focus stop is on screen and not
 *  under a sticky bar (WCAG 2.4.11), the point at the middle of it being the control itself. */
export async function expectFocusNotObscured(page: Page, max = 150) {
  await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, summary, [tabindex="0"]')]
    .filter((el) => el.offsetParent !== null).at(-1)!.focus());
  const hidden: string[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Shift+Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null; // back past the first control
      const b = el.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 20));
      return { el: `${el.outerHTML.slice(0, 70)} at y ${Math.round(b.top)}`, ok: !!hit && (el.contains(hit) || hit.contains(el)) };
    });
    if (!r) break;
    if (!r.ok) hidden.push(r.el);
  }
  expect(hidden, 'focus stops hidden under a sticky bar or off screen').toEqual([]);
}

/** The QR code to the live phone page: shown with alt text and the address beside it, about 160 px, dark on white in both themes. */
export async function expectQr(page: Page) {
  const ADDR = 'stratum-nine-swart.vercel.app/src/phone/';
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const img = page.getByRole('img', { name: `QR code that opens the phone app at ${ADDR}` });
    await expect(img).toBeVisible();
    await expect(page.locator('.qr code')).toHaveText(ADDR);
    const s = await img.evaluate((e: HTMLImageElement) => ({ ok: e.complete && e.naturalWidth > 0, w: e.getBoundingClientRect().width, bg: getComputedStyle(e).backgroundColor }));
    expect(s.ok, 'the SVG loaded').toBe(true);
    expect(s.w).toBeGreaterThanOrEqual(150);
    expect(s.w).toBeLessThanOrEqual(180);
    expect(s.bg, 'white behind the code').toBe('rgb(255, 255, 255)');
    await expectSoundLayout(page);
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

/** The phone's bottom tab bar: every tab at least 48 px tall and wide, labels fully shown and never overlapping, the
 *  bar inside the screen at the bottom, and the page able to scroll its last line clear of it. */
export async function expectTabBar(page: Page) {
  const r = await page.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect();
    const tabs = [...document.querySelectorAll('[role=tab]')].map((t) => ({ t: box(t), l: box(t.querySelector('.tab-label')!), clip: (t.querySelector('.tab-label') as HTMLElement).scrollWidth > (t.querySelector('.tab-label') as HTMLElement).clientWidth + 1 }));
    const bar = box(document.querySelector('.tabs')!), pad = parseFloat(getComputedStyle(document.body).paddingBottom);
    return { tabs, bar, pad, vw: innerWidth, vh: innerHeight };
  });
  const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  for (const [i, { t, l, clip }] of r.tabs.entries()) {
    expect(t.height, `tab ${i} height`).toBeGreaterThanOrEqual(48);
    expect(t.width, `tab ${i} width`).toBeGreaterThanOrEqual(48);
    expect(clip, `tab ${i} label cut off`).toBe(false);
    expect(l.left >= t.left - 1 && l.right <= t.right + 1, `tab ${i} label inside its tab`).toBe(true);
    for (const o of r.tabs.slice(i + 1)) expect(overlap(l, o.l), 'tab labels overlap').toBe(false);
  }
  expect(Math.round(r.bar.bottom)).toBe(r.vh);
  expect(r.bar.left).toBeGreaterThanOrEqual(0);
  expect(r.bar.right).toBeLessThanOrEqual(r.vw);
  expect(r.pad, 'the page can scroll its end above the bar').toBeGreaterThanOrEqual(r.bar.height);
}
