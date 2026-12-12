export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { parts: path.split('/').filter(Boolean), q: new URLSearchParams(qs || '') };
}

export function qsLink(path, query, changes) {
  const params = new URLSearchParams(query);
  for (const [key, value] of Object.entries(changes)) {
    if (value == null) params.delete(key);
    else params.set(key, value);
  }
  const suffix = params.toString();
  return '#' + path + (suffix ? '?' + suffix : '');
}

// 공유 페이지 생성과 브라우저가 같은 경로를 사용하도록 매개변수 순서를 고정한다.
const order = ['r', 'm', 'pm'];
function priority(key) {
  const index = order.indexOf(key);
  return index < 0 ? order.length : index;
}
export function segment(value) {
  return encodeURIComponent(String(value)).replace(
    /[!'()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
  );
}
export function sharePath(parts, pairs) {
  const sorted = pairs.slice().sort(([a], [b]) => priority(a) - priority(b) || (a < b ? -1 : a > b ? 1 : 0));
  const path = parts.map(segment);
  if (sorted.length) path.push('-', ...sorted.flatMap(([key, value]) => [segment(key), segment(value)]));
  return path.join('/');
}
