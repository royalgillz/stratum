import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app, type RelayMode } from './app.ts';
import { addGap, gaps, type Gap } from './gaps.ts';
import { PROFILES } from './profile.ts';
import './vault.ts'; // registers the stores whose defaults the profiles apply

let ls: Map<string, string>;
beforeEach(() => {
  ls = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) });
});
afterEach(() => {
  app.setProfile('hollow');
  vi.unstubAllGlobals();
});

const gap = (from: number, why: Gap['why'] = 'hidden'): Gap => ({ from, to: from + 60_000, why });

describe('the Hollow profile', () => {
  it('is the default and reproduces today\'s app', () => {
    const tabs = [...readFileSync('src/phone/index.html', 'utf8').matchAll(/data-screen="(\w+)"/g)].map((m) => m[1]);
    expect(app.profile).toBe(PROFILES.hollow);
    expect(PROFILES.hollow).toEqual({
      name: 'hollow', tabs, places: 'district', care: 'scripted', publicAlerts: true, relay: 'off' satisfies RelayMode,
      autoSounds: true, fiction: true,
      listen: { f0: 400, h: 2, w: 2.5 }, // TRACK-002's defaults, the tracker the app has always made
    });
    expect(app.trackerConfig).toEqual(PROFILES.hollow.listen);
    expect(app.relayMode).toBe('off');
  });

  it('keeps the heard-packet log and the listening log by default, as today', async () => {
    expect(app.keepLog).toBe(true);
    await app.receive(new Uint8Array(25)); // rejected (version 0), still logged
    expect(ls.get('stratum.heardlog')).toMatch(/version/);
    addGap(gap(1000));
    expect(JSON.parse(ls.get('stratum.gaps')!)).toEqual([gap(1000)]);
  });
});

describe('the shelter profile', () => {
  it('turns off by default every sound the user did not tap for, public alerts and fiction (rule 10, D-10)', () => {
    const said: string[] = [];
    app.on('profile', (p) => said.push(p.name));
    app.setProfile('shelter');
    expect(said).toEqual(['shelter']);
    expect(app.profile).toMatchObject({ relay: 'off', autoSounds: false, publicAlerts: false, fiction: false, care: 'counter', places: 'site' });
    expect(app.profile.tabs).not.toContain('ledger'); // no Odds: the power warning stays in the Hollow
    expect(app.trackerConfig).toEqual({ f0: 50, h: 2, w: 1.5 }); // the ENF-WHU setting until the power line monitor chooses
  });

  it('keeps no log on the phone by default: the heard-packet log is off, the listening log keeps only the latest gap in memory (rule 11)', async () => {
    app.setProfile('shelter');
    expect(app.keepLog).toBe(false);
    await app.receive(new Uint8Array(25));
    for (const at of [1000, 5000]) addGap(gap(at));
    addGap(gap(9000, 'sending')); // a planned close is never a gap
    expect([...ls.keys()].filter((k) => k === 'stratum.heardlog' || k === 'stratum.gaps')).toEqual([]);
    expect(gaps()).toEqual([gap(5000)]);
    for (const s of app.stores.values()) if (!s.on.shelter && s.maxAgeMs > 0) expect(ls.has(s.key), s.key).toBe(false);
    app.keepLog = true; // the user's own choice comes first
    expect(app.keepLog).toBe(true);
    app.keepLog = false;
  });

  it('a tracker setting TRACK-002 refuses is turned away, and the setting stays', () => {
    expect(() => (app.trackerConfig = { f0: 50, h: 1, w: 1.5 })).toThrow(RangeError); // band +-1.5 Hz < +-3 Hz
    expect(app.trackerConfig).toEqual(PROFILES.hollow.listen);
  });
});
