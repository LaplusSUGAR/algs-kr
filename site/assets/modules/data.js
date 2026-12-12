// 압축 데이터는 객체 키와 값 양쪽에 ~순번(36진수)으로 ID를 저장한다.
export function unpackIds(data) {
  if (!data?._u) return data;
  const { _u: ids, ...body } = data;
  function decodeId(text) {
    return /^~[0-9a-z]+$/.test(text) ? ids[parseInt(text.slice(1), 36)] : text;
  }
  function decode(value) {
    if (typeof value === 'string') return decodeId(value);
    if (Array.isArray(value)) return value.map(decode);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [decodeId(key), decode(item)]));
  }
  return decode(body);
}

async function loadScript(src) {
  const script = document.createElement('script');
  script.src = src;
  try {
    await new Promise((resolve, reject) => {
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  } finally {
    script.remove();
  }
}

// 이전 시즌 파일을 읽을 수 없으면 현재 시즌을 계속 표시한다.
export async function loadSeason() {
  const current = window.ALGS;
  const year = new URLSearchParams(location.search).get('y');
  if (year && current?.seasons?.some((season) => season.slug === year)) {
    try {
      await loadScript(`data/seasons/${encodeURIComponent(year)}.js`);
      if (!window.ALGS?.archived) window.ALGS = current;
    } catch {
      window.ALGS = current;
    }
  }
  return unpackIds(window.ALGS);
}

export function createVersionPoller(url, apply) {
  const initial = document.querySelector('script[src^="data/algs-data.js"]');
  let version = initial && new URL(initial.src).searchParams.get('v');
  let checking = false;
  return async function pollVersion() {
    if (document.hidden || checking) return;
    checking = true;
    const previous = window.ALGS;
    try {
      const response = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const { v } = await response.json();
      if (!v || v === version) return;
      await loadScript(`data/algs-data.js?v=${encodeURIComponent(v)}`);
      if (window.ALGS === previous || !window.ALGS?.season || !Array.isArray(window.ALGS.series)) {
        window.ALGS = previous;
        return;
      }
      apply(unpackIds(window.ALGS));
      version = v;
    } catch {
      // 실패한 버전은 다음 확인 때 다시 시도한다.
      window.ALGS = previous;
    } finally {
      checking = false;
    }
  };
}
