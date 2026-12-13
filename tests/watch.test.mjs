import test from 'node:test';
import assert from 'node:assert/strict';
import { rankHistory, nearbyRows, watchStats, watchView, onAir } from '../site/assets/modules/watch.js';
import { simulator } from '../site/assets/modules/simulator.js';

const season = {brief:{mp:50},scoring:{game:[[1,12]]},brackets:{championship:{stages:[{name:'Elimination Round 1',cut:2}]}}};
const game = {id:'x',name:'Elimination Round 1',eventSlug:'champs-2027',status:'live',
  start:'2027-01-01T01:00:00Z',matches:6,gDone:4,
  results:[50,41,34].map((pts,i)=>({short:'ABC'[i],pos:i+1,pts}))};
const priority = sh=>Number(sh==='C');
const ctx = {priority,follow:()=>true,game:()=>'',broadcast:()=>'',games:()=>[],protect:h=>h,chips:()=>''};
const draw = (s,search='')=>watchView({series:[s],season},new URLSearchParams(search),ctx);

test('favorite and selected teams compare to opposite sides of the cutoff',()=>{
  const view = watchStats(game,season,null,priority);
  assert.equal(view.chosen.short,'C');
  assert.equal(view.edge.short,'B');
  assert.equal(watchStats(game,season,'A',priority).edge.short,'C');
  assert.match(draw(game),/남은 게임<\/span> 2/);
  assert.match(draw(game),/<b>-7<\/b>/);
});
test('selection persists across score updates and transfers to simulator',()=>{
  const s = structuredClone(game);
  s.results[1].pts = 34;
  const html = draw(s,'team=B');
  assert.match(html,/진출선 동점/);
  const query = html.match(/standings\/sim\?([^"]+)/)[1].replaceAll('&amp;','&');
  const state = {};
  simulator({season,series:[s]},new URLSearchParams(query),{state,favorite:priority,protect:h=>h});
  assert.equal(state.team,'B');
});
test('partial rankings and group stages do not infer a qualification line',()=>{
  assert.doesNotMatch(draw({...game,lineup:['A','B','C','D']}),/경계 팀|진출 계산기/);
  assert.doesNotMatch(draw({...game,name:'Group Stage'}),/경계 팀|진출 계산기/);
  assert.match(draw({...game,results:[]}),/집계되면/);
});
test('match point and completed status are distinct from live cutoff play',()=>{
  const html = draw({...game,mp:true},'team=A');
  assert.match(html,/기준점 도달/);
  assert.doesNotMatch(html,/남은 게임|우승/);
  const past = {...game,status:'completed',live:true};
  assert.equal(onAir(past),false);
  assert.match(draw(past),/진행 중인 경기가 없습니다/);
});

test('nearby standings include the selected team and both sides of the line',()=>{
  const rows = Array.from({length:20},(_,i)=>({pos:i+1,short:'T'+(i+1),pts:40-i}));
  const ranks = (cut,pos)=>nearbyRows(rows,cut,rows[pos-1]).map(x=>x.pos);
  assert.deepEqual(ranks(10,13),[9,10,11,12,13]);
  assert.deepEqual(ranks(10,1),[1,8,9,10,11,12]);
  assert.deepEqual(ranks(1,20),[1,2,3,4,5,20]);
  assert.deepEqual(ranks(19,20),[16,17,18,19,20]);
});

test('standings toggle retains selection and gaps use the stated comparison team',()=>{
  assert.match(draw(game),/team=C&amp;view=all/);
  const full = draw(game,'team=A&view=all');
  assert.match(full,/점수 차 기준<\/span> · #3 C · 34 PT/);
  assert.match(full,/arena-delta">\+16</);
  assert.match(full,/team=B&amp;view=all/);
  assert.doesNotMatch(draw({...game,mp:true}),/arena-delta|진출선 주변 순위/);
  assert.doesNotMatch(draw({...game,lineup:['A','B','C','D']}),/arena-delta|진출선 주변 순위/);
});

import { scoreSignal, updateSeriesResults } from '../site/assets/modules/scores.js';

test('empty standings cannot advance the clock, unchanged valid standings recover it',()=>{
  const s = {};
  const rows = [{short:'A',pos:1,pts:0}];
  assert.equal(updateSeriesResults(s,rows,true,1000),true);
  for (const invalid of [[],[{short:'A',pos:0,pts:0}],[{short:'A',pos:1,pts:null}]]) {
    assert.equal(updateSeriesResults(s,invalid,true,40000),false);
  }
  assert.equal(s.liveAt,1000);
  assert.equal(s.results,rows);
  assert.equal(scoreSignal(s,60999).delayed,false);
  assert.equal(scoreSignal(s,61000).delayed,true);
  updateSeriesResults(s,structuredClone(rows),true,62000);
  assert.equal(scoreSignal(s,62000).delayed,false);
  assert.equal(s.liveAt,62000);
});

test('waiting, stale worker and slow polls are distinguished per series',()=>{
  assert.equal(scoreSignal({liveSince:1},5000).at,null);
  assert.equal(scoreSignal({liveSince:1},61000).delayed,true);
  assert.equal(scoreSignal({liveAt:1},61000,30000).delayed,false);
  assert.equal(scoreSignal({liveAt:1},90001,30000).delayed,true);
  assert.equal(scoreSignal({liveAt:500,liveStale:true},600).delayed,true);
  assert.equal(scoreSignal({liveAt:NaN},600).at,null);
});

const logs = {
  A:[[1,[20,8,1]],[2,[30,18,1]]],
  B:[[1,[12,5,3]],[2,[29,20,2]]],
  C:[[1,[24,15,2]],[2,[10,3,3]]],
};
const historyView = (s, games) => watchView({season,series:[s]},new URLSearchParams('team=B'),
  {...ctx,games:(_,short)=>games[short] || []});

test('history compares consecutive complete games and highlights both cutoff crossings',()=>{
  const html = historyView({...game,gDone:2},logs);
  assert.match(html,/G1 #3, G2 #2/);
  assert.match(html,/진출권 진입/);
  assert.match(html,/진출권 이탈/);
  assert.match(html,/최대 하락<\/span> <b>C<\/b>/);
  assert.doesNotMatch(historyView({...game,gDone:2,mp:true},logs),/진출권 진입|진출권 이탈/);
});

test('missing, nonconsecutive or unsynchronized games do not create a trend',()=>{
  assert.doesNotMatch(historyView(game,logs),/class="trend"/);
  const s = {...game,gDone:2};
  for (const B of [[],[logs.B[0]],[logs.B[0],[3,[29,20,2]]],[logs.B[0],[2,[28,19,2]]]]) {
    assert.doesNotMatch(historyView(s,{...logs,B}),/class="trend"/);
  }
});

test('unresolved prior ties have no invented movement and official final ranks prevail',()=>{
  const tied = {...logs,B:[[1,[20,8,1]],[2,[21,12,2]]]};
  const history = rankHistory(game.results,sh=>tied[sh],2);
  assert.equal(history[0].get('B'),undefined);
  assert.equal(history[1].get('B'),2);
  assert.doesNotMatch(historyView({...game,gDone:2},tied),/최대 상승/);
});

test('live standings changes are labelled separately from game comparisons',()=>{
  const s = {...game,results:game.results.map((r,i)=>({...r,rankChange:[0,1,-1][i]}))};
  assert.match(draw(s),/직전 순위 변동 기준/);
  assert.doesNotMatch(draw({...s,status:'completed'}),/직전 순위 변동 기준/);
  assert.doesNotMatch(draw({...s,results:s.results.slice(0,2)}),/직전 순위 변동 기준/);
});
