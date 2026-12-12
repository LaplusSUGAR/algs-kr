// 저장소 접근이 차단된 브라우저에서도 현재 탭의 설정을 유지한다.
const memory = new Map();

export const store = {
  get(key, fallback) {
    try {
      const value = localStorage.getItem('algskr.' + key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return memory.has(key) ? memory.get(key) : fallback;
    }
  },
  set(key, value) {
    memory.set(key, value);
    try {
      localStorage.setItem('algskr.' + key, JSON.stringify(value));
    } catch {
      // 메모리에 저장한 값으로 계속 사용한다.
    }
  },
};
