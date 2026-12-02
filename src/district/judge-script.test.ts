import { describe, expect, it } from 'vitest';
import { createTracker, type Reading } from '../core/tracker/tracker.ts';
import enf from '../../public/evidence/enf-whu.json';
import sevenDay from '../../public/evidence/seven-day.json';
import stressWeek from '../../public/evidence/stress-week.json';
import { CHAPTERS, createHum, CUT, END, ffNote, OK_AT, receipt, SR, STILL_MISSING, WARNED } from './judge-script.ts';
import { devText, REPLAY_TEXT, STATE } from './judge-text.ts';

/** The whole story through the real tracker, hop by hop, as the page feeds it. */
function runStory() {
  const tracker = createTracker({ sampleRate: SR, label: 'SIMULATED' }), hum = createHum();
  const readings: Reading[] = [];
  while (hum.t < END) readings.push(...tracker.push(hum.next(SR / 2)));
  const state = (r: Reading) => (r.state === 'LIVE' ? r.tier! : r.state);
  const changes = readings.filter((r, i) => i === 0 || state(r) !== state(readings[i - 1])).map((r) => [state(r), r.t] as const);
  return { readings, changes, first: Object.fromEntries([...changes].reverse()) as Record<string, number> };
}

describe('judge mode script', () => {
  const { readings, changes, first } = runStory();

  it('runs CALIBRATING, GREEN, AMBER, RED, NO HUM on the real tracker, each once', () => {
    expect(changes.map(([s]) => s)).toEqual(['CALIBRATING', 'GREEN', 'AMBER', 'RED', 'NO_HUM']);
    expect(readings.every((r) => r.label === 'SIMULATED')).toBe(true);
  });

  it('lists the chapters in story order, each starting where the tracker (or the scripted OK) puts it', () => {
    expect(CHAPTERS.map((c) => c.tick)).toEqual(['Calibrate', 'GREEN', 'AMBER', 'RED', 'Cut', 'OK arrives']);
    expect(CHAPTERS.map((c) => c.on)).toEqual(['PLAY', 'GREEN', 'AMBER', 'RED', 'NO_HUM', 'OK']);
    for (const c of CHAPTERS.slice(1, 5)) expect(first[c.on], c.tick).toBe(c.at);
    expect(CHAPTERS[4].at).toBeGreaterThan(CUT); // NO HUM only once the cut has happened
    expect(CHAPTERS[5].at).toBe(OK_AT);
    const at = CHAPTERS.map((c) => c.at);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('keeps every caption inside its chapter, in time order, so no caption claims a tier the phone has not shown', () => {
    CHAPTERS.forEach((c, i) => {
      const times = c.lines.map(([t]) => t), next = CHAPTERS[i + 1]?.at ?? END;
      expect(times[0], `${c.tick} opens on its first line`).toBe(0);
      expect(times, c.tick).toEqual([...times].sort((a, b) => a - b));
      for (const t of times.slice(1)) {
        expect(t, c.tick).toBeGreaterThan(c.at);
        expect(t, c.tick).toBeLessThanOrEqual(next);
      }
    });
    // Each tier word in a caption belongs to the chapter that tier starts, or to a later one.
    CHAPTERS.forEach((c, i) => {
      for (const [, text] of c.lines) for (const later of CHAPTERS.slice(i + 1, 4)) expect(text, c.tick).not.toMatch(new RegExp(`\\b${later.tick}\\b`));
    });
  });

  it('carries the AMBER buzz and flash beat and the Airplane mode beat', () => {
    expect(CHAPTERS[2].lines[0][1]).toContain('A real phone also buzzes and flashes its screen here (tested on a Galaxy Z Fold 7 · LIVE).');
    expect(CHAPTERS[1].lines.map(([, s]) => s)).toContain('Switch on Airplane mode now: the story keeps playing. Nothing on this page needs a network.');
  });

  it('labels every measured number in a caption', () => {
    for (const c of CHAPTERS) for (const [, text] of c.lines) {
      if (/\d+(\.\d+)? ?(mHz|Hz|%|cm)\b/.test(text)) expect(text, text).toMatch(/ · (LIVE|REPLAY|SIMULATED)/);
    }
    expect(STILL_MISSING).toMatch(/· SIMULATED\)\.$/);
  });

  it('quotes the district results as the evidence files have them', () => {
    const p01 = (f: { policies: Record<'stratum' | 'directorate', { p01: { final: { mean: number } } }> }, rule: 'stratum' | 'directorate') => +f.policies[rule].p01.final.mean.toFixed(2);
    expect(WARNED).toEqual({
      sevenDay: { stratum: p01(sevenDay, 'stratum'), directorate: p01(sevenDay, 'directorate') },
      stress: { stratum: p01(stressWeek, 'stratum'), directorate: p01(stressWeek, 'directorate') },
    });
    expect(CHAPTERS[5].lines[1][1]).toContain("STRATUM warned 40% of power cuts at least 10 minutes ahead; the Directorate's rule warned 0% · SIMULATED.");
    expect(STILL_MISSING).toBe('Still missing: in the stress week, a week built to show where STRATUM loses, neither rule warned a cut 10 minutes ahead (STRATUM 0%, the Directorate 0% · SIMULATED).');
  });

  it('writes the end card from what the run produced, and nothing it did not', () => {
    expect(receipt({ AMBER: first.AMBER, RED: first.RED, NO_HUM: first.NO_HUM, okBytes: 25 })).toEqual([
      ['▲ AMBER before the cut', '17 s'], ['■ RED before the cut', '4.5 s'], ['○ NO HUM after the cut', '2 s'], ['✓ OK decoded', '1, from 25 bytes'],
    ]);
    expect(receipt({ AMBER: 63 })).toEqual([['▲ AMBER before the cut', '17 s']]);
    expect(receipt({})).toEqual([]);
  });

  it('labels a fast-forward and says how to hear the calibration', () => {
    expect(ffNote(33.5, 0.84, true)).toBe('Fast-forwarded: the same tracker processed 33.5 s of SIMULATED hum in 0.8 s. A real phone listening needs the full 30 s calibration: press Calibrate to play it in real time.');
    expect(ffNote(29.5, 0.7, false)).toBe('Fast-forwarded: the same tracker processed 29.5 s of SIMULATED hum in 0.7 s.');
  });
});

describe('judge mode text', () => {
  it('pins every state line the drawn phone shows', () => {
    expect(STATE).toEqual({
      READY: { word: 'Ready', action: 'Waiting for the first 2 s of hum.', gauge: 'No reading yet' },
      CALIBRATING: { word: 'CALIBRATING', action: 'Learning this grid’s normal sound, about 30 s.', gauge: 'No reading while it calibrates' },
      GREEN: { word: 'GREEN', action: 'Normal: the grid is steady.' },
      AMBER: { word: 'AMBER', action: 'Warning: the grid is under strain.' },
      RED: { word: 'RED', action: 'Danger: a cut is likely soon.' },
      NO_HUM: { word: 'NO HUM', action: 'No grid sound heard. The warning works before a cut, not during one.', gauge: 'No reading: no hum heard' },
    });
    expect([devText(-48.66), devText(12), devText(-0)]).toEqual([
      '48.7 mHz below normal (hum pitch) · SIMULATED', '12.0 mHz above normal (hum pitch) · SIMULATED', '0.0 mHz from normal (hum pitch) · SIMULATED',
    ]);
  });

  it('pins the REPLAY line, with figures that match the ENF-WHU evidence', () => {
    const w = enf.withHum, c = w.clipMedians, t = enf.tiers.absolute;
    expect(REPLAY_TEXT).toBe(`In a replay of ${w.clips} recordings of a real 50 Hz grid, the tracker was typically ${Math.round(c.medianMHz)} mHz off; ${Math.round((100 * c.over500) / c.clips)}% of the ${c.clips} scored followed another hum instead; on those recordings it gave ${t.falseEntriesPerHour} false warnings an hour · REPLAY`);
    expect(REPLAY_TEXT).toBe('In a replay of 130 recordings of a real 50 Hz grid, the tracker was typically 31 mHz off; 16% of the 129 scored followed another hum instead; on those recordings it gave 37.3 false warnings an hour · REPLAY');
  });
});
