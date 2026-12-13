import {fetchJson,readJson,writeJson} from './lib.mjs';
const api='https://prod-api.algstools.com/v1';
const file='site/data/history.json';
const items=readJson(file,[]);
const season=readJson('raw/algs/snapshot.json');
async function refresh(){
if (!process.argv.includes('--force') && items.length && !season.events.some(([id,slug,,,,end])=>/champs|playoffs/.test(slug)&&Date.parse(end)<Date.now()&&!items.some(x=>x.id===id))) return;
const {seasons}=await fetchJson(api+'/seasons/structure');
for(const s of seasons.filter(s=>/^year-/.test(s.slug))) for(const t of s.tournaments) for(const e of t.events){
  if(!/champs|playoffs/.test(e.slug)||!(Date.parse(e.endDate)<Date.now()))continue;
  if(items.some(x=>x.id===e.id)&&!process.argv.includes('--force'))continue;
  const result=await fetchJson(api+'/events/'+e.id+'/standings').catch(()=>null);
  const rows=(result?.standings||[]).filter(r=>r.position>0).map(r=>({rank:r.position,team:r.teamId,name:r.name,
    players:(r.players||[]).filter(p=>p.role!=='coach').map(p=>[p.id,p.name,p.country||p.countryOfRepresentation||''])})).sort((a,b)=>a.rank-b.rank);
  if(rows[0]?.rank!==1||rows.length<2)continue;
  const entry={season:s.slug,id:e.id,slug:e.slug,name:t.publicNameOverride||t.name,date:e.endDate,phases:e.phases.map(p=>[p.name,p.qualificationThreshold]),rows};
  const index=items.findIndex(x=>x.id===e.id);
  if(index<0)items.push(entry);else items[index]=entry;
}
items.sort((a,b)=>b.date.localeCompare(a.date));
writeJson(file,items);
console.log(items.map(x=>[x.season,x.slug,x.rows.length,x.rows[0].name]));
}
await refresh();
