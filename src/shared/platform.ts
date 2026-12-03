// What this browser can do, asked of the browser itself, for the phone app, District 7 and judge mode. Never the user
// agent: an iPhone's reports a frozen version, and a page cannot tell a phone from a tablet by it. Outside src/core.

/** `navigator.audioSession` (WebKit only; not yet in TypeScript's DOM types). */
interface AudioSession { type: string }
type Nav = Navigator & { audioSession?: AudioSession };
type Win = { Capacitor?: { isNativePlatform?: () => boolean } };

/** The phone can buzz (no iPhone browser can). */
export const canVibrate = () => 'vibrate' in navigator;
/** The browser can show a notification (on an iPhone, only the Home Screen app). */
export const canNotify = () => typeof Notification !== 'undefined';
/** WebKit's audio session, which sets how the iPhone treats this page's sound. */
export const hasAudioSession = () => 'audioSession' in navigator;
/** The screen can be kept on. */
export const canWakeLock = () => 'wakeLock' in navigator;
/** The share sheet takes a file, so a CSV can go to Files, Mail or another app. */
export const canShareFiles = () => navigator.canShare?.({ files: [new File([''], 'x.csv', { type: 'text/csv' })] }) ?? false;
/** A service worker can keep the offline copy. */
export const hasServiceWorker = () => 'serviceWorker' in navigator;
/** The native app's shell runs this page. */
export const isNative = () => (window as unknown as Win).Capacitor?.isNativePlatform?.() === true;
/** Opened from the Home Screen (or installed): an installed iOS app reads as `fullscreen`, not `standalone`. */
export const isStandalone = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
/** An iPhone or iPad browser, a tab or the Home Screen app: WebKit's audio session on a touch screen, not the native app. */
export const isIphoneWeb = () => hasAudioSession() && navigator.maxTouchPoints > 0 && !isNative();

/** Sets the audio session type (`playback` to play through the Silent switch, `auto` to let the microphone open);
 *  does nothing where there is no audio session. */
export function setAudioType(type: 'auto' | 'playback' | 'play-and-record' | 'ambient' | 'transient' | 'transient-solo') {
  const session = (navigator as Nav).audioSession;
  if (session) session.type = type;
}

/** Saves a CSV file: through the share sheet where it takes files (an iPhone has no Downloads folder to open), else as
 *  a download. A share the user closes is done; any other refusal falls back to the download. */
export async function saveCsv(name: string, text: string) {
  const file = new File([text], name, { type: 'text/csv' });
  if (canShareFiles()) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
