// Completed official games only. Never infer player participation from a current roster.
import { readJson, writeJson, UA, sleep } from './lib.mjs';
const input = readJson('raw/algs/snapshot.json');
const file = 'site/data/boxscores.json';
const cache = readJson(file,{});
const data = cache.season === input.seasonId ? cache : {season:input.seasonId, games:{}};
const series = new Map((input.series||[]).filter(x=>x[4]==='completed').map(x=>[x[0],x[10]]));
for(const [id,,,,count] of input.plForm||[]) series.set(id,count);
const limit = process.argv.includes('--backfill') ? Infinity : 24;
let attempts=0, errors=0, halted=false, loaded=0;
async function game(id,n) {
  try {
    const res=await fetch('https://prod-api.algstools.com/v1/stats/series/'+id+'/match/number/'+n,
      {headers:{'User-Agent':UA},signal:AbortSignal.timeout(12000)});
    if(res.status===429) halted=true;
    if(!res.ok) throw Error(String(res.status));
    const j=await res.json();
    const rows=(j.teams||[]).filter(t=>t.id && t.placement>0 && Number.isFinite(t.points) && Number.isFinite(t.kills));
    if(!rows.length || rows.length!==j.teams.length) throw Error('incomplete game');
    // map, teams[team ID, code, placement, points, kills, players[id,name,country,kills,damage]]
    return [j.map?.name||'',rows.map(t=>[t.id,t.shortName,t.placement,t.points,t.kills,
      (t.players||[]).filter(p=>p.id && p.name).map(p=>[p.id,p.name,p.country,p.kills,p.damageDealt??p.damage??null])])];
  } catch(e) {
    errors++;
    if(errors<4) console.warn(id,n,e.message);
  } finally { await sleep(400); }
}
const jobs=[];
const today=new Date().toISOString().slice(0,10);
data.retry??={};
for(const [id,count] of series) {
  if(!/^[A-Z0-9]{26}$/.test(id) || !Number.isInteger(count)) continue;
  const list=data.games[id]??=[];
  list.length=count;
  for(let i=0;i<count;i++) if(!list[i] && (data.retry[id+'-'+i]!==today || process.argv.includes('--backfill'))) jobs.push([id,i]);
}
async function worker(){
  while(!halted && jobs.length && attempts<limit && errors<10){
    const [id,i]=jobs.shift();attempts++;
    const item=await game(id,i+1);
    if(!item&&!halted)data.retry[id+'-'+i]=today;
    if(item){delete data.retry[id+'-'+i];data.games[id][i]=item;if(++loaded%40===0) writeJson(file,data);}
  }
}
await Promise.all([worker(),worker()]);
writeJson(file,data);
console.log({loaded,errors,remaining:jobs.length,halted});
