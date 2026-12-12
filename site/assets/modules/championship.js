import { dayLabel } from './format.js';

export const GROUPS = ['A', 'B', 'C', 'D'];
export const snakeGroup = (i) => {
  const r = Math.floor(i / 4),
    k = i % 4;
  return GROUPS[r % 2 ? 3 - k : k];
};

// 조별 리그 i번째(0부터) 시리즈가 며칠째인가(0부터): 규칙 파일 groupDays(날마다 시리즈 수, 챔피언십은 부록 D7의 [4, 2]). 없으면 반반
const gsDay = (i, n, D) => {
  if (!D?.length) return i < n / 2 ? 0 : 1;
  let k = 0;
  for (let d = 0; d < D.length; d++) {
    k += D[d];
    if (i < k) return d;
  }
  return D.length - 1;
};
const addDay = (ymd, n) => {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function completeStandings(rows, size) {
  return (
    rows?.length === size &&
    rows.every((r) => r.short && Number.isInteger(r.pos) && r.pos >= 1 && r.pos <= size) &&
    new Set(rows.map((r) => r.pos)).size === size &&
    new Set(rows.map((r) => r.short)).size === size
  );
}

export function buildChampionship({
  rules,
  timeline: tl,
  series: ss,
  official: off,
  qualification,
  krOf,
  xteam,
  gamesNeed,
  gameTie,
}) {
  const { seeds: raw, Q, allDone, fixed } = qualification;
  const { groupMatches: CH_GS, groupDays, stages: CH_BK, feeds: CH_FLOW } = rules;
  // 조별 리그 시리즈 (공식 일정이 나왔으면 공식 이름·순서)
  const offGs = ss
    .filter((x) => /^Group [A-D] vs [A-D]$/.test(x.name))
    .sort((a, b) => a.start.localeCompare(b.start));
  // 시작 전: 조별 리그 시리즈마다 공식 출전 명단이 나와 있으면 거기서 조를 읽는다 (A조 팀 = 'A vs …' 경기에만 나오는 팀)
  const lineG = (() => {
    if (off || offGs.length < 3 || offGs.some((x) => new Set(x.lineup).size !== 20)) return null;
    const m = new Map();
    for (const x of offGs) {
      const gs = x.name.match(/^Group ([A-D]) vs ([A-D])$/).slice(1);
      for (const sh of x.lineup)
        m.set(
          sh,
          (m.get(sh) || GROUPS).filter((g) => gs.includes(g)),
        );
    }
    if (m.size !== raw.length || !raw.every((t) => m.get(t.short)?.length === 1)) return null;
    const assigned = [...m.values()].map(([group]) => group);
    return GROUPS.every((group) => assigned.filter((g) => g === group).length === 10) ? m : null;
  })();
  const offG = (sh) => off?.find((r) => r.short === sh)?.group || lineG?.get(sh)?.[0];
  const seeds = raw.map((t) => (t.tbd ? t : { ...t, group: offG(t.short) || t.group }));
  const bySh = new Map(seeds.filter((t) => !t.tbd).map((t) => [t.short, t]));
  const seed = (sh) => {
    const t = bySh.get(sh),
      g = offG(sh) || t?.group;
    return t ? { n: t.seed, label: `${g}조 · ${t.seed}번 시드` } : g ? { n: 999, label: `${g}조` } : null;
  };
  const slotOfSeed = (t) => ({
    short: t.tbd ? null : t.short,
    label: t.tbd ? `${t.group}조 · LCQ 진출 팀` : `${t.group}조 · ${t.seed}번 시드`,
  });
  const B = {
    kind: 'champs',
    FLOW: CH_FLOW,
    seed,
    seeds,
    Q,
    allDone,
    tl,
    ss,
    official: !!off || !!lineG || !!fixed,
    fixed: !!fixed && !off && !lineG,
  };
  const day = (i) => (tl ? addDay(tl.start, i) : null);
  const stOf = (S, x) => ({
    ...S,
    s: x,
    start: x?.start,
    tbd: !!x?.timeTbd,
    status: !x
      ? 'none'
      : x.status === 'completed'
        ? 'completed'
        : x.live || x.status === 'live'
          ? 'live'
          : 'pending',
  });
  const pairs = offGs.length ? offGs.map((x) => x.name.match(/^Group ([A-D]) vs ([A-D])$/).slice(1)) : CH_GS;
  const gsl = pairs.map(([g1, g2], i) => {
    const st = stOf(
      {
        key: `g${i + 1}`,
        ko: `조별 리그 ${g1}조 vs ${g2}조`,
        tab: `${g1} vs ${g2}`,
        n: 20,
        date: day(gsDay(i, pairs.length, groupDays)),
      },
      offGs[i],
    );
    st.slots = seeds.filter((t) => t.group === g1 || t.group === g2).map(slotOfSeed);
    st.from = `<span>${g1}조 10팀 + ${g2}조 10팀</span>`;
    return st;
  });
  // 조별 리그 누적: 공식 누적 순위, 없으면 끝난·진행 중 조별 리그 결과를 합산 (점수 → 킬 → 시드)
  let rows = off
    ? off.map((r) => ({ pos: r.pos, short: r.short, pts: r.pts, kills: r.kills, kr: krOf(r.short) }))
    : null;
  let computed = false;
  const played = gsl.filter((st) => st.s?.results?.length);
  if (!rows && played.length) {
    const sum = new Map(seeds.filter((t) => !t.tbd).map((t) => [t.short, { short: t.short, pts: 0, kills: 0 }]));
    for (const st of played)
      for (const r of st.s.results) {
        const o = sum.get(r.short) || { short: r.short, pts: 0, kills: 0 };
        o.pts += r.pts;
        o.kills += r.kills;
        sum.set(r.short, o);
      }
    // 점수가 같으면 규정 부록 C7.1(단일 게임 점수 → 단일 게임 순위 → 단일 게임 킬). 게임별 기록은 동점이 있을 때만 받고, 받기 전에는 킬 합 → 시드로 임시 정렬
    const ser = played.map((st) => st.s),
      gid = (sh) => xteam(sh)?.id || bySh.get(sh)?.id || null;
    const vals = [...sum.values()];
    if (vals.some((o) => vals.some((x) => x !== o && x.pts === o.pts))) gamesNeed(ser);
    rows = vals
      .sort(
        (a, b) =>
          b.pts - a.pts ||
          gameTie(ser, gid(a.short), ser, gid(b.short)) ||
          b.kills - a.kills ||
          (seed(a.short)?.n ?? 999) - (seed(b.short)?.n ?? 999),
      )
      .map((o, i) => ({ ...o, pos: i + 1, kr: krOf(o.short) }));
    computed = true;
  }
  // 완료 상태가 결과보다 먼저 도착할 수 있다. 누락된 점수를 0으로 간주해 진출 팀을 배정하지 않는다.
  const gsDone = gsl.length === CH_GS.length && gsl.every((st) => st.status === 'completed');
  const completeGroups =
    !computed ||
    (gsl.every((st) => completeStandings(st.s?.results, st.n)) &&
      seeds.every(
        (t) => gsl.filter((st) => st.s.results.some((r) => r.short === t.short)).length === GROUPS.length - 1,
      ));
  const gs = {
    key: 'gs',
    ko: '조별 리그 순위',
    tab: '조별 순위',
    n: 40,
    cut: 20,
    up: '승자 라운드',
    down: '패자 1R',
    computed,
    s: rows ? { results: rows, status: gsDone ? 'completed' : 'live' } : null,
    status: gsDone
      ? 'completed'
      : gsl.some((st) => st.status === 'live')
        ? 'live'
        : played.length
          ? 'pending'
          : 'none',
    whenText: tl ? `${dayLabel(day(0))} ~ ${dayLabel(day(1))}` : '',
    tabText: '',
    date: day(0),
    slots: seeds.map(slotOfSeed),
    from: `<span>40팀 (조별 리그 ${gsl.length}경기 합산)</span>`,
  };
  B.gs = gs;
  for (const st of gsl) B[st.key] = st;
  // 브래킷·결승
  for (const S of CH_BK)
    B[S.key] = stOf(
      { ...S, date: day(S.day) },
      ss.find((y) => y.name === S.name || (S.key === 'f' && y.phase === 'Match Point Finals')),
    );
  const qualified = new Map();
  for (const stage of [gs, ...CH_BK.map((s) => B[s.key])]) {
    if (stage.status !== 'completed' || (stage === gs && !completeGroups)) continue;
    const results = stage.s?.results;
    if (completeStandings(results, stage.n))
      qualified.set(stage.key, new Map(results.map((r) => [r.pos, r.short])));
  }
  for (const S of CH_BK) {
    B[S.key].slots = CH_FLOW[S.key].flatMap(([k, a, b]) =>
      Array.from({ length: b - a + 1 }, (_, i) => {
        const p = a + i;
        return { short: qualified.get(k)?.get(p) || null, label: `${k === 'gs' ? '조별' : B[k].tab} ${p}위` };
      }),
    );
  }
  const bk = CH_BK.map((S) => B[S.key]);
  if (bk.every((st) => st.start)) bk.sort((a, b) => a.start.localeCompare(b.start)); // 공식 일정 순서
  B.list = [...gsl, gs, ...bk];
  for (const st of B.list) {
    const x = st.s,
      filled = st.slots.filter((y) => y.short).map((y) => y.short);
    st.teams = x?.results?.length ? x.results.map((r) => r.short) : x?.lineup?.length ? x.lineup : filled;
  }
  B.started = gsl.some((st) => st.status === 'live' || st.status === 'completed');
  B.done = B.f.status === 'completed';
  return B;
}
