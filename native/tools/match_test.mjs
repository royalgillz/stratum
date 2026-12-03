// The matcher's dry run on fixture CSVs: 6 OKs sent 5 min apart; the phone decodes #1, #2, #5 and #6 (#6 with its hop
// byte changed), misses #3 and #4 during an 11 min silence in its log, and decodes one packet of another family. Near
// the end its page goes silent for 4 min while the service keeps ticking (page_age_s grows, the reading is blank).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { key, match, parseCsv, report } from './match.mjs';

const fixture = (name) => parseCsv(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const phone = fixture('phone.csv'), beacon = fixture('beacon.csv');

test('parseCsv: quotes, doubled quotes, line breaks in a field, CRLF, a BOM and blank lines', () => {
  const rows = parseCsv('﻿a,b\r\n"x, y","say ""hi""\nthere"\r\n\r\n1,\n');
  assert.deepEqual(rows, [{ a: 'x, y', b: 'say "hi"\nthere' }, { a: '1', b: '' }]);
  assert.equal(beacon[0].note, 'OK every 5 min, member 201');
});

test('key: a changed hop byte (byte 16) is the same packet; any other byte is not', () => {
  const h = '30' + 'ab'.repeat(15) + '00' + 'cd'.repeat(8);
  assert.equal(key(h.slice(0, 32) + '03' + h.slice(34)), key(h.toUpperCase()));
  assert.notEqual(key('31' + h.slice(2)), key(h));
});

test('match: the decoded share, the gap with its start and end, the silence, and other packets', () => {
  const m = match(phone, beacon);
  assert.equal(m.sends, 6);
  assert.equal(m.decoded, 4);
  assert.deepEqual(m.gaps, [{
    from: 3, to: 4, missed: 2, start: '2026-12-10T20:10:01.000Z', end: '2026-12-10T20:15:01.000Z',
    heardBefore: '2026-12-10T20:05:06.000Z', heardAfter: '2026-12-10T20:20:05.000Z',
  }]);
  assert.deepEqual(m.silences, [{ start: '2026-12-10T20:08:40.000Z', end: '2026-12-10T20:19:50.000Z', seconds: 670 }]);
  assert.deepEqual(m.pageSilences, [
    { start: '2026-12-10T20:19:50.000Z', end: '2026-12-10T20:19:50.000Z', pageAgeS: 660 }, // the row after the log's silence
    { start: '2026-12-10T20:28:50.000Z', end: '2026-12-10T20:31:30.000Z', pageAgeS: 292 }, // ticks on, the page silent
  ]);
  assert.equal(m.other, 1);
  assert.deepEqual(m.outside, []);
  assert.deepEqual(m.variants, ['as-is']);
  assert.equal(m.medianDelayS, 4);
});

test('match: a phone clock 10 min off decodes nothing in the window and says so', () => {
  const late = phone.map((r) => ({ ...r, time: new Date(Date.parse(r.time) + 600_000).toISOString() }));
  const m = match(late, beacon);
  assert.equal(m.decoded, 0);
  assert.deepEqual(m.outside, [1, 2, 5, 6]);
  assert.deepEqual(m.gaps.map((g) => [g.from, g.to, g.heardBefore, g.heardAfter]), [[1, 6, null, null]]);
  assert.equal(match(late, beacon, 900).decoded, 4);
});

test('match: no sends and an empty phone log report nothing decoded, without throwing', () => {
  const m = match([], []);
  assert.equal(m.decoded, 0);
  assert.match(report(m), /OKs decoded: 0 of 0/);
});

test('the command line prints the report for the fixtures', () => {
  const dir = fileURLToPath(new URL('./', import.meta.url));
  const r = spawnSync(process.execPath, [`${dir}match.mjs`, `${dir}fixtures/phone.csv`, `${dir}fixtures/beacon.csv`], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /OKs decoded: 4 of 6 \(66\.7%\)/);
  assert.match(r.stdout, /#3 to #4, 2 missed: sent 2026-12-10T20:10:01\.000Z to 2026-12-10T20:15:01\.000Z/);
  assert.match(r.stdout, /2026-12-10T20:08:40\.000Z to 2026-12-10T20:19:50\.000Z \(670 s\)/);
  assert.match(r.stdout, /Page silences while listening .*: 2\n.*\n {2}2026-12-10T20:28:50\.000Z to 2026-12-10T20:31:30\.000Z \(page_age_s up to 292\)/);
  assert.equal(spawnSync(process.execPath, [`${dir}match.mjs`], { encoding: 'utf8' }).status, 2);
});
