// 언어 설정: 한국어(원문) · 日本語 · English
// 화면은 한국어로 그린 뒤, 언어가 한국어가 아니면 보이는 문구(글자·title·aria-label·placeholder)를 이 사전으로 바꾼다.
// 기능 코드는 그대로 두고 말만 바꾸므로, 새 문구를 넣으면 여기에 한 줄 추가하면 된다.
//
// 사전 한 줄: [한국어, 日本語, English]
//   {n} 숫자, {x} 아무 글자(다시 번역함), {t} 아무 글자(이름 등, 그대로 둠), {w} 띄어쓰기 없는 한 낱말(그대로 둠)
//   {x}{t}는 ' · ' ' / '를 넘지 않는다 (그런 문장은 조각으로 나눠 번역). 틀은 고정 글자가 긴 것부터 맞춰 본다
//   번역문에서는 {1} {2}… 로 순서대로 받고, {1o}는 영어 서수(1st, 2nd…)
// 찾는 순서: 문구 그대로 → 틀 → ' · ' ', ' 등으로 나눠 조각마다 → 낱말
(function () {
  const LANGS = {
    ko: { brand: 'EASY ALGS KR', name: '한국어', html: 'ko', tz: 'KST', title: '비공식 팬 사이트', desc: 'ALGS 한국 팀 순위, 경기 일정·결과, 프로리그 포인트, 챔피언십 포인트를 한눈에.' },
    ja: { brand: 'EASY ALGS JP', name: '日本語', html: 'ja', tz: 'JST', title: '非公式ファンサイト', desc: 'ALGSの順位・試合日程と結果・プロリーグポイント・チャンピオンシップポイントをひと目で。' },
    en: { brand: 'EASY ALGS EN', name: 'English', html: 'en', tz: 'KST', title: 'Unofficial fan site', desc: 'ALGS standings, schedule and results, Pro League points and Championship Points at a glance.' },
  };
  const KEY = 'algskr.lang';
  function detect() {
    try {
      const q = new URLSearchParams(location.search).get('lang');
      if (LANGS[q]) { localStorage.setItem(KEY, JSON.stringify(q)); return q; }
      const s = JSON.parse(localStorage.getItem(KEY));
      if (LANGS[s]) return s;
    } catch {}
    const n = String((navigator.languages && navigator.languages[0]) || navigator.language || 'ko').toLowerCase();
    return n.startsWith('ko') ? 'ko' : n.startsWith('ja') ? 'ja' : 'en';
  }
  const lang = detect();
  const L = LANGS[lang];
  const HANGUL = /[가-힣]/;
  const ord = (s) => { const n = parseInt(String(s).replace(/,/g, ''), 10); if (!Number.isFinite(n)) return s; const v = n % 100; return n + (v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); };

  // 사전(D 문장·틀, W 낱말)은 assets/i18n-dict.js 에 있다. 한국어 화면은 받지 않는다(휴대폰 첫 화면 용량 줄이기).

  // ---------------- 번역기 ----------------
  const NUM = '([+−-]?\\d[\\d,.:]*)';
  const ANY = '((?:(?!\\s·\\s|\\s\\/\\s).)+?)';
  const esc = (s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const col = lang === 'ja' ? 1 : 2;
  const exact = new Map();
  const tpl = [];
  let words = [];
  function compile({ D = [], W = [] } = {}) {
    for (const row of D) {
      const [ko] = row, tgt = row[col];
      if (tgt == null) continue;
      if (!/\{[nxtw]\}/.test(ko)) { if (!exact.has(ko)) exact.set(ko, tgt); continue; }
      const kinds = [];
      const src = esc(ko).replace(/\{([nxtw])\}/g, (_, k) => { kinds.push(k); return k === 'n' ? NUM : k === 'w' ? '(\\S+?)' : ANY; }).replace(/ /g, '\\s+');
      tpl.push({ re: new RegExp(`^${src}$`), kinds, tgt, lit: ko.replace(/\{[nxtw]\}/g, '').length, key: ko.replace(/\{[nxtw]\}/g, '').replace(/[^가-힣]+/g, ' ').trim().split(' ')[0] || '' });
    }
    tpl.sort((a, b) => b.lit - a.lit);
    words = W.map((w) => [w[0], w[col]]).sort((a, b) => b[0].length - a[0].length);
  }
  // 한국어가 아니면 사전을 받아 번역기를 만든 뒤 화면을 그린다(app.js 가 ready 를 기다림).
  // 주소는 index.html 의 i18n.js 태그 data-dict(빌드가 버전을 붙임). 머리의 짧은 스크립트가 미리 받기(preload)를 걸어 둔다.
  const DICT_SRC = (document.currentScript && document.currentScript.dataset.dict) || 'assets/i18n-dict.js';
  const ready = lang === 'ko' ? Promise.resolve() : new Promise((done) => {
    const fin = () => { compile(window.I18N_DICT); done(); };
    if (window.I18N_DICT) return fin();
    const s = document.createElement('script');
    s.src = DICT_SRC; s.onload = fin; s.onerror = fin;
    document.head.appendChild(s);
  });
  const cache = new Map();
  const fill = (t, kinds, m) => t.replace(/\{(\d+)(o?)\}/g, (_, i, o) => { const v = m[+i]; if (v == null) return ''; const k = kinds[+i - 1]; const s = k === 'x' ? core(v) : v; return o && lang === 'en' ? ord(s) : s; });
  function core(c) {
    if (!HANGUL.test(c)) return c;
    if (exact.has(c)) return exact.get(c);
    for (const T of tpl) { if (T.key && !c.includes(T.key)) continue; const m = c.match(T.re); if (m) return fill(T.tgt, T.kinds, m); }
    // ' · ', ', ', ' / ', ' → ' 로 나눠 조각마다
    const parts = c.split(/(\s+·\s+|·\s+|\s+·|,\s+|\s+\/\s+|\s+→\s+)/);
    if (parts.length > 1) return parts.map((p, i) => (i % 2 ? (lang === 'ja' && /^,\s+$/.test(p) ? '、' : p) : core(p))).join('');
    // 낱말
    let out = c;
    for (const [k, v] of words) if (out.includes(k)) out = out.split(k).join(lang === 'en' ? ` ${v} ` : v);
    return out.replace(/\s{2,}/g, ' ').trim();
  }
  function t(s) {
    if (lang === 'ko' || s == null) return s;
    s = String(s);
    if (!HANGUL.test(s)) return s;
    if (cache.has(s)) return cache.get(s);
    const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const r = m[1] + core(m[2].replace(/\s+/g, ' ')) + m[3];
    if (cache.size > 5000) cache.clear();
    cache.set(s, r);
    return r;
  }
  // 일본어: 가타카나 합성어(エリミネーション+ラウンド 등) 사이에 줄바꿈 자리(폭 없는 공백)를 넣는다. 화면 글자에만 (속성·문서 제목에는 넣지 않음)
  //   경기 이름 같은 짧은 이름표는 CSS(:lang(ja) … word-break: keep-all)로 이 자리와 띄어쓰기에서만 줄을 바꾼다
  const JA_SPLIT = /(ウィナーズ|ルーザーズ|エリミネーション|グループ|リージョナル|マッチ|サバイバル|サバイバー|レギュラー|ブラケット)(?=[ァ-ヺ])/g;
  const jaBreak = (x) => (lang === 'ja' ? x.replace(JA_SPLIT, '$1\u200b') : x);
  const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
  function tree(root) {
    if (lang === 'ko' || !root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let n;
    while ((n = w.nextNode())) if (HANGUL.test(n.nodeValue)) nodes.push(n);
    for (const x of nodes) { if (x.parentElement && x.parentElement.closest('script,style,[data-no-tr]')) continue; x.nodeValue = jaBreak(t(x.nodeValue)); }
    // data-tr="사전 키": 같은 한국어가 자리마다 다른 뜻일 때 (예: 점수표 '순위' = 순위 점수)
    if (root.querySelectorAll) for (const el of root.querySelectorAll('[data-tr]')) el.textContent = t(el.dataset.tr);
    const els = root.querySelectorAll ? [root, ...root.querySelectorAll('[title],[aria-label],[placeholder],[alt]')] : [];
    for (const el of els) for (const a of ATTRS) { const v = el.getAttribute && el.getAttribute(a); if (v && HANGUL.test(v)) el.setAttribute(a, t(v)); }
  }
  function setLang(l) {
    if (!LANGS[l]) return;
    try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {}
    const u = new URL(location.href); u.searchParams.delete('lang');
    location.replace(u.toString());
    location.reload();
  }
  // 고정 영역(머리말·메뉴·바닥글·대화상자)과 문서 제목
  function chrome() {
    document.documentElement.lang = L.html;
    document.title = `${L.brand} · ${L.title}`;
    const md = document.querySelector('meta[name="description"]'); if (md) md.setAttribute('content', L.desc);
    const b = document.querySelector('.brand span'); if (b) b.textContent = L.brand;
    const ba = document.querySelector('.brand'); if (ba) ba.setAttribute('aria-label', `${L.brand} ${lang === 'ja' ? 'ホーム' : lang === 'en' ? 'home' : '홈'}`);
    for (const sel of ['.skip', '.top', '.tabbar', '.foot', '#feedback', '#settings']) tree(document.querySelector(sel));
    // 메뉴의 '팀'은 복수형 (표 머리글의 '팀'과 구분)
    const tm = document.querySelector('.tabbar a[data-tab="teams"]'); if (tm && lang === 'en') for (const n of tm.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) n.nodeValue = 'Teams';
    document.querySelectorAll('[data-lang]').forEach((x) => x.setAttribute('aria-current', String(x.dataset.lang === lang)));
  }
  window.I18N = { lang, LANGS, info: L, t, tree, setLang, chrome, ord, ready };
})();
