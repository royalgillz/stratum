// District 7 in 3D: a Canvas 2D isometric view of the snapshot the cross-sections draw, behind the page's Map | 3D
// switch. No dependency, no free camera: four fixed views a quarter turn apart. Everything that holds still (slabs,
// marks, labels) is drawn into an offscreen layer that is redrawn only when what it shows changes, so a frame that only
// moves the hum tier's pulse is one drawImage and a few strokes. The canvas is aria-hidden: the 2D map and the level
// table stay the accessible source. Pure helpers first (unit-tested in Node, iso.test.ts), the drawing after them.
// Outside src/core.
import type { Tier } from '../core/contracts.ts';
import { GLYPH } from '../shared/tiercard.ts';
import { say } from './district-text.ts';
import { lamp, type Cell } from './snapshot.ts';

export const VIEWS = 4;
// The 2:1 isometric: depth drawn at half its length, height at cos 30 degrees. In sector widths: a level every S, a
// slab T thick, a sector W wide (the rest is the gap between sectors), one sector deep.
const K = 0.5, M = Math.sqrt(3) / 2, S = 1.1, T = 0.22, W = 0.92;
const DRAG_PX = 160; // a sideways drag this long turns one view
const LETTERS = 'ABCD';

export interface Basis { c: number; s: number }
/** View `v` (any whole number, taken mod 4): the district turned 45 degrees plus v quarter turns about its middle. */
export function basis(v: number): Basis {
  const a = Math.PI / 4 + (((v % VIEWS) + VIEWS) % VIEWS) * (Math.PI / 2);
  return { c: Math.cos(a), s: Math.sin(a) };
}

/** A point (x along sectors A to D, 0 to 4; y across a level, 0 to 1; z up) in drawing units: right, down, and how
 *  near the viewer it is (larger is nearer). */
export function project(b: Basis, x: number, y: number, z: number): [number, number, number] {
  const X = x - 2, Y = y - 0.5, across = X * b.c - Y * b.s, depth = X * b.s + Y * b.c;
  return [across, depth * K - z * M, depth * M + z * K];
}

/** Level l's top (L1 on top of the stack). */
export const topOf = (l: number) => (3.5 - l) * S + T;

/** Whole views a sideways drag of `dx` px turns: to the nearest view, none for a short drag. */
export const dragTurns = (dx: number) => Math.round(dx / DRAG_PX) + 0; // + 0: no -0

/** What a static layer shows: the cells as the map prints them, the level picked, the surface line and the tier. */
export interface Scene { cells: Cell[]; tier: Tier; surface: string; level: number; demo: number }

/** Everything the static layer depends on, as one string: the layer is redrawn when, and only when, this changes. A
 *  snapshot that prints the same (a wet-bulb that moved but stays under the heat limit) keeps the layer. */
export function sceneKey(sc: Scene, view: number, w: number, h: number, theme: string) {
  const cells = sc.cells.map((c) => `${lamp(c)}${Math.round(c.served * 100)}${+c.hot}${+c.flooded}${+c.unsafe}${+c.medicine}`).join(',');
  return `${view % VIEWS}|${w}x${h}|${theme}|${sc.level}|${sc.demo}|${sc.surface}|${sc.tier}|${cells}`;
}

/** A layer redrawn only when its key changes: `draw` runs for a new key, never for the one it already holds. */
export function createLayer(draw: (key: string) => void) {
  let held: string | null = null;
  return (key: string) => (key === held ? false : (draw(key), (held = key), true));
}

/** Where on the canvas the drawing goes: units to px, and the origin. */
export interface Fit { u: number; ox: number; oy: number }
const PAD = { left: 36, right: 36, top: 30, bottom: 26 }; // px: level labels at the sides, the surface and grid lines

/** Fits the whole stack, its sector letters included, into a w x h px box. The four views share one fit, so a turn
 *  never resizes the drawing. */
export function fit(w: number, h: number): Fit {
  const b = basis(0), xs: number[] = [], ys: number[] = [];
  for (const x of [0, 4]) for (const y of [0, 1]) for (const z of [topOf(6) - T, topOf(1) + 0.9]) {
    const [r, d] = project(b, x, y, z);
    xs.push(r);
    ys.push(d);
  }
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const aw = w - PAD.left - PAD.right, ah = h - PAD.top - PAD.bottom;
  const u = Math.max(1, Math.min(aw / (x1 - x0), ah / (y1 - y0)));
  return { u, ox: PAD.left + (aw - u * (x1 - x0)) / 2 - u * x0, oy: PAD.top + (ah - u * (y1 - y0)) / 2 - u * y0 };
}

type Pt = [number, number];
/** A sector's top face on screen, kept for hit tests: s = (level - 1) * 4 + sector. */
export interface Face { s: number; pts: Pt[] }

/** The sector under a point, the nearest face first (the last drawn); -1 for none. */
export function hit(faces: readonly Face[], x: number, y: number): number {
  for (let i = faces.length - 1; i >= 0; i--) {
    const p = faces[i]!.pts, side = p.map(([ax, ay], k) => { const [bx, by] = p[(k + 1) % p.length]!; return Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax)); });
    if (side.every((v) => v >= 0) || side.every((v) => v <= 0)) return faces[i]!.s;
  }
  return -1;
}

// ---- Drawing: the browser part. ----

interface Colours { lit: string; dim: string; dark: string; fg: string; bg: string; muted: string; accent: string; water: string; AMBER: string; RED: string; font: string }
function colours(el: Element): Colours {
  const css = getComputedStyle(el), v = (n: string) => css.getPropertyValue(n).trim();
  return { lit: v('--lamp-on'), dim: v('--lamp-dim'), dark: v('--lamp-off'), fg: v('--fg'), bg: v('--bg'), muted: v('--muted'), accent: v('--accent'), water: v('--water'), AMBER: v('--amber'), RED: v('--red'), font: v('--font') || 'system-ui, sans-serif' };
}
// The 2D map's ink on each lamp (district.css): dark text on a lit sector, light on a trimmed or cut one.
const INK = { lit: '#111', dim: '#fff', dark: '#eee' } as const;

/** The level's outline at its top, a little outside the slabs: the hum tier's pulse. */
function ring(g: CanvasRenderingContext2D, P: (x: number, y: number, z: number) => Pt, l: number) {
  const z = topOf(l) + 0.01, e = 0.07;
  poly(g, [[-e, -e], [3 + W + e, -e], [3 + W + e, 1 + e], [-e, 1 + e]].map(([x, y]) => P(x!, y!, z)));
}
function poly(g: CanvasRenderingContext2D, pts: Pt[]) {
  g.beginPath();
  pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

/** Draws one scene, deepest level first and far to near within a level, and returns the top faces in drawing order. */
function paint(g: CanvasRenderingContext2D, sc: Scene, view: number, w: number, h: number, col: Colours, still: boolean): Face[] {
  const b = basis(view), f = fit(w, h), u = f.u;
  const P = (x: number, y: number, z: number): Pt => { const [r, d] = project(b, x, y, z); return [f.ox + u * r, f.oy + u * d]; };
  const near = (x: number, y: number) => project(b, x, y, 0)[2];
  const px = Math.round(Math.max(12, Math.min(15, 0.2 * u))); // the 2D map's rule: text at least 12 px
  const font = (weight: number, size = px) => `${weight} ${size}px ${col.font}`;
  const text = (s: string, [x, y]: Pt, fill: string, align: CanvasTextAlign = 'center') => {
    g.fillStyle = fill;
    g.textAlign = align;
    g.fillText(s, x, y);
  };
  g.clearRect(0, 0, w, h);
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const faces: Face[] = [];

  for (let l = 6; l >= 1; l--) {
    const z1 = topOf(l), z0 = z1 - T;
    const order = [0, 1, 2, 3].sort((a, c) => near(a + W / 2, 0.5) - near(c + W / 2, 0.5));
    for (const k of order) {
      const s = (l - 1) * 4 + k, c = sc.cells[s]!, state = lamp(c), x0 = k, x1 = k + W;
      // The two sides that face the viewer (an outward normal with a positive near part), shaded below the top.
      const sides: [number, number, Pt[]][] = [
        [0, -1, [[x0, 0], [x1, 0]]], [0, 1, [[x1, 1], [x0, 1]]], [-1, 0, [[x0, 1], [x0, 0]]], [1, 0, [[x1, 0], [x1, 1]]],
      ];
      for (const [nx, ny, [[ax, ay], [bx, by]]] of sides) {
        const toward = nx * b.s + ny * b.c;
        if (toward <= 0) continue;
        poly(g, [P(ax, ay, z0), P(bx, by, z0), P(bx, by, z1), P(ax, ay, z1)]);
        g.fillStyle = col[state];
        g.fill();
        g.fillStyle = `rgb(0 0 0 / ${nx ? 0.38 : 0.24})`;
        g.fill();
        g.strokeStyle = '#888';
        g.lineWidth = 1;
        g.stroke();
      }
      const top: Pt[] = [P(x0, 0, z1), P(x1, 0, z1), P(x1, 1, z1), P(x0, 1, z1)];
      poly(g, top);
      g.fillStyle = col[state];
      g.fill();
      if (c.flooded) { g.fillStyle = col.water; g.globalAlpha = 0.45; g.fill(); g.globalAlpha = 1; }
      g.strokeStyle = '#888'; // 3:1 on both page colours, as on the 2D map
      g.lineWidth = state === 'dark' ? 2 : 1;
      g.stroke();
      if (s === sc.demo) { // the demo square: ink outside, a page-colour ring inside, as on the 2D map
        g.strokeStyle = col.fg; g.lineWidth = 4; g.stroke();
        g.strokeStyle = col.bg; g.lineWidth = 1.5; g.stroke();
      }
      faces.push({ s, pts: top });
      // The cell's words as the map prints them, upright at the face's middle: the share served when not full, the star,
      // and the letters H, F, M and W (unsafe water: the 2D map's tap, its letter W in high-contrast mode).
      const [cx, cy] = P(k + W / 2, 0.5, z1);
      const line1 = `${s === sc.demo ? '★ ' : ''}${state === 'lit' ? '' : `${Math.round(c.served * 100)}%`}`.trim();
      const marks = [c.hot && 'H', c.flooded && 'F', c.medicine && 'M', c.unsafe && 'W'].filter(Boolean).join(' ');
      g.font = font(700);
      const lines = [line1, marks].filter(Boolean);
      lines.forEach((t, i) => text(t, [cx, cy + (i - (lines.length - 1) / 2) * (px + 1)], INK[state]));
    }
    if (sc.level === l) { ring(g, P, l); g.strokeStyle = col.accent; g.lineWidth = 3; g.stroke(); } // the level picked, as one outline
    // The level's name beside its leftmost end
    const ends = [P(0, 0, z1 - T / 2), P(0, 1, z1 - T / 2), P(4 - (1 - W), 0, z1 - T / 2), P(4 - (1 - W), 1, z1 - T / 2)];
    const left = ends.reduce((a, e) => (e[0] < a[0] ? e : a));
    g.font = font(700);
    text(`L${l}`, [left[0] - 8, left[1]], col.muted, 'right');
    if (still && (sc.tier === 'AMBER' || sc.tier === 'RED')) { // reduced motion: the pulse holds still
      ring(g, P, l);
      g.strokeStyle = col[sc.tier];
      g.lineWidth = 3;
      g.stroke();
    }
  }
  // Sector letters above the top level, at each sector's middle
  g.font = font(700);
  for (let k = 0; k < 4; k++) text(LETTERS[k]!, P(k + W / 2, 0.5, topOf(1) + 0.75), col.muted);
  // The surface line top left, SIMULATED top right, the grid's tier bottom left
  g.font = font(700);
  text(sc.surface, [8, 14], col.fg, 'left');
  g.font = font(700, 12);
  const tag = say('iso.sim'), tw = g.measureText(tag).width + 14;
  g.setLineDash([3, 2]);
  g.strokeStyle = col.fg;
  g.lineWidth = 1;
  g.beginPath();
  g.roundRect(w - tw - 6, 5, tw, 18, 9);
  g.stroke();
  g.setLineDash([]);
  text(tag, [w - 6 - tw / 2, 14], col.fg);
  g.font = font(700);
  text(say('iso.grid', { glyph: GLYPH[sc.tier as keyof typeof GLYPH] ?? '', tier: sc.tier }), [8, h - 12], sc.tier === 'AMBER' || sc.tier === 'RED' ? col[sc.tier] : col.fg, 'left');
  return faces;
}

/**
 * The 3D view over a set of canvases (one per rule), turned together. `draw` hands it the scenes; it paints only while
 * shown, redraws a static layer only when its key changes, and runs a frame loop only while the hum tier pulses (AMBER
 * or RED), the page is visible and motion is allowed. Under reduced motion every frame is static.
 */
export function createIso(canvases: HTMLCanvasElement[]) {
  let view = 0, on = false, frames = 0, builds = 0, raf = 0, scenes: Scene[] = [];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)');
  const layers = canvases.map((cv, i) => {
    const off = document.createElement('canvas'), size = { w: 0, h: 0, dpr: 1 };
    const L = { cv, off, size, seen: true, faces: [] as Face[], f: fit(1, 1), layer: createLayer(() => {
      builds++;
      off.width = cv.width;
      off.height = cv.height;
      const g = off.getContext('2d')!;
      g.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      L.faces = paint(g, scenes[i]!, view, size.w, size.h, colours(cv), reduce.matches);
      L.f = fit(size.w, size.h);
    }) };
    return L;
  });
  const pulsing = () => !reduce.matches && scenes.some((s) => s.tier === 'AMBER' || s.tier === 'RED');
  const animating = () => on && document.visibilityState === 'visible' && pulsing();

  function frame(t: number) {
    frames++;
    layers.forEach((L, i) => {
      const sc = scenes[i], sz = L.size;
      if (!sc || !L.cv.clientWidth) return;
      sz.w = L.cv.clientWidth;
      sz.h = L.cv.clientHeight;
      // A phone's two full-size canvases repainted every pulse frame cost most of its frame budget: 1.5 there, 2 wider.
      sz.dpr = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.5 : 2);
      const pw = Math.round(sz.w * sz.dpr), ph = Math.round(sz.h * sz.dpr);
      if (L.cv.width !== pw || L.cv.height !== ph) { L.cv.width = pw; L.cv.height = ph; }
      L.layer(sceneKey(sc, view, pw, ph, `${dark.matches}${reduce.matches}`));
      if (!L.seen && animating()) return; // scrolled out of view while the pulse runs: painted by the frame after it comes back
      const g = L.cv.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, pw, ph);
      g.drawImage(L.off, 0, 0);
      if (reduce.matches || (sc.tier !== 'AMBER' && sc.tier !== 'RED')) return;
      // The hum's pulse runs down the levels, 0.13 s apart, once every 1.6 s, in the tier's colour.
      const b = basis(view), { u, ox, oy } = L.f, col = colours(L.cv);
      const P = (x: number, y: number, z: number): Pt => { const [r, d] = project(b, x, y, z); return [ox + u * r, oy + u * d]; };
      g.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0);
      for (let l = 1; l <= 6; l++) {
        const k = ((((t / 1000 - l * 0.13) % 1.6) + 1.6) % 1.6) / 1.6, a = k < 0.25 ? k / 0.25 : 1 - (k - 0.25) / 0.75;
        ring(g, P, l);
        g.globalAlpha = a;
        g.strokeStyle = col[sc.tier];
        g.lineWidth = 3;
        g.stroke();
        g.globalAlpha = 1;
      }
    });
  }
  function loop(t: number) {
    raf = 0;
    if (!on || document.visibilityState !== 'visible') return;
    frame(t);
    if (animating()) raf = requestAnimationFrame(loop);
  }
  /** One frame soon, and the loop after it if something moves. */
  const kick = () => { if (on && !raf) raf = requestAnimationFrame(loop); };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? kick() : stop()));
  for (const q of [reduce, dark]) q.addEventListener('change', kick);
  const sized = new ResizeObserver(kick);
  canvases.forEach((cv) => sized.observe(cv));
  // No frame of its own: while the pulse runs, the next frame paints a canvas that comes back; otherwise every frame
  // paints every canvas, so a still view keeps one frame per change.
  const inView = new IntersectionObserver((es) => {
    for (const e of es) { const L = layers.find((x) => x.cv === e.target); if (L) L.seen = e.isIntersecting; }
  });
  canvases.forEach((cv) => inView.observe(cv));

  return {
    /** Which of the four views shows, 0 to 3. */
    get view() { return view; },
    /** Frames painted so far (a test seam: a still view paints no more). */
    get frames() { return frames; },
    /** Static layers redrawn so far, one per canvas for each change it shows (a test seam). */
    get builds() { return builds; },
    show(yes: boolean) { on = yes; if (yes) kick(); else stop(); },
    draw(next: Scene[]) { scenes = next; kick(); },
    turn(d: number) { view = (((view + d) % VIEWS) + VIEWS) % VIEWS; kick(); },
    /** The sector under a point of canvas `i`, in CSS px from its top left; -1 for none. */
    at: (i: number, x: number, y: number) => hit(layers[i]?.faces ?? [], x, y),
  };
}
