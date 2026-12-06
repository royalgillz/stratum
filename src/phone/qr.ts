// QR codes on the phone: what a code holds, showing one (qrSvg) and scanning one with the camera (scanQr, where
// canScan). A QR holds plain text, never an address or a scheme, so a scan opens no page and nothing reaches the
// browser's history. Outside src/core.
import { hasIosAudio } from '../shared/platform.ts';
import { esc } from '../shared/tiercard.ts';
import { t } from './i18n.ts';

/** What a QR holds: a packet (P), a family code (F) or a site code (S), named by its first letter. */
export type QrKind = 'P' | 'F' | 'S';

/** The text a QR of each kind holds: its letter, a space, then the text. A packet: its typed code (PTEXT), which a scan
 *  feeds to the same path as Enter code. A family: the words' numbers. A site: the words' numbers and the place count,
 *  then one place name a line. */
export const qrText = {
  packet: (code: string) => `P ${code}`,
  family: (numbers: readonly number[]) => `F ${numbers.join(' ')}`,
  site: (numbers: readonly number[], places: number, names: readonly string[]) => [`S ${numbers.join(' ')} ${places}`, ...names].join('\n'),
};

/** How often the camera's picture is searched for a code while scanning, in ms (docs/params.md, assumption: true). */
export const SCAN_MS = 250;

/** The browser's barcode detector (the Shape Detection API), not in TypeScript's DOM types. */
interface Detector { detect(image: HTMLVideoElement): Promise<{ rawValue: string }[]> }
interface DetectorClass { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> }
const detector = () => (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;

let can: Promise<boolean> | undefined;
/** Whether this phone can scan a QR code, worked out once: a barcode detector that reads QR codes and a camera, and not
 *  an iPhone or iPad, whose Safari and app web views have no detector (not yet tested on an iPhone). Where it cannot,
 *  no Scan button shows: the typed code or words are the way in. */
export const canScan = () => (can ??= (async () => {
  const D = detector();
  if (!D || hasIosAudio() || !navigator.mediaDevices?.getUserMedia) return false;
  try { return (await D.getSupportedFormats()).includes('qr_code'); } catch { return false; }
})());

/** Scans one QR code of `kind`: the rear camera in a dialog with Cancel, its picture searched every SCAN_MS. Resolves
 *  to the text after the kind's letter and space, `wrong-kind` for a code of another kind (or not STRATUM's), or null
 *  on Cancel or when the page hides; the camera closes in every case, and nothing is stored. Rejects with the camera's
 *  error when it cannot open (refused, or none), for the caller to say so. Call it only where canScan(). */
export async function scanQr(kind: QrKind): Promise<string | 'wrong-kind' | null> {
  const D = detector();
  if (!D) return null;
  const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet scan';
  dlg.setAttribute('aria-labelledby', 'scanTitle');
  dlg.innerHTML = `<div class="sheet-head"><h2 id="scanTitle">${esc(t('shell.scan.title'))}</h2></div>
    <video muted playsinline></video><button type="button">${esc(t('shell.scan.cancel'))}</button>`;
  const video = dlg.querySelector('video')!, find = new D({ formats: ['qr_code'] });
  video.srcObject = camera;
  document.body.append(dlg);
  dlg.showModal();
  video.play().catch(() => {}); // muted: allowed without a further tap; a refusal only means no frames to search
  return new Promise((done) => {
    let timer: ReturnType<typeof setTimeout> | undefined, open = true;
    const finish = (v: string | 'wrong-kind' | null) => {
      if (!open) return;
      open = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', hidden);
      for (const track of camera.getTracks()) track.stop();
      dlg.close();
      dlg.remove();
      done(v);
    };
    const hidden = () => { if (document.hidden) finish(null); };
    document.addEventListener('visibilitychange', hidden);
    dlg.querySelector('button')!.onclick = () => finish(null);
    dlg.oncancel = (e) => { e.preventDefault(); finish(null); }; // Escape, or Android's back
    const look = async () => {
      try {
        const [code] = await find.detect(video);
        if (code) return finish(code.rawValue.startsWith(`${kind} `) ? code.rawValue.slice(2) : 'wrong-kind');
      } catch { /* no frame yet */ }
      if (open) timer = setTimeout(look, SCAN_MS);
    };
    timer = setTimeout(look, SCAN_MS);
  });
}

/** `text` as a QR code in inline SVG markup, dark on white in both themes; the caller sizes and names it. Placeholder
 *  until the encoder is written (lane 6C): a white square holding the text in `data-qr`. */
export const qrSvg = (text: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29" data-qr="${esc(text)}"><rect width="29" height="29" fill="#fff"/></svg>`;
