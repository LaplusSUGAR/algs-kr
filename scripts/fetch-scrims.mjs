import { pathToFileURL } from 'node:url';
import { UA, readJson, writeJson, hash } from './lib.mjs';
import { checkScrims, source } from './check-scrims.mjs';

const file = 'raw/scrims.json';
const denver = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver', weekday: 'short', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
});
const seoul = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

// 시각 후보가 충돌하더라도 두 후보의 한국 날짜가 같을 때만 날짜를 공개한다.
export function scrimDay(row) {
  if (row.start) return seoul.format(new Date(row.start));
  if (row.status !== 'time-conflict') return null;
  const t = Date.parse(row.candidateUtc);
  const day = seoul.format(t);
  for (const delta of [-3600000, 3600000]) {
    const label = denver.format(t + delta).replace(/\s+/g, ' ') + ' MT';
    if (label === row.display && seoul.format(t + delta) === day) return day;
  }
  return null;
}

export function scheduleRows(html) {
  const unique = new Map();
  for (const row of checkScrims(html)) {
    const { region, matchup, start, status, display, candidateUtc } = row;
    const id = hash(JSON.stringify([region, matchup, display, candidateUtc]));
    unique.set(id, { id, region, matchup, day: scrimDay(row), start, status });
  }
  return [...unique.values()];
}

// 주간 일정표에서 내려간 경기의 결과가 뒤늦게 들어올 수 있어 지난 날짜만 보관한다.
export function mergeSchedule(prev, season, rows, checked) {
  const today = seoul.format(new Date(checked));
  const ids = new Set(rows.map(r => r.id));
  const past = prev?.season === season
    ? prev.rows.filter(r => r.day && r.day < today && !ids.has(r.id)) : [];
  return { season, checked, rows: [...rows, ...past] };
}

// 참가·결과 확인 자료는 같은 시즌, 같은 경기와 근거가 있을 때만 사용한다.
// 근거: HTTPS 주소, 또는 운영자가 직접 받은 편성(source: "operator", 결과에는 쓰지 않음).
export function scrimData(feed, verified, season) {
  if (!feed || feed.season !== season) return null;
  const rows = feed.rows.map(row => {
    const extra = verified?.season === season && verified.matches?.[row.id];
    const operator = extra?.source === 'operator';
    if (!extra || (!operator && !/^https:\/\/[^/\s]+\//i.test(extra.source))) return row;
    const validTeams = names => Array.isArray(names) && names.length > 0 &&
      names.every(n => typeof n === 'string' && n.trim()) && new Set(names).size === names.length;
    // 로비가 여럿이면(lobbies: [{ name, participants, cancelRisk, canceled }]) 참가 명단은 취소되지 않은 로비 명단을 합친 것
    const lobbies = Array.isArray(extra.lobbies) && extra.lobbies.length &&
      extra.lobbies.every(l => typeof l?.name === 'string' && /^[\w ]{1,12}$/.test(l.name) && validTeams(l.participants)) &&
      validTeams(extra.lobbies.flatMap(l => l.participants))
      ? extra.lobbies.map(l => ({ name: l.name, participants: l.participants, ...(l.canceled === true ? { canceled: true } : l.cancelRisk === true ? { cancelRisk: true } : {}) })) : null;
    const participants = lobbies ? lobbies.filter(l => !l.canceled).flatMap(l => l.participants) : validTeams(extra.participants) ? extra.participants : [];
    const lineup = {
      ...(lobbies ? { lobbies } : {}),
      ...(validTeams(extra.waitlist) ? { waitlist: extra.waitlist } : {}),
      // 편성 그래픽: site/ 안의 상대 경로(scrims/…png)만
      ...(typeof extra.image === 'string' && /^scrims\/[\w.-]+\.(png|webp)$/.test(extra.image) ? { image: extra.image } : {}),
    };
    if (operator) return participants.length ? { ...row, operator: true, participants, ...lineup } : row;
    const scores = extra.results;
    const valid = Array.isArray(scores) && validTeams(scores.map(r => r?.short)) &&
      scores.every(r => Number.isInteger(r.points) && r.points >= 0 &&
        Number.isInteger(r.rank) && r.rank > 0 && (!participants.length || participants.includes(r.short))) &&
      new Set(scores.map(r => r.rank)).size === scores.length;
    const results = valid ? scores.map(({ short, rank, points }) => ({ short, rank, points })).sort((a,b) => a.rank - b.rank) : [];
    return { ...row, evidence: extra.source, participants: participants.length ? participants : results.map(r => r.short), results, ...lineup };
  });
  const today = seoul.format(new Date(feed.checked));
  return { source, checked: feed.checked, rows: rows.filter(r => !r.day || r.day >= today || r.results?.length) };
}

async function main() {
  const season = readJson('raw/algs/snapshot.json').seasonSlug;
  const prev = readJson(file);
  if (!season) throw new Error('시즌 정보 없음');
  if (!process.argv.includes('--force') && prev?.season === season && Date.now() - Date.parse(prev.checked) < 6 * 3600000) return;
  const response = await fetch(source, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const rows = scheduleRows(await response.text());
  writeJson(file, mergeSchedule(prev, season, rows, new Date().toISOString()), true);
  console.log('[scrims] 일정', rows.length, '시간 미확인', rows.filter(r => !r.start).length);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.warn('[scrims] 이전 일정 유지:', e.message); process.exitCode = 1; });
}
