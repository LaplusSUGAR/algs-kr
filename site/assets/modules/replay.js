import { parseHash } from './router.js';

// 다시보기 상태는 한 페이지에서만 공유한다. 화면이 바뀌면 이전 재생 타이머도 정지한다.
export function createReplay({ api, render, translate }) {
  const RP = {};
  let timer = null;
  let order = [];
  async function loadReplay(sid) {
    if (RP[sid]?.loading) return;
    RP[sid] = { ...(RP[sid] || {}), loading: true }; // 다시 받는 동안에도 지난 값을 보여 준다
    const j = (u) =>
      fetch(api() + u)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    const [m, vt, v] = await Promise.all([
      j(`/series/${sid}/matches`),
      j(`/series/${sid}/vods/timeline`),
      j(`/series/${sid}/vods`),
    ]);
    if (!m) {
      // 공식 API 실패: 지난 값이 있으면 그대로 두고, 없으면 '불러오지 못함'(다시 불러오기 버튼)
      RP[sid] = RP[sid]?.matches ? { ...RP[sid], loading: false } : { err: true, at: Date.now() };
      if (parseHash().parts[1] === 'replay') render();
      return;
    }
    const matches = (m?.matches || []).filter(
      (x) => x.status === 'completed' || x.status === 'live' || x.inGameStatus === 'postmatch',
    );
    const stats = await Promise.all(matches.map((x) => j(`/stats/series/${sid}/match/number/${x.matchNumber}`)));
    RP[sid] = { matches, stats, segs: vt?.segments || [], vods: v?.vods || [], at: Date.now() };
    if (parseHash().parts[1] === 'replay') render();
  }
  function bind(app) {
    clearInterval(timer);
    timer = null;
    const sel = document.getElementById('rpSeries');
    if (sel)
      sel.addEventListener('change', () => {
        location.hash = `#/schedule/replay?s=${sel.value}&g=1`;
      });
    app.querySelector('[data-rp-retry]')?.addEventListener('click', (e) => {
      delete RP[e.currentTarget.dataset.rpRetry];
      render();
    });
    const sl = document.getElementById('rpSlider');
    if (!sl || !order.length) return;
    const N = order.length;
    const pos = new Map(order.map((sh, i) => [sh, i]));
    const show = (step) => {
      sl.value = step;
      app.querySelectorAll('.rp-team').forEach((el) => {
        const i = pos.get(el.dataset.team);
        const out = i < step,
          win = step === N - 1 && i === N - 1;
        el.classList.toggle('out', out);
        el.classList.toggle('win', win);
        el.querySelector('.rp-state').textContent = translate(win ? '챔피언' : out ? `${N - i}위 탈락` : '생존');
      });
      app.querySelectorAll('.rp-ev').forEach((li) => {
        li.hidden = +li.dataset.step > step + (step === N - 1 ? 1 : 0);
      });
      document.getElementById('rpCount').textContent = translate(
        step === N - 1 ? '게임 종료' : `${N - step}팀 생존`,
      );
    };
    const stop = () => {
      clearInterval(timer);
      timer = null;
      document.getElementById('rpPlay').textContent = '▶';
    };
    sl.addEventListener('input', () => {
      stop();
      show(+sl.value);
    });
    document.getElementById('rpPlay').addEventListener('click', () => {
      if (timer) return stop();
      if (+sl.value >= N - 1) show(0);
      document.getElementById('rpPlay').textContent = '❚❚';
      timer = setInterval(() => {
        const v = +sl.value + 1;
        show(v);
        if (v >= N - 1) stop();
      }, 900);
    });
    document.getElementById('rpBack').addEventListener('click', () => {
      stop();
      show(Math.max(0, +sl.value - 1));
    });
    document.getElementById('rpFwd').addEventListener('click', () => {
      stop();
      show(Math.min(N - 1, +sl.value + 1));
    });
    document.getElementById('rpEnd').addEventListener('click', () => {
      stop();
      show(N - 1);
    });
    show(0);
  }

  return {
    bind,
    get(id) {
      if (!RP[id]) loadReplay(id);
      return RP[id];
    },
    setOrder(teams) {
      order = teams.map((team) => team.short);
    },
  };
}
