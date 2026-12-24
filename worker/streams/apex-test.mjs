// Apex 거르기 시험 (의존성 없음): node worker/streams/apex-test.mjs
//   선수·스트리머 채널(apexOnly)은 Apex 방송·영상만, Apex 전용 공식 중계는 그대로 나오는지 본다
import assert from 'node:assert/strict';
import { collect } from './collect.js';

const NOW = Date.parse('2026-12-24T10:00:00Z');
const UC = (c) => `UC${c.repeat(22)}`;
const P = UC('p'), O = UC('o');
const CHANNELS = {
  channels: [
    { key: 'o:en', who: '영어 공식 중계', kind: 'official', youtube: O },
    { key: 'p:kim', who: '김선수', kind: 'player', team: 'TST', apexOnly: true, twitch: 'kimtw', youtube: P, chzzk: 'a'.repeat(32) },
  ],
  intl: [], pov: [],
};
const pub = '2026-12-23T10:00:00Z';
const entry = (id, title, desc = '') => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><published>${pub}</published><media:group><media:description>${desc}</media:description></media:group></entry>`;
const FEEDS = {
  [P]: [entry('pv1', '오늘의 랭크 하이라이트', '#ApexLegends #에펙'), entry('pv2', 'APEX 프레데터 찍기'), entry('pv3', '발로란트 처음 해 봄', '#valorant'), entry('plive', '방송 중')],
  [O]: [entry('ov1', 'Year 6 Championship Trailer')],
};
const J = (o) => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } });
let chzzkCat = 'APEX_LEGENDS', twGame = 'VALORANT', liveTitle = '저녁 방송', liveTags = [];
const fetch = async (input) => {
  const u = new URL(String(input));
  if (u.hostname === 'laplussugar.github.io') return J(CHANNELS);
  if (u.hostname === 'id.twitch.tv') return J({ access_token: 't', expires_in: 9e6 });
  if (u.hostname === 'api.twitch.tv') return J({ data: [{ id: '1', user_login: 'kimtw', type: 'live', game_name: twGame, title: '방송', viewer_count: 5 }] });
  if (u.hostname === 'www.youtube.com') {
    if (u.searchParams.has('playlist_id')) return new Response('<feed></feed>');
    const id = u.searchParams.get('channel_id');
    return new Response(`<feed><author><name>ch</name></author>${(FEEDS[id] || []).join('')}</feed>`);
  }
  if (u.pathname.endsWith('/videos')) return J({ items: u.searchParams.get('id').split(',').map((id) => ({ id, snippet: { title: id === 'plive' ? liveTitle : 'x', tags: id === 'plive' ? liveTags : [], liveBroadcastContent: id === 'plive' ? 'live' : 'none' } })) });
  if (u.hostname === 'api.chzzk.naver.com') return J({ code: 200, content: { status: 'OPEN', liveTitle: '같이 해요', liveCategoryValue: chzzkCat, concurrentUserCount: 3 } });
  throw new Error(`예상 밖 요청 ${input}`);
};
const env = { SITE_URL: 'https://laplussugar.github.io/algs-kr', TWITCH_CLIENT_ID: 'c', TWITCH_CLIENT_SECRET: 's', YOUTUBE_API_KEY: 'k', VIDEO_DAYS: '21' };
// 모든 채널 피드를 한 번에 받도록 차례를 여러 번 돌린다
async function run() {
  const m = new Map(); const store = { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } };
  let out; for (let i = 0; i < 15; i++) out = await collect({ env, fetch, store, now: NOW + i * 120e3 });
  return out;
}

let out = await run();
const vids = out.videos.map((v) => v.id).sort();
assert.deepEqual(vids, ['ov1', 'pv1', 'pv2'], '영상: 선수 채널은 제목·설명에 Apex 가 있는 것만, 공식 중계는 그대로');
console.log('  ✓ 선수 영상: Apex 제목(pv2)·설명 해시태그(pv1)만 남고, 다른 게임(pv3)은 빠진다. 공식 중계 영상은 그대로');
const lv = (p) => out.live.filter((l) => l.platform === p).length;
assert.equal(lv('twitch'), 0, 'Twitch: 다른 게임 방송은 빠진다'); console.log('  ✓ Twitch: 발로란트 방송은 빠진다');
assert.equal(lv('chzzk'), 1, '치지직: Apex 카테고리는 나온다'); console.log('  ✓ 치지직: Apex 카테고리 방송은 나온다');
assert.equal(lv('youtube'), 0, 'YouTube: Apex 표시 없는 방송은 빠진다'); console.log('  ✓ YouTube: 제목·태그에 Apex 가 없는 선수 방송은 빠진다');

twGame = 'Apex Legends'; chzzkCat = 'League_of_Legends'; liveTags = ['apex legends'];
out = await run();
assert.equal(lv('twitch'), 1); assert.equal(lv('chzzk'), 0); assert.equal(lv('youtube'), 1);
console.log('  ✓ 반대로: Twitch Apex 방송·YouTube 태그 Apex 방송은 나오고, 치지직 LoL 방송은 빠진다');
console.log('apex-test: 모두 통과');
