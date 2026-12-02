// Device bench: run steps in cpu-bench.html. Times the shipped receive path and PBKDF2 on this device.
import { decimator } from '../src/audio/mic.ts';
import { createModem } from '../src/audio/modem.ts';
import { createTracker } from '../src/core/tracker/tracker.ts';
import { save, stamp } from './save.ts';

const RATE = 48_000, BLOCKS = [128, 2048]; // the worklet's quantum, and the batched size
const COUNTS = [100_000, 310_000, 600_000, 1_000_000]; // PBKDF2 candidates for packet v4's key setup
const WORDS = 'abandon ability able about above absent absorb abstract'; // test words, eight as for a new family
const $ = (id: string) => document.getElementById(id)!;
const device = `${navigator.userAgent}; cores ${navigator.hardwareConcurrency}; memory ${(navigator as { deviceMemory?: number }).deviceMemory ?? '?'} GB`;
const rows = ['test,setting,run,ms,per_unit,device'];
const pause = () => new Promise((r) => setTimeout(r, 50)); // lets the page draw between runs

function audio(secs: number) {
  const x = new Float32Array(secs * RATE);
  for (let i = 0; i < x.length; i++) x[i] = 0.05 * Math.sin((2 * Math.PI * 800 * i) / RATE) + 0.01 * (2 * Math.random() - 1);
  return x;
}

function time(feed: (b: Float32Array) => unknown, x: Float32Array, block: number) {
  const t0 = performance.now();
  for (let i = 0; i < x.length; i += block) feed(x.subarray(i, i + block));
  return performance.now() - t0;
}

function log(test: string, setting: string, run: number, ms: number, perUnit: number, unit: string) {
  rows.push(`${test},${setting},${run},${ms.toFixed(1)},${perUnit.toFixed(2)},"${device.replaceAll('"', '""')}"`);
  $('out').textContent += `${test} ${setting}, run ${run}: ${ms.toFixed(0)} ms, ${perUnit.toFixed(2)} ${unit}\n`;
}

const modem = await createModem(RATE);
$('status').textContent = 'Ready. Tap Run.';

$('run').onclick = async () => {
  const secs = Number((($('secs') as HTMLInputElement).value)) || 20, runs = Number((($('runs') as HTMLInputElement).value)) || 3;
  ($('run') as HTMLButtonElement).disabled = true;
  $('out').textContent = `${device}\n${secs} s of audio at ${RATE} Hz\n`;
  const x = audio(secs);
  for (let run = 1; run <= runs; run++) {
    for (const block of BLOCKS) {
      $('status').textContent = `Run ${run} of ${runs}: tracker and ggwave, blocks of ${block}...`;
      await pause();
      const dec = decimator(RATE), tracker = createTracker({ sampleRate: dec.rate, label: 'LIVE' });
      const tms = time((b) => tracker.push(dec.push(b)), x, block);
      log('tracker', `block ${block}`, run, tms, tms / secs, 'ms per s of audio');
      const gms = time((b) => modem.receive(b), x, block);
      log('ggwave', `block ${block}`, run, gms, gms / secs, 'ms per s of audio');
    }
    for (const n of COUNTS) {
      $('status').textContent = `Run ${run} of ${runs}: PBKDF2, ${n.toLocaleString('en-GB')} iterations...`;
      await pause();
      const t0 = performance.now();
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(WORDS), 'PBKDF2', false, ['deriveBits']);
      await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('STRATUM-v4'), iterations: n }, base, 256);
      const ms = performance.now() - t0;
      log('pbkdf2', `${n} iterations`, run, ms, (ms * 100_000) / n, 'ms per 100,000 iterations');
    }
  }
  $('status').textContent = 'Done. Tap Save CSV.';
  ($('run') as HTMLButtonElement).disabled = false;
  ($('save') as HTMLButtonElement).disabled = false;
};
$('save').onclick = () => save(`cpu-bench-${stamp()}.csv`, rows.join('\n'));
