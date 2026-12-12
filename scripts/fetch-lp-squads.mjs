// Liquipedia 팀 페이지의 현재 로스터(Squad)와 선수 페이지 정보(현재 팀, 상태, 넘겨주기)를 받는다 → raw/lp/squads.json
// 로스터 최신화 대조용. 위키 원문(action=query)만 쓰므로 2초 간격 규칙으로 충분하다.
//   node scripts/fetch-lp-squads.mjs          (매 빌드 이적 표 확인, 팀 명단 6시간, 전체 7일)
//   node scripts/fetch-lp-squads.mjs --force  (지금 받기)
import { pathToFileURL } from 'node:url';
import { UA, hash, readJson, writeJson, sleep } from './lib.mjs';
import { lcqOpponents } from './rosters.mjs';

const API = 'https://liquipedia.net/apexlegends/api.php';
const OUT = 'raw/lp/squads.json';
const WEEK = 7 * 864e5;
const force = process.argv.includes('--force');
const keepRaw = process.argv.includes('--raw'); // 원문 조각도 저장(해석 규칙 점검용)

async function api(params) {
  await sleep(2100);
  const res = await fetch(`${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.code);
  return data;
}

// 제목 여러 개의 원문을 50개씩 받는다. 넘겨주기(옛 이름 → 새 이름)와 표기 정리도 함께 돌려준다
async function texts(titles) {
  const out = {}, redirects = {};
  for (let i = 0; i < titles.length; i += 50) {
    const chunk = titles.slice(i, i + 50);
    const j = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: chunk.join('|') });
    if (!j.query?.pages?.length || j.continue || j.warnings?.query) throw new Error('incomplete squad response');
    const norm = Object.fromEntries((j.query?.normalized || []).map((n) => [n.to, n.from]));
    for (const r of j.query?.redirects || []) redirects[norm[r.from] || r.from] = r.to;
    for (const p of j.query?.pages || []) out[p.title] = p.missing ? null : p.revisions?.[0]?.slots?.main?.content || '';
    console.log(`[lp-squads] ${Math.min(i + 50, titles.length)}/${titles.length}`);
  }
  return { out, redirects };
}

const val = (s, k) => (s.match(new RegExp(`\\|\\s*${k}\\s*=\\s*([^|}\\n]*)`)) || [])[1]?.trim() || '';
// 각주·주석은 값 안에 '|'·'/'를 섞어 넣으므로 먼저 지운다
const clean = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '').replace(/<ref[^>]*>/gi, '');

// 팀 페이지의 로스터 묶음({{Squad|status=…|type=staff}} … }})을 차례로 돌려준다
export function squadBlocks(text) {
  const out = [];
  const re = /\{\{\s*Squad\s*\|([^\n]*)/gi;
  for (let m; (m = re.exec(text)); ) {
    // 묶음 끝: 줄 머리의 '}}'
    const e = text.indexOf('\n}}', m.index);
    const body = text.slice(m.index, e > 0 ? e + 3 : text.length);
    const head = '|' + m[1];
    out.push({ status: (val(head, 'status') || 'active').toLowerCase(), staff: /staff/i.test(val(head, 'type')), body });
    re.lastIndex = e > 0 ? e : text.length;
  }
  return out;
}

// 로스터 줄: {{Person|id=|flag=|role=|joindate=|leavedate=|inactivedate=|newteam=|link=}} (옛 틀 {{SquadPlayer}}도 같은 꼴)
export function squadOf(text) {
  if (!text) return null;
  const rows = [];
  for (const b of squadBlocks(clean(text))) {
    for (const m of b.body.matchAll(/\{\{\s*(?:Person|SquadPlayer)\s*\|((?:[^{}]|\{\{[^{}]*\}\})*)\}\}/gi)) {
      const s = '|' + m[1];
      const leave = val(s, 'leavedate'), inactive = val(s, 'inactivedate'), role = val(s, 'role') || val(s, 'position');
      rows.push({
        n: val(s, 'id'), link: val(s, 'link'), c: val(s, 'flag').toUpperCase(), role,
        staff: b.staff || /coach|analyst|manager|owner|ceo|director|strateg|trainer/i.test(role),
        join: val(s, 'joindate'), leave, inactive, newteam: val(s, 'newteam'),
        status: b.status === 'former' || leave ? 'former' : b.status === 'inactive' || inactive ? 'inactive' : 'active',
      });
    }
  }
  return rows.filter((r) => r.n);
}

// 선수 페이지 정보: 지금 팀, 상태, 국적
export function playerOf(text) {
  if (!text) return null;
  const i = text.search(/\{\{\s*Infobox player/i);
  if (i < 0) return null;
  const e = text.indexOf('\n}}', i);
  const box = text.slice(i, e > i ? e + 3 : i + 3000);
  return { id: val(box, 'id'), team: val(box, 'team'), team2: val(box, 'team2'), status: val(box, 'status'), c: val(box, 'country'), role: val(box, 'role') };
}

// 포털 원문은 Transfer List 틀만 들어 있다. 렌더링된 이적 행을 비교하고
// 날짜와 소속은 팀 페이지에서 검증한다. Rumours 탭과 이미지 변경은 무시한다.
export function transferKey(html) {
  const rows = (html || '').split(/<div class="divRow mainpage-transfer-[^"]*">/i).slice(1);
  const entries = rows.map(row => {
    const cells = row.split('<div class="divCell Ref">')[0];
    return [cells.match(/class="divCell Date">([^<]+)/)?.[1],
      ...Array.from(cells.matchAll(/href="\/apexlegends\/([^"]+)"/g), m => m[1])];
  }).filter(row => row[0] && row.length > 1);
  if (!entries.length) throw new Error('empty transfer table');
  return hash(JSON.stringify(entries));
}

// 팀을 떠난 선수의 옛 닉네임도 확인한다. 선수 본문을 다시 받지 않고 넘겨주기만 조회한다.
async function transferRedirects(teams) {
  const names = [...new Set(Object.values(teams).flat().filter(r => r.status === 'former' && r.newteam)
    .map(r => r.link || r.n).filter(n => n && !n.includes('|')))];
  const aliases = {};
  for (let i = 0; i < names.length; i += 50) {
    const data = await api({ action: 'query', redirects: '1', titles: names.slice(i, i + 50).join('|') });
    if (!data.query?.pages?.length || data.continue) throw new Error('incomplete redirect response');
    const normalized = new Map((data.query.normalized || []).map(n => [n.to, n.from]));
    const valid = new Set(data.query.pages.filter(p => p.ns === 0 && !p.missing).map(p => p.title));
    for (const r of data.query.redirects || []) {
      if (valid.has(r.to)) aliases[normalized.get(r.from) || r.from] = r.to;
    }
  }
  return aliases;
}

async function main() {
  const prev = readJson(OUT, null);
  let transfers = prev?.transfers;
  try {
    const page = await api({ action: 'parse', page: 'Portal:Transfers', prop: 'text' });
    transfers = transferKey(page.parse?.text);
  } catch (e) { console.warn('[lp-squads] 이적 표 확인 실패:', e.message); }
  const full = force || !prev || !(Date.now() - Date.parse(prev.at) < WEEK);
  if (!full && prev.transferRedirects && transfers === prev.transfers && Date.now() - Date.parse(prev.teamsAt) < 6 * 3600_000) return;
  // 팀 페이지: Liquipedia 프로리그·서킷 표에 걸린 팀 페이지 + LCQ 참가 팀 이름
  const src = readJson('raw/lp/teams-src.json', { pages: {} });
  const teamTitles = new Set();
  for (const [k, pg] of Object.entries(src.pages || {})) (pg.teams || []).forEach((t, i) => { if (t.page && (k.startsWith('pl:') || i < 40)) teamTitles.add(t.page.replace(/_/g, ' ')); });
  const lcq = readJson('raw/lp/lcq.json', { pages: {} });
  const opp = [];
  for (const r of ['apac-n', 'apac-s', 'emea', 'americas']) for (const o of lcqOpponents(lcq.pages?.[r]?.text || '')) { teamTitles.add(o.name); opp.push(...o.roster.map((p) => p.n)); }
  // 공식 현재 팀 이름(조직이 바뀐 팀은 Liquipedia 표보다 공식 이름이 먼저 바뀐다)
  const snap = readJson('raw/algs/snapshot.json', {});
  for (const r of snap.cp || []) if (r[2]) teamTitles.add(String(r[2]).trim());
  // 선수 페이지: 공식 현재 로스터 선수 + LCQ 참가 명단 선수
  const playerTitles = new Set(opp);
  for (const ps of Object.values(snap.rosters || {})) for (const x of String(ps).split(';')) { const n = x.split('|')[0].trim(); if (n) playerTitles.add(n); }
  const T = await texts([...teamTitles].filter(Boolean));
  // 최근 1년 안에 나간 선수의 새 팀(newteam=팀 틀 이름, 소문자일 때가 많음)도 받는다: 조직 이적·이름 변경을 따라가려고
  const yearAgo = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const have = new Set([...Object.keys(T.out), ...Object.keys(T.redirects)].map((x) => x.toLowerCase()));
  const more = new Set();
  const cap = (x) => x.replace(/(^|[\s.\-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  for (const text of Object.values(T.out)) for (const r of squadOf(text) || []) {
    const nt = r.newteam.trim();
    if (!nt || (r.leave || '') < yearAgo || /^(retired|none|tbd|-)$/i.test(nt) || have.has(nt.toLowerCase())) continue;
    for (const v of new Set([nt, cap(nt), nt.toUpperCase()])) more.add(v);
  }
  if (more.size) {
    const M = await texts([...more]);
    for (const [k, v] of Object.entries(M.out)) if (v != null) T.out[k] = v;
    Object.assign(T.redirects, M.redirects);
  }
  const P = full ? await texts([...playerTitles].filter(Boolean)) : null;
  const teams = {};
  for (const [title, text] of Object.entries(T.out)) {
    const sq = squadOf(text)?.filter((r) => r.status !== 'former' || (r.leave || '') >= yearAgo);
    if (sq?.length) teams[title] = sq;
  }
  if (!Object.keys(teams).length || Object.keys(teams).length < Object.keys(prev?.teams || {}).length * 0.8)
    throw new Error('incomplete team list');
  const players = full ? {} : prev.players;
  for (const [title, text] of Object.entries(P?.out || {})) { const p = playerOf(text); if (p) players[title] = p; }
  let aliases = prev?.transferRedirects || {};
  try { aliases = await transferRedirects(teams); }
  catch (e) { console.warn('[lp-squads] 이적 별명 확인 실패:', e.message); }
  const teamsAt = new Date().toISOString();
  const out = { season: snap.seasonSlug, transferRedirects: aliases, at: full ? teamsAt : prev.at, teamsAt, transfers, teamRedirects: T.redirects, playerRedirects: P?.redirects || prev.playerRedirects, teams, players };
  if (keepRaw) {
    // 원문은 지금 묶음(active·inactive·staff)과 최근 1년 안에 나간 기록이 있는 묶음만
    const cut = (t) => squadBlocks(t).filter((b) => b.status !== 'former' || [...b.body.matchAll(/leavedate\s*=\s*(\d{4}-\d\d-\d\d)/g)].some((m) => m[1] >= yearAgo)).map((b) => b.body).join('\n');
    out.teamsRaw = Object.fromEntries(Object.entries(T.out).filter(([, t]) => t).map(([k, t]) => [k, cut(t)]));
    out.playersRaw = Object.fromEntries(Object.entries(P.out).filter(([, t]) => t).map(([k, t]) => { const i = t.search(/\{\{\s*Infobox player/i); const e = t.indexOf('\n}}', i); return [k, i < 0 ? '' : t.slice(i, e > i ? e + 3 : i + 3000)]; }));
  }
  writeJson(OUT, out);
  console.log(`[lp-squads] 팀 ${Object.keys(teams).length}곳, 선수 ${Object.keys(players).length}명 저장`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.log('[lp-squads] 실패:', e.message); process.exitCode = 0; });
