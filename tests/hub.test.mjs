import test from 'node:test';
import assert from 'node:assert/strict';
import { headToHead, playerStats, poiRows, powerIndex, labView } from '../site/assets/modules/insights.js';
import { eventsFor, interests, fanData } from '../site/assets/modules/fans.js';
import { calendar, audit, reconcileLcq, lineup } from '../scripts/quality.mjs';

const start='2027-01-28T04:00:00Z';
const match={id:'s1',name:'Group A vs B',eventSlug:'champs-2027',start,status:'pending'};
const team={id:'a',short:'A',current:true,region:'apac-n',krLevel:'team',roster:[]};
const fixture=()=>({teams:{A:team},kr:[team],series:[match],generated:start,champsSeeds:Array.from({length:40},(_,i)=>i?'T'+i:'A')});
const game=['Storm Point',[['a','A',1,18,6,[['K','Korean','KR',3,null],['B','Other','JP',3,240]]]]];

test('head to head uses exact series IDs and not shared names',()=>{
  assert.equal(headToHead([match],[{...match,id:'x'}]).length,0);
  assert.equal(headToHead([match],[match]).length,1);
});
test('personal stats count participation once and preserve missing damage',()=>{
  const stats=playerStats({s1:[game,null,game],extra:[game]},new Map([['s1',start]]));
  const k=stats.find(x=>x.kr);
  assert.equal(k.count,2);assert.equal(k.share,50);assert.equal(k.damage,null);
  assert.equal(stats.find(x=>!x.kr).damage,240);
});
test('draft only joins confirmed series, map and team ID',()=>{
  const data=fixture();
  data.poi={s1:{done:1,maps:[{map:'Storm Point',picks:[[1,'a','A','POI',25,40],[2,'b','B','POI2',50,50]]}]}};
  const boxes={s1:[game,['Olympus',game[1]]],s2:[game]};
  assert.deepEqual(poiRows(data,boxes).map(p=>p.matches.length),[1,0]);
  data.poi.s1.done=0;
  assert.deepEqual(poiRows(data,boxes),[]);
});
test('power rankings exclude future games and small samples',()=>{
  const data=fixture();
  data.series=Array.from({length:4},(_,i)=>({...match,id:'m'+i,start:new Date(2027,0,1+i).toISOString(),status:'completed',played:6,results:[{short:'A',pts:56,kills:30,pos:3}]}));
  assert.equal(powerIndex(data,Date.parse(data.series[2].start)).length,0);
  const [r]=powerIndex(data,Date.parse(start));
  assert.equal(r.n,4);assert.ok(r.score>=0&&r.score<=100);
});
test('calendar and personalized schedule include championship groups only for participants',()=>{
  const data=fixture();
  assert.equal(lineup(data,match).length,20);
  assert.equal(lineup(data,{...match,name:'Group C vs D'}).includes('A'),false);
  const ctx={favorites:['a'],people:[],lineup:s=>lineup(data,s),live:[]};
  assert.equal(fanData(data,ctx,true).matches.length,1);
  const ics=calendar(data);
  assert.match(ics,/DTSTART:20270128T040000Z/);assert.match(ics,/DESCRIPTION:A/);
  assert.ok(ics.split('\r\n').every(l=>Buffer.byteLength(l)<=75));
  data.series=[{...match,timeTbd:true}];assert.doesNotMatch(calendar(data),/VEVENT/);
});
test('alerts respect team, start window, stream and roster categories',()=>{
  const when=Date.parse(start);
  const data=fixture();data.rosterLog=[{team:'A',out:['X'],date:'2027-01-25'}];
  const ctx={favorites:[],people:[{short:'A',name:'X',follow:[0]}],live:[{who:'X',key:'x'}],lineup:()=>['A']};
  const feed=fanData(data,ctx,true);
  assert.ok(interests(data,[],ctx.people).has('A'));
  assert.deepEqual(eventsFor(feed,when-1800000).map(e=>e[0]),['soon','roster','stream']);
  assert.equal(eventsFor(feed,when-1800001).length,2);
  feed.matches[0].s={...match,live:true};assert.equal(eventsFor(feed,when)[0][0],'start');
  feed.matches[0].s={...match,status:'completed'};assert.equal(eventsFor(feed,when)[0][0],'end');
});
test('audit reports duplicate seeds, stale sources and retained departures',()=>{
  const d=fixture();d.champsSeeds=['A','A'];d.teams.A={...team,roster:[{n:'X'}]};
  d.rosterLog=[{team:'A',kind:'departure',out:['X'],date:'2026-01-01'}];
  for(const kind of ['source','departure','seed','lineup']) assert.ok(audit(d,null).some(w=>w.type===kind));
});
test('LCQ identical codes reconcile only on verified totals and IDs',()=>{
  const s={id:'s',eventId:'e',played:1,results:[{short:'AA',pts:5,kills:2},{short:'AA',pts:8,kills:4}]};
  const events=[{eventId:'e',teams:[{short:'AA',id:'a'},{short:'RL',id:'b'}]}];
  const box={s:[['map',[['b','AA',2,8,4],['a','AA',1,5,2]]]]};
  reconcileLcq([s],events,{s:[null]},{});assert.equal(s.results[1].short,'AA');
  reconcileLcq([s],events,box,{});assert.equal(s.results[1].short,'RL');
});
test('history preserves names and escapes data in output',()=>{
  const entry={season:'year-5',id:'x',name:'Finals',date:start,rows:[{rank:1,team:'a',name:'<b>',players:[['1','<tag>','KR']]}]};
  const out=labView({...fixture(),season:{name:'ALGS'}},new URLSearchParams(),'archive',[],{history:[entry]});
  assert.match(out,/&lt;tag&gt;/);assert.doesNotMatch(out,/<tag>/);
});
