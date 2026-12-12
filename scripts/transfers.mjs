// 팀 페이지에서 날짜가 있는 이동만 추린다. 수집일이나 LCQ 보정일은 계약일로 쓰지 않는다.
import { nk } from './lp-teams-parse.mjs';

const key = text => String(text || '').normalize('NFKC').toLowerCase().trim().replace(/[ _]+/g, ' ');
const day = d => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d;

export function transferMarket(squads, start, today, teamCodes = {}) {
  if (!squads?.teams || !day(start) || !day(today)) return null;
  const within = d => day(d) && d >= start && d <= today;
  const redirects = obj => new Map(Object.entries(obj || {}).map(([a,b]) => [key(a), key(b)]));
  const players = redirects({ ...squads.playerRedirects, ...squads.transferRedirects });
  const clubs = redirects(squads.teamRedirects);
  const aliases = new Map();
  for (const page of Object.keys(squads.teams)) {
    const k = nk(page);
    if (k) aliases.set(k, aliases.has(k) ? null : page);
  }
  const entries = [];
  for (const [page, rows] of Object.entries(squads.teams)) {
    for (const r of rows) {
      if (!key(r.n) || (day(r.join) && day(r.leave) && r.join > r.leave)) continue;
      const id = key(r.link || r.n);
      const person = players.get(id) || id;
      const info = { person, page, name: r.n, country: r.c || '', staff: !!r.staff };
      if (within(r.join)) entries.push({ ...info, date: r.join, kind: 'in' });
      if (within(r.leave) && r.status === 'former') {
        const next = key(r.newteam);
        const kind = ['retired','retirement'].includes(next) ? 'retired' :
          ['fa','free agent'].includes(next) ? 'fa' : 'out';
        entries.push({ ...info, date: r.leave, kind, next });
      }
    }
  }
  const unique = [...new Map(entries.map(e => [JSON.stringify(e), e])).values()];
  const joins = new Map(), candidates = new Map();
  const index = e => JSON.stringify([e.date, e.person, e.page]);
  for (const e of unique) if (e.kind === 'in') {
    const k = index(e);
    joins.set(k, joins.has(k) ? null : e);
  }
  // 이적은 이전 팀이 밝힌 행선지와 새 팀의 같은 날 영입 기록이 1:1로 맞을 때만 묶는다.
  for (const e of unique) {
    if (e.kind !== 'out' || !e.next) continue;
    const page = aliases.get(nk(clubs.get(e.next) || e.next));
    if (!page || page === e.page) continue;
    const join = joins.get(index({ ...e, page }));
    if (!join || (e.country && join.country && e.country !== join.country)) continue;
    candidates.set(join, candidates.has(join) ? null : e);
  }
  const paired = new Set();
  for (const [join, exit] of candidates) if (exit) {
    paired.add(join);
    exit.kind = 'transfer';
    exit.to = join.page;
    if (key(exit.name) !== key(join.name)) {
      exit.previous = exit.name;
      exit.name = join.name;
    }
    exit.country ||= join.country;
    exit.staff = join.staff;
  }
  const moves = unique.filter(e => !paired.has(e)).map(e => ({
    date: e.date, kind: e.kind, name: e.name, country: e.country,
    ...(e.previous ? { previous: e.previous } : {}),
    ...(e.staff ? { staff: 1 } : {}),
    ...(e.kind === 'in' ? { to: e.page } : { from: e.page, ...(e.to ? { to: e.to } : {}) }),
  })).sort((a,b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'en'));
  return { checked: squads.teamsAt || squads.at, teamCodes, moves };
}
