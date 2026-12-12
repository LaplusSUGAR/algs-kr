// 점수 표기 (모든 점수표 공통): 순위 / 킬 / 종합 (= 순위 점수 / 킬 점수 / 종합 점수)
//   ALGS는 킬 1개 = 1점이라 킬 점수 = 킬 수, 순위 점수 = 종합 점수 − 킬 점수
//   새 점수표를 만들 때도 PTS_TH(머리글 3칸)·ptsTd(칸 3개)·ptsLine(문장)을 쓴다
//   표의 등수 칸은 '#'로 적어 '순위'(순위 점수) 칸과 헷갈리지 않게 한다
const ptsOf = (pts, kills) => ({
  pp: pts != null && kills != null ? pts - kills : null,
  kp: kills ?? null,
  tp: pts ?? null,
});
// data-tr: 번역 사전 키 (메뉴의 '순위'(Standings)와 구분)
//   칸마다 pp(순위 점수)·kp(킬 점수)·tp(종합) 클래스
const PTS_TH =
  '<th class="r pts-h pp" title="순위 점수" data-tr="순위 점수 칸">순위</th><th class="r pts-h kp" title="킬 점수" data-tr="킬 점수 칸">킬</th><th class="r pts-h tp" title="종합 점수" data-tr="종합 점수 칸">종합</th>';
// place: 한 게임(매치)의 결과 표일 때 그 게임 순위. 1·2·3위의 종합 점수는 금·은·동 글자색(.m1 .m2 .m3)
const ptsTd = (pts, kills, place) => {
  const p = ptsOf(pts, kills);
  return `<td class="r num pp">${p.pp ?? '–'}</td><td class="r num kp">${p.kp ?? '–'}</td><td class="r num tp"><b${place >= 1 && place <= 3 ? ` class="m${place}"` : ''}>${p.tp ?? '–'}</b></td>`;
};
const ptsLine = (pts, kills) => {
  const p = ptsOf(pts, kills);
  return p.pp == null ? `종합 ${p.tp ?? '–'}점` : `순위 ${p.pp} / 킬 ${p.kp} / 종합 ${p.tp}점`;
};

// 같은 순위표를 다시 받아도 직전 순위 변동을 유지한다. 빈 응답은 첫 게임 전에도 온다.
function updateSeriesResults(series, rows, liveNow, checkedAt) {
  if (!rows.some(row => row.pos > 0 && row.short && Number.isFinite(row.pts))) return false;
  if (Number.isFinite(checkedAt)) series.liveAt = checkedAt;
  if (liveNow && series.results?.length) {
    const previous = new Map(series.results.map((row) => [row.short, row]));
    const changed = rows.some((row) => row.pos !== previous.get(row.short)?.pos);
    for (const row of rows) {
      const old = previous.get(row.short);
      if (old?.pos > 0 && row.pos > 0) row.rankChange = changed ? old.pos - row.pos : old.rankChange;
    }
  }
  series.results = rows;
  return true;
}

// 점수가 같아도 확인 시각은 갱신한다. 빈 응답은 이전 확인 시각을 유지한다.
export function scoreSignal(series, now, pollMs = 10000) {
  const at = series.liveAt;
  const known = Number.isFinite(at) && at > 0 && at <= now + pollMs;
  const since = known ? at : series.liveSince;
  const delayed = !!series.liveStale || (Number.isFinite(since) && now - since >= Math.max(60000, pollMs * 3));
  return { at:known ? at : null, delayed, label:delayed ? '점수 갱신 지연' : known ? '순위 확인' : '실시간 순위 확인 중' };
}

export { ptsOf, ptsTd, ptsLine, PTS_TH, updateSeriesResults };
