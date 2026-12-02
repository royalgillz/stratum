// Passes raw microphone samples to the main thread in blocks of 2,048 (about 43 ms at 48 kHz), not one
// message per 128-sample render quantum: 23 wake-ups a second instead of 375, the same samples in the same order.
const SIZE = 2048;
class Tap extends AudioWorkletProcessor {
  buf = new Float32Array(SIZE);
  n = 0;
  process(inputs) {
    const ch = inputs[0][0];
    for (let i = 0; ch && i < ch.length; ) {
      const k = Math.min(ch.length - i, SIZE - this.n);
      this.buf.set(ch.subarray(i, i + k), this.n);
      this.n += k;
      i += k;
      if (this.n === SIZE) {
        this.port.postMessage(this.buf, [this.buf.buffer]); // handed over, not copied
        this.buf = new Float32Array(SIZE);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('tap', Tap);
