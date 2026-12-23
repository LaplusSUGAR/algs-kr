import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

// 매 빌드마다 바뀌는 실제 참가 명단·결과 대신 Year 6 규칙으로 가상 대회를 구성한다.
function tournament() {
  const { brackets } = JSON.parse(readFileSync('config/rules/year-6.json', 'utf8'));
  const seeds = Array.from({ length: 40 }, (_, i) => 'T' + (i + 1));
  const cp = seeds.map((short, i) => ({
    short, name: short, id: short, current: true, rank: i + 1, total: 400 - i, players: [],
    status: i < 32 ? 'direct' : 'lcq', krLevel: i === 0 ? 'team' : 'none',
  }));
  const lcq = ['apac-n', 'apac-s', 'americas', 'emea'].map((region, i) => ({
    region, eventId: region, teams: cp.slice(32 + 2 * i, 34 + 2 * i),
  }));
  const finals = lcq.map(({ eventId, teams }) => ({
    eventId, id: eventId, phase: 'Match Point Finals', name: 'Match Point Finals',
    start: '2026-11-22T00:00:00Z', status: 'completed',
    results: teams.map(({ short }, i) => ({ short, pos: i + 1, pts: 70 - i })),
  }));
  const groups = ['A vs B', 'C vs D', 'B vs D', 'A vs C', 'B vs C', 'A vs D'];
  const matches = [...groups.map(pair => 'Group ' + pair), 'Elimination Round 1',
    'Winners Round', 'Elimination Round 2', 'Match Point Finals'];
  const series = matches.map((name, i) => ({
    name, id: 'match-' + i, eventId: 'champs', eventSlug: 'champs-2027', event: 'Championship',
    phase: i < 6 ? 'Group Stage' : i === 9 ? name : 'Bracket Stage',
    start: new Date(Date.UTC(2027, 0, 28, 4 + i * 6)).toISOString(),
    status: 'pending', region: 'global', mp: i === 9, matches: 6,
  }));
  return {
    generated: '2026-12-01T00:00:00Z', sources: {},
    season: { slug: 'year-6', brackets, cpDirectSlots: 32, lcqSlots: 8,
      timeline: [{ key: 'champs', start: '2027-01-28', end: '2027-01-31', where: 'LAN' }] },
    teams: Object.fromEntries(cp.map(team => [team.short, team])),
    champsSeeds: seeds, cp, lcq, series: [...finals, ...series],
    market: {
      checked: '2026-12-01T00:00:00Z', teamCodes: { Alpha:'T1', Bravo:'T2' },
      moves: [
        { name:'Player', country:'KR', date:'2026-11-23', from:'Bravo', kind:'out' },
        { name:'Player', previous:'Former', country:'KR', date:'2026-11-10', from:'Alpha', to:'Bravo', kind:'transfer' },
        { name:'Other', country:'JP', date:'2026-11-01', to:'Beta', kind:'in' },
      ],
    },
    scrims: {
      checked: '2026-12-01T00:00:00Z', source: 'https://example.org/',
      rows: [
        { id: 'a', matchup: 'AvB', status: 'time-conflict', region: 'INTERNATIONAL', participants: ['T3','T1'] },
        { id: 'b', matchup: 'CvD', region: 'INTERNATIONAL', participants: ['T2'] },
        { id: 'c', matchup: 'TBD', region: 'INTERNATIONAL' },
        { id: 'd', matchup: 'Winner Round', region: 'INTERNATIONAL', results: [{ short: 'T2', rank: 1, points: 44 }] },
      ],
    },
    kr: [], pl: {}, past: [], cpEvents: [], extras: [], xteams: {}, streams: [],
  };
}

// 테스트 브라우저에서만 모듈에 접근한다. 외부 API와 실제 데이터 파일은 사용하지 않는다.
async function openTournament(page) {
  const data = tournament();
  data.teams.T1.roster = [{ n:'Player', pid:'p1', r:'p', c:'KR' }];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost') return route.abort();
    if (/^\/assets\/modules\/[\w-]+\.js$/.test(url.pathname)) {
      return route.fulfill({ path: 'site' + url.pathname });
    }
    const script = body => route.fulfill({ contentType: 'text/javascript', body });
    switch (url.pathname) {
      case '/': return route.fulfill({ path: 'site/index.html' });
      case '/assets/style.css':
      case '/assets/i18n.js':
      case '/assets/i18n-dict.js': return route.fulfill({ path: 'site' + url.pathname });
      case '/assets/config.js': return script('window.ALGS_CONFIG = {liveMode:"off"};');
      case '/data/algs-data.js': return script('window.ALGS = ' + JSON.stringify(data));
      case '/assets/app.js':
        return script(readFileSync('site/assets/app.js', 'utf8') +
          '\nwindow.sim = {A, champsBracket, champsFinal, render, GAMES, seriesLineup, updateSeriesResults};');
      default: return route.abort();
    }
  });
  await page.goto('http://localhost/#/standings?m=groups');
  await page.waitForSelector('.cg-row');
}

function simulate() {
  const { A, champsBracket: draw, champsFinal, render, GAMES, seriesLineup } = window.sim;
  function check(condition, message) {
    if (!condition) throw new Error(message);
  }
  const same = (a, b) => a.length === b.length && a.every((team, i) => team === b[i]);
  const bracket = draw();
  const teams = bracket.seeds.map(team => team.short);
  const groups = bracket.list.slice(0, 6);
  check(bracket.allDone && same(teams, A.champsSeeds), '40팀 시드 순서');
  check(groups.every(stage => new Set(stage.teams).size === 20) &&
    teams.every(team => groups.filter(stage => stage.teams.includes(team)).length === 3), '조별 대진');

  // 공식 명단이 시드 기반 조 편성보다 우선한다.
  for (const group of groups) {
    group.s.lineup = group.teams.map(team => team === 'T1' ? 'T2' : team === 'T2' ? 'T1' : team);
  }
  check(draw().seeds[0].group === 'B' && !draw().fixed, '공식 조 전환');
  for (const group of groups) group.s.lineup = null;

  function complete(stage, ordered) {
    stage.s.status = 'completed';
    stage.s.results = ordered.map((short, i) => ({ short, pos: i + 1, pts: 60 - i, kills: 10 }));
    GAMES[stage.s.id] = { by: {}, settled: true };
  }
  for (const group of groups) {
    complete(group, group.teams);
    for (const row of group.s.results) row.pts = 60 - teams.indexOf(row.short);
  }
  const last = groups.at(-1).s;
  last.status = 'live';
  check(!draw().wr.teams.length, '경기 중 진출 확정 금지');
  last.status = 'completed';
  const saved = last.results;
  last.results = null;
  check(!draw().wr.teams.length && !draw().er1.teams.length, '누락된 경기 결과');
  last.results = saved;
  check(same(draw().wr.teams, teams.slice(0, 20)) && same(draw().er1.teams, teams.slice(20)), '20위 진출선');

  const official = draw().gs.s.results.map((row, i) => ({
    ...row, pos: 40 - i, group: bracket.seeds[i].group,
  })).reverse();
  A.intl = { slug: 'champs-2027', eventId: last.eventId, rows: official };
  check(same(draw().wr.teams, teams.slice(20).reverse()), '공식 순위 우선');
  A.intl.rows = official.slice(1);
  check(!draw().wr.teams.length, '공식 순위 누락');
  A.intl = null;

  // 21위 팀이 20위와 동점이고 최고 단일 게임 점수가 더 높은 경우.
  const challenger = teams[20];
  for (const group of groups) {
    const scores = {};
    for (const row of group.s.results) {
      if (row.short === challenger) row.pts++;
      scores[A.teams[row.short].id] = [row.short === challenger ? 20 : 15, 5, 2];
    }
    GAMES[group.s.id].by[1] = { st: 'completed', t: scores };
  }
  check(draw().wr.teams.at(-1) === challenger, '20위 동점 처리');
  for (const group of groups) {
    for (const row of group.s.results) if (row.short === challenger) row.pts--;
  }

  const lower = teams.slice(20).reverse();
  const upper = teams.slice(0, 20).reverse();
  complete(bracket.er1, lower);
  check(same(draw().er2.teams, lower.slice(0, 10)), '패자 2R 부분 배정');
  complete(bracket.wr, upper);
  const second = [...upper.slice(10), ...lower.slice(0, 10)];
  check(same(draw().er2.teams, second), '패자 2R 출전 명단');
  bracket.wr.s.results[0].pos = 2;
  check(!draw().f.teams.length, '중복 순위로 진출 금지');
  bracket.wr.s.results[0].pos = 1;
  render();
  check(same(seriesLineup(bracket.er2.s), second), '패자 2R 일정표');
  const secondResult = second.slice().reverse();
  complete(bracket.er2, secondResult);
  const finalists = [...upper.slice(0, 10), ...secondResult.slice(0, 10)];
  check(same(draw().f.teams, finalists), '결승 진출 명단');
  complete(bracket.f, finalists);
  const final = bracket.f.s;
  final.status = 'live';
  const original = final.results;
  const swapped = [finalists[1], finalists[0], ...finalists.slice(2)];
  const liveRows = () => swapped.map((short, i) => ({ short, pos: i + 1, pts: 60 - i, kills: 10 }));
  window.sim.updateSeriesResults(final, liveRows(), true);
  window.sim.updateSeriesResults(final, liveRows(), true);
  window.sim.updateSeriesResults(final, [], true);
  check(final.results[0].rankChange === 1 && final.results[1].rankChange === -1, '동일·빈 응답에도 순위 변동 유지');
  window.sim.updateSeriesResults(final, original, false);
  check(!final.results.some(row => row.rankChange), '경기 종료 시 순위 변동 제거');
  final.results[0].mpe = true;
  check(!champsFinal(), '매치 포인트 도달과 우승 구분');
  final.results[0].won = true;
  final.results[1].pts = 90;
  final.status = 'completed';
  const results = champsFinal();
  check(new Set(results.map(row => row.short)).size === 40 && results[0].won &&
    results[0].short === finalists[0], '최고 점수보다 매치 포인트 우승 우선');
  check(same(results.slice(20, 30).map(row => row.short), secondResult.slice(10)) &&
    same(results.slice(30).map(row => row.short), lower.slice(10)), '최종 탈락 순위');
  render();
}

for (const width of [390, 1366]) {
  test('챔피언십 전체 대진 및 화면 ' + width + 'px', async t => {
    const browser = await chromium.launch(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: process.platform === 'win32' ? 'msedge' : 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ locale: 'ko-KR', viewport: { width, height: 900 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(error.stack); });
    await openTournament(page);
    assert.deepEqual(await page.locator('.lcq-sch .nx-chip').allTextContents(), ['T1', 'T1', 'T1']);
    await page.locator('[data-cp-jump="T1"]').click();
    assert.equal(await page.locator('.cg-row:focus').getAttribute('data-cpt'), 'T1');
    await page.evaluate(simulate);
    for (const key of ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'gs', 'er1', 'wr', 'er2', 'f']) {
      const tab = page.locator('.lcq-tabs a[href$="m=' + key + '"]');
      await tab.click();
      await page.waitForSelector('.lcq-tabs a[href$="m=' + key + '"][aria-current="true"]');
      assert.equal(await page.locator('.lcq-m tbody .team').count(), key === 'gs' ? 40 : 20, key);
    }
    assert.equal(await page.locator('.lcq-m .dest .mpe').filter({ hasText: '우승' }).count(), 1);
    // 새로 로드해 경기 전 일정에서 한국 팀과 사용자 지정 응원 팀을 확인한다.
    await page.goto('http://localhost/?schedule#/schedule?kr=1');
    await page.waitForSelector('.match .lineup');
    assert.equal(await page.locator('.match').count(), 3);
    await page.evaluate(() => {
      localStorage.setItem('algskr.mode', JSON.stringify('custom'));
      localStorage.setItem('algskr.fav', JSON.stringify(['T1', 'T2']));
      localStorage.setItem('algskr.main', JSON.stringify('T2'));
    });
    await page.reload();
    await page.waitForSelector('.match.mine');
    assert.equal(await page.locator('.match').count(), 5);
    assert.equal(await page.locator('.match.mine').count(), 3);
    const links = page.locator('.match .lineup').first().locator('a');
    assert.deepEqual(await links.evaluateAll(items => items.map(link => link.hash)), ['#/teams/T2', '#/teams/T1']);
    const dates = page.locator('.sch-dates time');
    const date = await dates.last().getAttribute('datetime');
    await dates.last().click();
    await page.waitForSelector('.sch-dates [aria-current="date"] time');
    assert.equal(await page.locator('.sch-days .day').count(), 1);
    assert.equal(await page.locator('.sch-dates [aria-current="date"] time').getAttribute('datetime'), date);
    await page.locator('.sch-dates a').first().click();
    await page.waitForSelector('.sch-dates a:first-child[aria-current="date"]');
    assert.equal(await page.locator('.match').count(), 5);
    await page.evaluate(() => localStorage.setItem('algskr.spoiler', 'true'));
    await page.goto('http://localhost/?scrims#/schedule/scrims');
    await page.waitForSelector('.sc-card');
    const cards = page.locator('.sc-card');
    assert.equal(await cards.count(), 3);
    assert.equal(await page.locator('.sc-tbd').count(), 3);
    assert.equal(await page.locator('.sc-star').count(), 2);
    await page.locator('.sc-center a[href$="show=kr"]').click();
    await page.waitForSelector('.sc-center a[href$="show=kr"][aria-current=true]');
    assert.equal(await cards.count(), 1);
    await page.locator('.sc-center a[href$="show=fav"]').click();
    await page.waitForSelector('.sc-center a[href$="show=fav"][aria-current=true]');
    assert.equal(await cards.count(), 2);
    await page.locator('.sc-center a[href$="show=scores"]').click();
    await page.locator('.sc-card .spoil-btn').click();
    await page.waitForSelector('.sc-results:not(.spoil-hidden *)');
    assert.equal(await page.locator('.sc-results tbody td:last-child').innerText(), '44');
    await page.goto('http://localhost/?market#/teams?g=market');
    await page.waitForSelector('.mk-card');
    const market = page.locator('.mk-card');
    assert.equal(await market.count(), 3);
    await page.locator('#mkFav').check();
    assert.equal(await market.count(), 2);
    await page.locator('#mkKR').check();
    await page.locator('#marketSearch').fill('former');
    assert.equal(await market.count(), 1);
    assert.equal(await market.locator('.mk-src a').count(), 2);
    await page.locator('#marketSearch').fill('T2');
    await page.locator('.market [data-kind="out"]').click();
    assert.equal(await market.count(), 1);
    assert.match(await market.innerText(), /새 소속 미확인/);
    await page.locator('.market [data-kind="fa"]').click();
    assert.equal(await market.count(), 0);
    await page.goto('http://localhost/?center#/teams?g=players');
    await page.locator('.pc-follow').click();
    await page.reload();
    await page.waitForSelector('.pc-follow[aria-pressed=true]');
    await page.locator('.pc-go').click();
    await page.waitForSelector('.pc-match');
    assert.equal(await page.locator('.pc-match').count(), 3);
    assert.match(await page.locator('.pc-match').first().innerText(), /Player \(T1\)/);
    await page.evaluate(() => {
      const { A, render } = window.sim;
      A.teams.T2.roster = A.teams.T1.roster;
      A.teams.T1.roster = [];
      render();
    });
    assert.equal(await page.locator('.pc-match').count(), 3);
    assert.match(await page.locator('.pc-match').first().innerText(), /Player \(T2\)/);
    await page.evaluate(() => {
      window.sim.A.teams.T2.roster = [];
      window.sim.render();
    });
    assert.equal(await page.locator('.pc-match').count(), 0);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('algskr.fav'))), ['T1','T2']);
    await page.goto('http://localhost/?center#/teams?g=players&show=fav');
    await page.locator('.pc-follow').click();
    await page.waitForSelector('.pc-center .empty');
    assert.deepEqual(errors, []);
  });
}
