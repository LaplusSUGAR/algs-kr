import test from 'node:test';
import assert from 'node:assert/strict';
import { watchStats, watchView, onAir } from '../site/assets/modules/watch.js';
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
