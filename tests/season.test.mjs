import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pickSeason, seasonReady, lpSeasonPage } from '../scripts/season.mjs';

function season(n) {
  const startDate = (2020 + n) + '-04-01T07:00:00Z';
  return { slug: 'year-' + n, tournaments: [{ events: [{ slug: 'split-1-pro-league-emea', startDate }] }] };
}

test('새 시즌은 개막 14일 전부터 후보가 되고 0일 설정도 허용한다', () => {
  const now = Date.parse('2027-03-18T07:00:00Z');
  const choose = (time, leadDays = 14) => pickSeason([season(7), season(6)], { now: time, prevSlug: 'year-6', leadDays });
  assert.equal(choose(now - 1).cur.slug, 'year-6');
  assert.equal(choose(now - 1).next.slug, 'year-7');
  assert.equal(choose(now).cur.slug, 'year-7');
  assert.equal(choose(now, 0).cur.slug, 'year-6');
  assert.equal(lpSeasonPage('year-7'), 'ALGS/2027-28');
});

test('현재 시즌 누락 시 이전 시즌이나 예고 시즌으로 자동 전환하지 않는다', () => {
  const opts = { prevSlug: 'year-6', now: Date.parse('2027-01-01'), leadDays: 14 };
  assert.equal(pickSeason([season(5), season(7)], opts).cur, null);
  assert.equal(pickSeason([season(5)], { ...opts, force: 'year-5' }).cur.slug, 'year-5');
  assert.equal(pickSeason([season(7)], { ...opts, now: Date.parse('2027-04-01') }).cur.slug, 'year-7');
});

test('한 지역에서 실제 선수 명단과 연결된 고유 팀 20개가 필요하다', () => {
  const rows = Array.from({ length: 20 }, (_, i) => [i + 1, '', '', 'team' + i]);
  const rosters = Object.fromEntries(rows.map(r => [r[3], 'A|KR|p']));
  const pl = { 's1:emea': rows };
  assert.ok(seasonReady({ pl, rosters }));
  assert.ok(!seasonReady({ pl: { a: rows.slice(0, 10), b: rows.slice(10) }, rosters }));
  assert.ok(!seasonReady({ pl: { a: [...rows.slice(1), rows[1]] }, rosters }));
  for (const empty of ['', 'Coach|JP|k', ' |US|p']) {
    assert.ok(!seasonReady({ pl, rosters: { ...rosters, team0: empty, extra: 'B|KR|p' } }));
  }
  rosters.team0 = 'Captain|KR|c';
  assert.ok(seasonReady({ pl, rosters }));
});

test('전환 시 이전 시즌 화면, 규칙, 경기 수와 로스터를 보관하고 작업 파일만 비운다', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'algs-season-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const at = file => path.join(root, file);
  function write(file, body) {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), body);
  }
  for (const file of ['scripts/season.mjs', 'scripts/lib.mjs'])
    write(file, fs.readFileSync(new URL('../' + file, import.meta.url)));
  const { archiveSeason } = await import(pathToFileURL(at('scripts/season.mjs')));
  const files = ['raw/algs/matchcounts.json', 'raw/rosters/state.json', 'raw/lp/squads.json',
    'raw/lp/placements.json', 'raw/lp/matches.json', 'logs/roster-changes.json'];
  for (const file of [...files, 'config/rules/year-6.json', 'raw/lp/players.json']) write(file, '[]');
  write('site/data/algs-data.js', 'window.ALGS = {"season":{"slug":"year-6"}};\n');
  archiveSeason({ seasonSlug: 'year-6', events: [] });
  for (const file of files) {
    assert.equal(fs.readFileSync(at('archive/year-6/' + file), 'utf8'), '[]');
    assert.ok(!fs.existsSync(at(file)));
  }
  assert.ok(fs.existsSync(at('archive/year-6/config/rules/year-6.json')));
  assert.ok(fs.existsSync(at('raw/lp/players.json')));
  const [item] = JSON.parse(fs.readFileSync(at('site/data/seasons/index.json')));
  assert.equal(item.slug, 'year-6');
  assert.match(fs.readFileSync(at('site/' + item.file), 'utf8'), /window\.ALGS\.archived = .*year-6/);
});
