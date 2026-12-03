// The shell's bridge (native spike). scripts/inject.mjs compiles this file to a plain script and adds it to the phone
// page copied into the APK; dist/ and the web app are never changed. It reads the page's DOM and, from it, starts
// ListenService when Listen starts listening and stops it when listening stops (or when the page loads and finds it
// running), and turns the page's alerts into native notices while the app is off screen (a WebView has no Notification
// API of its own). For the run log it reports the Listen card's reading as shown and the hex of every packet the page's
// modem decodes. It acts on the page only when the user taps Stop in the listening notice: then it taps the page's own
// Stop.

/** Capacitor's own bridge object on the page, which carries calls to the Stratum plugin (StratumPlugin.kt). */
interface Cap {
  nativePromise(plugin: string, method: string, options?: object): Promise<unknown>;
  addListener(plugin: string, event: string, callback: (data: unknown) => void): unknown;
}
export type Kind = 'RED' | 'FAN' | 'NEED';
export interface Alert { kind: Kind; text: string }
/** What the bridge reads from the page after each change. */
export interface Snap { listening: boolean; live: boolean; alert: Alert | null; pulse: boolean; reading: string }
export type Action = { do: 'start' } | { do: 'stop' } | { do: 'notify'; kind: Kind; title: string; body: string } | { do: 'reading'; reading: string };

export const TITLE: Record<Kind, string> = { RED: 'STRATUM: RED', FAN: 'STRATUM: the fan stopped', NEED: 'STRATUM: a family need' };

/** The audible keep-alive variant's tone, played only while listening in that variant (the tester's pick in Spike
 *  settings, off by default): 30 Hz at about -50 dBFS, below the fan band (150 to 1,700 Hz), the hum band (795 to 805
 *  Hz) and 50 Hz mains, yet well above the level (about -72 dBFS) at which the browser counts a page as playing sound. */
export const TONE = { hz: 30, gain: 0.003 };

/** Whitespace tidied. */
export const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Bytes as hex; ggwave hands back signed bytes (-56 is 0xc8). */
export const hex = (bytes: ArrayLike<number>) => Array.from(bytes, (b) => (b & 255).toString(16).padStart(2, '0')).join('');

/** The banner's alert that gets a notice while the app is off screen, read the way alerts.ts render() writes it:
 *  `data-kind` names an alert still on; `data-tier` RED with no kind is a message heard once on a red banner, which
 *  only a family need gets. AMBER, a noisy channel, a public alert and an alert that has ended get none. */
export function alertOf(b: { hidden: boolean; tier: string; kind: string; text: string }): Alert | null {
  if (b.hidden) return null;
  if (b.kind === 'RED' || b.kind === 'FAN') return { kind: b.kind, text: b.text };
  return !b.kind && b.tier === 'RED' ? { kind: 'NEED', text: b.text } : null;
}

/** What to do between two reads of the page. shortcut: the banner shows one alert, the worst; a family need heard while
 *  an unseen RED or fan stop holds the banner gets no notice of its own (the RED one is up). Upgrade with 7A.2. */
export function plan(prev: Snap, next: Snap): Action[] {
  const out: Action[] = [];
  if (next.listening !== prev.listening) out.push({ do: next.listening ? 'start' : 'stop' });
  const a = next.alert;
  // A new alert, or the banner's 30 s pulse for a RED or fan stop not yet Seen: a notice again, as the app buzzes again.
  if (a && (next.pulse || a.kind !== prev.alert?.kind || a.text !== prev.alert?.text)) {
    out.push({ do: 'notify', kind: a.kind, title: TITLE[a.kind], body: a.text });
  }
  if (next.listening && next.reading && next.reading !== prev.reading) out.push({ do: 'reading', reading: next.reading });
  return out;
}

type Post = (n: { kind: string; title: string; body: string }) => void;

/** Stands in for the Notification API and the service worker's notices, which a WebView lacks, so the app's own
 *  "not listening" notice (Settings, When listening stops) becomes a native one. `ask` asks Android. */
export function noticeApi(post: Post, cancel: (kind: string) => void, ask: () => Promise<NotificationPermission>) {
  const open = new Set<string>();
  const closer = (kind: string) => () => { open.delete(kind); cancel(kind); };
  const show = (title: string, o: NotificationOptions = {}) => {
    const kind = o.tag || 'notice';
    open.add(kind);
    post({ kind, title, body: o.body ?? '' });
    return closer(kind);
  };
  class Notice {
    static permission: NotificationPermission = 'default';
    static requestPermission = async () => (Notice.permission = await ask());
    onclick: ((e: Event) => void) | null = null;
    close: () => void;
    constructor(title: string, o?: NotificationOptions) { this.close = show(title, o); }
  }
  return {
    Notice,
    showNotification: async (title: string, o?: NotificationOptions) => void show(title, o),
    getNotifications: async (f: { tag?: string } = {}) => [...open].filter((k) => !f.tag || k === f.tag).map((k) => ({ tag: k, close: closer(k) })),
  };
}

export function install(win: Window, cap: Cap) {
  const call = (method: string, options?: object) =>
    cap.nativePromise('Stratum', method, options).catch((e: unknown) => void console.warn('Stratum', method, e));
  const api = noticeApi((n) => void call('notify', n), (kind) => void call('cancel', { kind }), async () => {
    state(await call('requestNotifications'));
    return api.Notice.permission;
  });
  let variant = 'as-is', tone: AudioContext | null = null;
  function state(s: unknown) {
    const o = (s ?? {}) as { variant?: string; notifications?: string };
    if (o.variant) variant = o.variant;
    if (o.notifications) api.Notice.permission = o.notifications === 'granted' ? 'granted' : o.notifications === 'denied' ? 'denied' : 'default';
  }
  const w = win as unknown as Record<string, any>;
  w.Notification = api.Notice;
  const reg = w.ServiceWorkerRegistration?.prototype;
  if (reg) Object.assign(reg, { showNotification: api.showNotification, getNotifications: api.getNotifications });
  void call('state').then((s) => {
    state(s);
    // A fresh page never listens: a service still running is left from a page that is gone (a reload), so stop it.
    if ((s as { running?: boolean } | undefined)?.running && !prev.listening) void call('stop');
  });
  cap.addListener('Stratum', 'state', state);

  // Every packet the page's modem decodes (src/audio/modem.ts calls ggwave's global factory at the first Listen), as hex,
  // when it is decoded: before the app checks it, so other families' packets count too.
  const factory = w.ggwave_factory;
  if (typeof factory === 'function') {
    w.ggwave_factory = (...args: unknown[]) => factory(...args).then((g: any) => {
      const decode = g.decode;
      g.decode = (...a: unknown[]) => {
        const r = decode.apply(g, a);
        if (r?.length) void call('report', { packet: hex(r), at: Date.now() });
        return r;
      };
      return g;
    });
  }

  const doc = win.document, $ = (s: string) => doc.querySelector<HTMLElement>(s);
  const snap = (records: MutationRecord[] = []): Snap => {
    const b = $('#alertBanner');
    return {
      listening: $('#intro')?.hidden === true, // Listen hides its intro exactly while listening (screens/listen.ts draw())
      live: $('#gaugeBox')?.hidden === false, // and shows the gauge only while listening and not paused
      alert: b && alertOf({ hidden: b.hidden !== false, tier: b.dataset.tier ?? '', kind: b.dataset.kind ?? '', text: tidy($('#alertBannerText')?.textContent ?? '') }),
      pulse: Boolean(b?.classList.contains('again') && records.some((r) => r.target === b && r.attributeName === 'class')),
      reading: tidy(`${$('#tier')?.textContent ?? ''} / ${$('#dev')?.textContent ?? ''}`), // the Listen card's two lines
    };
  };
  let prev = snap(), stopAsked = false;
  new MutationObserver((records) => {
    const next = snap(records);
    for (const a of plan(prev, next)) {
      if (a.do === 'notify') void call('notify', { kind: a.kind, title: a.title, body: a.body });
      else if (a.do === 'reading') void call('report', { reading: a.reading, at: Date.now() });
      else void call(a.do);
      if (a.do === 'start' && variant === 'keepalive') tone ??= keepAlive();
      if (a.do === 'stop') { void tone?.close(); tone = null; }
    }
    if (stopAsked && next.live) { stopAsked = false; $('#listenBtn')?.click(); }
    prev = next;
  }).observe(doc, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'data-tier', 'data-kind'] });
  // The same reading again every 30 s while listening, so the run log can tell a steady card from a page that stopped
  // running (a frozen page reports nothing, and its rows stay blank).
  win.setInterval(() => { if (prev.listening) void call('report', { reading: snap().reading, at: Date.now() }); }, 30_000);

  // Stop in the listening notice: the page's own Stop, as if tapped, as soon as it is one (a paused page's button resumes).
  cap.addListener('Stratum', 'stopRequested', () => {
    if (prev.live) $('#listenBtn')?.click();
    else stopAsked = prev.listening;
  });
  doc.addEventListener('click', (e) => {
    if (e.isTrusted && (e.target as Element | null)?.closest?.('#listenBtn')) stopAsked = false; // the user's own tap wins
  }, true);
}

/** Starts the keep-alive tone (a WebView in this shell may play sound without a tap; the Listen tap came just before). */
function keepAlive() {
  const ctx = new AudioContext(), osc = new OscillatorNode(ctx, { frequency: TONE.hz });
  osc.connect(new GainNode(ctx, { gain: TONE.gain })).connect(ctx.destination);
  osc.start();
  return ctx;
}

const cap = (globalThis as { Capacitor?: Cap }).Capacitor;
if (typeof window !== 'undefined' && cap?.nativePromise) install(window, cap);
