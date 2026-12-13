import { esc, ko, PHASE_KO, EVENT_KO, dateTime, REGION } from './format.js';

// 총점이 같은 팀은 타이브레이커를 가정하지 않고 가능한 순위 범위로 표시한다.
export function project({ base, target, place, kills, scoring, killValue, opponents = [], mp = false, bonus = 0 }) {
  const pp = scoring.find(([rank]) => rank === place)?.[1] ?? 0;
  const total = base + pp + kills * killValue + bonus;
  const min = 1 + opponents.filter(n => n > total).length;
  const max = 1 + opponents.filter(n => n >= total).length;
  const need = rank => Math.max(0, Math.ceil((target + (mp ? 0 : 1) - base -
    (scoring.find(([r]) => r === rank)?.[1] ?? 0)) / killValue));
  return { total, pp, min, max, need, gap: total - target };
}

export function scenarioRule(s, season) {
  const slug = s.eventSlug || '';
  if (!/^(champs|split-\d+-playoffs|last-chance-qualifier|lcq)/.test(slug)) return null;
  if (s.mp || s.name === 'Match Point Finals') {
    const threshold = s.mpThreshold || season.brief?.mp;
    return threshold > 0 ? { mp:threshold } : null;
  }
  if (s.name === 'Survival Stage' && slug.startsWith('split-1-playoffs')) {
    const cut = season.brief?.po?.s1?.up;
    return cut ? { cut } : null;
  }
  const key = /^(last-chance|lcq)/.test(slug) ? 'lcq' : 'championship';
  const stage = season.brackets?.[key]?.stages?.find(r => r.name === s.name);
  return stage?.cut ? { cut:stage.cut, up:stage.up } : null;
}

const option = (id, label, active) => `<option value="${esc(id)}"${active ? ' selected' : ''}>${esc(label)}</option>`;
const num = (name, label, value, max = 999) => `<label><span>${label}</span><input type="number" inputmode="numeric" data-sim="${name}" min="${name === 'target' || name === 'count' ? 1 : 0}" max="${max}" step="1" value="${value}"></label>`;
const points = (n) => n > 0 ? '+' + n : String(n);
const live = s => s.status !== 'completed' && (s.live || s.status === 'live');
export function remainingPlan({base, gain, count, target, mp, opponents=[]}) {
  const total = base + gain*count;
  const needed = Math.max(0,target + (mp ? 0 : 1) - base);
  const min = 1 + opponents.filter(n=>n>total).length;
  const max = 1 + opponents.filter(n=>n>=total).length;
  const average = Math.ceil(needed*100/count)/100;
  const reach = !needed ? 0 : gain>0 ? Math.ceil(needed/gain) : null;
  return {total,needed,min,max,average,reach};
}

function multiGame({state,base,mp,manual,s,rows,chosen,cut,gain,target}) {
  const fixed = !manual && !mp && Number.isInteger(s.gDone) && Number.isInteger(s.matches);
  if ((!manual && !live(s)) || (fixed && s.matches<=s.gDone)) return '';
  const count = fixed ? s.matches-s.gDone : state.count;
  const rivals = rows.filter(r=>r!==chosen);
  const opponents = rivals.map(r=>r.pts+(state.extras.get(r.short)||0)).sort((a,b)=>b-a);
  const line = manual || mp ? target : opponents[cut-1];
  const plan = remainingPlan({base,gain,count,target:line,mp,opponents});
  const lines = mp ? [line] : [line,line+5,line+10];
  const inputs = !mp && !manual ? `<details class="scenario-rivals"${state.expanded?' open':''}><summary>경쟁팀별 추가 점수</summary>
    <div class="sim-inputs">${rivals.map(r=>`<label><span>${esc(r.short)} · ${r.pts} PT</span><input type="number" inputmode="numeric" min="0" max="999" data-extra="${esc(r.short)}" value="${state.extras.get(r.short)||0}"></label>`).join('')}</div></details>` : '';
  const rank = plan.min===plan.max ? '#'+plan.min : '#'+plan.min+'–'+plan.max;
  const message = mp ? plan.reach===0 ? '이미 기준점 도달' : plan.reach && plan.reach<=count ? '기준점 도달' : '기준점 미달'
    : manual ? plan.total===line?'진출선 동점':plan.total>line?'진출선 초과':'진출선 미달'
    : plan.max<=cut?'예상 진출권':plan.min<=cut?'진출선 동점':'예상 진출권 밖';
  return `<section class="scenario"><h2 class="h2">${mp?'매치 포인트 시나리오':'남은 경기 시나리오'}</h2>
    <p class="sim-note">위 순위와 킬 수를 매 게임 반복한다고 가정합니다.</p>
    ${fixed?'':num('count','가정할 게임 수',count,30)}
    ${inputs}
    <div class="scenario-result" role="status"><div class="plan-total"><span>${base} + ${gain} × ${count}</span><b>${plan.total} PT ${mp||manual?'':rank}</b></div>
      <strong>${message}</strong>
      ${mp && plan.reach!=null && plan.reach<=count ? `<p><span>우승 도전 가능</span> · G+${plan.reach+1}</p>` : ''}
      <div class="plan-row"><span>${mp?'매치 포인트 기준':'예상 진출선'}</span><span>필요 점수</span><span>필요 평균</span></div>
      ${lines.map(t=>{
        const p=remainingPlan({base,gain,count,target:t,mp});
        return `<div class="plan-row"><b>${t}</b><span>+${p.needed}</span><b>${p.average.toFixed(2)} PT</b></div>`;
      }).join('')}
    </div><p class="sim-note">${mp?'기준점에 도달한 다음 게임부터 1위로 우승할 수 있습니다.':manual?'진출선 상승 예상치를 한 번 반영합니다.':'경쟁팀의 추가 점수는 남은 경기 합계입니다. 위 한 게임 계산과 별개입니다.'}</p></section>`;
}

export function simulator(data, q, ctx) {
  const { season } = data;
  const scoring = season.scoring?.game;
  const killValue = season.brief?.kill ?? 1;
  const lobby = season.brief?.lobby || 20;
  const title = '<h1 class="title">진출 계산기</h1>';
  if (!scoring?.length || !(killValue > 0)) return title + '<p class="empty">점수표를 확인할 수 없습니다.</p>';
  const series = data.series.filter(s => (live(s) || s.status === 'completed') && scenarioRule(s,season))
    .sort((a,b) => Number(live(b))-Number(live(a)) || Date.parse(b.start)-Date.parse(a.start));
  const id = q.get('s') || series.find(live)?.id || 'manual';
  const s = series.find(r => r.id === id);
  const cp = id === 'cp';
  const manual = id === 'manual' || id === 'mp';
  const rule = s ? scenarioRule(s,season) : {};
  const mp = id === 'mp' || !!rule.mp;
  const state = ctx.state;
  const requested = q.get('team');
  const defaults = { place:Math.min(5,lobby), kills:4, base:34, target:mp ? season.brief?.mp || 50 : 41, rival:0, bonus:0, count:2 };
  state.defaults = defaults;
  if (state.id !== id || state.requested !== requested) Object.assign(state, { id, requested, team:requested, extras:new Map(), expanded:false, ...defaults });
  const modes = [['manual','직접 입력'],['mp','매치 포인트'],['cp','챔피언십 포인트']];
  const picker = `<label class="sim-select"><span>계산 기준</span><select data-sim="source">
    ${modes.map(([v,n]) => option(v,n,id === v)).join('')}
    ${series.map(x => option(x.id, [live(x) ? 'LIVE' : '종료', dateTime(x.start), REGION[x.region], ko(x.event,EVENT_KO), ko(x.name,PHASE_KO)].filter(Boolean).join(' · '), s === x)).join('')}</select></label>`;
  const wrap = html => title + `<section class="simulator">${picker}${s && live(s) ? ctx.signal?.(s) || '' : ''}${html}</section>`;
  if (!manual && !s && !cp) return wrap('<p class="empty">경기를 찾지 못했습니다.</p>');
  if (cp && data.meta?.cpLock?.length) return wrap('<p class="sim-note">직행 팀이 확정돼 추가 CP로 직행 여부가 바뀌지 않습니다.</p>');
  const cut = cp ? season.cpDirectSlots : rule.cut;
  const results = cp ? data.cp.map(r => ({ short:r.short, pos:r.rank, pts:r.total })) : (s?.results || []);
  const rows = results.filter(r => r.short && r.pos > 0 && Number.isFinite(r.pts)).sort((a,b) => a.pos - b.pos);
  if (!manual && (!rows.length || rows.length !== results.length || new Set(rows.map(r => r.short)).size !== rows.length ||
    (!mp && (!cut || rows.length <= cut || !rows.some(r => r.pos === cut))))) {
    return wrap('<p class="sim-note">순위와 점수가 집계되면 계산할 수 있습니다.</p>');
  }
  const chosen = rows.find(r => r.short === state.team) || rows.find(r => ctx.favorite(r.short)) || rows[cut] || rows[0];
  if (chosen) state.team = chosen.short;
  const others = rows.filter(r => r !== chosen).map(r => r.pts).sort((a,b) => b-a);
  const base = chosen?.pts ?? state.base;
  // 진출권 안이면 첫 탈락 팀, 밖이면 마지막 진출 팀과 비교한다.
  const rival = rows.filter(r => r !== chosen).sort((a,b) => b.pts-a.pts)[cut-1];
  if (!mp && !manual) {
    others[cut-1] += state.rival;
    others.sort((a,b) => b-a);
  }
  const target = mp ? rule.mp || state.target : manual ? state.target + state.rival : others[cut-1];
  const result = project({ base, target, place:state.place, kills:cp ? 0 : state.kills, scoring:cp ? [] : scoring,
    killValue, opponents:others, mp, bonus:cp ? state.bonus : 0 });
  const { total, pp, gap, min, max, need } = result;
  const team = chosen ? `<label class="sim-select"><span>기준 팀</span><select data-sim="team">${rows.map(r => option(r.short, '#' + r.pos + ' · ' + r.short + ' · ' + r.pts, chosen === r)).join('')}</select></label>` : '';
  const stepper = (label,control,minus,plus) => `<div class="sim-step"><span>${label}</span><div>
    <button type="button" data-shift="-1" aria-label="${minus}">−</button>${control}<button type="button" data-shift="1" aria-label="${plus}">+</button>
  </div></div>`;
  const kills = stepper('예상 킬', `<input type="number" aria-label="예상 킬" inputmode="numeric" data-sim="kills" min="0" max="99" value="${state.kills}">`, '킬 수 줄이기','킬 수 늘리기');
  const place = stepper('예상 게임 순위', `<select aria-label="예상 게임 순위" data-sim="place">${Array.from({length:lobby},(_,i) => option(i+1,'#'+(i+1),i+1 === state.place)).join('')}</select>`, '순위 숫자 줄이기','순위 숫자 늘리기');
  const status = s ? live(s) ? '<b class="tag live">LIVE</b>' : '<p class="sim-note">종료된 경기에 한 게임을 추가하는 가상 계산입니다.</p>' : '';
  const remain = live(s || {}) && !mp && Number.isInteger(s.gDone) && s.matches > s.gDone ?
    `<span>남은 게임</span> ${s.matches - s.gDone}` : '';
  const inputs = `<div class="sim-inputs">${manual ? num('base','현재 점수',base) + num('target',mp ? '매치 포인트 기준' : '현재 진출선',state.target) : ''}
    ${cp ? num('bonus','추가 CP',state.bonus,99999) : place + kills}
    ${mp ? '' : num('rival',manual ? '진출선 상승 예상' : '경계 팀 추가 점수',state.rival,cp ? 99999 : 999)}</div>`;
  const message = mp ? (base >= target || chosen?.mpe ? '이미 기준점 도달 · 이후 게임 1위가 우승 조건입니다.' :
    total >= target ? '기준점 도달 · 다음 게임부터 우승에 도전합니다.' : '기준점 미달') :
    manual ? (gap === 0 ? '진출선 동점' : gap > 0 ? '진출선 초과' : '진출선 미달') :
    max <= cut ? '예상 진출권' : min <= cut ? '진출선 동점' : '예상 진출권 밖';
  const score = `<div class="sim-output" role="status"><span>예상 합계</span>
    <div><strong>${total}</strong><b>${cp ? 'CP' : ''} ${!manual && !mp ? '#' + min + (min === max ? '' : '–' + max) : ''}</b></div>
    <p>${base} + ${cp ? state.bonus + ' CP' : '<span>순위 점수</span> ' + pp + ' + <span>킬 점수</span> ' + state.kills * killValue}</p>
    <div><span>${mp ? '매치 포인트 기준' : '비교 기준'}</span><b>${target} (${points(gap)})</b></div>
    <p><b>${message}</b></p></div>`;
  if (ctx.compact) return `<div class="simulator">${inputs}${score}</div>`;
  const table = cp ? '' : `<h2 class="h2">${mp ? '기준점 도달에 필요한 킬' : '비교 점수를 넘는 데 필요한 킬'}</h2>
    <div class="sim-needs">${[...new Set([1,3,5,10,state.place])].filter(r=>r<=lobby).sort((a,b)=>a-b).map(r =>
      `<button type="button" data-rank="${r}" data-need="${need(r)}"${need(r)>99 ? ' disabled' : ''} class="${r === state.place ? 'selected' : ''}"><span>#${r}</span><b>${need(r)}</b><span>킬</span></button>`).join('')}</div>
    <p class="sim-note">순위 카드를 누르면 해당 순위와 최소 킬 수가 적용됩니다.</p>`;
  const plan = cp || ctx.compact ? '' : multiGame({state,base,mp,manual,s,rows,chosen,cut,gain:total-base,target});
  const detail = `${status}${remain}${team}
    ${cut ? `<p class="sim-note"><span>기준 순위</span> #${cut} ${esc(rule.up || '')}</p>` : ''}
    ${rival ? `<p class="sim-note"><span>경계 팀</span> · ${esc(rival.short)} (${rival.pts})</p>` : ''}
    <div class="sim-tools">${s ? `<a href="#/schedule/watch?s=${encodeURIComponent(s.id)}&amp;team=${encodeURIComponent(chosen.short)}">LIVE 관전으로 돌아가기</a>` : ''}
      <button type="button" data-reset>입력 초기화</button></div>
    ${inputs}${score}${table}<p class="sim-note">입력한 점수 외에는 고정합니다. 동점 규정과 다른 팀의 결과에 따라 실제 순위는 달라집니다.</p>
    ${plan}
    ${data.meta?.cfgMine === false ? '<p class="sim-note">지난 시즌 규정 기준입니다.</p>' : ''}`;
  return wrap(ctx.protect(detail,s,cp));
}

export function bindSimulator(root, state, render, preview, translate) {
  const panel = root.querySelector('.simulator');
  if (!panel) return;
  const field = name => panel.querySelector('[data-sim="' + name + '"]');
  function refresh() {
    const temp = document.createElement('template');
    temp.innerHTML = preview();
    for (const selector of ['.sim-output', '.sim-needs', '.scenario-result']) {
      const node = temp.content.querySelector(selector);
      if (!node) continue;
      translate(node);
      panel.querySelector(selector)?.replaceWith(node);
    }
  }
  const rivals = panel.querySelector('.scenario-rivals');
  if (rivals) rivals.ontoggle = () => { state.expanded = rivals.open; };
  for (const input of panel.querySelectorAll('[data-extra]')) {
    input.oninput = () => {
      if (input.value === '' || !input.checkValidity()) return;
      state.extras.set(input.dataset.extra,Number(input.value));
      refresh();
    };
    input.onchange = () => { input.value = state.extras.get(input.dataset.extra)||0; };
  }
  for (const input of panel.querySelectorAll('[data-sim]')) {
    const name = input.dataset.sim;
    if (input.type === 'number') input.oninput = () => {
      if (input.value === '' || !input.checkValidity()) return;
      state[name] = Number(input.value);
      refresh();
    };
    input.onchange = () => {
      if (name === 'source') {
        location.hash = '/standings/sim?s=' + encodeURIComponent(input.value);
      } else if (!input.value || !input.checkValidity()) {
        input.value = state[name];
      } else if (name === 'team') {
        state.team = input.value;
        state.rival = 0;
        state.extras.clear();
        render();
      } else if (name === 'place') {
        state.place = Number(input.value);
        refresh();
      }
    };
  }
  panel.onclick = event => {
    const button = event.target.closest('button[data-shift],button[data-rank],button[data-reset]');
    if (!button || button.disabled) return;
    const {shift, rank, reset} = button.dataset;
    if (reset != null) {
      Object.assign(state, state.defaults);
      state.extras.clear();
      for (const el of panel.querySelectorAll('[data-extra]')) el.value = 0;
    }
    else if (rank) {
      state.place = Number(rank);
      state.kills = Number(button.dataset.need);
    } else {
      const name = button.parentElement.querySelector('[data-sim]').dataset.sim;
      const lo = name === 'place' ? 1 : 0;
      const hi = name === 'place' ? field(name).options.length : Number(field(name).max);
      state[name] = Math.max(lo, Math.min(hi, state[name] + Number(shift)));
    }
    for (const name of Object.keys(state.defaults)) {
      const input = field(name);
      if (input) input.value = state[name];
    }
    refresh();
    if (rank) panel.querySelector('[data-rank="' + rank + '"]')?.focus({preventScroll:true});
  };
}
