import test from 'node:test';
import assert from 'node:assert/strict';
import { gameStats, analyze, verifiedGames, gameReport, powerReport } from '../site/assets/modules/performance.js';
import { remainingPlan } from '../site/assets/modules/simulator.js';

const log = [[1,[5,3,9,2],'A'],[2,[3,1,8,2],'A'],[3,[12,5,3,7],'B'],[4,[20,8,1,12],'B']];
const games = gameStats(log);
test('map averages, top-five conversion and cumulative breakdown',()=>{
  const stats=analyze(games);
  assert.deepEqual(stats.maps[0],{name:'A',count:2,rank:8.5,kills:2,pts:4});
  assert.equal(stats.conversion,.5);
  assert.equal(stats.mapDeviation,6);
  assert.equal(stats.trend,12);
  assert.equal(stats.best,20);
  assert.equal(stats.worst,3);
  assert.match(gameReport(log),/17 · 43%/);
  assert.match(gameReport(log),/<b>40<\/b>/);
  assert.match(powerReport(games,4),/<polygon/);
});
test('incomplete samples and missing axes stay unknown',()=>{
  assert.equal(gameReport(log.slice(1)),'');
  const one=analyze(games.slice(0,1));
  for(const key of ['deviation','conversion','mapDeviation','trend']) assert.equal(one[key],null);
  assert.equal(analyze(games.slice(0,3)).trend,7);
  assert.doesNotMatch(gameReport([[1,[9,3,5,4],'<tag>']]),/share-track|<tag>/);
});
test('verify game count, score, kills and chronological order',()=>{
  const s={games:4,kills:17,pts:40};
  assert.equal(verifiedGames([s],()=>log).length,4);
  for(const invalid of [{games:3},{pts:41},{kills:18}]) assert.deepEqual(verifiedGames([{...s,...invalid}],()=>log),[]);
  const chronological=verifiedGames([{id:'new',games:1,kills:3,pts:5},{id:'old',...s}],id=>id==='old'?log:log.slice(0,1));
  assert.equal(chronological[3].pts,20);
});
test('required averages clear the cutoff and tied scores give a range',()=>{
  const p=remainingPlan({base:34,gain:8,target:45,count:2,opponents:[52,50,49]});
  assert.equal(p.average,6);
  assert.equal(p.total,50);
  assert.deepEqual([p.min,p.max],[2,3]);
  assert.equal(remainingPlan({base:34,gain:0,count:3,target:37}).average,1.34);
});
test('match point can be reached exactly, including zero gain scenarios',()=>{
  const args={base:34,target:50,count:2,mp:true};
  assert.equal(remainingPlan({...args,gain:8}).reach,2);
  assert.equal(remainingPlan({...args,gain:0}).reach,null);
  assert.equal(remainingPlan({...args,base:50,gain:0}).reach,0);
});
