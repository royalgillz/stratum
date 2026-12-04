import tapUrl from './tap.worklet.js?url&no-inline';

/**
 * Opens one microphone stream with all browser processing off (project sound rule) and feeds
 * raw blocks to onBlock. One stream serves both the tracker and the packet decoder.
 * Returns its track (for its mute and ended events) and `close`, which stops it so the microphone can be opened again.
 */
export async function openMic(ctx: AudioContext, onBlock: (x: Float32Array) => void, analyser?: AnalyserNode) {
  const stream = await navigator.mediaDevices.getUserMedia({
    // Here, not through applyConstraints later: on iOS 27.0.1 a change through applyConstraints read back but changed
    // nothing (WebKit bug 326286). What the browser kept is in the track's settings (app.ts micReport).
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  try {
    // The worklet file is fetched only now; if it is gone (this tab runs a build that has since been replaced), only a reload helps.
    await ctx.audioWorklet.addModule(tapUrl).catch(() => { throw new DOMException('STRATUM was updated: reload the page to listen.', 'ReloadError'); });
    await ctx.resume();
    const node = new AudioWorkletNode(ctx, 'tap');
    node.port.onmessage = (e) => onBlock(e.data);
    const source = ctx.createMediaStreamSource(stream);
    source.connect(node).connect(ctx.destination); // node outputs silence
    if (analyser) source.connect(analyser); // the fan watch reads the same stream
    const track = stream.getAudioTracks()[0];
    return { track, close() { node.port.onmessage = null; source.disconnect(); node.disconnect(); stop(); } };
  } catch (e) {
    stop(); // a failed open must not leave the microphone live
    throw e;
  }
}

/**
 * Holds back digital silence (every sample under one 16-bit step) until it is known what it is. Under 2 s, a
 * dropout: passed on, in order, with the next block that has sound. 2 s or more: the microphone is silenced
 * (Android gives a page in the background only silence), so it is dropped and `silent` is true until sound
 * returns. The hum tracker is fed what this passes on: a dropout under 2 s reaches it and can read as NO HUM.
 */
export function silenceGate(sampleRate: number) {
  const limit = 2 * sampleRate;
  let held: Float32Array[] = [], quiet = 0; // samples since the last one at or above one step
  return {
    get silent() { return quiet >= limit; },
    /** The blocks to pass on now: none while silence is held or dropped. */
    push(x: Float32Array): Float32Array[] {
      let i = x.length;
      while (i > 0 && Math.abs(x[i - 1]) < 2 ** -15) i--;
      if (i === 0) {
        quiet += x.length;
        if (quiet < limit) held.push(x);
        else held = [];
        return [];
      }
      const out = quiet < limit ? [...held, x] : [x];
      held = [];
      quiet = x.length - i;
      return out;
    },
  };
}

/**
 * Block-average decimator to about 8 kHz for the tracker: 6x less work at 48 kHz, and the
 * 800 Hz hum is far below the new Nyquist. Packet chirps (1.9–6.3 kHz) alias to 1.7–4 kHz,
 * clear of the 795–805 Hz band.
 */
export function decimator(sampleRate: number) {
  const factor = Math.max(1, Math.floor(sampleRate / 8000));
  let acc = 0, count = 0;
  return {
    rate: sampleRate / factor,
    push(x: Float32Array): Float32Array {
      const out = new Float32Array(Math.floor((count + x.length) / factor));
      let o = 0;
      for (const v of x) {
        acc += v;
        if (++count === factor) {
          out[o++] = acc / factor;
          acc = 0;
          count = 0;
        }
      }
      return out;
    },
  };
}

/**
 * FFT bins of the fan band (docs/intent/air/fan-design.md): 150 to 1,700 Hz, below the packet band,
 * leaving out 4 bins each side of every multiple of 400 Hz so the in-world hum is not counted as fan.
 * The analyser's Blackman window spreads a tone over about ±3 bins, so a narrower notch lets the hum in.
 */
export function fanBins(sampleRate: number, fftSize: number): number[] {
  const hz = sampleRate / fftSize, bins: number[] = [];
  for (let k = Math.ceil(150 / hz); k * hz <= 1700; k++) if (Math.abs(k * hz - 400 * Math.round((k * hz) / 400)) > 4 * hz) bins.push(k);
  return bins;
}

/** Total power of those bins in dB, from an analyser's dB-per-bin spectrum; -Infinity on digital silence. */
export const bandDb = (spectrum: Float32Array, bins: number[]) => 10 * Math.log10(bins.reduce((sum, k) => sum + 10 ** (spectrum[k] / 10), 0));
