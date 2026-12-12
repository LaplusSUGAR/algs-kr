import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unpackIds } from '../site/assets/modules/data.js';
import { dayKey, hhmm } from '../site/assets/modules/format.js';
import { qsLink, sharePath } from '../site/assets/modules/router.js';

test('압축 ID는 객체 키와 배열 값에서 모두 복원하고 예전 데이터도 그대로 읽는다', () => {
  const ids = Array.from({ length: 37 }, (_, i) => 'team-' + i);
  const packed = { _u: ids, teams: { '~10': ['~0', '~z', null] } };
  const original = { teams: { 'team-36': ['team-0', 'team-35', null] } };
  assert.deepEqual(unpackIds(packed), original);
  assert.deepEqual(unpackIds(original), original);
});

test('공유 주소는 경기·지역 순서를 고정하고 선수 이름의 특수 문자를 인코딩한다', () => {
  const pairs = [['pm', 'storm-point'], ['m', 'wr'], ['r', 'apac-n']];
  assert.equal(sharePath(['standings'], pairs), 'standings/-/r/apac-n/m/wr/pm/storm-point');
  assert.equal(sharePath(['players', "A/B's!"], []), 'players/A%2FB%27s%21');
  const query = new URLSearchParams('kr=1&date=2027-01-28');
  assert.equal(qsLink('/schedule', query, { date: null }), '#/schedule?kr=1');
  assert.equal(query.get('date'), '2027-01-28');
});

test('서울 자정에 경기 날짜와 24시간제 시각이 함께 넘어간다', () => {
  const midnight = '2027-01-27T15:00:00Z';
  assert.equal(dayKey(midnight), '2027-01-28');
  assert.equal(hhmm(midnight), '00:00');
});
