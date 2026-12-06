// A QR code encoder written by hand (no dependency, D-24), after ISO/IEC 18004:2015: the text as UTF-8 in byte mode,
// error correction level M, the smallest version (1 to 40) that holds it, Reed-Solomon codewords interleaved by block,
// the mask with the lowest penalty, and the format and version information. It only draws codes: reading one is the
// browser's barcode detector's job (D-39). DOM-free, so the tests and the e2e specs import it. Outside src/core.

/** Level M, versions 1 to 40 (ISO/IEC 18004 Table 9): error correction codewords per block, and how many blocks. */
const EC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
/** Level M's two bits in the format information. */
const LEVEL_M = 0b00;

/** Codewords a version holds, data and error correction: its modules less the function patterns, over 8. */
function codewords(v: number) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (v >= 7) n -= 36;
  }
  return n >> 3;
}
/** Data codewords at level M. */
export const dataCodewords = (v: number) => codewords(v) - EC_PER_BLOCK[v - 1] * BLOCKS[v - 1];

/** The rows and columns that hold alignment patterns' centres. */
export function alignment(v: number) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2, last = 4 * v + 10;
  const step = v === 32 ? 26 : Math.ceil((last - 6) / (n - 1) / 2) * 2;
  return [6, ...Array.from({ length: n - 1 }, (_, i) => last - (n - 2 - i) * step)];
}

// GF(256) with the polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d), for Reed-Solomon.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++, x = x & 128 ? (x << 1) ^ 0x11d : x << 1) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; }
const gmul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** The `n` Reed-Solomon codewords of `data`: the remainder of data x^n divided by the product of (x - 2^i), i < n. */
export function reedSolomon(data: readonly number[], n: number) {
  let g = [1];
  for (let i = 0; i < n; i++) g = [...g, 0].map((c, j) => c ^ (j ? gmul(g[j - 1], EXP[i]) : 0));
  const r = new Array<number>(n).fill(0);
  for (const d of data) {
    const f = d ^ r.shift()!;
    r.push(0);
    for (let j = 0; j < n; j++) r[j] ^= gmul(g[j + 1], f);
  }
  return r;
}

/** `value`, then its BCH remainder by `poly` of degree `deg` (format and version information). */
export function bch(value: number, poly: number, deg: number) {
  let r = value << deg;
  for (let i = 31 - Math.clz32(r); i >= deg; i--) if ((r >> i) & 1) r ^= poly << (i - deg);
  return (value << deg) | r;
}
/** The 15 format bits for level M and `mask`. */
export const formatBits = (mask: number) => bch((LEVEL_M << 3) | mask, 0x537, 10) ^ 0x5412;
/** The 18 version bits (versions 7 and up). */
export const versionBits = (v: number) => bch(v, 0x1f25, 12);

/** The eight masks: a module at column x, row y is flipped where its mask is true. */
const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** The penalty of a finished symbol (ISO/IEC 18004:2015 7.8.3): runs of five or more, 2 x 2 blocks, finder-like
 *  1:1:3:1:1 patterns with four light modules on a side (outside the symbol counts as light), and the dark share. */
export function penalty(m: readonly boolean[][]) {
  const n = m.length, lines = [...m, ...m.map((_, x) => m.map((row) => row[x]))];
  let p = 0;
  for (const line of lines) {
    for (let i = 0, run = 1; i < n; i++, run++) {
      if (i + 1 < n && line[i + 1] === line[i]) continue;
      if (run >= 5) p += run - 2;
      run = 0;
    }
    const light = (from: number, to: number) => line.slice(Math.max(from, 0), Math.max(to, 0)).every((d) => !d);
    for (let i = 0; i + 7 <= n; i++) {
      const core = line[i] && !line[i + 1] && line[i + 2] && line[i + 3] && line[i + 4] && !line[i + 5] && line[i + 6];
      if (core && (light(i - 4, i) || light(i + 7, i + 11))) p += 40;
    }
  }
  for (let y = 0; y + 1 < n; y++) {
    for (let x = 0; x + 1 < n; x++) {
      const c = m[y][x];
      if (m[y][x + 1] === c && m[y + 1][x] === c && m[y + 1][x + 1] === c) p += 3;
    }
  }
  const dark = m.flat().filter(Boolean).length;
  return p + 10 * Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n));
}

/** `text` in byte mode (UTF-8) at the smallest version that holds it: the version and its data codewords (the mode,
 *  the byte count, the bytes, a terminator of up to four 0 bits, 0 bits to the byte, then pad codewords 0xec and 0x11
 *  in turn). A RangeError past version 40's 2,331 bytes. */
export function dataWords(text: string) {
  const data = new TextEncoder().encode(text);
  let v = 1;
  while (v <= 40 && 4 + (v < 10 ? 8 : 16) + 8 * data.length > 8 * dataCodewords(v)) v++;
  if (v > 40) throw new RangeError(`${data.length} bytes are too many for a QR code`);
  const bits: number[] = [], cap = 8 * dataCodewords(v);
  const put = (x: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((x >>> i) & 1); };
  put(0b0100, 4);
  put(data.length, v < 10 ? 8 : 16);
  for (const b of data) put(b, 8);
  put(0, Math.min(4, cap - bits.length));
  put(0, -bits.length & 7);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  return { version: v, words: Array.from({ length: cap / 8 }, (_, i) => bits.slice(8 * i, 8 * i + 8).reduce((a, b) => (a << 1) | b, 0)) };
}

/** `text` as a QR code's modules, row by row (true: dark), without the quiet zone. */
export function qrModules(text: string) {
  const { version, words } = dataWords(text);
  return symbol(version, words);
}

/** The symbol of version `v` holding the data codewords `words`, with the mask of lowest penalty. */
export function symbol(v: number, words: readonly number[]): boolean[][] {
  // Blocks: the shorter ones first; data codewords interleaved, then error correction codewords.
  const nb = BLOCKS[v - 1], ec = EC_PER_BLOCK[v - 1], total = codewords(v), short = Math.floor(total / nb) - ec;
  const blocks: number[][] = [];
  for (let i = 0, at = 0; i < nb; i++) {
    const len = short + (i >= nb - (total % nb) ? 1 : 0);
    blocks.push(words.slice(at, (at += len)));
  }
  const ecs = blocks.map((b) => reedSolomon(b, ec)), stream: number[] = [];
  for (let i = 0; i <= short; i++) for (const b of blocks) if (i < b.length) stream.push(b[i]);
  for (let i = 0; i < ec; i++) for (const e of ecs) stream.push(e[i]);

  // Function patterns: finders with their separators, timing, alignment, the dark module, format and version areas.
  const size = 17 + 4 * v, dark = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed = dark.map((row) => row.map(() => false));
  const set = (x: number, y: number, on: boolean) => { dark[y][x] = on; fixed[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    }
  }
  const at = alignment(v), far = size - 7;
  for (const ay of at) {
    for (const ax of at) {
      if ((ax === 6 && (ay === 6 || ay === far)) || (ax === far && ay === 6)) continue; // the three under the finders
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  const format = (k: number) => {
    const f = formatBits(k), bit = (i: number) => ((f >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true); // the dark module
  };
  format(0); // reserves the area; each mask draws its own below
  if (v >= 7) {
    const vb = versionBits(v);
    for (let i = 0; i < 18; i++) {
      const on = ((vb >> i) & 1) === 1, a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, on);
      set(b, a, on);
    }
  }

  // The codewords, most significant bit first, up and down two columns at a time from the bottom right, skipping the
  // vertical timing column; the remainder bits stay light.
  for (let right = size - 1, i = 0; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (fixed[y][x] || i >= stream.length * 8) continue;
        dark[y][x] = ((stream[i >> 3] >> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }

  const masked = (k: number) => {
    format(k);
    return dark.map((row, y) => row.map((d, x) => (fixed[y][x] ? d : d !== MASKS[k](x, y))));
  };
  let best = masked(0), low = penalty(best);
  for (let k = 1; k < 8; k++) {
    const m = masked(k), p = penalty(m);
    if (p < low) [best, low] = [m, p];
  }
  return best;
}

/** `text` as a QR code in inline SVG markup: the dark modules as one black path on a white square, with the four-module
 *  quiet zone. Colours are `fill` attributes, never a style attribute or a `data:` image, which the page's CSP blocks;
 *  dark on white in both themes. The caller sizes and names it. */
export function qrSvg(text: string) {
  const m = qrModules(text), n = m.length + 8;
  let d = '';
  m.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let run = 1;
      while (row[x + run]) run++;
      d += `M${x + 4} ${y + 4}h${run}v1h-${run}z`;
      x += run;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path fill="#000" d="${d}"/></svg>`;
}
