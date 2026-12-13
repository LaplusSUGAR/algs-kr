import {snakeGroup} from '../site/assets/modules/championship.js';

export function lineup(data,s) {
  if(s.lineup?.length) return s.lineup;
  const pair=/^Group ([A-D]) vs ([A-D])$/.exec(s.name);
  if(!pair || !s.eventSlug?.startsWith('champs') || data.champsSeeds?.length!==40) return [];
  return data.champsSeeds.filter((sh,i)=>sh && pair.slice(1).includes(snakeGroup(i)));
}

export function audit(data,checked,now=Date.now()) {
  const warnings=[], seen=new Set();
  const warn=(type,item)=>warnings.push({type,item});
  if(!checked || now-Date.parse(checked)>3600000 || !Number.isFinite(Date.parse(checked))) warn('source','ALGS');
  for(const s of data.series){
    const label=[s.region,s.name,s.id].join(' · ');
    if(seen.has(s.id)||!s.id)warn('series',label);
    seen.add(s.id);
    const rows=s.results||[], teams=lineup(data,s);
    if(s.status==='completed' && !rows.length)warn('empty',label);
    if(!Number.isFinite(Date.parse(s.start)) || (s.status==='pending' && !s.timeTbd && Date.parse(s.start)+36000000<now))warn('schedule',label);
    if(new Set(teams).size!==teams.length || new Set(rows.map(r=>r.short)).size!==rows.length)warn('duplicate',label);
    if(rows.some(r=>!Number.isFinite(r.pts)||r.pts<0||r.kills<0||r.pos<1))warn('score',label);
    if(s.status!=='completed' && s.eventSlug?.startsWith('champs') && /^Group /.test(s.name) && teams.length!==20)warn('lineup',label);
    if(teams.some(sh=>!data.teams[sh]&&!data.xteams?.[sh]))warn('identity',label);
    if(rows.some(r=>r.kr && r.kr!=='none' && !s.kr?.includes(r.short)))warn('kr',label);
  }
  if(data.champsSeeds?.length && new Set(data.champsSeeds).size!==40)warn('seed','Championship');
  for(const e of data.lcq||[])for(const t of e.teams||[])if(!t.pl&&!t.ccKey)warn('lcq',e.region+' · '+t.name);
  const active = new Map(), changes=new Set();
  const norm=n=>String(n).normalize('NFKC').trim().toLowerCase();
  for(const t of Object.values(data.teams).filter(t=>t.current))for(const p of t.roster||[]){
    if(p.pid && active.has(p.pid) && active.get(p.pid)!==t.short)warn('roster',p.n+' · '+t.short);
    if(p.pid)active.set(p.pid,t.short);
  }
  for(const m of [...(data.rosterLog||[])].sort((a,b)=>String(b.date||b.at).localeCompare(String(a.date||a.at)))){
    for(const n of [...m.in||[],...m.out||[]]){
      const key=m.team+'|'+norm(n);
      if(changes.has(key))continue;
      changes.add(key);
      if(m.kind==='departure' && m.out?.includes(n) && data.teams[m.team]?.roster.some(p=>norm(p.n)===norm(n)))warn('departure',key);
    }
  }
  for(const p of data.streams?.players||[]){
    const t=data.teams[p.team];
    if(t?.current && !t.roster.some(r=>norm(r.n)===norm(p.name))) warn('channel',p.team+' · '+p.name);
  }
  return warnings;
}

const stamp=ms=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
const clean=s=>String(s).replace(/[\\,;]/g,c=>'\\'+c).replace(/[\r\n]+/g,'\\n');
export function calendar(data) {
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//EASY ALGS KR//Schedule//KO','CALSCALE:GREGORIAN','X-WR-CALNAME:EASY ALGS KR'];
  for(const s of data.series){
    const start=Date.parse(s.start);
    if(s.timeTbd||!Number.isFinite(start)||!s.id)continue;
    lines.push('BEGIN:VEVENT','UID:'+clean(s.id)+'@algs-kr','DTSTAMP:'+stamp(data.generated),
      'DTSTART:'+stamp(start),'DTEND:'+stamp(start+14400000),
      'SUMMARY:'+clean([s.event,s.region,s.name].filter(Boolean).join(' · ')),
      'DESCRIPTION:'+clean(lineup(data,s).join(' · ')),
      'URL:https://laplussugar.github.io/algs-kr/#/schedule','END:VEVENT');
  }
  return [...lines,'END:VCALENDAR',''].map(line=>{
    let part='',out='';
    for(const ch of line){
      if(Buffer.byteLength(part+ch)>75){out+=part+'\r\n';part=' ';}
      part+=ch;
    }
    return out+part;
  }).join('\r\n');
}

// Fix historic abbreviations only when official team IDs and series totals agree.
export function reconcileLcq(series,events,boxes,teams) {
  for(const s of series){
    const event=events.find(e=>e.eventId===s.eventId);
    const games=boxes?.[s.id];
    if(!event||!s.results||!games?.length||games.some(g=>!g)||games.length!==s.played)continue;
    const names=new Map(event.teams.map(t=>[t.id,t.short])),totals=new Map();
    for(const [,rows] of games)for(const [id,short,,pts,kills] of rows){
      const t=totals.get(id)||{short:names.get(id),codes:new Set(),pts:0,kills:0};
      t.codes.add(short);t.pts+=pts;t.kills+=kills;totals.set(id,t);
    }
    const resolved=s.results.map(r=>{
      const match=[...totals.values()].filter(t=>t.pts===r.pts&&t.kills===r.kills);
      const same=match.filter(t=>t.codes.has(r.short)||t.short===r.short);
      return (match.length===1?match[0]:same.length===1?same[0]:null)?.short;
    });
    if(resolved.some(x=>!x)||new Set(resolved).size!==resolved.length)continue;
    s.results.forEach((r,i)=>{r.short=resolved[i];r.kr=teams[r.short]?.krLevel||'none';});
    s.kr=s.results.filter(r=>r.kr!=='none').map(r=>r.short);
    if(s.status==='completed' && s.lineup?.length && s.lineup.some(sh=>!event.teams.some(t=>t.short===sh)))s.lineup=resolved;
  }
}
