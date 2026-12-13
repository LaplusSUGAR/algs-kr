import {esc,dayKey} from './format.js';
import {teamSeries,summarize} from './form.js';

const avg=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const fmt=n=>Number.isFinite(n)?n.toFixed(2):'–';
const enc=encodeURIComponent;
const uniq=a=>[...new Set(a)];
const clip=n=>Math.min(1,Math.max(0,n));
export const heading=title=>`<h1 class="title">${title}</h1>`;
export const note=t=>`<p class="sim-note">${t}</p>`;
export const card=(name,body)=>`<section class="fan-card"><h2 class="h2">${name}</h2>${body}</section>`;
export function select(name,label,items,value){
  return `<label><span>${label}</span><select data-filter="${name}">${items.map(([v,text])=>`<option value="${esc(v)}"${String(v)===String(value)?' selected':''}>${esc(text)}</option>`).join('')}</select></label>`;
}
const controls=(...items)=>`<div class="fan-controls">${items.join('')}</div>`;
const table=(heads,rows)=>rows.length?`<div class="fan-scroll" tabindex="0"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:note('조건에 맞는 기록이 없습니다.');
const link=sh=>`<a href="#/teams/${enc(sh)}">${esc(sh)}</a>`;
const pick=(items,q,key,def)=>items.find(r=>r[0]===q.get(key))?.[0]??def??items[0]?.[0];
const teamOptions=data=>Object.values(data.teams).filter(t=>t.current).sort((a,b)=>a.short.localeCompare(b.short)).map(t=>[t.short,t.short+' · '+t.name]);
const options=[['all','전체'],['pl','프로리그'],['intl','국제전'],['lcq','LCQ']];
export function headToHead(left,right) {
  const other=new Map(right.map(r=>[r.id,r]));
  return left.filter(r=>other.has(r.id)).map(r=>[r,other.get(r.id)]);
}
function compare(data,q,favs,logo){
  const teams=teamOptions(data);
  if(teams.length<2)return note('조건에 맞는 기록이 없습니다.');
  const a=pick(teams,q,'a',teams.find(([sh])=>favs.includes(sh))?.[0]||teams.find(([sh])=>data.kr?.some(k=>k.short===sh))?.[0]||teams[0][0]);
  const rest=teams.filter(([sh])=>sh!==a);
  const b=pick(rest,q,'b',rest.find(([sh])=>favs.includes(sh))?.[0]||rest.find(([sh])=>data.kr?.some(k=>k.short===sh)&&data.teams[sh].region===data.teams[a].region)?.[0]||rest[0][0]);
  const scope=pick(options,q,'scope'), same=q.get('same')==='1';
  const list=sh=>teamSeries(data,data.teams[sh]).filter(r=>scope==='all'||r.category===scope);
  const l=list(a),r=list(b), pairs=headToHead(l,r);
  const stat=(rows,i)=>summarize(same?pairs.map(p=>p[i]):rows);
  const x=stat(l,0),y=stat(r,1);
  const rows=[['시리즈',(_,i)=>same?pairs.length:i?r.length:l.length],['게임',v=>v.games],['평균 시리즈 순위',v=>fmt(v.rank)],['게임당 킬',v=>fmt(v.killsPerGame)],['게임당 득점',v=>fmt(v.perGame)],['TOP 5', (v,i)=>fmt(100*v.top5/(same?pairs.length:i?r.length:l.length))+'%']];
  const wins=pairs.filter(([u,v])=>u.pos<v.pos).length,loss=pairs.filter(([u,v])=>u.pos>v.pos).length;
  return controls(select('a','기준 팀',teams,a),select('b','비교 팀',rest,b),select('scope','대회',options,scope),select('same','표본',[['0','전체 경기'],['1','동일 로비']],same?'1':'0'))+
    card('팀 전력 비교',table(['',logo(a)+link(a),logo(b)+link(b)],rows.map(([k,f])=>[k,x?f(x,0):'–',y?f(y,1):'–'])))+
    card('동일 로비',`<div class="duel"><b>${esc(a)}</b><strong>${wins} – ${loss}</strong><b>${esc(b)}</b></div>`+note('같은 시리즈에서 더 높은 순위를 기록한 횟수입니다.')+
    table(['경기',esc(a),esc(b)],pairs.map(([u,v])=>[data.series.some(s=>s.id===u.id)?`<a href="#/schedule/watch?s=${enc(u.id)}&amp;team=${enc(a)}">${dayKey(u.start)}</a>`:dayKey(u.start),'#'+u.pos+' · '+u.pts+' PT','#'+v.pos+' · '+v.pts+' PT'])));
}

export function playerStats(games,series){
  const players=new Map();
  for(const [sid,log] of Object.entries(games)){
    if(!series.has(sid))continue;
    for(const [i,entry] of log.entries()){
      if(!entry)continue;
      const seen=new Set();
      for(const [,team,,,teamKills,roster] of entry[1])for(const [id,name,country,kills,damage] of roster){
        if(!id||!Number.isFinite(kills)||seen.has(id))continue;
        seen.add(id);
        const p=players.get(id)||{id,name,kr:false,rows:[]};
        if(country==='KR')p.kr=true;
        p.rows.push({sid,team,kills,damage,teamKills,n:i+1,start:series.get(sid)});
        players.set(id,p);
      }
    }
  }
  return [...players.values()].map(p=>{
    p.rows.sort((a,b)=>b.start.localeCompare(a.start)||b.n-a.n);
    const total=p.rows.reduce((sum,x)=>sum+x.teamKills,0);
    const hits=p.rows.filter(x=>Number.isFinite(x.damage));
    return {...p,count:p.rows.length,kpg:avg(p.rows.map(r=>r.kills)),damage:avg(hits.map(x=>x.damage)),damageCount:hits.length,
      share:total?p.rows.reduce((sum,x)=>sum+x.kills,0)*100/total:null};
  }).sort((a,b)=>b.kpg-a.kpg||b.count-a.count);
}
function players(data,q,games){
  const ids=new Map(data.series.filter(s=>s.status==='completed').map(s=>[s.id,s.start]));
  for(const [id,,start] of data.plForm||[])ids.set(id,start);
  const all=playerStats(games,ids);
  const country=q.get('country')==='all'?'all':'KR';
  const min=['1','6','18'].includes(q.get('min'))?q.get('min'):'1';
  const list=all.filter(p=>(country==='all'||p.kr)&&p.count>=Number(min));
  const filters=controls(select('country','국적',[['KR','한국'],['all','전체']],country),select('min','최소 게임',[['1','1'],['6','6'],['18','18']],min));
  if(!list.length)return filters+note('조건에 맞는 기록이 없습니다.');
  const choices=list.map(p=>[p.id,p.name]);
  const left=pick(choices,q,'p'), others=choices.filter(([id])=>id!==left),right=pick(others,q,'v');
  const pair=[left,right].map(id=>list.find(p=>p.id===id)).filter(Boolean);
  const summary=table(['',...pair.map(p=>esc(p.name))],[['게임',p=>p.count],['게임당 킬',p=>fmt(p.kpg)],['킬 기여도',p=>p.share==null?'–':fmt(p.share)+'%'],['평균 피해량',p=>p.damageCount?fmt(p.damage)+' ('+p.damageCount+')':'–'],['최근 5게임',p=>p.rows.slice(0,5).map(r=>r.kills).join(' · ')],['출전 팀',p=>esc(uniq(p.rows.map(r=>r.team)).join(' · '))]].map(([label,f])=>[label,...pair.map(f)]));
  return filters+card('선수 비교',controls(select('p','선수',choices,left),others.length?select('v','비교 선수',others,right):'')+summary+
    note('출전 팀은 경기 당시 소속입니다. 최근 기록은 최신순이며 피해량 미제공 시 –로 표시합니다.'))+
    card('게임당 킬',table(['#','선수','게임','K/G','킬 기여도'],list.map((p,i)=>[i+1,`<a href="#/teams?g=stats&amp;country=${country}&amp;min=${min}&amp;p=${enc(p.id)}">${esc(p.name)}</a>`,p.count,fmt(p.kpg),p.share==null?'–':fmt(p.share)+'%'])));
}

export function poiRows(data,games) {
  const rows=[];
  for(const s of data.series){
    const draft=data.poi?.[s.id];
    if(!draft?.done)continue;
    for(const {map,picks} of draft.maps)for(const [,id,name,spot,x,y] of picks){
      const team=data.lcq?.find(e=>e.eventId===s.eventId)?.teams.find(t=>t.id===id)||Object.values(data.teams).find(t=>t.id===id);
      if(!id||!spot)continue;
      const matches=(games[s.id]||[]).filter(g=>g && g[0]===map).map(g=>g[1].find(t=>t[0]===id)).filter(Boolean);
      rows.push({map,id,x,y,name:team?.short||name,spot,sid:s.id,start:s.start,kr:data.teams[team?.short]?.krLevel, matches});
    }
  }
  return rows.sort((a,b)=>b.start.localeCompare(a.start));
}
function pois(data,q,games){
  const rows=poiRows(data,games), maps=uniq(rows.map(x=>x.map)).map(x=>[x,x]);
  const map=pick(maps,q,'map'), only=q.get('kr')==='1';
  const scope=rows.filter(x=>x.map===map&&(!only||x.kr&&x.kr!=='none'));
  const teams=[['all','전체'],...new Map(scope.map(x=>[x.id,x.name])).entries()].sort((a,b)=>a[0]==='all'?-1:b[0]==='all'?1:a[1].localeCompare(b[1]));
  const team=pick(teams,q,'team');
  const subset=scope.filter(x=>team==='all'||x.id===team);
  const spots=[['all','전체'],...uniq(subset.map(x=>x.spot)).map(s=>[s,s])];
  const spotPick=pick(spots,q,'spot');
  const filtered=subset.filter(x=>spotPick==='all'||x.spot===spotPick);
  const groups=uniq(filtered.map(x=>x.spot)).map(name=>{
    const picks=filtered.filter(x=>x.spot===name), logs=picks.flatMap(x=>x.matches);
    return [esc(name),picks.length,logs.length,fmt(avg(logs.map(x=>x[2]))),fmt(avg(logs.map(x=>x[3])))];
  }).sort((a,b)=>b[1]-a[1]);
  const base=Object.values(data.poi||{}).flatMap(p=>p.maps||[]).find(m=>m.map===map)?.base;
  const selected=filtered.filter(x=>Number.isFinite(x.x)&&Number.isFinite(x.y));
  const pins=uniq(selected.map(x=>x.spot)).map((spot,i)=>{
    const p=selected.find(x=>x.spot===spot);
    return `<a href="#/teams?g=poi&amp;map=${enc(map)}&amp;team=${enc(team)}&amp;kr=${only?1:0}&amp;spot=${enc(spot)}" title="${esc(spot)}" style="left:${p.x}%;top:${p.y}%">${i+1}</a>`;
  });
  const graphic=base&&pins.length ? `<div class="fan-map"><img src="${esc(base)}" alt="${esc(map)}">${pins.join('')}</div><p class="sim-note">${uniq(selected.map(x=>x.spot)).map((spot,i)=>i+1+' · '+esc(spot)).join('　')}</p>` : '';
  return controls(select('map','맵',maps,map),select('kr','대상',[['0','전체'],['1','한국 팀']],only?'1':'0'),select('team','팀',teams,team),select('spot','POI',spots,spotPick))+
    card('드래프트 지점별 성적',graphic+note('확정 드래프트와 같은 시리즈·맵·팀 ID의 게임만 연결합니다. 실제 착지와 다를 수 있습니다.')+
      table(['POI','선택','게임','평균 순위','PT/G'],groups))+
    card('선택 이력',table(['경기','팀','POI','이전 선택'],filtered.map(row=>{
      const previous=rows.find(p=>p.map===map&&p.id===row.id&&p.start<row.start);
      return [`<a href="#/schedule/watch?s=${enc(row.sid)}">${dayKey(row.start)}</a>`,esc(row.name),esc(row.spot),previous?esc(previous.spot):'–'];
    })));
}

// Use only series completed before the requested cutoff, never future results.
export function powerIndex(data,at=Date.now(),region='all'){
  const result=[];
  for(const t of Object.values(data.teams).filter(t=>t.current && (region==='all'||region==='kr'&&t.krLevel&&t.krLevel!=='none'||t.region===region))){
    const all=teamSeries(data,t).filter(r=>Date.parse(r.start)<at);
    if(all.length<3)continue;
    const sample=all.slice(0,5),intl=all.filter(r=>r.category==='intl').slice(0,5);
    const rankScore=rows=>avg(rows.map(r=>clip((20-r.pos)/19)));
    const values=sample.map(r=>r.pts/r.games);
    const mean=avg(values);
    const deviation=Math.sqrt(avg(values.map(x=>(x-mean)**2)));
    const momentum=avg(values.slice(0,2))-avg(values.slice(-2));
    const parts=[rankScore(sample)*35,intl.length?rankScore(intl)*25:null,clip(mean/15)*20,clip(1-deviation/10)*10,clip(.5+momentum/20)*10];
    const score=parts.reduce((a,b)=>a+(b||0),0)*100/(intl.length?100:75);
    result.push({short:t.short,score,parts,n:sample.length,region:t.region});
  }
  return result.sort((a,b)=>b.score-a.score||a.short.localeCompare(b.short,'en'));
}
function power(data,q,logo){
  const options=[['all','전체'],['kr','한국 팀'],...uniq(Object.values(data.teams).map(t=>t.region).filter(Boolean)).map(r=>[r,r])];
  const region=pick(options,q,'region');
  const at=data.archived?Date.parse(data.generated):Date.now();
  const monday=new Date(at+9*3600000);
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  monday.setUTCHours(0,0,0,0);
  const before=powerIndex(data,+monday-9*3600000,region);
  const items=powerIndex(data,at,region);
  return controls(select('region','지역',options,region))+card('EASY 파워랭킹',
    note('공식 순위와 별개인 자체 지표입니다. 변동은 월요일 0시 KST 이전 경기와 비교합니다.')+
    table(['#','팀','점수','주간 변동','시리즈'],items.map((x,i)=>{
      const past=before.findIndex(t=>t.short===x.short);
      return [i+1,logo(x.short)+link(x.short),`<b>${fmt(x.score)}</b><i class="fan-meter" style="width:${x.score}%"></i>`,past<0?'NEW':past===i?'–':(past>i?'▲':'▼')+Math.abs(past-i),x.n];
    }))+
    `<details><summary>산정 기준</summary>${note('최소 3시리즈가 필요합니다. 최근 5시리즈 순위 35%, 최근 국제전 5시리즈 순위 25%, 게임당 점수 20%, 안정성 10%, 상승세 10%입니다. 국제전 미참가 팀은 나머지 75점을 100점으로 환산합니다.')}
    ${note('순위는 1~20위, 평균은 0~15점, 게임당 점수 표준편차는 10~0점, 앞뒤 두 시리즈의 평균 차는 −10~10점을 기준으로 제한합니다.')}</details>`);
}

function archive(data,q,history){
  const options=history.map(e=>[e.id,e.season.toUpperCase()+' · '+e.name]);
  const event=history.find(e=>e.id===pick(options,q,'event'));
  if(!event)return note('조건에 맞는 기록이 없습니다.');
  const ids=new Set(history.flatMap(e=>e.rows.flatMap(t=>t.players.filter(p=>p[2]==='KR').map(p=>p[0]))));
  const names=new Map([...history].reverse().flatMap(e=>e.rows.flatMap(t=>t.players.map(p=>[p[0],p[1]]))));
  const players=[...names].filter(([id])=>id).sort((a,b)=>a[1].localeCompare(b[1]));
  const pid=pick(players,q,'player',players.find(([id])=>ids.has(id))?.[0]);
  const career=history.flatMap(e=>e.rows.filter(r=>r.players.some(p=>p[0]===pid)).map(r=>[e,r]));
  const kr=q.get('kr')==='1';
  const prev=history.filter(e=>e.date<event.date);
  return card('역대 국제전 우승팀',table(['시즌','대회','우승'],history.map(e=>[esc(e.season),`<a href="#/teams?g=archive&amp;event=${enc(e.id)}">${esc(e.name)}</a>`,esc(e.rows[0].name)])))+
    controls(select('event','대회',options,event.id),select('kr','대상',[['0','전체'],['1','한국 선수 포함']],kr?'1':'0'))+
    card('최종 순위',`<a class="more" href="https://algs.ea.com/en/${enc(event.season)}/${enc(event.slug)}" target="_blank" rel="noopener">공식 경기 기록</a>`+
    table(['#','팀','선수'],event.rows.filter(r=>!kr||r.players.some(p=>ids.has(p[0]))).map(r=>{
      const was=prev.map(e=>e.rows.find(t=>r.team&&t.team===r.team)).find(Boolean);
      return [r.rank,esc(r.name)+(was && was.name!==r.name?`<small>${esc(was.name)} → ${esc(r.name)}</small>`:''),r.players.map(([id,n])=>`<a href="#/teams?g=archive&amp;event=${enc(event.id)}&amp;player=${enc(id)}">${ids.has(id)?'★ ':''}${esc(n)}</a>`).join(' · ')];
    }))+note('★ 공식 기록에서 한국 국적이 확인된 선수입니다. 국적 누락으로 일부 선수가 빠질 수 있습니다.'))+
    card('선수 커리어',controls(select('player','선수',players,pid))+table(['대회','팀','#'],career.map(([e,r])=>[esc(e.name),esc(r.name),r.rank])))+
    card('시즌 규정',table(['시즌','대회','진행 단계'],history.map(e=>[esc(e.season),esc(e.name),esc((e.phases||[]).map(([n,k])=>n+(k?' ('+k+')':'')).join(' → '))]))+`<a href="#/rules?s=format">${esc(data.season.name)}</a>`+(data.seasons||[]).map(x=>` · <a href="?y=${enc(x.slug)}#/rules?s=format">${esc(x.name)}</a>`).join(''));
}

export const labNames={compare:'팀 비교',stats:'선수 통계',poi:'POI 분석',power:'파워랭킹',archive:'시즌 아카이브'};
export function labView(data,q,g,favs,files,logo=()=>''){
  const source=g==='archive'?'history':['stats','poi'].includes(g)?'boxscores':null;
  const file=source&&files[source];
  const title=heading(labNames[g]);
  if(source && (!file||file.error||file.waiting))return title+(file?.error?'<button class="fan-btn" data-retry>다시 불러오기</button>':'<p class="fan-wait" role="status">공식 경기 기록을 불러오는 중…</p>');
  const games=file?.season===data.seasonId?file?.games||{}:{};
  const view={compare:()=>compare(data,q,favs,logo),stats:()=>players(data,q,games),poi:()=>pois(data,q,games),power:()=>power(data,q,logo),archive:()=>archive(data,q,file)};
  return title+`<div class="fan-lab">${view[g]()}<div class="fan-actions"><button type="button" data-export>첫 표 이미지 저장</button></div></div>`;
}
// Export only the visible, selected comparison, never private notification settings.
export function saveTable(root,title,season){
  const table=root.querySelector('.fan-scroll table');
  if(!table||table.closest('[inert]'))return;
  const rows=[...table.rows].slice(0,11).map(tr=>[...tr.cells].map(c=>c.innerText.replace(/\s+/g,' ').trim()));
  const canvas=document.createElement('canvas');
  canvas.width=1200;canvas.height=260+rows.length*68;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#171b24';ctx.fillRect(0,0,1200,canvas.height);
  ctx.fillStyle='#ff435b';ctx.fillRect(0,0,1200,10);
  ctx.font='bold 26px sans-serif';ctx.fillText('EASY ALGS KR   /   '+season,56,68);
  ctx.fillStyle='white';ctx.font='bold 44px sans-serif';ctx.fillText(title,56,133,1080);
  rows.forEach((row,i)=>{
    ctx.fillStyle=i%2?'#222938':'#1b202b';ctx.fillRect(40,160+i*68,1120,68);
    ctx.fillStyle=i?'#fff':'#f7aab3';ctx.font=(i?'bold 26':'22')+'px sans-serif';
    const width=1080/row.length;
    row.forEach((text,j)=>ctx.fillText(text,60+j*width,204+i*68,width-15));
  });
  ctx.fillStyle='#a1adc1';ctx.font='22px sans-serif';ctx.fillText('laplussugar.github.io/algs-kr/     '+dayKey(Date.now())+' KST',56,canvas.height-42);
  canvas.toBlob(blob=>{
    if(!blob)return;
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='easy-algs-'+dayKey(Date.now())+'.png';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  });
}
