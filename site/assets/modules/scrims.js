import { esc, dayKey, dayLabel, hhmm, dateTime } from './format.js';

const matches = {
  'Winner Round': '승자조', 'Winners Round': '승자조', 'Elim Round': '패자조', 'Match Point': '매치 포인트',
};
const external = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><span>${label}</span> ↗</a>`;

export function scrimsView(feed, q, { teams, favorites, teamLink, spoil, now = Date.now() }) {
  const tab = q.get('show');
  const today = dayKey(new Date(now).toISOString());
  const rows = feed?.rows || [];
  const fav = n => Object.hasOwn(teams, n) && favorites.includes(teams[n].id);
  const kr = n => Object.hasOwn(teams, n) && ['team', 'member', 'coach'].includes(teams[n].krLevel);
  const tagged = n => `<span class="sc-team">${fav(n) ? '<b class="sc-star" aria-label="응원 팀">★</b>' : ''}${Object.hasOwn(teams, n) ? teamLink(n) : esc(n)}${kr(n) ? '<small>KR</small>' : ''}</span>`;
  const has = (row, fn) => row.participants?.some(fn);
  const filter = { kr, fav, scores: null };
  const mode = Object.hasOwn(filter, tab) ? tab : 'all';
  const show = rows.filter(r => mode === 'scores' ? r.results?.length :
    !r.results?.length && (!r.day || r.day >= today) && (mode === 'all' || has(r, filter[mode])));
  const groups = new Map();
  for (const r of show) {
    if (!groups.has(r.day)) groups.set(r.day, []);
    groups.get(r.day).push(r);
  }
  const dates = [...groups.keys()].sort((a,b) => !a ? 1 : !b ? -1 : (mode === 'scores' ? -1 : 1) * a.localeCompare(b));
  const chips = [['all', '전체 일정'], ['kr', '한국 관련'], ['fav', '응원 팀'], ['scores', '확인된 결과']]
    .map(([k, label]) => `<a aria-current="${mode === k}" href="#/schedule/scrims${k === 'all' ? '' : '?show=' + k}">${label}</a>`).join('');
  const players = list => [...list].sort((a,b) => Number(fav(b)) - Number(fav(a)) || Number(kr(b)) - Number(kr(a))).map(tagged).join('');
  const card = row => {
    const lineup = row.participants || [];
    const title = Object.hasOwn(matches, row.matchup) ? matches[row.matchup] : row.matchup.replace(/([A-D])v([A-D])/g, '$1 vs $2');
    const result = row.results?.length ? spoil(`<table class="sc-results"><thead><tr><th>순위</th><th>팀</th><th>종합</th></tr></thead>
      <tbody>${row.results.map(r => `<tr><td>#${r.rank}</td><td>${tagged(r.short)}</td><td>${r.points}</td></tr>`).join('')}</tbody></table>`,
      'scrim:' + row.id, '경기 결과') : '';
    return `<article class="sc-card">
      <div class="sc-line"><span>${row.region === 'INTERNATIONAL' ? '국제 스크림' : esc(row.region)}</span>
      ${row.start ? `<span><b>${hhmm(row.start)}</b> KST · <span>잠정</span></span>` : '<span class="sc-tbd">시각 미정</span>'}</div>
      <h3>${esc(title)}</h3>
      ${result || (row.lobbies?.length ? row.lobbies.map(l => `<div class="sc-lobby${l.canceled ? ' off' : ''}"><div class="sc-lh"><b>LOBBY ${esc(l.name)}</b><span>${l.participants.length}팀</span>${l.canceled ? '<span class="sc-risk off">취소</span>' : l.cancelRisk ? '<span class="sc-risk">취소 가능성</span>' : ''}</div>
        <div class="sc-players">${players(l.participants)}</div></div>`).join('')
        : lineup.length ? `<div class="sc-players">${players(lineup)}</div>` : '<p class="sc-note">참가 명단 미확인</p>')}
      ${!result && row.waitlist?.length ? `<div class="sc-wait"><span>대기 명단</span><div class="sc-players">${row.waitlist.map((n, i) => `<span class="sc-wn"><i>${i + 1}</i>${tagged(n)}</span>`).join('')}</div></div>` : ''}
      ${row.evidence ? external(row.evidence, '근거 보기') : row.operator ? '<p class="sc-note">운영자 확인 편성</p>' : ''}
      ${row.image ? external(row.image, '편성 그래픽') : ''}
    </article>`;
  };
  const stale = feed && now - Date.parse(feed.checked) > 24 * 3600000;
  const empty = mode === 'scores' ? '출처가 확인된 결과가 아직 없습니다.' :
    mode === 'fav' && !favorites.length ? '팀 탭에서 응원 팀을 먼저 선택해 주세요.' :
    mode === 'kr' || mode === 'fav' ? '참가가 확인된 경기가 없습니다. 명단 미확인은 불참을 뜻하지 않습니다.' : '등록된 스크림 일정이 없습니다.';
  return `<h1 class="title">스크림</h1><div class="sc-center">
    <p class="lead">연습 경기입니다. 공식 순위와 포인트에는 반영되지 않습니다.</p>
    <div class="sch-chips" role="group" aria-label="경기 필터">${chips}</div>
    ${stale ? '<p class="sc-alert">마지막 확인 후 하루가 지났습니다. 최신 일정은 출처에서 확인하세요.</p>' : ''}
    ${show.some(r => r.status === 'time-conflict') ? '<p class="sc-alert">출처의 시각 표기가 서로 달라 시작 시간을 보류했습니다. 날짜는 한국 시간 기준입니다.</p>' : ''}
    ${dates.map(d => `<section class="sc-day"><h2 class="day-h">${d ? dayLabel(d) : '날짜 미정'}</h2><div class="sc-grid">${groups.get(d).map(card).join('')}</div></section>`).join('') || `<p class="empty">${empty}</p>`}
    <div class="sc-foot">${feed ? `<span>마지막 확인</span> ${dateTime(feed.checked)} KST · ${external(feed.source,'The Drop')}` : ''}
    ${external('https://eternalesports.club/pro/calendar','EEC Calendar')}</div></div>`;
}
