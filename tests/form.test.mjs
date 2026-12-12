import test from 'node:test';
import assert from 'node:assert/strict';
import { teamSeries, summarize, formView } from '../site/assets/modules/form.js';

const team = { id:'id', short:'NEW' };
function match(i, patch = {}) {
  return { id:'s'+i, start:new Date(Date.UTC(2026, 9, i)).toISOString(), status:'completed',
    eventSlug:'split-1-playoffs', matches:10, played:6,
    results:[{ short:'NEW', pos:3, pts:36, kills:21 }], ...patch };
}
test('서로 다른 경기 길이는 완료 게임 수로 가중하고 등수는 시리즈 기준으로 계산한다', () => {
  const list = teamSeries({ series:[match(1), match(2, { played:10, results:[{ short:'NEW', pos:11, pts:44, kills:19 }] })] }, team);
  assert.deepEqual(summarize(list), { games:16, pts:80, kills:40, perGame:5, killsPerGame:2.5, rank:7, top5:1, killShare:50 });
  assert.equal(summarize([]), null);
});

test('프로리그는 전체 결과를 팀 ID로 연결하고 중복·부분 요약·미완료·결측·스크림을 제외한다', () => {
  const data = { plForm:[['s1','pl','2026-10-01','AvB',6,[['id',15,12,8]]]],
    series:[match(1),match(2,{ eventSlug:'split-2-pro-league-emea' }),match(3,{ status:'live' }),
      match(4,{ played:0 }),match(5,{ eventSlug:'scrim' }),match(6,{results:[{short:'NEW',pos:1,pts:20,kills:null}]})] };
  const list = teamSeries(data, team);
  assert.equal(list.length,1);
  assert.equal(list[0].pos,15);
  assert.equal(list[0].category,'pl');
});

test('비교 구간까지 결과 가리기를 적용하며 10건이 안 되면 직전 5시리즈 대비 수치를 숨긴다', () => {
  const series = Array.from({length:10}, (_,i) => match(i+1));
  const guard = (html, used) => { assert.equal(used.length,10); assert.match(html,/직전 동일/); return 'hidden'; };
  assert.equal(formView({series},team,new URLSearchParams(),guard),'hidden');
  series.pop();
  assert.doesNotMatch(formView({series},team,new URLSearchParams(),s=>s),/직전 동일/);
  const html = formView({series},team,new URLSearchParams('sample=10'),s=>s);
  assert.equal(html.match(/class="tf-col"/g).length,9);
});
