import test from 'node:test';
import assert from 'node:assert/strict';
import { transferMarket } from '../scripts/transfers.mjs';

const date = '2026-12-04';
const out = { n:'Old', c:'KR', status:'former', leave:date, newteam:'Team_B' };
const join = { n:'New', c:'KR', join:date, status:'active' };
function build(teams, aliases = { Old:'New' }) {
  return transferMarket({ teams, transferRedirects:aliases }, '2026-04-01','2026-12-13').moves;
}

test('양쪽 명단과 날짜, 옛 닉네임이 확인될 때만 한 건의 이적으로 묶는다', () => {
  const teams = { A:[out,out], 'Team B':[join] };
  assert.deepEqual(build(teams), [{ name:'New', previous:'Old', date, country:'KR', from:'A', to:'Team B', kind:'transfer' }]);
  assert.deepEqual(build(teams, {}).map(m => m.kind).sort(), ['in','out']);
  for (const changed of [{ c:'JP' }, { join:'2026-12-05' }])
    assert.equal(build({ A:[out], 'Team B':[{...join,...changed}] }).length, 2);
  assert.equal(build({ A:[out], C:[out], 'Team B':[join] }).length, 3);
});

test('이탈과 명시적인 FA·은퇴를 구분하고 비활성, 미래, 잘못된 날짜는 제외한다', () => {
  for (const [next,kind] of [['','out'],['none','out'],['FA','fa'],['retired','retired']]) {
    const [m] = build({ A:[{ ...out, newteam:next }] });
    assert.equal(m.kind, kind);
    assert.equal(m.to, undefined);
  }
  for (const leave of ['2026-04-31','2026-12-14','2026-03-30','20??-??-??'])
    assert.deepEqual(build({ A:[{...out,leave}] }), []);
  assert.deepEqual(build({ A:[{...out,status:'inactive'}] }), []);
});

test('분대 이동과 이후의 이탈은 별도 기록으로 유지한다', () => {
  const moves = build({ Parent:[{ ...out, newteam:'Parent Zero', leave:'2026-08-18' }],
    'Parent Zero':[{ ...out, join:'2026-08-18', newteam:'' }] });
  assert.deepEqual(moves.map(m => [m.kind,m.date]), [['out',date],['transfer','2026-08-18']]);
});
