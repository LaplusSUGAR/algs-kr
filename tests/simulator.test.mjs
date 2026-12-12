import test from 'node:test';
import assert from 'node:assert/strict';
import { project, simulator, scenarioRule } from '../site/assets/modules/simulator.js';

const scoring = [[1,12],[3,7],[5,4],[10,2]];
const season = { scoring:{game:scoring}, brief:{kill:1,lobby:20,mp:50}, cpDirectSlots:2,
  brackets:{ championship:{stages:[{name:'Elimination Round 1',cut:2}]}} };
const results = [50,41,34].map((pts,i) => ({ short:'ABC'[i], pos:i+1, pts }));
const game = {id:'round',eventSlug:'champs-2027',name:'Elimination Round 1',status:'live',
  start:'2027-01-01T01:00:00Z',results,matches:6,gDone:4};
function view(data, query='') {
  const state = {};
  const draw = () => simulator({season,series:[],...data}, new URLSearchParams(query),
    {state,favorite:t=>t==='C',protect:x=>x});
  return {draw,state};
}

test('tie requires one extra point only for a strict cutoff', () => {
  const args = {base:34,target:41,place:5,kills:3,scoring,killValue:1};
  assert.equal(project(args).need(5),4);
  assert.equal(project({...args,mp:true}).need(5),3);
  assert.equal(project({...args,killValue:2}).need(5),2);
  assert.equal(project(args).need(1),0);
});

test('live favorite follows updated scores and ties span the cutoff', () => {
  const series = [structuredClone(game)];
  const {state,draw} = view({series});
  assert.match(draw(),/남은 게임<\/span> 2/);
  assert.equal(state.team,'C');
  assert.match(draw(),/예상 진출권</);
  state.rival = 1;
  assert.match(draw(),/#2–3/);
  assert.match(draw(),/진출선 동점/);
  assert.deepEqual(series[0],game);
  series[0].results[1].pts++;
  assert.match(draw(),/예상 진출권 밖/);
});

test('match point threshold applies before a subsequent game win', () => {
  const {draw,state} = view({series:[{...game,mp:true,mpThreshold:42}]});
  assert.match(draw(),/다음 게임부터/);
  state.team = 'A';
  assert.match(draw(),/이미 기준점 도달/);
  assert.equal(scenarioRule({...game,name:'Group Stage'},season),null);
  assert.match(view({series:[{...game,results:results.slice(0,2)}]}).draw(),/집계되면/);
});

test('CP excludes game points and closes after qualification is locked', () => {
  const cp = results.map(({short,pos,pts})=>({short,rank:pos,total:pts}));
  const {state,draw} = view({cp},'s=cp');
  assert.match(draw(),/<strong>34<\/strong>/);
  state.bonus = 7;
  assert.match(draw(),/진출선 동점/);
  assert.match(view({cp,meta:{cpLock:['A','B']}},'s=cp').draw(),/직행 팀이 확정/);
});

test('quick picks reflect a moving cutoff and respect the kill input limit',()=>{
  const {state,draw} = view({});
  assert.match(draw(),/data-rank="5" data-need="4"/);
  state.rival = 2;
  assert.match(draw(),/data-rank="5" data-need="6"/);
  state.target = 999;
  assert.match(draw(),/data-rank="5" data-need="964" disabled/);
  assert.doesNotMatch(draw(),/schedule\/watch/);
});

test('return link follows the team selected in the simulator',()=>{
  const {state,draw} = view({series:[game]},'s=round&team=A');
  assert.match(draw(),/schedule\/watch\?s=round&amp;team=A/);
  state.team = 'B';
  assert.match(draw(),/schedule\/watch\?s=round&amp;team=B/);
  assert.equal(state.defaults.team,undefined);
  assert.doesNotMatch(view({cp:[],meta:{cpLock:['A']}},'s=cp').draw(),/data-reset|data-rank/);
});
