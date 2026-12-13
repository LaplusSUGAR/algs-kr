// ALGS 공식 API(prod-api.algstools.com)에서 필요한 데이터를 받아 raw/algs/snapshot.json으로 저장한다.
// 공개 문서가 없는 내부 API다. 응답 형식이 바뀌면 이 스크립트는 실패하고, 빌드는 이전 스냅샷이나 Liquipedia 값으로 진행한다.
//
// snapshot.json 형식 (배열 = compact)
//   events : [eventId, slug, tournamentName, region, startISO, endISO, phases[[phaseId, name, method, qualificationThreshold]]]
//   cp     : [rank, teamId, teamName, short, region, totalCP, players[[name, cp]]]           (팀 CP = 상위 3인 합, 공식 계산값)
//   pl     : { "s1:apac-north": [[pos, short, name, teamId, cpPerPlayer, qualified, rsPoints, group, kills, seriesPlayed, krPlayers]] }
//   rosters: { teamId: "name|country|role|rep;..." }  role: p 선수, c 주장, k 코치, ? 불명 / rep: 대표 국가(countryOfRepresentation, 국적과 다를 때만)
//   lineups: { seriesId: [short...] }  (진행 중 국제전에서 아직 끝나지 않은 시리즈의 확정 출전 팀)
//   series : [seriesId, eventId, phaseName, seriesName, status, startsAtISO, regionName, isMatchPoint, matchCount, results[[pos, short, pts, kills]] | null]
//   poGroup: [pos, short, name, teamId, group, pts, kills, region]   (진행 중/최근 Playoffs 조별 리그 누적)
//   krStreams: [short, player, role, provider, channel]
//   allStreams: [short, player, provider, channel] 전 팀 선수
//   poGroups: { eventId: [poGroup 행...] }  국제전마다 조별 리그 누적 (이전 결과 보기용, 끝난 대회도 보관)
//   lcq    : { eventId: { teams: [[teamId, short, name, seed]], lineups: { seriesId: [short...] } } }  LCQ 지역별 출전 팀·로비 배정
//
//   seasonSlug·seasonName: 메인 시즌 (scripts/season.mjs가 시즌 목록에서 고른다. 강제: ALGS_SEASON=year-6)
//   seasons: [[slug, 이름, 첫 대회 시작, 마지막 대회 끝]]  공식 API에 있는 시즌 전체
//   nextSeason: { slug, name, events } | null  목록에는 있지만 아직 메인이 아닌 다음 시즌 (예고용)
//
// 사용: node scripts/fetch-algs.mjs            (전체)
import { fetchJson, writeJson, readJson } from './lib.mjs';
import { pickSeason, nextTeaser, archiveSeason, seasonReady } from './season.mjs';

const API = process.env.ALGS_API || 'https://prod-api.algstools.com/v1';
const FORCE_SEASON = process.env.ALGS_SEASON || null;
const KR = 'KR';
const roleCode = (r) => ({ player: 'p', captain: 'c', coach: 'k' }[r] || '?');
const get = (p) => fetchJson(API + p);
// 요청을 동시에 N개까지 보내고, 결과는 넣은 순서대로 돌려준다 (실패한 칸은 null).
// 결과 처리는 받은 뒤 원래 순서대로 하므로 스냅샷 내용·순서는 한 줄씩 받던 때와 같다.
async function pmap(items, fn, n = 3) {
  const out = new Array(items.length).fill(null);
  let i = 0;
  const worker = async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch { out[k] = null; } } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}
// 매시 첫 5분(5분 간격 실행 중 한 번)이나 --full이면 끝난 시리즈·로고까지 모두 다시 받는다. 그 밖에는 이전 스냅샷 값을 다시 쓴다
// (--quick: 시각과 상관없이 다시 쓰기, 시험용)
const FULL = process.argv.includes('--full') || (!process.argv.includes('--quick') && new Date().getUTCMinutes() < 5);

async function main() {
  const structure = await get('/seasons/structure');
  const prevSnap = readJson('raw/algs/snapshot.json', {});
  // 지난번 메인 시즌 (seasonSlug가 없던 예전 스냅샷은 시즌 ID로 찾는다)
  const prevSlug = prevSnap.seasonSlug || (structure.seasons || []).find((s) => s.id && s.id === prevSnap.seasonId)?.slug || null;
  const pick = pickSeason(structure.seasons, { force: FORCE_SEASON, prevSlug });
  if (!pick.cur) throw new Error(`메인 시즌을 고르지 못함: ${pick.why}`);
  const prevInfo = pick.list.find((x) => x.slug === prevSlug) || null;
  const same = (x) => !prevSlug || x.slug === prevSlug;
  // 시즌이 바뀔 때 새 시즌으로 넘겨 주는 값: 팀 로고·방송 채널만 (순위·시리즈·LCQ는 시즌마다 새로)
  const carry = { logos: prevSnap.logos, partnerStreams: prevSnap.partnerStreams, officialStreams: prevSnap.officialStreams };
  // 새 시즌으로 넘어갈 조건: 프로리그 한 지역 이상에 20팀 이상이 있고 로스터가 있다 (아직이면 지난 시즌을 메인으로 둔다)
  let info = pick.cur, result = null;
  try { result = await collect(info.s, same(info) ? prevSnap : carry, same(info)); } catch (e) { if (same(info) || !prevInfo) throw e; console.log(`[algs] 새 시즌 ${info.slug} 수집 실패: ${e.message}`); }
  if (!same(info) && (!result || !seasonReady(result.body))) {
    console.log(`[algs] 새 시즌 ${info.slug}: 프로리그 팀·로스터가 아직 없어 ${prevSlug}을 메인으로 유지`);
    if (!prevInfo) throw new Error(`이전 시즌 ${prevSlug}이 공식 목록에 없음`);
    info = prevInfo;
    result = await collect(info.s, prevSnap, true);
  }
  const { body, matchCounts } = result;
  const key = (x) => x.plStart || x.first || '';
  const upcoming = pick.list.find((x) => key(x) > key(info)) || null;
  const next = { seasonId: info.id, seasonSlug: info.slug, seasonName: info.name, seasons: pick.list.map((x) => [x.slug, x.name, x.first, x.last]), nextSeason: nextTeaser(upcoming), ...body };
  // 내용이 같으면 파일을 건드리지 않는다 (5분 주기 빌드에서 불필요한 커밋·배포 방지)
  const { fetchedAt: _f, _schema: _s, ...prevBody } = prevSnap;
  // 같은 시즌에서는 스냅샷이 같아도 출전 수만 바뀔 수 있다.
  if (same(info) && matchCounts) writeJson('raw/algs/matchcounts.json', matchCounts);
  if (JSON.stringify(prevBody) === JSON.stringify(next)) { console.log('[algs] 변경 없음'); return; }
  // 메인 시즌이 바뀌는 순간: 지난 시즌을 얼려 두고 새 시즌을 쓴다
  if (prevSlug && info.slug !== prevSlug) {
    console.log(`[algs] 메인 시즌 변경: ${prevSlug} → ${info.slug} (${pick.why})`);
    archiveSeason({ ...prevSnap, seasonSlug: prevSlug });
    if (matchCounts) writeJson('raw/algs/matchcounts.json', matchCounts);
  }
  writeJson('raw/algs/snapshot.json', { fetchedAt: new Date().toISOString(), ...next });
  console.log(`[algs] ${info.slug}: events ${next.events.length}, cp ${next.cp.length}, pl ${Object.keys(next.pl).length}, series ${next.series.length}, poGroup ${next.poGroup.length}${upcoming ? `, 다음 시즌 ${upcoming.slug}` : ''}`);
}

// 한 시즌의 데이터를 모두 받아 스냅샷 본문을 만든다. prev: 같은 시즌의 지난 스냅샷(다시 쓸 값), 시즌이 바뀌면 로고·채널만 든 값
async function collect(season, prev, sameSeason) {
  // LCQ에서 약칭이 겹치는 팀의 고친 약칭 (팀 ID → 약칭). 한 번 정하면 계속 쓴다: 조 편성·결과에서 두 팀이 섞이지 않게
  const dupShort = { ...(prev?.lcqShortFix || {}) };
  const dupName = { ...(prev?.lcqShortFixNames || {}) }; // '이벤트 ID|이름' → 약칭 (결과 표에 팀 ID가 없을 때 이름으로 찾는다)
  const flatN = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const resShort = (t, eid) => dupShort[t.teamId || t.id] || dupName[`${eid}|${flatN(t.name || t.teamName)}`] || t.shortName;
  const events = season.tournaments.flatMap((t) =>
    t.events.map((e) => [e.id, e.slug, t.publicNameOverride || t.name, e.region?.slug || null, e.startDate, e.endDate,
      e.phases.map((p) => [p.id, p.name, p.standingsCalculationMethod, p.qualificationThreshold])]));

  // Pro League 이벤트 (지역별). 단계(phase)가 아직 없는 대회는 일정만 잡힌 것이라 뺀다
  const plAll = season.tournaments.flatMap((t) => t.events.map((e) => ({ t, e })))
    .filter(({ e }) => /^split-\d-pro-league-/.test(e.slug) && e.phases?.length);
  if (!plAll.length) throw new Error(`${season.slug}: 프로리그 대회가 없음`);
  const splitOf = ({ e }) => +e.slug.match(/^split-(\d)/)[1];
  // 가장 최근 Split: 시작 14일 전을 지난 Split 가운데 가장 늦은 것 (시즌 초에는 첫 Split). CP 순위·동률 기준·프로리그 경기 일정·로스터가 이 Split 기준이다.
  // 그 Split의 출전 팀 명단이 아직 없으면(새 Split 준비 중) 앞 Split을 그대로 최신으로 쓴다
  const open = [...new Set(plAll.filter(({ e }) => new Date(e.startDate) - Date.now() < 14 * 864e5).map(splitOf))].sort((a, b) => a - b);
  let latestSplit = open.at(-1) ?? Math.min(...plAll.map(splitOf));
  let latestPl, latestRes;
  for (;;) {
    latestPl = plAll.filter((x) => splitOf(x) === latestSplit);
    latestRes = await pmap(latestPl, ({ e }) => get(`/phases/${e.phases[0].id}/teams`));
    if (latestRes.every((r) => (r?.teams || []).length >= 10) || !open.includes(latestSplit - 1)) break;
    console.log(`[algs] Split ${latestSplit} 출전 팀 명단이 아직 없어 Split ${latestSplit - 1} 기준으로 진행`);
    latestSplit--;
  }
  const plEvents = plAll.filter((x) => splitOf(x) <= latestSplit);
  const pl = {};
  const rosters = {};
  const krPlayerIds = {};
  const plRes = await pmap(plEvents, ({ e }) => Promise.all([get(`/events/${e.id}/standings`), get(`/stats/phases/${e.phases[0].id}/standings`)]));
  for (const [k, { e }] of plEvents.entries()) {
    const split = 's' + e.slug.match(/^split-(\d)/)[1];
    const region = e.slug.replace(/^split-\d-pro-league-/, '');
    if (!plRes[k]) throw new Error(`프로리그 순위를 받지 못함: ${e.slug}`); // 예전처럼 전체 실패 → 이전 스냅샷 유지
    const [ev, ph] = plRes[k];
    const pm = Object.fromEntries((ph.standings || []).map((s) => [s.teamId, s]));
    pl[`${split}:${region}`] = (ev.standings || []).map((s) => {
      const q = pm[s.teamId] || {};
      const players = s.players || [];
      const kr = players.filter((x) => x.country === KR && x.role !== 'coach').map((x) => x.name.trim()).join(',');
      if (!rosters[s.teamId]) rosters[s.teamId] = players.map((x) => `${x.name.trim()}|${x.country || ''}|${roleCode(x.role)}`).join(';');
      return [s.position, q.shortName || '', s.name, s.teamId, s.points, s.qualified ? 1 : 0, q.points ?? null, q.group || '', q.kills ?? null, q.matchSeriesPlayed ?? null, kr];
    });
  }

  // 챔피언십 포인트 (공식 페이지와 같은 파라미터: 현재 Split Pro League 이벤트, 최소 12경기)
  //   새 Split 초반에 그 Split 대회로는 순위가 비어 나오면 앞 Split 대회로 다시 받는다
  const idsOf = (sp) => plEvents.filter((x) => splitOf(x) === sp).map(({ e }) => e.id);
  const cpGet = (ids) => get(`/seasons/${season.id}/standings/teams?eventIds=${encodeURIComponent(ids.join(','))}&minAmountOfMatches=12`);
  let cpRes = { standings: [] }, cpEventIds = idsOf(latestSplit);
  try {
    cpRes = await cpGet(cpEventIds);
    if (!(cpRes.standings || []).length && idsOf(latestSplit - 1).length) { cpEventIds = idsOf(latestSplit - 1); cpRes = await cpGet(cpEventIds); }
  } catch (e) { if (prev.cp?.length) throw e; console.log('[algs] 챔피언십 포인트 순위가 아직 없음 (시즌 초)'); } // 받던 값이 있는데 실패하면 예전처럼 전체 실패 → 이전 스냅샷 유지
  const cp = (cpRes.standings || []).map((s) => [s.rank, s.teamId, s.teamName, s.shortName, s.region, s.totalPoints, s.players.map((p) => [p.name.trim(), p.points, p.id])]);

  // 챔피언십 포인트를 주는 대회별 결과: 누가 어느 대회에서 몇 CP를 받았는지
  //   cpEvents: [[eventId, slug, rows[[순위, 1인당CP, teamId, 팀이름, "선수ID|이름;..."(코치 제외)]]]]  아직 정해지지 않은 순위는 teamId null
  const cpEvents = [];
  const logoSources = [];
  const cpEvs = season.tournaments.flatMap((t) => t.events).filter((x) => /^split-\d-(pro-league-|playoffs)/.test(x.slug) && new Date(x.startDate) <= new Date());
  const cpEvRes = await pmap(cpEvs, (e) => get(`/events/${e.id}/standings`));
  for (const [k, e] of cpEvs.entries()) {
    try {
      const st = cpEvRes[k];
      if (!st) continue;
      logoSources.push(st.standings || []);
      const rows = (st.standings || []).filter((r) => r.points != null).map((r) => [r.position, r.points, r.teamId || null, r.name || null,
        (r.players || []).filter((p) => p.role !== 'coach').map((p) => `${p.id}|${p.name.trim()}`).join(';')]);
      if (rows.length) cpEvents.push([e.id, e.slug, rows]);
    } catch {}
  }

  // 시리즈: Playoffs, LCQ, 최근 APAC North Pro League
  const allSeries = (await get(`/series/seasons/${season.id}`)).series || [];
  const krShorts = new Set();
  for (const rows of Object.values(pl)) for (const r of rows) if (r[10]) krShorts.add(r[1]);
  const isWanted = (s) => /playoffs|last-chance|lcq|champs/i.test(s.event?.slug || '') || /Last Chance|Playoffs|Championship/.test(s.tournament?.name || '')
    || (s.event?.slug || '').startsWith(`split-${latestSplit}-pro-league-apac-north`);
  const series = [];
  // 끝난 지 하루가 넘은 시리즈의 결과는 바뀌지 않으므로 이전 스냅샷 값을 쓴다 (매시 한 번은 모두 다시 받음)
  const prevRes = new Map((prev.series || []).filter((r) => r[4] === 'completed' && r[9]?.length).map((r) => [r[0], r[9]]));
  const wanted = allSeries.filter(isWanted);
  const reuse = (s) => !FULL && s.status === 'completed' && prevRes.has(s.id) && Date.now() - new Date(s.startsAt) > 864e5;
  const stats = await pmap(wanted, (s) => ((s.status === 'completed' || s.status === 'live') && !reuse(s) ? get(`/stats/series/${s.id}`) : null));
  for (const [k, s] of wanted.entries()) {
    let res = null;
    if (reuse(s)) res = prevRes.get(s.id);
    else if (s.status === 'completed' || s.status === 'live') {
      const st = stats[k] || {}; // 막 시작해 통계가 아직 없으면 빈 값
      const intl = !(s.event?.slug || '').includes('pro-league');
      // 5번째 값: 1 = 매치 포인트 도달, 2 = 매치 포인트 우승
      res = (st.teams || []).filter((t) => intl || t.position <= 3 || krShorts.has(t.shortName)).map((t) => [t.position, resShort(t, s.event?.id), t.points, t.kills, t.wonMatchPoint ? 2 : t.matchPointEligible ? 1 : 0]);
      if (s.status === 'completed' && !res.length) {
        res = prevRes.get(s.id) || [];
        console.warn('[algs] 완료 경기 통계 없음', s.id, res.length ? '이전 결과 유지' : '다음 수집에서 재시도');
      }
    }
    series.push([s.id, s.event?.id, s.phase?.name, s.name, s.status, s.startsAt, s.region?.name || '', s.isMatchPointFormat ? 1 : 0, (s.matches || []).length, res, (s.matches || []).filter(m => m.status === 'completed').length]);
  }

  // 최신 Split 프로리그 동점 기준 자료 (규정 부록 C7.2, CP 동점 C7.3 셋째 단계가 'Split 2만 놓고 C7.2'):
  //   plTie: { teamId: [(A) 게임 점수 합, (B) 시리즈 1위 횟수, (C) 게임 1위 횟수, (D) 단일 시리즈 최고 Round Score, (E) 단일 게임 최고 점수] }
  //   (C)(E)는 게임별 기록이 필요해, 모든 시리즈의 게임 기록을 받은 뒤에만 채운다(그 전에는 null: 화면·빌드가 건너뛴다)
  //   끝난 시리즈 결과는 바뀌지 않으므로 plTieSeries(시리즈 ID → [[팀 ID, 점수, 순위, 게임 1위 수, 최고 게임 점수]])에 두고 다시 받지 않는다
  //   게임 기록은 시리즈마다 /matches + 게임 수만큼 받아야 해서, 한 번 실행에 PL_GAME_BUDGET 개 시리즈씩 나눠 채운다
  const PL_GAME_BUDGET = Number(process.env.ALGS_PL_GAME_BUDGET) || 12;
  const plTieSeries = { ...(prev?.plTieSeries || {}) };
  const plSer = allSeries.filter((s) => s.status === 'completed' && (s.event?.slug || '').startsWith(`split-${latestSplit}-pro-league-`));
  for (const k of Object.keys(plTieSeries)) if (!plSer.some((s) => s.id === k)) delete plTieSeries[k];
  // 요약 일정은 APAC North 일부 팀만 담으므로 분석용 기록은 네 지역 전체를 팀 ID로 저장한다.
  const prior = new Map((prev.plForm || []).map(row => [row[0], row]));
  const fetched = new Map(wanted.map((s, i) => [s.id, stats[i]]));
  const completeStats = rows => rows?.length && rows.every(([,pos,pts,kills]) =>
    Number.isInteger(pos) && pos > 0 && Number.isFinite(pts) && Number.isFinite(kills) && kills >= 0 && kills <= pts);
  const plNew = plSer.filter(s => !plTieSeries[s.id] || !completeStats(prior.get(s.id)?.[5]));
  const plSt = await pmap(plNew, s => fetched.get(s.id) || get(`/stats/series/${s.id}`));
  for (const [k, s] of plNew.entries()) {
    const rows = (plSt[k]?.teams || []).filter((t) => (t.teamId || t.id) && t.points != null).map((t) => [t.teamId || t.id, t.points, t.position]);
    if (rows.length && !plTieSeries[s.id]) plTieSeries[s.id] = rows;
    if (plSt[k]?.teams?.length) fetched.set(s.id, plSt[k]);
  }
  const plForm = [];
  for (const s of plSer) {
    const games = (s.matches || []).filter(m => m.status === 'completed').length;
    const old = prior.get(s.id);
    const results = (fetched.get(s.id)?.teams || []).filter(t => t.teamId || t.id)
      .map(t => [t.teamId || t.id, t.position, t.points, t.kills]);
    if (games && completeStats(results) && results.length >= Math.max(plTieSeries[s.id]?.length || 0, old?.[5]?.length || 0)) {
      plForm.push([s.id, s.event.id, s.startsAt, s.name, games, results]);
    } else if (old) plForm.push(old);
  }
  // 게임 기록이 아직 없는 시리즈(행 길이 3)를 예산만큼 채운다
  const plNoGames = plSer.filter((s) => plTieSeries[s.id]?.[0]?.length === 3).slice(0, PL_GAME_BUDGET);
  const plGames = await pmap(plNoGames, async (s) => {
    const m = await get(`/series/${s.id}/matches`).catch(() => null);
    const nums = (m?.matches || []).filter((y) => y.status === 'completed').map((y) => y.matchNumber);
    if (!nums.length) return null;
    const gs = [];
    for (const n of nums) { const j = await get(`/stats/series/${s.id}/match/number/${n}`).catch(() => null); if (!j?.teams?.length) return null; gs.push(j.teams); }
    return gs;
  }, 2);
  for (const [k, s] of plNoGames.entries()) {
    const gs = plGames[k];
    if (!gs) continue;
    const by = {};
    for (const teamsOfGame of gs) for (const t of teamsOfGame) { const id = t.teamId || t.id; if (!id) continue; const o = (by[id] ||= [0, 0]); if (t.placement === 1) o[0]++; o[1] = Math.max(o[1], t.points ?? 0); }
    plTieSeries[s.id] = plTieSeries[s.id].map(([id, pts, pos]) => [id, pts, pos, by[id]?.[0] ?? 0, by[id]?.[1] ?? 0]);
  }
  const plFull = plSer.length > 0 && plSer.every((s) => plTieSeries[s.id]?.[0]?.length === 5);
  const plTie = {};
  for (const rows of Object.values(plTieSeries)) for (const [id, pts, pos, mw, bm] of rows) {
    const o = (plTie[id] ||= [0, 0, plFull ? 0 : null, 0, plFull ? 0 : null]);
    o[0] += pts; if (pos === 1) o[1]++; o[3] = Math.max(o[3], pts);
    if (plFull) { o[2] += mw; o[4] = Math.max(o[4], bm); }
  }
  const plWithGames = plSer.filter((s) => plTieSeries[s.id]?.[0]?.length === 5).length;
  if (plNew.length || plNoGames.length) console.log(`[algs] 프로리그 Split ${latestSplit} 동점 자료: 시리즈 ${Object.keys(plTieSeries).length}/${plSer.length}개 (새로 ${plNew.length}개), 게임 기록 ${plWithGames}/${plSer.length}개`);

  // 가장 최근 국제전(Playoffs/Championship)의 첫 단계 누적 순위
  const intlEvent = season.tournaments.flatMap((t) => t.events).filter((e) => /playoffs|champs/.test(e.slug) && e.phases.length)
    .sort((a, b) => b.startDate.localeCompare(a.startDate)).find((e) => new Date(e.startDate) <= new Date());
  let poGroup = [];
  // 국제전 출전 로스터 (대체 선수 포함, 비자 문제 등으로 바뀐 실제 명단): { teamId: [[선수ID, 이름, 역할]] }
  const poRosters = {};
  if (intlEvent) {
    const [pt, gs] = await Promise.all([get(`/phases/${intlEvent.phases[0].id}/teams`).catch(() => null), get(`/stats/phases/${intlEvent.phases[0].id}/standings`)]);
    for (const tm of pt?.teams || []) poRosters[tm.teamId] = tm.players.map((p) => [p.id, p.name.trim(), roleCode(p.role)]);
    poGroup = (gs.standings || []).map((s) => [s.position, s.shortName, s.name, s.teamId, s.group, s.points, s.kills, s.region]);
  }

  // 최신 Split Pro League 4개 지역 로스터 (전 팀). 대표 국가가 국적과 다르면 함께 저장 (한국계 선수 표시용)
  const krStreams = [];
  const allStreams = []; // 전 팀 선수가 공식 사이트에 등록한 방송 채널 [short, player, provider, channel] (팀·선수 화면의 LIVE 표시, 응원 팀 선수 방송용)
  const logos = {}; // teamId: [logoLight(흰 로고, 어두운 배경용), logoDark(어두운 로고, 밝은 배경용)] 공식 팀 로고 URL. 없는 쪽은 null
  const isKr = (p) => p.country === KR || p.countryOfRepresentation === KR;
  for (const [k, { e }] of latestPl.entries()) {
    if (!latestRes[k]) throw new Error(`로스터를 받지 못함: ${e.slug}`);
    const teams = latestRes[k].teams || [];
    for (const tm of teams) {
      if (tm.logoLight || tm.logoDark) logos[tm.teamId] = [tm.logoLight || null, tm.logoDark || null];
      rosters[tm.teamId] = tm.players.map((p) => {
        if (p.country === KR && p.id) (krPlayerIds[tm.teamId] ||= []).push([p.name.trim(), p.id]);
        const rep = p.countryOfRepresentation && p.countryOfRepresentation !== p.country ? p.countryOfRepresentation : '';
        return `${p.name.trim()}|${p.country || ''}|${roleCode(p.role)}${rep ? '|' + rep : ''}`;
      }).join(';');
      for (const p of tm.players.filter(isKr)) krStreams.push([tm.shortName, p.name.trim(), p.role, p.streamProvider, p.channelName]);
      for (const p of tm.players) if (p.streamProvider && p.channelName) allStreams.push([tm.shortName, p.name.trim(), p.streamProvider, String(p.channelName).trim()]);
    }
    // 시즌 초: 순위표가 아직 비어 있으면 출전 팀 명단 순서로 프로리그 표를 채운다 (팀 목록·로스터가 먼저 보이게)
    const plKey = `s${latestSplit}:${e.slug.replace(/^split-\d-pro-league-/, '')}`;
    if (!pl[plKey]?.length && teams.length) {
      pl[plKey] = teams.map((tm, i) => [i + 1, String(tm.shortName || '').trim(), String(tm.name || tm.teamName || tm.shortName || '').trim(), tm.teamId, 0, 0, null, tm.group || '', null, null,
        tm.players.filter((x) => x.country === KR && x.role !== 'coach').map((x) => x.name.trim()).join(',')]);
    }
  }

  // 선수별 출전 경기 수 (챔피언십 포인트는 그 대회에서 12경기 이상 뛴 선수만 받음)
  //   raw/algs/matchcounts.json: { series: { seriesId: { e: eventId, c: { 선수ID: 경기 수 } } } }
  //   끝난 시리즈는 한 번만 받고, 진행 중 시리즈는 매번 다시 센다
  // 후보 시즌을 확인하는 동안 기존 시즌의 출전 수 파일은 읽거나 덮어쓰지 않는다.
  let matchCounts = null;
  try {
    const mcFile = sameSeason ? readJson('raw/algs/matchcounts.json', { series: {} }) : { series: {} };
    const cpEventIds = new Set(season.tournaments.flatMap((t) => t.events).filter((x) => /^split-\d-(pro-league-|playoffs)/.test(x.slug)).map((x) => x.id));
    const todo = allSeries.filter((x) => cpEventIds.has(x.event?.id) && (x.status === 'live' || (x.status === 'completed' && !mcFile.series[x.id])));
    const jobs = [];
    for (const x of todo) for (const m of (x.matches || []).filter((mm) => mm.status === 'completed')) jobs.push([x, m.matchNumber]);
    const acc = {};
    let i = 0;
    const worker = async () => {
      while (i < jobs.length) {
        const [x, n] = jobs[i++];
        try {
          const st = await fetchJson(`${API}/stats/series/${x.id}/match/number/${n}`, { retries: 1, delayMs: 150 });
          const c = (acc[x.id] ||= { e: x.event.id, c: {} }).c;
          for (const t of st.teams || []) for (const p of t.players || []) if (p.id) c[p.id] = (c[p.id] || 0) + 1;
        } catch {}
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    let changed = false;
    for (const x of todo) if (acc[x.id]) { mcFile.series[x.id] = acc[x.id]; changed = true; }
    if (changed) matchCounts = mcFile;
    console.log(`[algs] 출전 경기 수: 시리즈 ${todo.length}개, 게임 ${jobs.length}개 확인`);
  } catch (e) { console.error('[algs] 출전 경기 수 실패:', e.message); }

  // 아직 없을 수 있는 값은 재시도 없이 한 번만 확인한다 (명단이 나오기 전에는 404)
  const peek = async (p) => { try { const r = await fetch(API + p, { headers: { Accept: 'application/json' } }); return r.ok ? await r.json() : null; } catch { return null; } };
  // 진행 중 국제전의 남은 시리즈 출전 팀 (브래킷 표시용)
  const lineups = {};
  // 7일 안에 시작하는 국제전: 공식 출전 명단이 나오는 대로 받아 둔다 (시작 전에 조 편성을 공식 값으로 보여 주려고). 받은 명단은 매시 한 번만 다시 확인
  const upEvent = season.tournaments.flatMap((t) => t.events).filter((e) => /playoffs|champs/.test(e.slug) && new Date(e.startDate) > new Date() && new Date(e.startDate) - Date.now() < 7 * 864e5)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  if (upEvent) {
    const ss = allSeries.filter((x) => x.event?.id === upEvent.id && x.status !== 'completed');
    const res = await pmap(ss, (s) => (!FULL && prev.lineups?.[s.id] ? null : peek(`/series/${s.id}/teams`)));
    for (const [k, s] of ss.entries()) {
      const shorts = (res[k]?.teams || []).map((t) => String(t.shortName || '').trim()).filter(Boolean);
      if (shorts.length) lineups[s.id] = shorts; else if (prev.lineups?.[s.id]) lineups[s.id] = prev.lineups[s.id];
    }
  }
  // 챔피언십 대기(7일보다 먼저): 공식 조 배정이 나오면 바로 쓰도록 조별 리그 시리즈(6개) 출전 명단만 매시 한 번 확인한다.
  //   네 지역 LCQ 결승이 모두 끝난 뒤부터. 명단이 다 나오면 화면이 그 명단으로 조를 읽는다(app.js champsBracket 의 lineG)
  const chEv = season.tournaments.flatMap((t) => t.events).find((e) => /^champs/.test(e.slug) && new Date(e.startDate) > new Date());
  const lcqEvIds = new Set(season.tournaments.flatMap((t) => t.events).filter((x) => /^last-chance-qualifier/.test(x.slug)).map((x) => x.id));
  const lcqOver = lcqEvIds.size > 0 && [...lcqEvIds].every((id) => allSeries.some((x) => x.event?.id === id && x.phase?.name === 'Match Point Finals' && x.status === 'completed'));
  if (chEv && chEv !== upEvent && lcqOver) {
    const gs = allSeries.filter((x) => x.event?.id === chEv.id && /^Group [A-D] vs [A-D]$/.test(x.name || ''));
    const res = await pmap(gs, (s) => (FULL ? peek(`/series/${s.id}/teams`) : null));
    let n = 0;
    for (const [k, s] of gs.entries()) {
      const shorts = (res[k]?.teams || []).map((t) => String(t.shortName || '').trim()).filter(Boolean);
      if (shorts.length) { lineups[s.id] = shorts; n++; } else if (prev.lineups?.[s.id]) lineups[s.id] = prev.lineups[s.id];
    }
    if (FULL) console.log(`[algs] 챔피언십 공식 조 확인: 조별 리그 ${gs.length}경기 중 출전 명단 ${n}경기${n ? '' : ' (아직 발표 전)'}`);
  }
  if (intlEvent) {
    const left = allSeries.filter((x) => x.event?.id === intlEvent.id && x.status !== 'completed');
    const res = await pmap(left, (s) => get(`/series/${s.id}/teams`));
    for (const [k, s] of left.entries()) {
      const shorts = (res[k]?.teams || []).map((t) => t.shortName).filter(Boolean);
      if (shorts.length) lineups[s.id] = shorts;
    }
  }

  // 국제전별 조별 리그 누적: 이전 결과 보기용. 끝나고 이틀이 지난 대회는 보관된 값을 그대로 쓴다
  const poGroups = { ...(prev.poGroups || {}) };
  const pgEvs = season.tournaments.flatMap((t) => t.events).filter((x) => /playoffs|champs/.test(x.slug) && x.phases.length && new Date(x.startDate) <= new Date())
    .filter((e) => !(poGroups[e.id]?.length && new Date(e.endDate) < Date.now() - 2 * 864e5));
  const pgRes = await pmap(pgEvs, (e) => get(`/stats/phases/${e.phases[0].id}/standings`));
  for (const [k, e] of pgEvs.entries()) {
    const rows = (pgRes[k]?.standings || []).map((s) => [s.position, s.shortName, s.name, s.teamId, s.group, s.points, s.kills, s.region]);
    if (rows.length) poGroups[e.id] = rows;
  }

  // LCQ (지역별 40팀): 공식 출전 명단과 시리즈별 출전 팀(승자 1R 로비 배정). 명단이 나오기 전에는 404라서 재시도 없이 한 번만 확인한다
  //   대회 2일 전부터는 모든 라운드, 그 전에는 승자 1R 로비 A·B만 (나머지 라운드는 앞 라운드 결과로 화면이 계산)
  const lcq = {};
  const lcqLogos = [];
  const nm = (t) => String(t.name || t.teamName || t.displayName || '').trim();
  for (const e of season.tournaments.flatMap((t) => t.events).filter((x) => /^last-chance-qualifier/.test(x.slug))) {
    const out = { teams: [], lineups: { ...(prev.lcq?.[e.id]?.lineups || {}) } };
    const lineIds = {}; // 시리즈 → 팀 ID (약칭이 같은 팀이 있어도 헷갈리지 않게 ID로 받아 둔다)
    const seen = new Set();
    const add = (t, seed = null) => {
      if (!t.teamId || seen.has(t.teamId)) return;
      seen.add(t.teamId);
      out.teams.push([t.teamId, String(t.shortName || '').trim(), nm(t), seed]);
      lcqLogos.push([t.teamId, t.logoLight, t.logoDark]);
    };
    if (new Date(e.endDate) > Date.now() - 864e5) {
      const phT = await pmap(e.phases, (ph) => peek(`/phases/${ph.id}/teams`));
      for (const r of phT) for (const t of r?.teams || []) add(t, t.seed ?? t.seeding ?? null);
      const close = new Date(e.startDate) - Date.now() < 2 * 864e5;
      const ss = allSeries.filter((x) => x.event?.id === e.id && x.status !== 'completed' && (close || /Lobby/.test(x.name || '')));
      const sT = await pmap(ss, (s) => peek(`/series/${s.id}/teams`));
      for (const [k, s] of ss.entries()) {
        const ts = (sT[k]?.teams || []).filter((t) => t.shortName);
        if (ts.length) { lineIds[s.id] = ts.map((t) => t.teamId); for (const t of ts) add(t); }
      }
      // 약칭이 겹치는 팀은 약칭을 바꾼다. 두 경우:
      //   (1) 같은 대회에 약칭이 같은 팀이 둘(예: EMEA의 MEOW 두 팀) → 이름이 약칭과 같은 팀만 그 약칭을 쓴다
      //   (2) 2부 팀의 약칭이 다른 프로리그 팀과 같다(예: GROWGaming 'GG' = GaiminGladiators 'GG') → 2부 팀 쪽을 바꾼다. 안 바꾸면 사이트가 그 프로리그 팀으로 착각한다
      const plShort = new Map(cp.map((r) => [r[3], r[1]])); // 프로리그 팀 약칭 → 팀 ID
      const taken = new Set([...out.teams.map((t) => t[1]), ...plShort.keys()]), flat = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const rename = (t, sh) => {
        const words = String(t[2]).split(/[^\p{L}\p{N}]+/u).filter(Boolean), one = words.join('');
        const cands = [words.length > 1 ? words.map((w) => w[0]).join('') : '', (words[0] || '').slice(0, 4), (words[0] || '').slice(0, 6), one.slice(0, 8)].map((c) => c.toUpperCase()).filter((c) => c.length >= 2);
        let c = cands.find((x) => !taken.has(x)), k = 2;
        if (!c) { const base = cands[0] || sh; do c = `${base}${k++}`; while (taken.has(c)); }
        taken.add(c); dupShort[t[0]] = c;
      };
      const byShort = {};
      for (const t of out.teams) (byShort[t[1]] ||= []).push(t);
      for (const [sh, g] of Object.entries(byShort)) {
        if (!sh) continue;
        const plId = plShort.get(sh);
        const keep = g.find((t) => t[0] === plId) || (plId ? null : g.find((t) => !dupShort[t[0]] && flat(t[2]) === flat(sh)) || g.find((t) => !dupShort[t[0]]) || g[0]);
        for (const t of g) if (t !== keep && !dupShort[t[0]]) rename(t, sh);
      }
      for (const t of out.teams) if (dupShort[t[0]]) { t[1] = dupShort[t[0]]; dupName[`${e.id}|${flatN(t[2])}`] = t[1]; }
      const shortOf = Object.fromEntries(out.teams.map((t) => [t[0], t[1]]));
      for (const [sid, ids] of Object.entries(lineIds)) out.lineups[sid] = ids.map((id) => shortOf[id]).filter(Boolean);
    } else out.teams = prev.lcq?.[e.id]?.teams || [];
    lcq[e.id] = out;
  }

  // 공식 파트너 워치 파티 (경기가 있을 때만 /streams/live에 나오므로 이전 목록과 합쳐 유지)
  let partnerStreams = prev.partnerStreams || [];
  try {
    const live = await get('/streams/live');
    const found = (live.series || []).flatMap((s) => (s.streams || []).filter((x) => x.streamType === 'partner').map((x) => [x.name, x.streamProvider, x.channelName]));
    const seen = new Set(partnerStreams.map((p) => p[2].toLowerCase()));
    for (const p of found) if (!seen.has(p[2].toLowerCase())) { partnerStreams.push(p); seen.add(p[2].toLowerCase()); }
  } catch {}

  // 로고 보충: 프로리그 로스터에 로고가 없는 팀은 CP 순위표·대회 순위표·팀 버전 기록에서 찾는다
  const addLogo = (id, l, d) => { if (!id || (!l && !d)) return; const cur = logos[id] || [null, null]; logos[id] = [cur[0] || l || null, cur[1] || d || null]; };
  for (const t of cpRes.standings || []) addLogo(t.teamId, t.logoLight, t.logoDark);
  for (const st of logoSources) for (const r of st) addLogo(r.teamId, r.logoLight, r.logoDark);
  for (const [id, l, d] of lcqLogos) addLogo(id, l, d);
  const needIds = new Set([...cp.map((r) => r[1]), ...Object.values(pl).flat().map((r) => r[3])].filter((id) => !logos[id]));
  // 다른 곳에 로고가 없는 팀은 팀 기록에서 찾는다. 지난번에 찾은 팀은 매시 한 번만 다시 확인
  const needList = [...needIds];
  const tvRes = await pmap(needList, (id) => (!FULL && prev.logos?.[id] ? null : get(`/teams/${id}`)));
  for (const [k, id] of needList.entries()) {
    if (!FULL && prev.logos?.[id]) { logos[id] = prev.logos[id]; continue; }
    for (const v of tvRes[k]?.versions || []) addLogo(id, v.logoLight, v.logoDark);
  }

  const body = { events, cp, cpEventIds, cpEvents, poRosters, pl, plTie, plTieSeries, plForm, rosters, krPlayerIds, logos, lineups, series, poGroup, poGroups, lcq, lcqShortFix: dupShort, lcqShortFixNames: dupName, krStreams, allStreams, partnerStreams,
    officialStreams: prev.officialStreams || [['Main Broadcast', 'twitch', 'playapex']] };
  return { body, matchCounts };
}

main().then(async()=>{
  const health=readJson('site/data/health.json',{});
  const checked=new Date(Math.floor(Date.now()/900000)*900000).toISOString();
  writeJson('site/data/health.json',{...health,checked});
  for(const file of ['./fetch-history.mjs','./fetch-boxscores.mjs']){
    try {await import(file);}catch(e){console.warn('[extra]',file,e.message);}
  }
}).catch((e) => {
  console.error('[algs] 실패:', e.message);
  console.error('[algs] 이전 스냅샷을 그대로 사용합니다.');
  process.exitCode = 0; // 빌드는 계속
});
