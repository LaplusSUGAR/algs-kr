import { esc } from './format.js';

const key = n => String(n || '').normalize('NFKC').trim().toLowerCase();

// 응원 정보는 팀 대신 선수 ID에 연결한다. ID가 없을 때는 같은 이름 또는 확인된 별명만 쓴다.
export function playerDirectory(data, saved = []) {
  const ids = new Map(), aliases = new Map();
  const add = (n, id) => {
    if (!id || !n) return;
    const k = key(n);
    ids.set(k, ids.has(k) && ids.get(k) !== id ? null : id);
  };
  for (const e of data.cpEvents || []) for (const r of e.rows || [])
    for (const [id,n] of r.players || []) add(n,id);
  for (const r of data.cp || []) for (const [n,,id] of r.players || []) add(n,id);
  const moves = (data.market?.moves || []).filter(m => m.country === 'KR');
  for (const m of moves) if (m.previous) {
    const old = key(m.previous), next = key(m.name);
    if (!aliases.has(old)) aliases.set(old, next);
    else if (aliases.get(old) !== next) aliases.set(old, old);
  }
  function canonical(name) {
    let k = key(name);
    const seen = new Set();
    while (aliases.has(k) && !seen.has(k)) {
      seen.add(k);
      k = aliases.get(k);
    }
    return k;
  }
  const people = [];
  function find(name, id) {
    const byId = id && people.find(p => p.id === id);
    if (byId) return byId;
    const same = people.filter(p => canonical(p.name) === canonical(name) && (!p.id || !id || p.id === id));
    return same.length === 1 ? same[0] : null;
  }
  function create(name, id) {
    const p = { name, id, teams: [], moves: [], follow: [] };
    people.push(p);
    return p;
  }
  for (const t of Object.values(data.teams || {})) for (const r of t.roster || []) {
    if (r.c !== 'KR' || !r.n) continue;
    const id = r.pid || ids.get(key(r.n));
    const p = find(r.n, id) || create(r.n, id);
    p.teams.push(t.short);
    p.role = r.title || ({ k:'코치', c:'주장' }[r.r] || '선수');
    p.staff = r.r === 'k';
  }
  for (const m of moves) {
    const id = ids.get(key(m.name));
    const p = find(m.name, id) || create(m.name, id);
    p.moves.push(m);
    if (!p.role) {
      p.role = m.staff ? '스태프' : '선수';
      p.staff = !!m.staff;
    }
  }
  for (const [i, item] of saved.entries()) {
    if (!item?.name) continue;
    const p = find(item.name, item.id) || create(item.name, item.id);
    p.follow.push(i);
  }
  for (const p of people) {
    p.short = p.teams.length === 1 ? p.teams[0] : null;
    p.profile = p.id && [...ids.values()].includes(p.id);
    p.stream = p.short && data.streams?.players?.find(s => s.team === p.short && key(s.name) === key(p.name));
  }
  return people.sort((a,b) => Number(!!b.follow.length) - Number(!!a.follow.length) ||
    Number(!!b.short) - Number(!!a.short) || Number(a.staff || false) - Number(b.staff || false) ||
    a.name.localeCompare(b.name, 'en'));
}

export function followButton(p, list) {
  const active = !!p.follow.length;
  return `<button type="button" class="pc-follow" aria-pressed="${active}" data-player-follow="${list.indexOf(p)}">
    <span aria-hidden="true">${active ? '★' : '☆'}</span> <span>${active ? '응원 중' : '응원하기'}</span></button>`;
}

export function centerView(list, q, { teamLink, next, channels }) {
  const follow = list.filter(p => p.follow.length);
  const filters = [
    ['all','전체', list], ['fav','응원 선수', follow],
    ['active','소속 선수', list.filter(p => p.short && !p.staff)],
    ['staff','코치·스태프', list.filter(p => p.staff)],
    ['other','소속 미확인', list.filter(p => !p.short)],
  ];
  const selected = filters.find(f => f[0] === q.get('show')) || filters[0];
  const links = filters.map(([k,label,items]) =>
    `<a href="#/teams?g=players&amp;show=${k}" aria-current="${selected[0] === k}"><span>${label}</span> ${items.length}</a>`).join('');
  const cards = selected[2].map(p => {
    const name = p.profile ? `<a class="plink" href="#/players/${encodeURIComponent(p.id)}">${esc(p.name)}</a>` : esc(p.name);
    const nx = p.short && next(p.short);
    const history = p.moves.map(m => {
      const from = esc(m.from || ''), to = esc(m.to || '');
      const label = m.kind === 'retired' ? '은퇴' : m.kind === 'fa' ? 'FA' : m.from ? '이탈' : '영입';
      return `<li><time>${esc(m.date)}</time><span>${from && to ? from + ' → ' + to : (from || to) + ' · <span>' + label + '</span>'}</span></li>`;
    }).join('');
    return `<article class="pc-card"><div class="pc-line"><h2 data-no-tr>${name}</h2>${followButton(p,list)}</div>
      <div class="pc-team">${p.short ? teamLink(p.short) : '<span>현재 소속 정보 없음</span>'}<span>${esc(p.role || '')}</span></div>
      ${nx ? `<a class="pc-next" href="${esc(nx.href)}"${nx.ext ? ' target="_blank" rel="noopener"' : ''}>
        <b>${nx.live ? 'LIVE' : '소속 팀 다음 경기'}</b><span>${esc(nx.name)}</span><small>${esc(nx.when)}</small></a>` : ''}
      ${p.stream ? channels(p.stream) : ''}
      ${history ? `<details><summary>소속 이력</summary><ul>${history}</ul></details>` : ''}
    </article>`;
  }).join('');
  return `<section class="pc-center"><h1 class="title">한국 선수</h1>
    <p class="lead">한국 국적 선수와 스태프입니다. 응원하면 이적 후에도 현재 소속 팀의 경기를 따라갑니다. 개인 출전 여부는 별도입니다.</p>
    <div class="sch-chips">${links}</div>
    ${follow.some(p => p.short) ? '<a class="pc-go" href="#/schedule?following=1">응원 선수 소속 팀 일정</a>' : ''}
    <div class="pc-grid">${cards || '<p class="empty">표시할 선수가 없습니다.</p>'}</div></section>`;
}
