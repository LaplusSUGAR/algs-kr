import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkScrims } from '../scripts/check-scrims.mjs';

function fixture(iso, label = 'Mon, Dec 14, 9:00 AM', type = 'SCRIM') {
  return '<tr><td><span>' + label + ' MT</span></td><td>' + type + '</td><td>INTERNATIONAL</td><td>AvB</td></tr>' +
    JSON.stringify(JSON.stringify({iso, fallback:label}));
}

test('겨울 MT와 UTC가 다르면 확정 시각을 비우고 참가 팀과 결과는 추정하지 않는다', () => {
  const [r] = checkScrims(fixture('2026-12-14T15:00:00.000Z'));
  assert.equal(r.status, 'time-conflict');
  assert.equal(r.start, null);
  assert.equal(r.participants, null);
  assert.equal(r.results, null);
});
test('일광절약시간과 KST 날짜 변경을 반영한다', () => {
  for (const [iso, label, day] of [
    ['2026-12-14T16:00:00Z', 'Mon, Dec 14, 9:00 AM', '2026-12-15 01:00'],
    ['2026-07-06T15:00:00Z', 'Mon, Jul 6, 9:00 AM', '2026-07-07 00:00'],
  ]) {
    const [r] = checkScrims(fixture(iso, label));
    assert.equal(r.status, 'provisional');
    assert.equal(r.candidateKst, day);
  }
});
test('시간 누락, 중복 후보, 공식전, 빈 응답을 구분한다', () => {
  assert.equal(checkScrims(fixture(''))[0].status, 'unverified');
  assert.equal(checkScrims(fixture('2026-12-14T15:00:00Z') + fixture('2026-12-14T16:00:00Z'))[0].status, 'unverified');
  assert.throws(() => checkScrims(fixture('', 'unknown', 'ALGS')));
  assert.throws(() => checkScrims(''));
});

import { scheduleRows, mergeSchedule, scrimData } from '../scripts/fetch-scrims.mjs';

test('충돌한 시간의 한국 날짜까지 다르면 날짜를 보류한다. 중복 일정은 한 번만 표시한다', () => {
  const same = fixture('2026-12-14T15:00:00Z');
  assert.deepEqual(scheduleRows(same + same).map(r => [r.day, r.start]), [['2026-12-15', null]]);
  assert.equal(scheduleRows(fixture('2026-12-14T14:00:00Z', 'Mon, Dec 14, 8:00 AM'))[0].day, null);
});

test('시즌과 출처가 일치하는 결과만 표시하고 취소된 미래 일정은 남기지 않는다', () => {
  const rows = scheduleRows(fixture('2026-12-14T16:00:00Z'));
  const id = rows[0].id;
  const season = 'year-6';
  const prev = { season, rows: [...rows, { id: 'removed', day: '2026-12-21' }] };
  const feed = mergeSchedule(prev, season, [], '2026-12-17T00:00:00Z');
  assert.deepEqual(feed.rows, rows);
  const match = { participants: ['E36'], results: [{ short: 'E36', rank: 1, points: 45 }] };
  const verified = { season, matches: { [id]: match } };
  const check = () => scrimData(feed, verified, season).rows;
  assert.equal(check().length, 0);
  match.source = 'https://example.org/results';
  assert.equal(check()[0].results[0].points, 45);
  assert.equal(scrimData(feed, verified, 'year-7'), null);
  match.results.push({ short: 'FNC', rank: 1, points: 40 });
  assert.equal(check().length, 0);
  assert.equal(mergeSchedule(prev, 'year-7', [], feed.checked).rows.length, 0);
});

test('운영자 확인 편성은 명단·대기 명단·그래픽만 싣고 결과는 쓰지 않는다', () => {
  const rows = scheduleRows(fixture('2026-12-14T16:00:00Z'));
  const id = rows[0].id, season = 'year-6';
  const feed = mergeSchedule(null, season, rows, '2026-12-14T00:00:00Z');
  const match = { source: 'operator', participants: ['E36', 'TL'], waitlist: ['GG'], image: 'scrims/a.png',
    results: [{ short: 'E36', rank: 1, points: 45 }] };
  const [r] = scrimData(feed, { season, matches: { [id]: match } }, season).rows;
  assert.equal(r.operator, true);
  assert.deepEqual(r.participants, ['E36', 'TL']);
  assert.deepEqual(r.waitlist, ['GG']);
  assert.equal(r.image, 'scrims/a.png');
  assert.equal(r.results, undefined);
  assert.equal(r.evidence, undefined);
  match.image = 'https://evil.example/x.png';
  assert.equal(scrimData(feed, { season, matches: { [id]: match } }, season).rows[0].image, undefined);
  match.source = 'someone';
  assert.equal(scrimData(feed, { season, matches: { [id]: match } }, season).rows[0].participants, undefined);
});

test('운영자 편성의 로비 여럿은 로비별 명단과 취소 가능성을 싣는다', () => {
  const rows = scheduleRows(fixture('2026-12-14T16:00:00Z'));
  const id = rows[0].id, season = 'year-6';
  const feed = mergeSchedule(null, season, rows, '2026-12-14T00:00:00Z');
  const match = { source: 'operator', lobbies: [{ name: 'A', participants: ['E36', 'TL'] }, { name: 'B', participants: ['GG'], cancelRisk: true }] };
  const [r] = scrimData(feed, { season, matches: { [id]: match } }, season).rows;
  assert.deepEqual(r.participants, ['E36', 'TL', 'GG']);
  assert.deepEqual(r.lobbies, [{ name: 'A', participants: ['E36', 'TL'] }, { name: 'B', participants: ['GG'], cancelRisk: true }]);
  match.lobbies[1].canceled = true;
  assert.deepEqual(scrimData(feed, { season, matches: { [id]: match } }, season).rows[0].lobbies[1], { name: 'B', participants: ['GG'], canceled: true });
  assert.deepEqual(scrimData(feed, { season, matches: { [id]: match } }, season).rows[0].participants, ['E36', 'TL']);
  match.lobbies[1].participants = ['TL'];
  assert.equal(scrimData(feed, { season, matches: { [id]: match } }, season).rows[0].lobbies, undefined);
});
