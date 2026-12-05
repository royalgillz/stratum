// ggwave 0.4.0 adapter: bytes to sound and back. The library loads as a classic script
// (public/vendor/ggwave/ggwave.js) that defines the global ggwave_factory.

declare const ggwave_factory: () => Promise<any>;

// Samples per decode call: ggwave's 1,024-sample frame. At 44.1 kHz (what iPhones report) ggwave decodes nothing fed
// 1,024 or 2,048 at a time, so there it takes 4,096 (about 93 ms); every other rate keeps 1,024 (audio.test.ts).
const FRAME = 1024, FRAME_44K = 4096;
const VOLUME = 50;

/** Air time of `len` bytes in ms: the length of the sound the modem plays for them at `sampleRate`. */
export async function airTimeMs(len: number, sampleRate = 48000) {
  return ((await createModem(sampleRate)).encode(new Uint8Array(len)).length / sampleRate) * 1000;
}

export async function createModem(sampleRate: number) {
  const g = await ggwave_factory();
  g.disableLog();
  const params = g.getDefaultParameters();
  params.sampleRateInp = sampleRate;
  params.sampleRateOut = sampleRate;
  const inst = g.init(params);
  const size = sampleRate === 44100 ? FRAME_44K : FRAME;
  const frame = new Float32Array(size);
  let k = 0;

  return {
    /** Float32 samples for the bytes, copied out of wasm memory. */
    encode(bytes: Uint8Array): Float32Array {
      const w: Int8Array = g.encode(inst, bytes, g.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FAST, VOLUME);
      return new Float32Array(w.buffer.slice(w.byteOffset, w.byteOffset + w.length));
    },
    /** Feed microphone samples of any block size; returns the bytes of each packet completed. */
    receive(x: Float32Array): Uint8Array[] {
      const got: Uint8Array[] = [];
      for (let i = 0; i < x.length; ) {
        const n = Math.min(size - k, x.length - i);
        frame.set(x.subarray(i, i + n), k);
        k += n;
        i += n;
        if (k < size) break;
        k = 0;
        const r: Int8Array = g.decode(inst, new Int8Array(frame.buffer));
        if (r.length) got.push(new Uint8Array(r)); // wraps -56 to 200 and copies out of wasm memory
      }
      return got;
    },
  };
}
