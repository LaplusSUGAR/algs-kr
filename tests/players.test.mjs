import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerDirectory } from '../site/assets/modules/players.js';

const saved = [{ id: 'p1', name: 'First' }];
const kr = { n:'First', c:'KR', pid:'p1', r:'p' };
function directory(a, b, moves = [], follows = saved) {
  return playerDirectory({ teams: {
    A: { short:'A', roster:a }, B: { short:'B', roster:b },
  }, market:{ moves } }, follows);
}

test('선수 ID가 같으면 이름과 소속이 함께 바뀌어도 응원을 유지한다', () => {
  assert.equal(directory([kr], [])[0].short, 'A');
  const result = directory([], [{...kr, n:'Second'}]);
  assert.equal(result[0].name, 'Second');
  assert.equal(result[0].short, 'B');
  assert.deepEqual(result[0].follow, [0]);
  assert.deepEqual(saved, [{ id:'p1', name:'First' }]);
});

test('이탈·동시 소속·동명이인의 일정은 응원 선수 일정에 연결하지 않는다', () => {
  assert.equal(directory([], [])[0].short, null);
  assert.equal(directory([kr], [kr])[0].short, null);
  const result = directory([], [{ ...kr, pid:'p2' }]);
  assert.equal(result[0].short, null);
  assert.deepEqual(result[1].follow, []);
});

test('이적시장에 남은 한국 선수와 코치를 포함하고 확인된 별명만 연결한다', () => {
  const moves = [{ name:'New', previous:'Old', country:'KR', kind:'transfer' },
    { name:'Left', country:'KR', kind:'out' }];
  const result = directory([{ n:'New', c:'KR', r:'k' }], [{ n:'Other', c:'JP' }], moves, [{ name:'Old' }]);
  assert.equal(result.length, 2);
  assert.equal(result[0].staff, true);
  assert.deepEqual(result[0].follow, [0]);
  assert.equal(result[1].short, null);
});
