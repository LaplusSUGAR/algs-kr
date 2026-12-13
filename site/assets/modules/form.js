import { esc, dayKey, ko, EVENT_KO, PHASE_KO } from './format.js';
import { PTS_TH, ptsTd } from './scores.js';

// 프로리그의 일정 요약에는 일부 팀만 남아 있어 분석에는 전체 기록만 사용한다.
export function teamSeries(data, team) {
  const records = new Map();
  function add(s, category, pos, pts, kills, games) {
    if (!s.id || !Number.isFinite(Date.parse(s.start)) || !Number.isInteger(pos) || pos < 1 ||
        !Number.isInteger(games) || games < 1 || !Number.isFinite(pts) || pts < 0 ||
        !Number.isFinite(kills) || kills < 0 || kills > pts) return;
    records.set(s.id, { ...s, category, pos, pts, kills, games });
  }
  for (const [id, eventId, start, name, games, results] of data.plForm || []) {
    const row = results.find(r => r[0] === team.id);
    if (row) add({ id, eventId, start, name, event:'프로리그' }, 'pl', row[1], row[2], row[3], games);
  }
  for (const s of data.series || []) {
    if (s.status !== 'completed' || !s.results?.length || records.has(s.id)) continue;
    const category = /pro-league/.test(s.eventSlug) ? 'pl' :
      /playoffs|champs/.test(s.eventSlug) ? 'intl' : /last-chance|lcq/.test(s.eventSlug) ? 'lcq' : null;
    if (!category || (category === 'pl' && s.results.length < 20)) continue;
    const rows = s.results.filter(r => r.short === team.short);
    if (rows.length !== 1) continue;
    const r = rows[0];
    add(s, category, r.pos, r.pts, r.kills, s.played ?? s.matches);
  }
  return [...records.values()].sort((a,b) => Date.parse(b.start) - Date.parse(a.start));
}

export function summarize(records) {
  if (!records.length) return null;
  const sum = field => records.reduce((n,r) => n + r[field], 0);
  const games = sum('games'), pts = sum('pts'), kills = sum('kills');
  return {
    games, pts, kills, perGame: pts / games, killsPerGame: kills / games,
    rank: sum('pos') / records.length,
    top5: records.filter(r => r.pos <= 5).length,
    killShare: pts ? Math.round(kills * 100 / pts) : null,
  };
}

export function formView(data, team, query, protect, power) {
  const all = teamSeries(data, team);
  if (!all.length) return '';
  const categories = [['all','전체'],['pl','프로리그'],['intl','국제전'],['lcq','LCQ']]
    .filter(([k]) => k === 'all' || all.some(r => r.category === k));
  const scope = categories.find(([k]) => k === query.get('scope'))?.[0] || 'all';
  const size = query.get('sample') === '10' ? 10 : 5;
  const subset = all.filter(r => scope === 'all' || r.category === scope);
  const sample = subset.slice(0,size);
  const stat = summarize(sample);
  const previous = subset.length >= size*2 ? summarize(subset.slice(size, size*2)) : null;
  const change = previous && stat.perGame - previous.perGame;
  const link = (group, n, label) => {
    const q = new URLSearchParams({ scope:group, sample:String(n) });
    return `<a data-keep-scroll aria-current="${group === scope && n === size}" href="#/teams/${encodeURIComponent(team.short)}?${esc(q.toString())}">${label}</a>`;
  };
  const seriesName = r => [ko(r.event, EVENT_KO), ko(r.name, PHASE_KO)].filter(Boolean).join(' · ');
  const peak = Math.max(1,...sample.map(r => r.pts/r.games));
  const bars = [...sample].reverse().map(r => {
    const label = seriesName(r) + ' · ' + dayKey(r.start) + ' · #' + r.pos + ' · ' + (r.pts/r.games).toFixed(1);
    return `<div class="tf-col" title="${esc(label)}">
      <b>${(r.pts/r.games).toFixed(1)}</b>
      <div class="tf-bar" style="height:${100*r.pts/r.games/peak}px"><i style="height:${r.pts ? 100*r.kills/r.pts : 0}%"></i></div>
      <small>#${r.pos}</small></div>`;
  }).join('');
  const metric = (label, value) => `<div><span>${label}</span><strong>${value}</strong></div>`;
  const info = sample.map(r => `<tr><td><time>${dayKey(r.start).slice(5).replace('-', '.')}</time>
      <small>${esc(seriesName(r))}</small></td><td class="r">${r.games}</td><td class="r">${r.pos}</td>${ptsTd(r.pts,r.kills)}</tr>`).join('');
  const html = `<section class="sec tf" id="teamForm"><h2 class="h2">팀 전력 분석</h2>
    <div class="tf-controls"><div class="sch-chips">${categories.map(([k,v]) => link(k,size,v)).join('')}</div>
    <div class="sch-chips">${link(scope,5,'최근 5시리즈')}${link(scope,10,'최근 10시리즈')}</div></div>
    <div class="tf-board"><div class="tf-metrics">
      ${metric('게임당 득점',stat.perGame.toFixed(2))}${metric('게임당 킬',stat.killsPerGame.toFixed(2))}
      ${metric('평균 시리즈 순위','#' + stat.rank.toFixed(1))}${metric('시리즈 TOP 5',stat.top5 + ' / ' + sample.length)}
    </div>
    ${previous ? `<p class="tf-diff"><span>직전 동일 구간 대비 게임당 득점</span> <b>${change > 0 ? '+' : ''}${change.toFixed(2)}</b></p>` : ''}
    <p class="tf-chart-title">시리즈별 게임당 득점</p>
    <div class="tf-bars" aria-hidden="true">${bars}</div>
    <div class="tf-legend"><span>과거 → 최근</span><span class="tf-pp">순위 점수</span><span class="tf-kp">킬 점수</span></div>
    <p class="tf-source"><span>분석 표본</span> · ${sample.length}<span>시리즈</span> / ${stat.games}<span>게임</span>
      ${stat.killShare === null ? '' : ` · <span>킬 점수 비중</span> ${stat.killShare}%`}</p>
    ${power?.(team,sample)||''}
    <details><summary>시리즈별 점수 내역</summary><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>경기</th><th class="r">게임</th><th class="r">#</th>${PTS_TH}</tr></thead>
      <tbody>${info}</tbody></table></div></details>
    </div></section>`;
  return protect(html, previous ? subset.slice(0, size * 2) : sample);
}
