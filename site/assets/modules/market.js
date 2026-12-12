import { esc, dateTime } from './format.js';

const labels = { all: '전체', transfer: '이적', in: '영입', out: '이탈', fa: 'FA', retired: '은퇴' };
const normalized = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const pageUrl = page => 'https://liquipedia.net/apexlegends/' + encodeURIComponent(page.replaceAll(' ', '_'));

export function marketView(market) {
  const source = market?.checked ? dateTime(market.checked) + ' KST' : '–';
  return `<section class="market"><h1 class="title">이적시장</h1>
    <p class="lead">이번 시즌 팀 명단에 기록된 이동입니다. 이탈만으로 FA나 계약 종료를 판단하지 않습니다.</p>
    <div class="mk-controls"><input class="search" type="search" autocomplete="off" id="marketSearch" placeholder="팀·선수 검색" aria-label="팀 또는 선수 검색">
    <div class="sch-chips" role="group" aria-label="이적 유형">${Object.entries(labels).map(([k,v]) =>
      `<button type="button" data-kind="${k}" aria-pressed="${k === 'all'}">${v}</button>`).join('')}</div>
    <div class="mk-scope"><label><input type="checkbox" id="mkKR"> 한국인만</label>
    <label><input type="checkbox" id="mkFav"> 응원 팀만</label></div></div>
    <div class="mk-summary"><span role="status" id="mkCount"></span><a href="#/teams?g=moves">로스터 변경</a></div>
    <div id="mkRows"></div><button type="button" class="more-days" id="mkMore">더 보기</button>
    <p class="caption"><a href="https://liquipedia.net/apexlegends/Portal:Transfers" target="_blank" rel="noopener">Liquipedia ↗</a> · <span>마지막 확인</span> ${source}</p></section>`;
}

export function bindMarket(root, data, favorites, teamLink, playerLink, translate) {
  const search = root.querySelector('#marketSearch');
  if (!search) return;
  const rows = root.querySelector('#mkRows'), more = root.querySelector('#mkMore');
  const kr = root.querySelector('#mkKR'), fav = root.querySelector('#mkFav');
  const buttons = root.querySelectorAll('[data-kind]');
  const { moves = [], teamCodes = {} } = data.market || {};
  const code = p => Object.hasOwn(teamCodes, p) ? teamCodes[p] : '';
  const isFav = page => code(page) && favorites.includes(data.teams[code(page)]?.id);
  const club = page => {
    const short = code(page);
    return `<span class="mk-club">${isFav(page) ? '<b class="sc-star">★</b>' : ''}${short && data.teams[short] ? teamLink(short, page) : esc(page)}</span>`;
  };
  const source = (p, label) => `<a href="${pageUrl(p)}" target="_blank" rel="noopener noreferrer"><span>${label}</span> ↗</a>`;
  const card = m => {
    const start = m.from ? club(m.from) : '<span>이전 소속 미확인</span>';
    const end = m.to ? club(m.to) : m.kind === 'out' ? '<span>새 소속 미확인</span>' : labels[m.kind];
    const sources = m.from && m.to ? source(m.from, '이전 팀') + source(m.to, '새 팀') : source(m.from || m.to, '출처');
    return `<article class="mk-card">
      <div class="mk-head"><span class="mk-type mk-${m.kind}">${labels[m.kind]}</span>
      <strong data-no-tr>${m.staff ? esc(m.name) : playerLink(m.name)}</strong>
      ${m.previous ? `<small data-no-tr>(${esc(m.previous)})</small>` : ''}
      ${m.staff ? '<small>스태프</small>' : ''}<small class="${m.country === 'KR' ? 'mk-korea' : ''}">${esc(m.country)}</small></div>
      <div class="mk-path">${start}<b aria-hidden="true">→</b>${end}</div>
      <div class="mk-src">${sources}</div></article>`;
  };
  let kind = 'all', limit = 30;
  function update(reset = true) {
    if (reset) limit = 30;
    const query = normalized(search.value);
    const list = moves.filter(m => {
      if (kind !== 'all' && m.kind !== kind) return false;
      if (kr.checked && m.country !== 'KR') return false;
      if (fav.checked && !isFav(m.from) && !isFav(m.to)) return false;
      return !query || [m.name, m.previous, m.from, m.to, code(m.from), code(m.to)].some(s => s && normalized(s).includes(query));
    });
    root.querySelector('#mkCount').textContent = list.length + ' / ' + moves.length;
    const days = new Map();
    for (const m of list.slice(0,limit)) {
      if (!days.has(m.date)) days.set(m.date, []);
      days.get(m.date).push(m);
    }
    const empty = !moves.length ? '확인된 이동 기록이 없습니다.' : fav.checked && !favorites.length ?
      '팀 탭에서 응원 팀을 먼저 선택해 주세요.' : '조건에 맞는 이동 기록이 없습니다.';
    rows.innerHTML = [...days].map(([day, items]) => `<section class="day"><h2 class="day-h"><time datetime="${day}">${day.replaceAll('-', '.')}</time></h2>
      <div class="mk-grid">${items.map(card).join('')}</div></section>`).join('') || `<p class="empty">${empty}</p>`;
    more.hidden = limit >= list.length;
    translate(rows);
  }
  for (const b of buttons) b.onclick = () => {
    kind = b.dataset.kind;
    for (const el of buttons) el.setAttribute('aria-pressed', String(el === b));
    update();
  };
  search.oninput = kr.onchange = fav.onchange = () => update();
  more.onclick = () => { limit += 30; update(false); };
  update();
}
