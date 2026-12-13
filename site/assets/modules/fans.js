import {esc,ko,PHASE_KO,EVENT_KO,dateTime,dayKey} from './format.js';
import {teamSeries,summarize} from './form.js';
import {heading,note,card} from './insights.js';
import {store} from './storage.js';

const enc=encodeURIComponent;
const row=(href,label,meta)=>`<a class="fan-line" href="${esc(href)}"><b>${esc(label)}</b><span>${esc(meta)} ›</span></a>`;
const name=(s,t=x=>x)=>[t(ko(s.event,EVENT_KO)),t(ko(s.name,PHASE_KO))].filter(Boolean).join(' · ');
const day=86400000;
const states=[['soon','경기 30분 전'],['start','경기 시작'],['end','경기 종료'],['roster','로스터 변경'],['stream','방송 시작']];
const prefs=()=>store.get('fanAlerts',[]);
export function interests(data,ids,people){
  return new Set([...Object.values(data.teams).filter(t=>ids.includes(t.id)).map(t=>t.short),
    ...people.filter(p=>p.short&&p.follow.length).map(p=>p.short)]);
}
export function fanData(data,ctx,personal){
  const shorts=personal?interests(data,ctx.favorites,ctx.people):new Set(data.kr.map(t=>t.short));
  const people=ctx.people.filter(p=>!personal||p.follow.length);
  const matches=data.series.map(s=>{
    const teams=[...new Set([...(s.results||[]).map(r=>r.short),...ctx.lineup(s)])].filter(t=>shorts.has(t));
    return {s,teams};
  }).filter(x=>x.teams.length);
  const streams=ctx.live.filter(l=>shorts.has(l.team)||people.some(p=>p.name.toLowerCase()===String(l.who).toLowerCase()));
  const changes=(data.rosterLog||[]).filter(m=>shorts.has(m.team)||people.some(p=>[...m.in||[],...m.out||[]].includes(p.name)));
  return {shorts,people,matches,streams,changes};
}

export function eventsFor({matches,streams,changes},now){
  const list=[];
  for(const {s,teams} of matches){
    const left=Date.parse(s.start)-now;
    const label=teams.join(' · ')+' / '+name(s);
    if(s.status==='completed')list.push(['end',s.id,label,'#/schedule/watch?s='+enc(s.id)]);
    else if(s.live||s.status==='live')list.push(['start',s.id,label,'#/schedule/watch?s='+enc(s.id)]);
    else if(!s.timeTbd&&left>0&&left<=1800000)list.push(['soon',s.id+s.start,label,'#/schedule']);
  }
  for(const c of changes)list.push(['roster',JSON.stringify([c.team,c.date||c.at,c.in,c.out]),c.team+' · '+[...c.in||[],...c.out||[]].join(', '),'#/teams?g=moves']);
  for(const l of streams)list.push(['stream',l.key+'|'+l.platform+'|'+(l.startedAt||l.embed?.id||''),l.who||l.team,'#/streams?s=live']);
  return list;
}
let previous=null;
export function checkAlerts(data,ctx){
  const enabled=prefs();
  if(!enabled.length||!('Notification' in window)||Notification.permission!=='granted')return;
  const list=eventsFor(fanData(data,ctx,true),ctx.now);
  const current=new Set(list.map(([kind,id])=>kind+id));
  const sent=store.get('fanSent',[]);
  for(const [kind,id,body,url] of list){
    const key=kind+id;
    if(!enabled.includes(kind)||previous?.has(key)||(!previous&&kind!=='soon')||sent.includes(key))continue;
    try{
      const n=new Notification('EASY ALGS KR · '+ctx.t(states.find(x=>x[0]===kind)[1]),{body,tag:key});
      n.onclick=()=>{window.focus();location.hash=url;n.close();};
      sent.push(key);
    }catch{store.set('notifyFailure',true);}
  }
  if(sent.length)store.set('fanSent',sent.slice(-150));
  previous=current;
}
export function bindAlerts(root,render){
  for(const input of root.querySelectorAll('[data-alert]')) input.onchange=async()=>{
    const key=input.dataset.alert;
    const enabled=new Set(prefs());
    if(input.checked){
      let granted=false;
      try{granted=Notification.permission==='granted'||await Notification.requestPermission()==='granted';}catch{}
      if(!granted){input.checked=false;store.set('notifyFailure',true);render();return;}
      store.set('notifyFailure',false);enabled.add(key);
    }else enabled.delete(key);
    store.set('fanAlerts',[...enabled]);previous=null;render();
  };
}
function alerts(matches){
  const supported='Notification' in window && window.isSecureContext && Notification.permission!=='denied';
  const url=new URL('data/schedule.ics',location.href);
  const ids=matches.map(x=>x.s).filter(s=>!s.timeTbd&&s.status!=='completed'&&Number.isFinite(Date.parse(s.start))).map(s=>s.id);
  return card('일정과 알림',note('사이트가 열려 있는 동안 응원 팀과 선수 소식을 알립니다. 브라우저에서 알림을 허용해 주세요.')+
    (supported?states.map(([key,label])=>`<label class="fan-line"><span>${label}</span><input type="checkbox" data-alert="${key}" ${prefs().includes(key)?'checked':''}></label>`).join(''):'')+
    (!supported||store.get('notifyFailure',false)?note('이 브라우저에서는 알림을 사용할 수 없습니다. 캘린더 구독을 이용하세요.'):'')+
    `<div class="fan-actions">${ids.length?`<button type="button" data-ics="${esc(ids.join(','))}">내 경기 저장</button>`:''}
    <a href="${esc(url.href.replace(/^https?:/,'webcal:'))}">전체 일정 구독</a><a href="${esc(url.href)}" download="algs.ics">ICS</a></div>`+note('종료 시각은 시작 후 4시간으로 가정합니다.'));
}

export function hub(data,ctx,personal){
  const {shorts,people,matches,streams,changes}=fanData(data,ctx,personal);
  const now=ctx.now;
  const upcoming=matches.filter(({s})=>s.status!=='completed').sort((a,b)=>Date.parse(a.s.start)-Date.parse(b.s.start));
  const past=matches.filter(({s})=>s.status==='completed').sort((a,b)=>Date.parse(b.s.start)-Date.parse(a.s.start));
  const today=upcoming.filter(({s})=>dayKey(s.start)===dayKey(now));
  const fixture=({s,teams})=>row(s.live||s.status==='live'?'#/schedule/watch?s='+enc(s.id):'#/schedule',teams.join(' · '),[s.live?'LIVE':s.timeTbd?'TBD':dateTime(s.start),[ctx.t(ko(s.event,EVENT_KO)),ctx.t(ko(s.name,PHASE_KO))].join(' · ')].join(' · '));
  const result=({s,teams})=>ctx.spoil(row('#/schedule/watch?s='+enc(s.id),s.results?.filter(r=>teams.includes(r.short)).map(r=>r.short+' #'+r.pos+' · '+r.pts+' PT').join(' / ')||teams.join(' · '),dateTime(s.start)+' · '+name(s,ctx.t)),s);
  const current=[...shorts].map(sh=>data.teams[sh]).filter(Boolean);
  const focus=current.map(t=>{
    const list=teamSeries(data,t);
    return {t,list,stat:summarize(list.slice(0,5)),prior:list.length>=10?summarize(list.slice(5,10)):null};
  }).filter(x=>x.stat).sort((a,b)=>b.stat.perGame-a.stat.perGame);
  const news=changes.filter(c=>personal||Date.parse(c.date||c.at)>now-day);
  const last=past.filter(({s})=>personal||dayKey(s.start)===dayKey(now-day)||dayKey(s.start)===dayKey(now));
  const blocks=[
    card(personal?'내 경기':'오늘 경기',(personal?upcoming.slice(0,6):today).map(fixture).join('')||note('오늘 예정된 경기가 없습니다.')+(!personal?upcoming.slice(0,1).map(fixture).join(''):'')),
    card(personal?'최근 경기':'어제와 오늘의 결과',last.slice(0,5).map(result).join('')||note('해당 기간에 종료된 경기가 없습니다.')),
    card('지금 방송 중',streams.map(l=>row(ctx.stream(l),l.who||l.team,l.platform)).join('')||row('#/streams','방송','OFFLINE')),
    card(personal?'로스터 변경':'24시간 로스터 변경',news.slice(0,6).map(c=>row('#/teams?g=moves',c.team+' '+[...(c.in||[]).map(n=>'+'+n),...(c.out||[]).map(n=>'−'+n)].join(' · '),c.date||String(c.at).slice(0,10))).join('')||note('변경 기록이 없습니다.')),
    card('최근 5시리즈',focus.map(({t,list,stat,prior})=>ctx.spoil(row('#/teams/'+enc(t.short),t.short,stat.perGame.toFixed(2)+' PT/G'+(prior?' · Δ '+(stat.perGame-prior.perGame).toFixed(2):'')),list[0])).join('')||note('조건에 맞는 기록이 없습니다.')),
  ];
  if(personal){
    blocks.unshift(card('내 응원 팀',`<div class="fan-actions"><a href="#/teams/pick">응원 팀 고르기</a><a href="#/teams?g=players">응원 선수</a></div>`+
      current.map(t=>ctx.spoil(row('#/teams/'+enc(t.short),t.name,[data.champsSeeds?.includes(t.short)?'Championship ✓':'',t.cp?'CP #'+t.cp.rank+' · '+t.cp.total:''].filter(Boolean).join(' ')),null)).join('')+
      people.map(p=>row('#/teams?g=players&show=fav',p.name,p.short||'–')).join('')));
    if(!data.archived)blocks.push(alerts(upcoming));
  }
  if(personal && !shorts.size && !people.length){
    blocks.splice(1,5);
    blocks[0]=blocks[0].replace('</section>',note('응원 팀이나 선수를 선택하면 경기 일정과 소식을 모아 볼 수 있습니다.')+'</section>');
  }
  return heading(personal?'MY ALGS':'오늘의 ALGS')+`<p class="fan-date">${dayKey(now)} · KST</p><div class="fan-grid">${blocks.join('')}</div>`;
}
