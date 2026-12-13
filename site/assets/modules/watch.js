import { esc, ko, EVENT_KO, PHASE_KO, REGION, dateTime } from './format.js';
import { gameReport } from './performance.js';
import { scenarioRule } from './simulator.js';

export const onAir = s => s.status !== 'completed' && !!(s.live || s.status === 'live');
const url = (s, team) => '#/schedule/watch?s=' + encodeURIComponent(s.id) + (team ? '&amp;team=' + encodeURIComponent(team) : '');
const name = s => [REGION[s.region], ko(s.event,EVENT_KO), ko(s.name,PHASE_KO)].filter(Boolean).join(' · ');

export function watchStats(s, season, requested, priority) {
  const rows = (s.results || []).filter(r => r.short && Number.isInteger(r.pos) && r.pos > 0 && Number.isFinite(r.pts))
    .sort((a,b) => a.pos-b.pos);
  const chosen = rows.find(r=>r.short === requested) || [...rows].sort((a,b)=>priority(b.short)-priority(a.short))[0];
  const rule = scenarioRule(s,season);
  const complete = rows.length > 0 && rows.length === s.results.length && rows.every((r,i)=>r.pos === i+1)
    && new Set(rows.map(r=>r.short)).size === rows.length && rows.length >= (s.lineup?.length || 0);
  const cut = rule?.cut;
  const edge = complete && cut && rows.length > cut ? rows[chosen.pos <= cut ? cut : cut-1] : null;
  return {rows,chosen,rule,edge,complete};
}

// 진출선 위아래 두 팀을 고정하고 선택한 팀이 멀리 있어도 함께 표시한다.
export function nearbyRows(rows, cut, selected) {
  const start = Math.max(0, Math.min(cut - (selected.pos <= cut ? 3 : 2), rows.length - 5));
  return rows.filter((x,i) => x === selected || (i >= start && i < start + 5));
}

// 게임별 합계와 공식 순위가 같은 시점을 가리킬 때에만 직전 게임과 비교한다.
export function rankHistory(rows, games, done) {
  if (rows.length < 2) return [];
  const teams = rows.map(row => ({ row, log:games(row.short), total:0, scores:[], places:[], kills:[] }));
  const count = teams[0].log.length;
  if (count < 2 || (Number.isInteger(done) && count !== done) || teams.some(t => t.log.length !== count)) return [];
  const history = [];
  const compare = (a,b) => {
    if (a.total !== b.total) return b.total-a.total;
    for (const key of ['scores','places','kills']) {
      for (let i=0;i<a[key].length;i++) {
        const d = b[key][i]-a[key][i];
        if (d) return key === 'places' ? -d : d;
      }
    }
    return 0;
  };
  for (let i=0;i<count;i++) {
    for (const t of teams) {
      const [n,[pts,kills,place]] = t.log[i];
      if (n !== i+1 || !Number.isFinite(pts) || !Number.isFinite(kills) || !(place>0)) return [];
      t.total += pts;
      t.scores.push(pts);
      t.places.push(place);
      t.kills.push(kills);
      t.scores.sort((a,b)=>b-a);
      t.places.sort((a,b)=>a-b);
      t.kills.sort((a,b)=>b-a);
    }
    teams.sort(compare);
    const ranks = new Map();
    for (const [j,t] of teams.entries()) {
      // 동점 기준을 모두 적용해도 순위를 구분할 수 없으면 해당 점을 비워 둔다.
      if ((j && !compare(teams[j-1],t)) || (teams[j+1] && !compare(t,teams[j+1]))) continue;
      ranks.set(t.row.short,j+1);
    }
    history.push(ranks);
  }
  if (teams.some(t=>t.total !== t.row.pts)) return [];
  // 마지막 순위는 매치 포인트 우승과 공식 판정을 포함한다.
  history[count-1] = new Map(rows.map(r=>[r.short,r.pos]));
  return history;
}

function movement(rows, history, live, cut) {
  const previous = history.at(-2);
  if (!previous && (!live || !rows.some(r=>r.rankChange))) return new Map();
  const from = rows.map(r=>previous ? previous.get(r.short) : r.pos+r.rankChange);
  if (!previous && (new Set(from).size !== rows.length || !from.every(n=>Number.isInteger(n) && n>0 && n<=rows.length))) return new Map();
  return new Map(rows.map((r,i)=>{
    const old = from[i];
    const crossing = !cut || !old ? '' : old>cut && r.pos<=cut ? '진출권 진입' : old<=cut && r.pos>cut ? '진출권 이탈' : '';
    return [r.short,{delta:old ? old-r.pos : null,crossing}];
  }));
}

function arrow(delta) {
  if (!delta) return '';
  return `<span class="rank-change ${delta>0?'up':'down'}"><span class="visually-hidden">${delta>0?'순위 상승':'순위 하락'}</span>${delta>0?'▲':'▼'}${Math.abs(delta)}</span>`;
}

function trendPanel(history, moves, selected, size, cut) {
  if (!moves.size) return '';
  const ranks = history.map(m=>m.get(selected.short));
  const current = moves.get(selected.short);
  const y = rank => 12 + (rank-1)*60/(size-1);
  const x = i => 24 + i*54;
  const width = 48+(ranks.length-1)*54;
  const graph = ranks.length ? `<div class="trend-scroll"><svg role="img" aria-label="${ranks.map((n,i)=>'G'+(i+1)+' '+(n?'#'+n:'–')).join(', ')}" viewBox="0 0 ${width} 108" style="min-width:${ranks.length*42}px">
    ${cut ? `<path d="M0 ${y(cut+0.5)} H${width}" stroke="var(--ring)" stroke-dasharray="4 4"/>` : ''}
    ${ranks.map((rank,i)=>i && rank && ranks[i-1] ? `<line x1="${x(i-1)}" y1="${y(ranks[i-1])}" x2="${x(i)}" y2="${y(rank)}" stroke="currentColor" stroke-width="2"/>` : '').join('')}
    ${ranks.map((rank,i)=>`<g transform="translate(${x(i)},0)">
      ${rank ? `<circle cy="${y(rank)}" r="4" fill="var(--ring)" stroke="var(--card)" stroke-width="2"/>` : ''}
      <text y="89" font-weight="750">${rank ? '#'+rank : '–'}</text><text y="104">G${i+1}</text></g>`).join('')}
    </svg></div>` : '';
  const values = [...moves.values()].map(v=>v.delta || 0);
  const leaders = [...moves.values()].some(m=>m.delta == null) ? '' : [Math.max(...values),Math.min(...values)].map((delta,i)=>{
    if (i ? delta>=0 : delta<=0) return '';
    const names = [...moves].filter(([,m])=>m.delta===delta).map(([name])=>esc(name));
    return `<div><span>${i?'최대 하락':'최대 상승'}</span> <b>${names.join(' · ')}</b> ${arrow(delta)}</div>`;
  }).join('');
  return `<section class="trend"><div class="trend-head"><b>${esc(selected.short)} <span>순위 변동</span> ${arrow(current.delta)}</b>
    ${current.crossing ? `<strong class="rank-change ${current.delta>0?'up':'down'}">${current.crossing}</strong>` : ''}</div>
    <small>${history.length?'직전 게임 대비':'직전 순위 변동 기준'}</small>
    ${graph}<div class="trend-leaders">${leaders}</div></section>`;
}

function watchTable(s, rows, selected, edge, cut, full, priority, moves, deck) {
  const near = edge && !full;
  const visible = near ? nearbyRows(rows, cut, selected) : rows;
  const href = url(s,selected.short) + deck;
  const toggle = edge ? `<a class="more" data-keep-scroll href="${href}${near ? '&amp;view=all' : ''}">${near ? '전체 순위' : '진출선 주변 순위'}</a>` : '';
  const head = `<div class="arena-title"><h2 class="h2">${near ? '진출선 주변 순위' : '시리즈 순위'}</h2>${toggle}</div>`;
  const comparison = edge ? `<p class="arena-ref"><span>점수 차 기준</span> · #${edge.pos} ${esc(edge.short)} · ${edge.pts} PT</p>` : '';
  return head + comparison + `<div class="arena-table${edge ? ' with-gap' : ''}">
    <div><span>#</span><span>팀</span><span>킬</span><span>점수</span>${edge ? '<span>점수 차</span>' : ''}</div>
    ${visible.map((x,i)=>{
      const skipped = i && x.pos > visible[i-1].pos+1 ? '<div class="arena-skip">···</div>' : '';
      const delta = edge && x.pts-edge.pts;
      const difference = edge ? `<span class="arena-delta">${delta>0 ? '+' : ''}${delta}</span>` : '';
      const move = moves.get(x.short);
      const badge = move?.crossing ? `<small class="rank-change ${move.delta>0?'up':'down'}">${move.crossing}</small>` : '';
      return skipped + `<a href="${url(s,x.short)}${deck}${full ? '&amp;view=all' : ''}" ${selected === x ? 'aria-current="true"' : ''} class="${edge && x.pos === cut ? 'boundary' : ''}">
        <span>${x.pos}</span><b>${priority(x.short) ? '★ ' : ''}${esc(x.short)}${x.won ? ' 🏆' : x.mpe ? ' · MP' : ''}${arrow(move?.delta)}${badge}</b><span>${x.kills ?? '–'}</span><b>${x.pts}</b>${difference}</a>`;
    }).join('')}</div><p class="sim-note">팀을 누르면 위에서 해당 팀의 기록을 볼 수 있습니다.</p>`;
}

export function watchView(data,q,ctx) {
  const live = data.series.filter(onAir);
  const past = data.series.filter(s=>s.status === 'completed' && s.results?.length).sort((a,b)=>b.start.localeCompare(a.start));
  const list = [...live,...past];
  const s = list.find(x=>x.id === q.get('s')) || live.find(ctx.follow) || list[0];
  const next = !live.length && !ctx.frozen && data.series.filter(x=>Date.parse(x.start)>ctx.now && x.status !== 'completed')
    .sort((a,b)=>a.start.localeCompare(b.start))[0];
  const title = '<h1 class="title">LIVE 관전</h1>';
  const notice = live.length || ctx.frozen ? '' : `<p class="sim-note"><span>진행 중인 경기가 없습니다.</span>
    ${next ? `<br><a href="#/schedule"><b>다음 경기</b> · ${esc(dateTime(next.start))} · ${esc(name(next))}</a>` : ''}</p>`;
  if (!s) return title + notice + '<a class="more" href="#/schedule">예정 경기</a>';
  const {rows,chosen:r,rule,edge,complete} = watchStats(s,data.season,q.get('team'),ctx.priority);
  const picker = `<label class="sim-select"><span>시리즈 고르기</span><select id="watchSeries">${list.map(x=>
    `<option value="${esc(x.id)}"${s === x ? ' selected' : ''}>${onAir(x)?'LIVE':'종료'} · ${esc(dateTime(x.start))} · ${esc(name(x))}</option>`).join('')}</select></label>`;
  const done = onAir(s) ? s.gDone : s.played ?? s.matches;
  const status = `<div class="arena-state">${onAir(s) ? '<b class="tag live">LIVE</b>' : '<b>종료</b>'}
    ${ctx.game(s)} ${onAir(s) && !s.mp && !rule?.mp && Number.isInteger(done) && s.matches>done ? `<span>남은 게임</span> ${s.matches-done}` : ''}
    ${onAir(s) ? ctx.broadcast(s.region) : ''}</div>`;
  const deck = q.get('deck')==='1' && onAir(s) && ctx.desk ? '&amp;deck=1' : '';
  const toggle = onAir(s) && ctx.desk ? `<a class="desk-toggle" href="${url(s,q.get('team'))}${deck?'':'&amp;deck=1'}${q.get('view')==='all'?'&amp;view=all':''}">${deck?'기본 관전':'관전 대시보드'}</a>` : '';
  const wrap = body => {
    const arena = `<section class="simulator arena">${toggle}${notice}${picker}<h2 class="h2">${esc(name(s))}</h2>${status}${onAir(s) ? ctx.signal?.(s) || '' : ''}${ctx.protect(body,s)}</section>`;
    return title + (deck ? ctx.desk(s,r,arena,rule && complete && (rule.mp || edge)) : arena);
  };
  if (!r) return wrap(ctx.chips(s) + '<p class="sim-note">순위와 점수가 집계되면 표시됩니다.</p>');
  if (q.get('team') && !rows.some(x=>x.short === q.get('team')) && onAir(s)) {
    return wrap('<p class="sim-note">순위 집계 중</p><a class="more" href="'+url(s)+'">시리즈 순위</a>');
  }
  let gap = '';
  if (rule?.mp) {
    gap = `<span>매치 포인트 기준</span> ${rule.mp} · <b>${r.won ? '우승' : r.mpe || r.pts >= rule.mp ? '기준점 도달' : '−'+(rule.mp-r.pts)}</b>`;
  } else if (edge) {
    const diff = r.pts-edge.pts;
    gap = `<span>기준 순위</span> #${rule.cut} · <span>경계 팀</span> ${esc(edge.short)} (${edge.pts}) <b>${diff === 0 ? '진출선 동점' : (diff>0?'+':'')+diff}</b>`;
  }
  const sid = encodeURIComponent(s.id);
  const games = ctx.games(s,r.short);
  const hero = `<article class="arena-hero" aria-live="polite">
    <div><strong>${esc(r.short)}</strong><b>#${r.pos}</b></div>
    <div><span><b>${r.pts}</b> PT</span><span>${r.kills ?? '–'} <span>킬</span></span></div>
    ${gap ? `<p>${gap}</p>` : ''}</article>`;
  const links = `<div class="arena-links">${rule && complete && (rule.mp || edge) ? `<a href="#/standings/sim?s=${sid}&amp;team=${encodeURIComponent(r.short)}">진출 계산기</a>` : ''}
    <a href="#/schedule/replay?s=${sid}">게임 다시보기</a></div>`;
  const log = games.length ? `<h2 class="h2">완료된 게임</h2><div class="arena-games">${games.map(([n,v])=>
    `<a href="#/schedule/replay?s=${sid}&amp;g=${n}"><span>G${n}</span><b>${v[0]} PT</b><small>#${v[2] || '–'} · ${v[1]} <span>킬</span></small></a>`).join('')}</div>` : '';
  const history = complete && games.length >= 2 ? rankHistory(rows,sh=>sh===r.short ? games : ctx.games(s,sh),done) : [];
  const cut = edge ? rule.cut : null;
  const moves = complete ? movement(rows,history,onAir(s),cut) : new Map();
  const trend = trendPanel(history,moves,r,rows.length,cut);
  const table = watchTable(s,rows,r,edge,cut,q.get('view') === 'all',ctx.priority,moves,deck);
  return wrap(hero + (!complete ? '<p class="sim-note">순위 집계 중</p>' : '') + links + trend + (edge ? table + log : log + table) + gameReport(games,data.season.brief?.kill));
}
