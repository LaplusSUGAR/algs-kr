import { esc } from './format.js';

const mean = values => values.reduce((a,b)=>a+b,0)/values.length;
const spread = values => {
  const avg = mean(values);
  return Math.sqrt(mean(values.map(n=>(n-avg)**2)));
};
const fixed = n => n == null ? '–' : n.toFixed(1);
const signed = n => n == null ? '–' : (n>0?'+':'')+fixed(n);

export function gameStats(log) {
  if (!log.length || log.some(([n,v],i)=>n!==i+1 || !v || !Number.isFinite(v[0]) ||
      !Number.isFinite(v[1]) || v[1]<0 || !Number.isInteger(v[2]) || v[2]<1)) return null;
  return log.map(([n,[pts,kills,place,pp],map])=>({n,pts,kills,place,pp,map}));
}

export function analyze(games) {
  if (!games.length) return null;
  const scores = games.map(g=>g.pts);
  const groups = new Map();
  for (const g of games) {
    if (!g.map) continue;
    if (!groups.has(g.map)) groups.set(g.map,[]);
    groups.get(g.map).push(g);
  }
  const avg = (arr,key)=>mean(arr.map(g=>g[key]));
  const maps = [...groups].map(([name,rows])=>({name,count:rows.length,rank:avg(rows,'place'),kills:avg(rows,'kills'),pts:avg(rows,'pts')}));
  const half = Math.floor(games.length/2);
  const top = games.filter(g=>g.place<=5).length;
  const wins = games.filter(g=>g.place===1).length;
  const first = half ? mean(scores.slice(0,half)) : null;
  const last = half ? mean(scores.slice(-half)) : null;
  return { maps,half,first,last,top,wins,rank:avg(games,'place'),kills:avg(games,'kills'),
    conversion:top ? wins/top : null, trend:half ? last-first : null,
    deviation:games.length>1 ? spread(scores) : null,
    mapDeviation:maps.length>1 ? spread(maps.map(m=>m.pts)) : null,
    best:Math.max(...scores),worst:Math.min(...scores) };
}

function mapTable(maps) {
  if (!maps.length) return '<p class="sim-note">맵 정보 대기 중</p>';
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>맵</th><th>게임</th><th>평균 순위</th><th>평균 킬</th><th>PT</th></tr></thead>
    <tbody>${maps.map(m=>`<tr><td>${esc(m.name)}</td><td>${m.count}</td><td>#${fixed(m.rank)}</td><td>${fixed(m.kills)}</td><td>${fixed(m.pts)}</td></tr>`).join('')}</tbody></table></div>`;
}

export function gameReport(log, killValue=1) {
  const games = gameStats(log);
  if (!games) return '';
  const stats = analyze(games);
  let total=0;
  const sums=games.map(g=>total+=g.pts);
  const peak=Math.max(...sums,1);
  const kills=games.reduce((n,g)=>n+g.kills*killValue,0);
  const pp=games.reduce((n,g)=>n+g.pp,0);
  const share=pp+kills===total && total>0 && pp>=0 ? Math.round(kills*100/total) : null;
  const list=pts=>games.filter(g=>g.pts===pts).map(g=>'G'+g.n).join(' · ');
  return `<section class="game-report"><h2 class="h2">게임별 분석</h2>
    <div class="report-panel"><b>누적 점수</b><div class="sum-bars">${sums.map((v,i)=>`<div><b>${v}</b><i style="height:${Math.max(2,78*v/peak)}px"></i><small>G${i+1}</small></div>`).join('')}</div>
    ${share===null?'':`<div class="report-split"><span><span>순위 점수</span> ${pp} · ${100-share}%</span><span><span>킬 점수</span> ${kills} · ${share}%</span></div>
    <div class="share-track"><i style="width:${share}%"></i></div>`}
    <div class="report-pair"><div><span>최고 득점</span><b>${stats.best} PT</b>${list(stats.best)}</div><div><span>최저 득점</span><b>${stats.worst} PT</b>${list(stats.worst)}</div></div>
    ${stats.half ? `<p class="sim-note"><span>처음과 마지막 구간 평균</span> · ${stats.half} <span>게임</span><br><b>${fixed(stats.first)} → ${fixed(stats.last)} PT (${signed(stats.trend)})</b></p>` : ''}
    <h3 class="h3">맵별 게임 평균</h3>${mapTable(stats.maps)}</div></section>`;
}

export function verifiedGames(records, lookup) {
  return [...records].reverse().flatMap(r=>{
    const games = gameStats(lookup(r.id));
    if (games?.length!==r.games || games.reduce((n,g)=>n+g.pts,0)!==r.pts ||
        games.reduce((n,g)=>n+g.kills,0)!==r.kills) return [];
    return games;
  });
}

export function powerReport(games,expected) {
  const st = analyze(games);
  if (!st) return '';
  const axes = [
    ['화력',st.kills/10,fixed(st.kills)+' K'],
    ['생존력',(20-st.rank)/19,'#'+fixed(st.rank)],
    ['안정성',st.deviation==null?null:1-st.deviation/10,fixed(st.deviation)],
    ['결정력',st.conversion,st.top?Math.round(100*st.conversion)+'%':'–'],
    ['상승세',st.trend==null?null:.5+st.trend/20,signed(st.trend)],
    ['맵 적응력',st.mapDeviation==null?null:1-st.mapDeviation/10,fixed(st.mapDeviation)],
  ];
  const point = (i,r)=>{
    const a = i*Math.PI/3;
    return [110+Math.sin(a)*r,110-Math.cos(a)*r];
  };
  const poly = r=>axes.map((_,i)=>point(i,r).join(',')).join(' ');
  const coords = axes.map(([,v],i)=>v==null?null:point(i,82*Math.min(1,Math.max(0,v))));
  const graph = `<svg viewBox="0 0 220 220" aria-hidden="true">
    ${[20.5,41,61.5,82].map(r=>`<polygon points="${poly(r)}" stroke="var(--rule)" fill="none"/>`).join('')}
    ${axes.map((_,i)=>`<path d="M110 110 L${point(i,82)}" stroke="var(--rule)"/><text x="${point(i,99)[0]}" y="${point(i,99)[1]+4}">${i+1}</text>`).join('')}
    ${coords.every(Boolean)?`<polygon points="${coords.join(' ')}" fill="var(--ring-soft)" stroke="var(--ring)" stroke-width="2"/>`:''}
    ${coords.map(p=>p?`<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="var(--ring)"/>`:'').join('')}</svg>`;
  return `<section class="power-panel"><h3 class="h3">팀 전력 지표</h3><small><span>검증된 게임</span> · ${games.length} / ${expected}</small>
    <div class="power-grid">${graph}<div>${axes.map(([label,,value],i)=>`<div><span>${i+1} <span>${label}</span></span><b>${value}</b></div>`).join('')}</div></div>
    <p class="sim-note"><span>TOP 5 중 승리</span> · ${st.wins} / ${st.top}　<span>처음과 마지막 구간 평균</span> · ${st.half} <span>게임</span> · ${fixed(st.first)} → ${fixed(st.last)} PT</p>
    <details><summary>지표 해석</summary><p class="sim-note">화력은 게임당 킬, 생존력은 평균 순위, 결정력은 TOP 5 중 승률입니다.</p>
    <p class="sim-note">안정성과 맵 적응력은 각각 게임 점수와 맵별 평균 점수의 표준편차입니다. 낮을수록 바깥쪽입니다.</p>
    <p class="sim-note">상승세는 후반 평균에서 전반 평균을 뺀 값입니다. 홀수 표본은 가운데 게임을 제외합니다.</p>
    <p class="sim-note">그래프 범위는 킬 0~10, 순위 20~1, 표준편차 10~0, 승률 0~100%, 상승세 −10~+10입니다. 자료가 부족한 축은 비웁니다.</p></details>
    <h3 class="h3">맵별 게임 평균</h3>${mapTable(st.maps)}</section>`;
}
