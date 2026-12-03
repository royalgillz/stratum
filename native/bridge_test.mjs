// The bridge's pure parts, and the compiled script the shell injects (node --test, no browser).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { alertOf, hex, noticeApi, plan, TITLE, TONE } from './bridge.ts';
import { compile, tag, TAG } from './scripts/inject.mjs';

const banner = (o) => ({ hidden: false, tier: '', kind: '', text: 'x', ...o });
const snap = (o = {}) => ({ listening: false, live: false, alert: null, pulse: false, reading: '', ...o });

test('alertOf: RED, a fan stop and a family need get a notice; nothing else does', () => {
  assert.deepEqual(alertOf(banner({ tier: 'RED', kind: 'RED', text: 'RED now' })), { kind: 'RED', text: 'RED now' });
  assert.deepEqual(alertOf(banner({ tier: 'RED', kind: 'FAN' })), { kind: 'FAN', text: 'x' });
  assert.deepEqual(alertOf(banner({ tier: 'RED', kind: '' })), { kind: 'NEED', text: 'x' }); // heard once, red banner
  assert.equal(alertOf(banner({ tier: 'AMBER', kind: 'AMBER' })), null);
  assert.equal(alertOf(banner({ tier: '', kind: 'NOISE' })), null);
  assert.equal(alertOf(banner({ tier: '', kind: '' })), null); // a public alert, or an alert that ended
  assert.equal(alertOf(banner({ hidden: true, tier: 'RED', kind: 'RED' })), null);
});

test('plan: the service follows listening', () => {
  assert.deepEqual(plan(snap(), snap({ listening: true })), [{ do: 'start' }]);
  assert.deepEqual(plan(snap({ listening: true }), snap({ listening: true, live: true })), []);
  assert.deepEqual(plan(snap({ listening: true }), snap()), [{ do: 'stop' }]);
});

test('plan: a notice per new alert, again at the 30 s pulse, never twice for the same one otherwise', () => {
  const red = { kind: 'RED', text: 'RED' }, need = { kind: 'NEED', text: 'Member 7 needs help' };
  assert.deepEqual(plan(snap(), snap({ alert: red })), [{ do: 'notify', kind: 'RED', title: TITLE.RED, body: 'RED' }]);
  assert.deepEqual(plan(snap({ alert: red }), snap({ alert: { ...red } })), []);
  assert.equal(plan(snap({ alert: red }), snap({ alert: red, pulse: true })).length, 1);
  assert.equal(plan(snap({ alert: need }), snap({ alert: { ...need, text: 'Member 9 needs help' } })).length, 1);
  assert.equal(plan(snap({ alert: red }), snap()).length, 0);
});

test('plan: the reading goes to the run log while listening, once per change', () => {
  const on = { listening: true, live: true };
  assert.deepEqual(plan(snap(on), snap({ ...on, reading: 'GREEN / +3 mHz LIVE' })), [{ do: 'reading', reading: 'GREEN / +3 mHz LIVE' }]);
  assert.deepEqual(plan(snap({ ...on, reading: 'a' }), snap({ ...on, reading: 'a' })), []);
  assert.deepEqual(plan(snap(), snap({ reading: 'Not listening yet' })), []);
});

test('hex: signed ggwave bytes as two hex digits each', () => assert.equal(hex(Int8Array.of(-56, 1, 0, 127)), 'c801007f'));

test('the keep-alive tone stays below mains and the fan band, near silent, yet above the audible-page level', () => {
  const dbfs = 20 * Math.log10(TONE.gain);
  assert.ok(TONE.hz < 50, 'below 50 Hz mains and the 150 Hz fan band');
  assert.ok(dbfs > -72 && dbfs < -45, `${dbfs.toFixed(1)} dBFS`);
});

test('noticeApi: the page notice API posts, lists and closes native notices', async () => {
  const posted = [], cancelled = [];
  const api = noticeApi((n) => posted.push(n), (k) => cancelled.push(k), async () => 'granted');
  assert.equal(api.Notice.permission, 'default');
  assert.equal(await api.Notice.requestPermission(), 'granted');
  assert.equal(api.Notice.permission, 'granted');
  new api.Notice('STRATUM is not listening', { tag: 'not-listening', body: 'Tap to come back.' }).close();
  assert.deepEqual(posted, [{ kind: 'not-listening', title: 'STRATUM is not listening', body: 'Tap to come back.' }]);
  assert.deepEqual(cancelled, ['not-listening']);
  await api.showNotification('Again', { tag: 'not-listening' });
  const open = await api.getNotifications({ tag: 'not-listening' });
  assert.equal(open.length, 1);
  open[0].close();
  assert.deepEqual(await api.getNotifications(), []);
  assert.deepEqual(cancelled, ['not-listening', 'not-listening']);
});

const js = compile(readFileSync(new URL('./bridge.ts', import.meta.url), 'utf8'));

/** The compiled bridge on a bare page (no Listen screen yet) whose Stratum.state answers `state`. */
function load(state = {}) {
  const calls = [], listeners = [], doc = { querySelector: () => null, addEventListener() {} };
  const win = {
    console, document: doc, MutationObserver: class { observe() {} }, setInterval() {},
    ggwave_factory: async () => ({ decode: (_inst, x) => x }), // the modem's global, as ggwave.js defines it
    Capacitor: { nativePromise: async (p, m, o) => { calls.push([`${p}.${m}`, o]); return m === 'state' ? state : {}; }, addListener: (p, e) => listeners.push(e) },
  };
  win.window = win;
  vm.runInNewContext(js, win);
  return { win, calls, listeners };
}

test('inject: the compiled bridge is a classic script that installs itself only beside Capacitor', async () => {
  assert.doesNotMatch(js, /^\s*(export|import)\b/m);
  vm.runInNewContext(js, { console }); // no window: nothing happens
  const { win, calls, listeners } = load();
  assert.equal(typeof win.Notification, 'function');
  assert.deepEqual(calls, [['Stratum.state', undefined]]);
  assert.deepEqual(listeners.sort(), ['state', 'stopRequested']);
  const g = await win.ggwave_factory();
  assert.deepEqual([...g.decode(0, Int8Array.of())], []); // nothing decoded: nothing reported
  assert.deepEqual([...g.decode(0, Int8Array.of(-56, 1))], [-56, 1]); // the app gets the bytes unchanged
  assert.equal(calls.length, 2);
  assert.equal(calls[1][0], 'Stratum.report');
  assert.equal(calls[1][1].packet, 'c801');
});

test('inject: a page that loads while the service runs stops it (the page that listened is gone)', async () => {
  const stale = load({ running: true }), idle = load({ running: false });
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(stale.calls.map(([m]) => m), ['Stratum.state', 'Stratum.stop']);
  assert.deepEqual(idle.calls.map(([m]) => m), ['Stratum.state']);
});

test('the phone page still has every hook the bridge reads (src/phone, src/audio)', () => {
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const listen = src('phone/screens/listen.ts'), alerts = src('phone/alerts.ts'), page = src('phone/index.html');
  for (const id of ['intro', 'gaugeBox', 'tier', 'dev', 'listenBtn']) assert.ok(listen.includes(`id="${id}"`), id);
  assert.ok(listen.includes("$('#intro', root).hidden = app.listening;"), 'the intro is hidden exactly while listening');
  assert.ok(listen.includes("$('#gaugeBox', root).hidden = !live;"), 'the gauge shows only while live');
  for (const id of ['alertBanner', 'alertBannerText']) assert.ok(page.includes(`id="${id}"`) && alerts.includes(`'#${id}'`), id);
  for (const s of ['banner.dataset.tier =', 'banner.dataset.kind =', "banner.classList.add('again')"]) assert.ok(alerts.includes(s), s);
  assert.ok(src('audio/modem.ts').includes('await ggwave_factory()'), 'the modem calls the global ggwave factory');
});

test('inject: one tag, last in the body', () => {
  const html = tag('<html><body><p>x</p></body></html>');
  assert.equal(html, `<html><body><p>x</p>${TAG}\n</body></html>`);
  assert.equal(tag(html), html);
  assert.throws(() => tag('<p>no body</p>'));
});
