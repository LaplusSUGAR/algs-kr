import { esc, ko, EVENT_KO, PHASE_KO, REGION, dateTime } from './format.js';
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

function watchTable(s, rows, selected, edge, cut, full, priority) {
  const near = edge && !full;
  const visible = near ? nearbyRows(rows, cut, selected) : rows;
  const href = url(s,selected.short);
  const toggle = edge ? `<a class="more" data-keep-scroll href="${href}${near ? '&amp;view=all' : ''}">${near ? '전체 순위' : '진출선 주변 순위'}</a>` : '';
  const head = `<div class="arena-title"><h2 class="h2">${near ? '진출선 주변 순위' : '시리즈 순위'}</h2>${toggle}</div>`;
  const comparison = edge ? `<p class="arena-ref"><span>점수 차 기준</span> · #${edge.pos} ${esc(edge.short)} · ${edge.pts} PT</p>` : '';
  return head + comparison + `<div class="arena-table${edge ? ' with-gap' : ''}">
    <div><span>#</span><span>팀</span><span>킬</span><span>점수</span>${edge ? '<span>점수 차</span>' : ''}</div>
    ${visible.map((x,i)=>{
      const skipped = i && x.pos > visible[i-1].pos+1 ? '<div class="arena-skip">···</div>' : '';
      const delta = edge && x.pts-edge.pts;
      const difference = edge ? `<span class="arena-delta">${delta>0 ? '+' : ''}${delta}</span>` : '';
      return skipped + `<a href="${url(s,x.short)}${full ? '&amp;view=all' : ''}" ${selected === x ? 'aria-current="true"' : ''} class="${edge && x.pos === cut ? 'boundary' : ''}">
        <span>${x.pos}</span><b>${priority(x.short) ? '★ ' : ''}${esc(x.short)}${x.won ? ' 🏆' : x.mpe ? ' · MP' : ''}</b><span>${x.kills ?? '–'}</span><b>${x.pts}</b>${difference}</a>`;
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
  const wrap = body => title + `<section class="simulator arena">${notice}${picker}<h2 class="h2">${esc(name(s))}</h2>${status}${onAir(s) ? ctx.signal?.(s) || '' : ''}${ctx.protect(body,s)}</section>`;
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
  const table = watchTable(s,rows,r,edge,rule?.cut,q.get('view') === 'all',ctx.priority);
  return wrap(hero + (!complete ? '<p class="sim-note">순위 집계 중</p>' : '') + links + (edge ? table + log : log + table));
}
