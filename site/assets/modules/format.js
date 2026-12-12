const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const TZ = 'Asia/Seoul';
// 날짜·시각·숫자 표기는 화면을 그릴 때마다 수천 번 불린다. 포매터를 한 번만 만들고, 같은 시각 문자열은 계산해 둔 값을 다시 쓴다
const DF_DAY = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }),
  DF_HM = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }),
  NF = new Intl.NumberFormat('ko-KR');
const memoStr = (f) => {
  const m = new Map();
  return (k) => {
    if (typeof k !== 'string') return f(k);
    let v = m.get(k);
    if (v === undefined) {
      if (m.size > 4000) m.clear();
      v = f(k);
      m.set(k, v);
    }
    return v;
  };
};
const dayKey = memoStr((iso) => DF_DAY.format(new Date(iso)));
// 시각은 언제나 24시간제 HH:mm (sv-SE 형식은 오전/오후 없이 00~23시로 나온다. 기기의 12시간제 설정과 상관없음)
const hhmm = memoStr((iso) => DF_HM.format(new Date(iso)));
const WD = {
  ja: ['日', '月', '火', '水', '木', '金', '土'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
}[globalThis.I18N?.lang] || ['일', '월', '화', '수', '목', '금', '토'];
const dayLabel = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  const wd = WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')} (${wd})`;
};
const dateTime = (iso) => `${dayLabel(dayKey(iso))} ${hhmm(iso)}`;
// 시리즈 시각 표시: 공식 시각이 지역 구분 없는 임시값이면 '시각 미정'
const sTime = (s) => (s.timeTbd ? '시각 미정' : hhmm(s.start));
const fmt = (n) => (typeof n === 'number' ? NF.format(n) : (n ?? '–').toLocaleString('ko-KR'));

export { esc, dayKey, hhmm, WD, dayLabel, dateTime, sTime, fmt };

const REGION = {
  'apac-n': 'APAC North',
  'apac-s': 'APAC South',
  emea: 'EMEA',
  americas: 'Americas',
  global: '국제전',
};
const PHASE_KO = {
  'Group Stage': '조별 리그',
  'Bracket Stage': '브래킷',
  'Match Point Finals': '매치 포인트 결승',
  'Survival Stage': '서바이벌 스테이지',
  'Winners Round': '승자 라운드',
  'Elimination Round 1': '패자부활 1라운드',
  Eliminated: '탈락',
  'Elimination Round 2': '패자부활 2라운드',
  'Winners Round 1 Lobby A': '승자 1라운드 그룹 A',
  'Winners Round 1 Lobby B': '승자 1라운드 그룹 B',
  'Winners Round 2': '승자 2라운드',
  'Regional Finals': '리전 결승',
  'Split 2 Pro League': '정규 시즌',
  'Split 1 Pro League': '정규 시즌',
};
const EVENT_KO = {
  'Split 2 Playoffs': 'Split 2 플레이오프',
  'Split 1 Playoffs at EWC': 'Split 1 플레이오프',
  'Split 2 Pro League': 'Split 2 프로리그',
  'Split 1 Pro League': 'Split 1 프로리그',
  'Last Chance Qualifier': 'LCQ',
  Championship: '챔피언십',
};
// 사전에 없는 이름은 규칙으로: 'Split N Pro League'(단계 이름이면 정규 시즌), 'Split N Playoffs …'
const ko = (s, map) => {
  s = s || '';
  if (map[s]) return map[s];
  if (map === PHASE_KO && /^Split \d Pro League$/.test(s)) return '정규 시즌';
  if (map === EVENT_KO)
    s = s
      .replace(/^Split (\d) Playoffs.*$/, 'Split $1 플레이오프')
      .replace(/^Split (\d) Pro League$/, 'Split $1 프로리그');
  return s.replace(/^Group ([A-D]) vs ([A-D])$/, '$1조 vs $2조');
};

export { REGION, PHASE_KO, EVENT_KO, ko };
