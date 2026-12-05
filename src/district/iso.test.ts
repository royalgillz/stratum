// The 3D view's pure part: the projection, the four views, the drag rule, the hit test, and the static layer that is
// redrawn only when what it shows changes (iso.ts).
import { describe, expect, it } from 'vitest';
import type { Cell } from './snapshot.ts';
import { basis, createLayer, dragTurns, fit, hit, project, sceneKey, topOf, VIEWS, type Scene } from './iso.ts';

const cell = (o: Partial<Cell> = {}): Cell => ({ served: 1, wetBulb: 22, hot: false, sump: 0, flooded: false, unsafe: false, medicine: false, food: 5, people: 500, ...o });
const scene = (o: Partial<Scene> = {}): Scene => ({ cells: Array.from({ length: 24 }, () => cell()), tier: 'GREEN', surface: 'Surface: sealed', level: 0, demo: 17, ...o });
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 9);

describe('projection', () => {
  it('puts the middle of the district at the origin in every view, and draws up as up the screen', () => {
    for (let v = 0; v < VIEWS; v++) {
      const [r, d, n] = project(basis(v), 2, 0.5, 0);
      close(r, 0); close(d, 0); close(n, 0);
      const [, up] = project(basis(v), 2, 0.5, 1);
      expect(up).toBeLessThan(0); // higher is further up the screen
    }
  });

  it('turns a quarter per view, and the fifth view is the first', () => {
    const at = (v: number) => project(basis(v), 4, 0.5, 0);
    for (let v = 0; v < VIEWS; v++) {
      const [r0, , n0] = at(v), [r1, , n1] = at(v + 1);
      close(r0 * r0 + n0 * n0, r1 * r1 + n1 * n1); // the same point, the same distance from the middle
      expect(Math.abs(r0 - r1) + Math.abs(n0 - n1)).toBeGreaterThan(1); // but somewhere else on screen
    }
    expect(at(VIEWS)).toEqual(at(0));
    expect(at(-1)).toEqual(at(3));
  });

  it('keeps each level above the one below it, with room between them', () => {
    for (let l = 1; l < 6; l++) expect(topOf(l) - topOf(l + 1)).toBeGreaterThan(0.5);
  });

  it('fits the whole stack inside the box in every view, at any size', () => {
    for (const [w, h] of [[476, 360], [320, 384], [160, 192]]) {
      const f = fit(w!, h!);
      for (let v = 0; v < VIEWS; v++) {
        for (const x of [0, 4]) for (const y of [0, 1]) for (const l of [1, 6]) for (const z of [topOf(l), topOf(l) - 0.22]) {
          const [r, d] = project(basis(v), x, y, z), px = f.ox + f.u * r, py = f.oy + f.u * d;
          expect(px).toBeGreaterThanOrEqual(0);
          expect(px).toBeLessThanOrEqual(w!);
          expect(py).toBeGreaterThanOrEqual(0);
          expect(py).toBeLessThanOrEqual(h!);
        }
      }
    }
  });
});

describe('turning', () => {
  it('turns a drag to the nearest view: a short drag turns nothing, a long one turns once per view it passes', () => {
    expect(dragTurns(0)).toBe(0);
    expect(dragTurns(60)).toBe(0);
    expect(dragTurns(-60)).toBe(0);
    expect(dragTurns(100)).toBe(1);
    expect(dragTurns(-100)).toBe(-1);
    expect(dragTurns(330)).toBe(2);
  });
});

describe('hit test', () => {
  it('finds the face under a point, the nearest first, and nothing outside every face', () => {
    const sq = (s: number, x: number): { s: number; pts: [number, number][] } => ({ s, pts: [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]] });
    const faces = [sq(4, 0), sq(5, 5)]; // 5 drawn last, so nearer where they overlap
    expect(hit(faces, 2, 5)).toBe(4);
    expect(hit(faces, 7, 5)).toBe(5);
    expect(hit(faces, 12, 5)).toBe(5);
    expect(hit(faces, 20, 5)).toBe(-1);
  });
});

describe('the static layer', () => {
  it('is redrawn when, and only when, what it shows changes', () => {
    let draws = 0;
    const layer = createLayer(() => draws++);
    const key = (sc: Scene, view = 0, w = 476) => sceneKey(sc, view, w, 360, 'light');
    const a = scene();
    expect(layer(key(a))).toBe(true);
    expect(layer(key(a))).toBe(false); // the same snapshot again: kept
    expect(layer(key(scene()))).toBe(false); // an equal snapshot: kept
    const warmer = scene({ cells: a.cells.map((c, i) => (i === 3 ? { ...c, wetBulb: 25 } : c)) });
    expect(layer(key(warmer))).toBe(false); // a reading that prints the same: kept
    expect(draws).toBe(1);
    for (const changed of [
      scene({ cells: a.cells.map((c, i) => (i === 3 ? { ...c, served: 0.5 } : c)) }),
      scene({ cells: a.cells.map((c, i) => (i === 3 ? { ...c, hot: true } : c)) }),
      scene({ tier: 'AMBER' }),
      scene({ level: 5 }),
      scene({ surface: 'Surface: clear' }),
    ]) expect(layer(key(changed))).toBe(true);
    expect(layer(key(a, 1))).toBe(true); // a turn
    expect(layer(key(a, 1))).toBe(false);
    expect(layer(key(a, 1, 320))).toBe(true); // a new size
    expect(draws).toBe(8);
  });

  it('counts a turn by its view, so four turns bring back the first key', () => {
    expect(sceneKey(scene(), 4, 476, 360, 'light')).toBe(sceneKey(scene(), 0, 476, 360, 'light'));
  });
});
