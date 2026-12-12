import { dayKey, dayLabel, WD, esc } from './format.js';
import { qsLink } from './router.js';

export const SCH_REG = {
  'apac-n': 'APAC N',
  'apac-s': 'APAC S',
  emea: 'EMEA',
  americas: 'Americas',
  global: '국제전',
};
const SCH_DAYS = 3; // 지난 결과: 처음에 보여 줄 날 수 (나머지는 '이전 결과 더 보기'를 누르면 그린다)
function scheduleDates(dates, selected, q, translate) {
  if (dates.length < 2) return '';
  const today = dayKey(Date.now());
  const links = [null, ...dates].map((date) => {
    let label = date ? '시각 미정' : '전체';
    if (date && date !== 'tbd') {
      const weekday = date === today ? '오늘' : WD[new Date(date).getUTCDay()];
      label = `<small>${weekday}</small><time datetime="${date}">${date.slice(5).replace('-', '.')}</time>`;
    }
    return `<a href="${esc(qsLink('/schedule', q, { date }))}" aria-current="${date === selected ? 'date' : 'false'}">${label}</a>`;
  });
  return `<nav class="sch-dates" aria-label="${esc(translate('경기 날짜'))}">${links.join('')}</nav>`;
}
export function scheduleView(
  q,
  { series, extrasUpcoming, followedIn, hasFollows, isKrSeries, isKrExtra, timedItems, lazy, refreshNote, onlyLabel, translate },
) {
  const view = q.get('view') === 'results' ? 'results' : 'upcoming';
  const playerOnly = view === 'upcoming' && q.get('following') === '1';
  const kronly = !playerOnly && q.get('kr') === '1';
  let list = series.filter((s) => (view === 'results' ? s.status === 'completed' : s.status !== 'completed'));
  if (playerOnly) list = list.filter(s => followedIn(s).length);
  if (kronly) list = list.filter(isKrSeries);
  // 지역 칩: 지금 목록에 있는 지역만 (한 지역뿐이면 칩을 내지 않는다)
  const regs = Object.keys(SCH_REG).filter((r) => list.some((s) => s.region === r));
  const reg = regs.length > 1 && regs.includes(q.get('r')) ? q.get('r') : null;
  if (reg) list = list.filter((s) => s.region === reg);
  list.sort((a, b) => (view === 'results' ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start)));
  const days = {},
    xdays = {};
  for (const s of list) (days[s.timeTbd && view !== 'results' ? 'tbd' : dayKey(s.start)] ||= []).push(s);
  if (view === 'upcoming' && !playerOnly)
    for (const x of extrasUpcoming().filter(
      (x) => (!kronly || isKrExtra(x)) && (!reg || !x.region || x.region === reg),
    )) {
      const d = dayKey(x.start);
      (xdays[d] ||= []).push(x);
      days[d] ||= [];
    }
  const order = Object.keys(days)
    .filter((d) => d !== 'tbd')
    .sort();
  if (days.tbd) order.push('tbd');
  // 공식 시각이 임시값인 시리즈(LCQ 일부 지역)는 날짜도 확실하지 않아 맨 뒤 '시각 미정'에 모은다
  const dates = view === 'results' ? Object.keys(days) : order;
  const selected = dates.length > 1 && dates.includes(q.get('date')) ? q.get('date') : null;
  const keys = selected ? [selected] : dates;
  const day = (d) => {
    const ss = days[d],
      xs = xdays[d] || [];
    return `<section class="day"><h2 class="day-h">${d === 'tbd' ? '시각 미정' : dayLabel(d)}<small>${[ss.length ? `${ss.length}시리즈` : '', xs.length ? `일정 ${xs.length}` : ''].filter(Boolean).join(' · ')}</small></h2>${timedItems(ss, xs, { cd: true })}</section>`;
  };
  const shown = view === 'results' ? keys.slice(0, SCH_DAYS) : keys,
    rest = view === 'results' ? keys.slice(SCH_DAYS) : [];
  const more = rest.length
    ? `<div class="days sch-more" id="schMore" hidden${lazy(() => rest.map(day).join(''))}></div><button type="button" class="more-days" data-toggle="schMore" aria-expanded="false">이전 결과 더 보기 (${rest.length}일)</button>`
    : '';
  const chip = (patch, on, label, cls = '') =>
    `<a${cls ? ` class="${cls}"` : ''} href="${esc(qsLink('/schedule', q, { date: null, ...patch }))}" aria-current="${on}">${label}</a>`;
  return `<h1 class="title">경기</h1>
    <div class="sch-bar">
      <div class="sch-chips" role="group" aria-label="경기 필터">${chip({ following: null, kr: kronly ? null : '1' }, kronly, `<i aria-hidden="true">★</i> ${onlyLabel}`, 'kr')}${view === 'upcoming' && (hasFollows || playerOnly) ? chip({ following: playerOnly ? null : '1', kr: null, r: null }, playerOnly, '응원 선수 소속 팀') : ''}${regs.length > 1 ? `<span class="sep" aria-hidden="true"></span>${chip({ r: null }, !reg, '전체 지역')}${regs.map((r) => chip({ r }, reg === r, SCH_REG[r])).join('')}` : ''}</div>
      <div class="sch-note"><span>한국 시간(KST) 기준 · 한 시리즈는 보통 6게임</span>${refreshNote(true)}</div>
      ${scheduleDates(dates, selected, q, translate)}
    </div>
    ${keys.length ? `<div class="days sch-days">${shown.map(day).join('')}</div>${more}` : '<p class="empty">조건에 맞는 경기가 없습니다. 필터를 끄면 전체 경기를 볼 수 있습니다.</p>'}`;
}
