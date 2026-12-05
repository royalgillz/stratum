import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeySet } from '../core/packet/keys.ts';
import { app } from './app.ts';
import './alerts.ts'; // with the language picker and voice.ts, which register their own stores
import './mains.ts';
import { clearPin, covers, dropLogsFor, hasPin, isLocked, lockNow, pinDelay, setHighRisk, setKeepWords, setPin, STORES, sweep, unlock, young } from './vault.ts';

/** localStorage in Node: items are own properties, so Object.keys lists them as a browser's Storage does. */
class FakeStorage {
  getItem(k: string) { return Object.hasOwn(this, k) ? (this as unknown as Record<string, string>)[k] : null; }
  setItem(k: string, v: string) { (this as unknown as Record<string, string>)[k] = String(v); }
  removeItem(k: string) { delete (this as unknown as Record<string, string>)[k]; }
}
let ls: FakeStorage;
beforeEach(() => { ls = new FakeStorage(); vi.stubGlobal('localStorage', ls); });
afterEach(() => { clearPin(); vi.unstubAllGlobals(); });

const DAY = 86_400_000, NOW = 1_800_000_000_000;
/** Stores registered in wave 4's lanes whose docs/privacy.md lines the wave's close-out writes (shared docs are edited
 *  only there): each line comes out of this list as its row goes into the notice. */
const WAVE4_CLOSE_OUT = ['stratum.profile', 'stratum.highrisk', 'stratum.autosounds', 'idb:stratum-site/keys', 'stratum.site', 'stratum.places',
  'stratum.meet', 'stratum.setup', 'stratum.setuptime', 'stratum.neutral', 'stratum.lang', 'stratum.research', 'stratum.speech'];

describe('the retention registry', () => {
  it('registers every stratum.* key the source uses, here or through registerStore anywhere', () => {
    const src = readdirSync('src', { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /\.ts$/.test(f.name) && !/\.test\.ts$/.test(f.name))
      .map((f) => readFileSync(join(f.parentPath, f.name), 'utf8')).join('\n');
    const elsewhere = [...src.matchAll(/registerStore\(\{\s*key:\s*['"`]([^'"`]+)/g)].map((m) => m[1]);
    const specs = [...app.stores.keys(), ...elsewhere];
    const used = [...src.matchAll(/['"`](stratum\.[\w.-]+)(\$\{)?/g)].map((m) => (m[2] ? `${m[1]}x` : m[1]));
    expect(used.length).toBeGreaterThan(10);
    expect(used.filter((k) => !specs.some((s) => covers(s, k))), 'stored keys missing from the registry (vault.ts)').toEqual([]);
  });

  it('lists every registered store, with its age, in docs/privacy.md, and a retired one as retired', () => {
    const doc = readFileSync('docs/privacy.md', 'utf8');
    for (const s of app.stores.values()) {
      if (WAVE4_CLOSE_OUT.includes(s.key)) { expect(doc, `${s.key}: listed at the close-out, then out of WAVE4_CLOSE_OUT`).not.toContain(`\`${s.key}\``); continue; }
      if (s.maxAgeMs > 0) expect(doc, s.key).toContain(`\`${s.key}\``);
      else expect(doc.split('\n').filter((l) => l.includes(`\`${s.key}\``)).every((l) => /retired/i.test(l)), `${s.key} is retired`).toBe(true);
    }
  });

  it('covers a key by its exact name or by a prefix ending in *', () => {
    expect(covers('stratum.nick.*', 'stratum.nick.202')).toBe(true);
    expect(covers('stratum.nick.*', 'stratum.night')).toBe(false);
    expect(covers('stratum.level', 'stratum.levels')).toBe(false);
  });
});

describe('the sweep', () => {
  it('keeps entries no older than the age and entries with no time; a span is aged by its end', () => {
    const log = [{ at: NOW - 8 * DAY }, { at: NOW - 7 * DAY }, { from: NOW - 9 * DAY, to: NOW - DAY }, { what: 'no time' }];
    expect(young(log, 7 * DAY, NOW)).toEqual(log.slice(1));
  });

  it('deletes the listening log entries past 7 days, the whole key once none is left, and never a setting', async () => {
    const gap = (to: number) => ({ from: to - 60_000, to, why: 'hidden' });
    ls.setItem('stratum.gaps', JSON.stringify([gap(NOW - 8 * DAY), gap(NOW - DAY)]));
    ls.setItem('stratum.level', '3');
    await sweep(NOW);
    expect(JSON.parse(ls.getItem('stratum.gaps')!)).toEqual([gap(NOW - DAY)]);
    await sweep(NOW + 7 * DAY);
    expect(ls.getItem('stratum.gaps')).toBeNull();
    expect(ls.getItem('stratum.level')).toBe('3');
  });

  it('ages the heard-packet log, whose rows are arrays with their time first', async () => {
    const row = (at: number) => [at, 1, 'family', 3, ''];
    ls.setItem('stratum.heardlog', JSON.stringify([row(NOW - 30 * DAY), row(NOW - DAY)]));
    await sweep(NOW);
    expect(JSON.parse(ls.getItem('stratum.heardlog')!)).toEqual([row(NOW - DAY)]);
    await sweep(NOW + 8 * DAY);
    expect(ls.getItem('stratum.heardlog')).toBeNull();
  });
});

describe('keys at rest and the wipe', () => {
  it('keeps the words only when the user chooses to', () => {
    app.familyWords = 'abandon ability able about above absent';
    setKeepWords(true);
    expect(ls.getItem('stratum.words')).toBe(app.familyWords);
    setKeepWords(false);
    expect(ls.getItem('stratum.words')).toBeNull();
    expect(ls.getItem('stratum.keepwords')).toBeNull();
  });

  it('after a join on an iPhone or iPad asks the browser to keep what STRATUM stores (3iC.2); elsewhere asks nothing', () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal('window', {});
    const join = () => { app.familyWords = 'abandon ability able about above absent'; app.emit('family', { id: 1 } as unknown as KeySet); };
    vi.stubGlobal('navigator', { storage: { persist }, vibrate: () => true, maxTouchPoints: 5 }); // Android
    join();
    expect(persist).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { storage: { persist }, audioSession: { type: 'auto' }, maxTouchPoints: 5 }); // an iPhone
    join();
    expect(persist).toHaveBeenCalledTimes(1);
    app.emit('family', null);
    expect(persist).toHaveBeenCalledTimes(1); // leaving asks nothing
  });

  it('on Leave forgets the words, the member number and the nicknames, and gives this phone a new member number', () => {
    for (const k of ['stratum.words', 'stratum.keepwords', 'stratum.nick.9', 'stratum.level']) ls.setItem(k, 'x');
    app.member = 999; // outside a byte: the new number cannot equal it
    app.emit('family', null);
    expect(Object.keys(ls).sort()).toEqual(['stratum.level', 'stratum.member']);
    expect(Number(ls.getItem('stratum.member'))).toBe(app.member);
    expect(app.member).toBeLessThan(256);
  });

  it('the wipe walks the registry and leaves nothing under stratum., and nothing of other sites', async () => {
    for (const s of STORES.filter((s) => !s.key.startsWith('idb:'))) ls.setItem(s.key.replace('*', '202'), '1');
    ls.setItem('stratum.unlisted', '1');
    ls.setItem('other.app', '1');
    app.listening = true; // nothing heard after the wipe may write a log back: it stops listening first
    await app.burn();
    expect(app.listening).toBe(false);
    expect(Object.keys(ls)).toEqual(['other.app']);
  });
});

describe('a profile switch', () => {
  it('to shelter mode removes the Hollow\'s heard-packet log and gap history; settings and the family stay', async () => {
    ls.setItem('stratum.gaps', JSON.stringify([{ from: NOW - 60_000, to: NOW, why: 'hidden' }]));
    ls.setItem('stratum.heardlog', JSON.stringify([[NOW, 1, 'family', 3, '']]));
    ls.setItem('stratum.night', 'on');
    ls.setItem('stratum.member', '7');
    await dropLogsFor('hollow');
    expect(ls.getItem('stratum.gaps')).not.toBeNull(); // the Hollow keeps them
    await dropLogsFor('shelter');
    expect([ls.getItem('stratum.gaps'), ls.getItem('stratum.heardlog')]).toEqual([null, null]);
    expect([ls.getItem('stratum.night'), ls.getItem('stratum.member')]).toEqual(['on', '7']);
  });
});

describe('high-risk mode (D-26)', () => {
  it('turns Pass on to receive-only and removes every log; none is kept after, whatever the profile or the user said', async () => {
    ls.setItem('stratum.gaps', JSON.stringify([{ from: NOW - 60_000, to: NOW, why: 'hidden' }]));
    ls.setItem('stratum.heardlog', JSON.stringify([[NOW, 1, 'family', 3, '']]));
    ls.setItem('stratum.heardlog.keep', 'on');
    ls.setItem('stratum.night', 'on');
    expect(app.keptByDefault('stratum.gaps')).toBe(true); // the Hollow keeps it
    await setHighRisk(true);
    expect(app.highRisk).toBe(true);
    expect(app.relayMode).toBe('receive-only');
    expect([ls.getItem('stratum.gaps'), ls.getItem('stratum.heardlog')]).toEqual([null, null]);
    expect(ls.getItem('stratum.night')).toBe('on'); // a setting is not a log
    expect(app.keptByDefault('stratum.gaps')).toBe(false);
    app.keepLog = true;
    expect(app.keepLog).toBe(false);
    await app.receive(new Uint8Array(25)); // logged when the log is kept; not now
    expect(ls.getItem('stratum.heardlog')).toBeNull();
    await setHighRisk(false);
    expect(app.highRisk).toBe(false);
    expect(app.keptByDefault('stratum.gaps')).toBe(true);
    app.setRelayMode('off');
  });
});

describe('the PIN', () => {
  it('waits longer after each wrong try from the third: 5 s doubling, at most 15 min', () => {
    expect([1, 2, 3, 4, 5, 6].map(pinDelay)).toEqual([0, 0, 5000, 10_000, 20_000, 40_000]);
    expect(pinDelay(20)).toBe(15 * 60_000);
  });

  it('locks only once set, turns a wrong PIN away with a growing wait kept across reloads, and opens with the right one', async () => {
    lockNow();
    expect(isLocked()).toBe(false); // no PIN, nothing to lock
    expect(await setPin('123')).toBe(false);
    expect(await setPin('2468')).toBe(true);
    expect(ls.getItem('stratum.pin')).not.toContain('2468');
    lockNow();
    expect(isLocked()).toBe(true);
    expect(await unlock('0000', NOW)).toEqual({ ok: false, wrong: true, waitMs: 0 });
    expect(await unlock('0000', NOW)).toEqual({ ok: false, wrong: true, waitMs: 0 });
    expect(await unlock('0000', NOW)).toEqual({ ok: false, wrong: true, waitMs: 5000 });
    expect(await unlock('2468', NOW + 1000)).toEqual({ ok: false, wrong: false, waitMs: 4000 }); // not even checked
    expect(JSON.parse(ls.getItem('stratum.pintries')!)).toEqual({ n: 3, until: NOW + 5000 });
    expect(isLocked()).toBe(true);
    expect(await unlock('2468', NOW + 5000)).toEqual({ ok: true });
    expect(isLocked()).toBe(false);
    expect(ls.getItem('stratum.pintries')).toBeNull();
    expect(hasPin()).toBe(true);
  });
});
