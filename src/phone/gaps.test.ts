import { afterEach, describe, expect, it, vi } from 'vitest';
import { clock, type MicReport } from './app.ts';
import { addGap, csvHead, gapCsv, gapLine, gaps, noticePosted, planned, READINGS_MS, readingsLog, type Gap } from './gaps.ts';
import { CATALOGUES, setLang } from './i18n.ts';

/** A localStorage stand-in; `full` makes every write throw, as a full or blocked store does. */
function fakeStorage(full = false) {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (full) throw new DOMException('full', 'QuotaExceededError'); m.set(k, v); },
    removeItem: (k: string) => m.delete(k),
  });
  return m;
}

const T = Date.UTC(2026, 11, 2, 21, 4); // 21:04 UTC
const gap = (i: number, minutes = 26, why: Gap['why'] = 'hidden'): Gap => ({ from: T + i * 3_600_000, to: T + i * 3_600_000 + minutes * 60_000, why });

describe('listening log', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the last 20 gaps, oldest first, across reloads', () => {
    const m = fakeStorage();
    for (let i = 0; i < 25; i++) addGap(gap(i));
    expect(gaps()).toEqual(Array.from({ length: 20 }, (_, i) => gap(i + 5)));
    expect(JSON.parse(m.get('stratum.gaps')!)).toHaveLength(20);
  });

  it('reads damaged storage as an empty or shorter log, and never throws when storage is full or missing', () => {
    const m = fakeStorage();
    m.set('stratum.gaps', '{not json');
    expect(gaps()).toEqual([]);
    m.set('stratum.gaps', JSON.stringify({ from: 1 }));
    expect(gaps()).toEqual([]);
    m.set('stratum.gaps', JSON.stringify([gap(0), { from: 'x', to: 2, why: 'hidden' }, { from: 1, to: 2, why: 'toString' }, null, gap(1, 5, 'silent')]));
    expect(gaps()).toEqual([gap(0), gap(1, 5, 'silent')]);
    fakeStorage(true);
    expect(() => addGap(gap(0))).not.toThrow();
    expect(gaps()).toEqual([]);
    vi.unstubAllGlobals(); // no localStorage at all (Node here; a locked-down browser)
    expect(() => addGap(gap(0))).not.toThrow();
    expect(gaps()).toEqual([]);
  });

  it('says when listening stopped and resumed and how long was not heard, with its label, the duration in one piece', () => {
    const at = (ms: number) => clock(Math.floor(ms / 60000));
    expect(gapLine(gap(0))).toBe(`Listening stopped ${at(T)}, resumed ${at(T + 26 * 60_000)} (26\u00a0min not heard) · LIVE`);
    expect(gapLine({ from: T, to: T + 40_000, why: 'silent' })).toMatch(/ \(40\u00a0s not heard\) · LIVE$/);
    expect(gapLine(gap(0, 566))).toMatch(/ \(9\u00a0h\u00a026\u00a0min not heard\) · LIVE$/);
    // Sound still reached a hidden page: messages were still decoded, so only the hum is said to be unchecked.
    expect(gapLine({ ...gap(0), heard: true })).toBe(`Hum not checked ${at(T)} to ${at(T + 26 * 60_000)} (26\u00a0min) · LIVE`);
  });

  it('writes the duration in the UI language', () => {
    const root = { lang: '', dir: '' };
    CATALOGUES.xx = { listen: { 'span.min': '{n} хв', 'gap.heard': '({span})' } };
    setLang('xx', root);
    try {
      expect(gapLine({ ...gap(0), heard: true })).toBe('(26 хв)');
    } finally {
      delete CATALOGUES.xx;
      setLang('en', root);
    }
  });

  it('saves the log as CSV: times, minutes paused, the reason, whether sound was still heard, when the notice was asked for and posted', () => {
    const asked = T + 3 * 3_600_000 + 1000, posted = asked + 1000;
    expect(gapCsv([gap(0), gap(1, 0.5, 'silent'), { ...gap(2, 3, 'audio'), heard: true }, { ...gap(3, 1, 'ended'), asked, notice: posted }]).split('\n')).toEqual([
      'stopped,resumed,minutes_paused,reason,sound_heard,notice_asked,notice_posted',
      '2026-12-02T21:04:00.000Z,2026-12-02T21:30:00.000Z,26.0,screen off or app in background,no,,',
      '2026-12-02T22:04:00.000Z,2026-12-02T22:04:30.000Z,0.5,microphone silenced,no,,',
      '2026-12-02T23:04:00.000Z,2026-12-02T23:07:00.000Z,3.0,sound interrupted (a call or the browser),yes,,',
      '2026-12-03T00:04:00.000Z,2026-12-03T00:05:00.000Z,1.0,microphone stopped,no,2026-12-03T00:04:01.000Z,2026-12-03T00:04:02.000Z',
    ]);
    expect(gapCsv([])).toBe('stopped,resumed,minutes_paused,reason,sound_heard,notice_asked,notice_posted');
  });

  it('records when the not-listening notice was asked for and posted on the gap it was posted in, so a late or frozen one shows', () => {
    fakeStorage();
    noticePosted(T + 90_000, T + 2_000); // asked 2 s in, posted 90 s in: the page was frozen while it was hidden
    addGap(gap(0)); // 21:04 to 21:30
    noticePosted(T - 60_000); // posted before the next gap began (a stale post): not its notice
    addGap(gap(1));
    addGap(gap(2)); // no notice at all (a missing one)
    expect(gaps().map((g) => [g.asked, g.notice])).toEqual([[T + 2_000, T + 90_000], [undefined, undefined], [undefined, undefined]]);
    expect(gapCsv(gaps()).split('\n')[1]).toMatch(/,no,2026-12-02T21:04:02\.000Z,2026-12-02T21:05:30\.000Z$/);
  });

  it('keeps a planned close while this phone played (sending) as a CSV row with its reason, never as a gap, and never lets sends push gaps out', () => {
    fakeStorage();
    const send: Gap = { from: T, to: T + 2700, why: 'sending' };
    expect(planned(send)).toBe(true);
    expect(planned(gap(0))).toBe(false);
    expect(gapCsv([send]).split('\n')[1]).toBe('2026-12-02T21:04:00.000Z,2026-12-02T21:04:02.700Z,0.0,playing a message (microphone closed on purpose),no,,');
    noticePosted(T + 1000);
    addGap(send); // a send never takes a notice
    addGap(gap(1));
    for (let i = 0; i < 30; i++) addGap({ from: T + 2 * 3_600_000 + i * 30_000, to: T + 2 * 3_600_000 + i * 30_000 + 2700, why: 'sending' });
    const log = gaps();
    expect(log).toHaveLength(20); // the latest 20, as About says
    expect(log[0]).toEqual(gap(1)); // the real gap is still there, the oldest sends gone
    expect(log.slice(1).every(planned)).toBe(true);
    expect(log.every((g) => g.notice === undefined)).toBe(true);
  });
});

describe('the head line of each saved CSV', () => {
  const mic: MicReport = {
    settings: { sampleRate: 48_000, echoCancellation: false }, supported: { echoCancellation: true }, label: 'iPhone Microphone',
    contextRate: 48_000, measuredRate: null, warnings: [],
  };
  it('says how the file was made: the version, where STRATUM runs, the sample rates, echo cancellation, the microphone and the wake lock', () => {
    expect(csvHead(mic, { target: 'Safari tab', wakeLock: 'held', version: '0.0.0' })).toBe(
      '# version=0.0.0; target=Safari tab; sample_rate_hz=48000; context_rate_hz=48000; measured_rate_hz=; echo_cancellation=false; microphone=built-in or other; wake_lock=held; warnings=');
  });
  it('names the kind of microphone, never its label, which can carry the name its owner gave it', () => {
    expect(csvHead({ ...mic, label: "Ana's AirPods Pro" }, { target: 'Safari tab', wakeLock: 'held', version: '1' })).toContain('microphone=bluetooth;');
    expect(csvHead({ ...mic, label: "Ana's AirPods Pro" }, { target: 'Safari tab', wakeLock: 'held', version: '1' })).not.toContain('Ana');
  });
  it('keeps to one line whatever the warnings hold, and says when no microphone is open', () => {
    const head = csvHead({ ...mic, measuredRate: 44_099.6, warnings: ['A Bluetooth microphone;\nis in use.', 'Rate off.'] }, { target: 'Home Screen app', wakeLock: 'refused', version: '1' });
    expect(head.split('\n')).toHaveLength(1);
    expect(head).toContain('measured_rate_hz=44100; echo_cancellation=false; microphone=built-in or other; wake_lock=refused; warnings=A Bluetooth microphone  is in use. / Rate off.');
    expect(csvHead({ ...mic, settings: null, label: '' }, { target: 'browser tab', wakeLock: 'not asked', version: '1' })).toContain('sample_rate_hz=; context_rate_hz=48000; measured_rate_hz=; echo_cancellation=; microphone=none;');
  });
});

describe('the readings log: second by second, the last 10 minutes, in memory only', () => {
  const S = Date.UTC(2026, 11, 2, 21, 4, 0);
  const tone = (n: number, v = 0.1) => new Float32Array(n).fill(v);
  it('keeps one row a second: the state, the last reading\'s SNR and frequency, the blocks that arrived and how many were silent', () => {
    const log = readingsLog();
    log.state('LISTENING', S);
    for (let i = 0; i < 23; i++) log.block(tone(2048, i < 3 ? 0 : 0.1), S + i * 40);
    log.reading({ t: 1, state: 'LIVE', snrDb: 21.34, label: 'LIVE', f: 400.01234, deviationMHz: 12, tier: 'GREEN' }, S + 500);
    log.state('PAUSED (hidden)', S + 1200);
    for (let i = 0; i < 5; i++) log.block(tone(2048, 2 ** -16), S + 1300 + i * 40); // a muted microphone: blocks of zeros
    log.reading({ t: 2, state: 'NO_HUM', snrDb: 3, label: 'LIVE' }, S + 3100); // nothing arrived in second 2: no row
    expect(log.csv(S + 4000).split('\n')).toEqual([
      'time,state,snr_db,hz,blocks,silent_blocks',
      '2026-12-02T21:04:00.000Z,GREEN,21.3,400.0123,23,3',
      '2026-12-02T21:04:01.000Z,PAUSED (hidden),,,5,5',
      '2026-12-02T21:04:03.000Z,NO_HUM,3.0,,0,0',
    ]);
  });
  it('counts every audio block and reading since it started, beyond the 10 minutes it keeps, for the battery log', () => {
    const log = readingsLog();
    expect(log.counts()).toEqual({ blocks: 0, readings: 0 });
    for (let s = 0; s < 900; s++) log.block(tone(2048), S + s * 1000);
    log.reading({ t: 1, state: 'CALIBRATING', snrDb: 10, label: 'LIVE' }, S);
    log.reading({ t: 2, state: 'NO_HUM', snrDb: 3, label: 'LIVE' }, S + 900_000);
    log.state('PAUSED (hidden)', S + 901_000); // a state is not a reading
    expect(log.counts()).toEqual({ blocks: 900, readings: 2 });
  });
  it('drops what is older than 10 minutes, and leaves the block columns empty while nothing counts blocks', () => {
    const log = readingsLog();
    for (let s = 0; s <= 700; s += 100) log.reading({ t: s, state: 'CALIBRATING', snrDb: 10, label: 'LIVE' }, S + s * 1000);
    const rows = log.csv(S + 700_000).split('\n').slice(1);
    expect(rows).toHaveLength(READINGS_MS / 100_000 + 1); // 100 s to 700 s
    expect(rows[0]).toBe('2026-12-02T21:05:40.000Z,CALIBRATING,10.0,,,');
  });
});
