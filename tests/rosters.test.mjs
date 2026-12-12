import test from 'node:test';
import assert from 'node:assert/strict';
import { transferKey, squadOf } from '../scripts/fetch-lp-squads.mjs';
import { squadDepartures } from '../scripts/rosters.mjs';

const team = { short: 'RID0', name: 'RIDDLEORDER ZERO', roster: ['Acca', 'Meltstera', 'egoist'].map(n => ({ n })) };
const former = { n: 'egoist', status: 'former', leave: '2026-12-04' };
const check = (rows, ignore = () => false, joined) => squadDepartures(team, {
  teams: { RIDDLE: [former, { n: 'Acca' }], 'RIDDLE ZERO': [{ n: 'Acca' }, ...rows] },
}, '2026-04-04', '2026-12-12', ignore, joined);

test('이적 표의 이전 팀이 바뀌면 다시 확인하고 표가 깨지면 실패한다', () => {
  const row = '<div class="divRow mainpage-transfer-from-team"><div class="divCell Date">2026-12-01</div><a href="/apexlegends/Egoist">egoist</a><a href="/apexlegends/RIDDLE_ZERO"></a><div class="divCell Ref">';
  assert.notEqual(transferKey(row), transferKey(row.replace('ZERO', 'ONE')));
  assert.equal(transferKey(row), transferKey(row + 'ref'));
  assert.throws(() => transferKey(''));
});

test('RIDDLE 본팀과 ZERO를 구분하고 팀 페이지의 탈퇴일을 사용한다', () => {
  const rows = squadOf('{{Squad|status=former\n|{{Person|id=egoist|leavedate=2026-12-04<ref name="out"/>}}\n}}');
  assert.deepEqual(check(rows), [{ team: 'RID0', page: 'RIDDLE ZERO', out: ['egoist'], in: [], date: '2026-12-04', auto: 1 }]);
  assert.deepEqual(check([former], () => true), []);
  assert.deepEqual(check([former], undefined, () => '2026-12-05'), []);
});

test('명단 누락, 날짜 오류, 지난 시즌, 미래, 비활성, 복귀는 자동 제외하지 않는다', () => {
  for (const leave of ['', '20??-??-??', '2026-06-31', '2026-01-01', '2026-12-13'])
    assert.deepEqual(check([{ ...former, leave }]), []);
  assert.deepEqual(check([]), []);
  for (const status of ['active', 'inactive'])
    assert.deepEqual(check([former, { n: 'Egoist', status }]), []);
});
