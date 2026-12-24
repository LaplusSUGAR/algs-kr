// 방송 상태 수집 (Worker와 시험 코드가 함께 쓰는 순수 함수: fetch·저장소·시각을 밖에서 받는다)
const UA = 'algs-kr-fan-site-streams/1.0 (+https://github.com/LaplusSUGAR/algs-kr)';
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const safe = async (fn) => { try { return [await fn(), null]; } catch (e) { return [null, String(e?.message || e)]; } };
const getJson = async (f, url, opt = {}) => { const r = await f(url, { ...opt, headers: { 'User-Agent': UA, Accept: 'application/json', ...(opt.headers || {}) } }); if (!r.ok) throw new Error(`${new URL(url).hostname} ${r.status}`); return r.json(); };
const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// 갱신 차례는 시각에서 바로 나온다: '마지막으로 받은 때'를 KV 에 적어 두면 그 값이 매번 바뀌어,
//   모아 온 내용이 앞 차례와 같아도 KV 에 다시 써야 했다(무료 한도 쓰기 1,000/일 중 720을 그렇게 썼다).
//   예약 실행은 2분 간격(wrangler.toml)이므로, 지금이 몇 번째 차례인지로 '이번에 받을 몫'을 정한다.
const TURNS = { feed: 3, shorts: 15, channels: 5 }; // 2분 × 3 = 6분(피드), × 15 = 30분(쇼츠), × 5 = 10분(채널 목록)

// 여러 게임을 다루는 채널(apexOnly: 선수·코치·스트리머·파트너 등, Apex 전용인 공식 중계만 빼고 전부)은 Apex 방송·영상만 내보낸다:
//   Twitch·치지직은 게임(카테고리), YouTube 방송은 제목·태그, YouTube 영상은 제목·설명(해시태그 #ApexLegends 등)으로 판단
const APEX = /apex|algs|エーペックス|エペ|에이펙스|에펙/i;
const isApex = (...texts) => texts.some((t) => APEX.test(String(t || '')));

// 호출 예산: Cloudflare 무료 요금제는 요청 하나에 외부 호출(fetch + 캐시 읽기·쓰기)이 50회까지다.
//   그래서 (1) 기억해 둘 값은 전부 저장소 항목 하나('state')에 담아 읽기 1회·쓰기 1회로 끝내고,
//   (2) 꼭 필요한 호출(방송 중 확인)을 먼저 셈한 뒤, 남는 횟수 안에서만 덜 급한 갱신(영상 피드 → 쇼츠)을 오래된 것부터 한다.
//   이번에 못 한 갱신은 저장해 둔 값을 그대로 쓰고 다음 요청(약 1분 뒤)에서 이어서 한다.
export async function collect({ env, fetch: rawFetch, store, now }) {
  const BUDGET = Number(env.SUBREQ_BUDGET || 40); // Worker 본체의 응답 캐시 읽기·쓰기 몫을 남겨 둔 값
  const turn = Math.floor(now / (Number(env.CRON_MINUTES || 2) * 6e4)); // 지금이 몇 번째 예약 실행 차례인지
  let used = 0;
  const f = (u, o) => { used++; return rawFetch(u, o); };
  const out = { at: new Date(now).toISOString(), ok: { twitch: null, youtube: null, chzzk: null }, err: {}, live: [], videos: [] };
  used++;
  const S = (await safe(() => store.get('state')))[0] || {};
  for (const k of ['ytIds', 'feeds', 'shorts']) S[k] = S[k] || {};
  let dirty = false;
  const finish = async () => {
    if (dirty) { used++; await safe(() => store.put('state', S, 7 * 86400)); }
    out.calls = used;
    if (!Object.keys(out.err).length) delete out.err;
    return out;
  };

  // 채널 목록 (사이트가 빌드 때 만든 파일, 10분마다 다시 읽는다. 못 읽으면 전에 읽은 목록)
  if (!S.channels || turn % TURNS.channels === 0) {
    const [j, e] = await safe(() => getJson(f, `${String(env.SITE_URL || '').replace(/\/$/, '')}/data/stream-channels.json`));
    if (j) { S.channels = { list: (j.channels || []).slice(0, 120), intl: (j.intl || []).filter((x) => Array.isArray(x) && /^[A-Za-z0-9_]{2,30}$/.test(x[0] || '')).slice(0, 800), pov: (j.pov || []).filter((x) => /^[A-Za-z0-9_]{2,30}$/.test(x || '')).slice(0, 200) }; dirty = true; }
    else if (!S.channels) { out.err.channels = e; return finish(); }
  }
  const chs = S.channels.list;
  // intl: 한국 관련이 아닌 선수. 사이트는 응원 팀 선수 방송과 팀·선수 화면의 LIVE 표시에만 쓴다
  const meta = (c) => ({ key: c.key, who: c.who, team: c.team || null, kind: c.kind, ...(c.intl ? { intl: true } : {}) });
  const days = Number(env.VIDEO_DAYS || 21), since = now - days * 864e5;
  let ytVideos = []; // 최근 영상: YouTube 업로드

  // 그 밖의 선수(전 팀)는 Twitch만, Apex 방송일 때만
  const tw = chs.filter((c) => c.twitch).concat(S.channels.intl.map(([login, who, team]) => ({ key: `p:${String(who).toLowerCase()}`, who, team, kind: 'player', intl: true, apexOnly: true, twitch: login })))
    // 공식 팀 화면 채널(대회 때만 켜진다): 제목 맨 앞이 팀 이름
    .concat((S.channels.pov || []).map((login) => ({ key: `v:${login}`, who: login, kind: 'pov', twitch: login })));
  const twOn = !!(tw.length && env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET);
  const byLogin = new Map(); for (const c of tw) { const k = c.twitch.toLowerCase(); if (!byLogin.has(k)) byLogin.set(k, c); } // 같은 채널이면 앞(한국 관련·공식)이 우선
  const yt = chs.filter((c) => c.youtube);
  const cz = chs.filter((c) => c.chzzk);
  const ytId = (c) => { const v = String(c.youtube); return /^UC[\w-]{22}$/.test(v) ? v : S.ytIds[v.replace(/^@/, '').toLowerCase()] || null; };

  // ── 호출 계획 ──
  const needToken = twOn && !(S.token?.token && S.token.exp > now + 60e3);
  let left = BUDGET - used - 1 /* 끝의 저장 */ - (needToken ? 1 : 0) - (twOn ? Math.ceil(byLogin.size / 100) : 0) - cz.length - (yt.length && env.YOUTUBE_API_KEY ? 1 : 0);
  const take = (n) => { const k = Math.max(0, Math.min(n, left)); left -= k; return k; };
  const trPlan = env.AI ? take(2) : 0; // 방송 제목 번역 몫은 먼저 떼어 둔다(영상 피드 갱신에 밀려 영영 못 하지 않게)
  const idTodo = env.YOUTUBE_API_KEY ? yt.filter((c) => !ytId(c)) : [];
  const idNow = idTodo.slice(0, take(idTodo.length));
  // 피드·쇼츠는 이번 차례 몫만 받는다(채널을 돌아가며: 피드 6분, 쇼츠 30분에 한 번)
  const myTurn = (i, n) => i % n === turn % n;
  const feedStale = yt.filter((c, i) => idNow.includes(c) || (ytId(c) && myTurn(i, TURNS.feed)));
  const feedNow = new Set(feedStale.slice(0, take(feedStale.length)));
  const shortStale = yt.filter((c, i) => ytId(c) && myTurn(i, TURNS.shorts));
  const shortNow = shortStale.slice(0, take(shortStale.length));
  const jobs = [];

  // ── Twitch ──
  if (twOn) jobs.push(safe(async () => {
    if (needToken) {
      const r = await f('https://id.twitch.tv/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `client_id=${encodeURIComponent(env.TWITCH_CLIENT_ID)}&client_secret=${encodeURIComponent(env.TWITCH_CLIENT_SECRET)}&grant_type=client_credentials` });
      if (!r.ok) throw new Error(`twitch token ${r.status}`);
      const j = await r.json();
      S.token = { token: j.access_token, exp: now + Math.max(60, (j.expires_in || 3600) - 86400) * 1000 }; dirty = true; // 만료 하루 전까지 쓴다
    }
    const H = { headers: { Authorization: `Bearer ${S.token.token}`, 'Client-Id': env.TWITCH_CLIENT_ID } };
    const liveStreamIds = new Set();
    await Promise.all(chunk([...byLogin.keys()], 100).map(async (part) => {
      const j = await getJson(f, `https://api.twitch.tv/helix/streams?first=100&${part.map((l) => `user_login=${encodeURIComponent(l)}`).join('&')}`, H);
      for (const s of j.data || []) {
        const c = byLogin.get(String(s.user_login).toLowerCase()); if (!c || s.type !== 'live') continue;
        liveStreamIds.add(String(s.id));
        if (c.apexOnly && !isApex(s.game_name)) continue;
        if (c.kind === 'pov') { const name = String(s.title || '').split('|')[0].trim(); if (!name) continue; out.live.push({ key: c.key, who: name, team: null, kind: 'pov', pov: name, map: /^map$/i.test(name) || undefined, platform: 'twitch', title: String(s.title || '').split('|').slice(1).join('|').trim(), game: s.game_name || '', viewers: s.viewer_count ?? null, started: s.started_at || null, thumb: String(s.thumbnail_url || '').replace('{width}', '640').replace('{height}', '360'), url: `https://www.twitch.tv/${s.user_login}`, embed: { type: 'twitch', channel: s.user_login } }); continue; }
        out.live.push({ ...meta(c), platform: 'twitch', title: s.title || '', game: s.game_name || '', viewers: s.viewer_count ?? null, started: s.started_at || null, thumb: String(s.thumbnail_url || '').replace('{width}', '640').replace('{height}', '360'), url: `https://www.twitch.tv/${s.user_login}`, embed: { type: 'twitch', channel: s.user_login } });
      }
    }));
  }).then(([, e]) => { out.ok.twitch = !e; if (e) out.err.twitch = e; }));
  else if (tw.length) out.err.twitch = 'no key';

  // ── YouTube: 피드(무료) → 최근 영상 + 방송 중 후보, videos.list(1단위)로 방송 중 확정 ──
  if (yt.length) jobs.push(safe(async () => {
    // '@핸들' → 채널 ID (channels.list forHandle, 한 번 찾으면 계속 쓴다)
    await Promise.all(idNow.map(async (c) => {
      const handle = String(c.youtube).replace(/^@/, '');
      const [j] = await safe(() => getJson(f, `https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent('@' + handle)}&key=${env.YOUTUBE_API_KEY}`));
      const id = j?.items?.[0]?.id; if (id) { S.ytIds[handle.toLowerCase()] = id; dirty = true; }
    }));
    // 채널 공개 피드 (최근 영상 약 15개, 채널을 돌아가며 6분에 한 번)
    await Promise.all([...feedNow].map(async (c) => {
      const id = ytId(c); if (!id) return;
      const [items] = await safe(() => youtubeFeed({ id, f }));
      if (items) { S.feeds[id] = { items }; dirty = true; } // 받은 때는 적지 않는다(차례는 시각에서 나온다)
    }));
    // 쇼츠: 채널의 쇼츠 재생목록('UUSH' + 채널 ID 뒷부분) 피드에 있는 영상, 채널을 돌아가며 30분에 한 번. 쇼츠가 없는 채널은 피드가 없어 빈 목록
    await Promise.all(shortNow.map(async (c) => {
      const id = ytId(c);
      const [r] = await safe(() => f(`https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH${id.slice(2)}`, { headers: { 'User-Agent': UA } }));
      if (!r || !(r.ok || r.status === 404)) return;
      S.shorts[id] = { ids: r.ok ? [...(await r.text()).matchAll(/<yt:videoId>([^<]+)</g)].map((m) => m[1]) : [] }; dirty = true;
    }));
    const cand = [];
    let anyId = false;
    for (const c of yt) {
      const id = ytId(c); if (!id) continue;
      anyId = true;
      const items = S.feeds[id]?.items || [], shorts = new Set(S.shorts[id]?.ids || []);
      items.slice(0, 4).forEach((v) => cand.push({ c, v })); // 방송 중인 영상은 피드 맨 앞쪽에 온다
      for (const v of items) if (Date.parse(v.published) >= since && (!c.apexOnly || (v.apex ?? isApex(v.title))))
        ytVideos.push({ ...meta(c), platform: 'youtube', id: v.id, title: v.title, published: v.published, thumb: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, channel: v.channel, ...(shorts.has(v.id) || /#shorts?\b/i.test(v.title) ? { short: true } : {}) });
    }
    if (!anyId) throw new Error('no channel id');
    if (env.YOUTUBE_API_KEY && cand.length) {
      const byId = new Map(cand.map((x) => [x.v.id, x]));
      const liveIds = new Set(), upcoming = new Set();
      for (const part of chunk([...byId.keys()], 50).slice(0, 1 + take(9))) { // 계획에 잡은 1번 + 남는 만큼
        const j = await getJson(f, `https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails&id=${part.join(',')}&key=${env.YOUTUBE_API_KEY}`);
        for (const it of j.items || []) {
          const st = it.snippet?.liveBroadcastContent, { c } = byId.get(it.id) || {};
          if (!c) continue;
          if (st === 'live') liveIds.add(it.id);
          if (st === 'live' && (!c.apexOnly || isApex(it.snippet.title, (it.snippet.tags || []).join(' '), it.snippet.description))) { out.live.push({ ...meta(c), platform: 'youtube', title: it.snippet.title || '', viewers: it.liveStreamingDetails?.concurrentViewers != null ? Number(it.liveStreamingDetails.concurrentViewers) : null, started: it.liveStreamingDetails?.actualStartTime || null, thumb: `https://i.ytimg.com/vi/${it.id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${it.id}`, embed: { type: 'youtube', id: it.id } }); }
          if (st === 'upcoming') upcoming.add(it.id); // 예약만 된 방송은 최근 영상에서 뺀다
        }
      }
      ytVideos = ytVideos.filter((v) => !liveIds.has(v.id) && !upcoming.has(v.id));
    } else if (!env.YOUTUBE_API_KEY) out.err.youtubeLive = 'no key';
  }).then(([, e]) => { out.ok.youtube = !e; if (e) out.err.youtube = e; }));

  // ── 치지직 (공개 채널 라이브 정보. 공식 문서에 없는 주소라 응답이 바뀌면 조용히 건너뛴다) ──
  if (cz.length) jobs.push(safe(async () => {
    let good = 0;
    await Promise.all(cz.map(async (c) => {
      const [j] = await safe(() => getJson(f, `https://api.chzzk.naver.com/service/v2/channels/${encodeURIComponent(c.chzzk)}/live-detail`));
      const d = j?.content; if (j?.code === 200 || d) good++;
      if (d?.status !== 'OPEN') return;
      if (c.apexOnly && !isApex(d.liveCategoryValue, d.liveCategory, d.liveTitle)) return; // 여러 게임을 하는 채널은 Apex 방송일 때만
      out.live.push({ ...meta(c), platform: 'chzzk', title: d.liveTitle || '', game: d.liveCategoryValue || '', viewers: d.concurrentUserCount ?? null, started: d.openDate ? new Date(String(d.openDate).replace(' ', 'T') + '+09:00').toISOString() : null, thumb: d.liveImageUrl ? String(d.liveImageUrl).replace('{type}', '480') : null, url: `https://chzzk.naver.com/live/${c.chzzk}`, embed: null });
    }));
    if (!good) throw new Error('no response');
  }).then(([, e]) => { out.ok.chzzk = !e; if (e) out.err.chzzk = e; }));

  await Promise.all(jobs);
  // 영상과 쇼츠를 따로 자른다: 쇼츠가 많은 채널이 목록을 밀어내지 않게
  const byNew = (a, b) => Date.parse(b.published) - Date.parse(a.published);
  const all = ytVideos.slice().sort(byNew);
  out.videos = [...all.filter((v) => !v.short).slice(0, 60), ...all.filter((v) => v.short).slice(0, 30)].sort(byNew);
  out.live.sort((a, b) => (b.viewers ?? 0) - (a.viewers ?? 0));
  // 방송 제목 번역 (Workers AI, 무료 할당량 안에서): 제목마다 한 번만 번역해 기억해 둔다. 한 요청에 새 제목 4개까지, 실패하면 10분 쉰다
  S.tr = S.tr || {};
  // 카드로 먼저 보이는 방송(한국 관련·공식·스트리머)의 제목부터
  const titles = [...new Set([...out.live.filter((l) => !l.intl), ...out.live.filter((l) => l.intl)].filter((l) => l.kind !== 'pov').map((l) => String(l.title || '').trim()).filter((t) => t.length >= 2))];
  if (env.AI && !(S.trFailAt && now - S.trFailAt < 600e3)) {
    const todo = titles.filter((t) => !S.tr[t]).slice(0, trPlan + take(2));
    await Promise.all(todo.map(async (t) => {
      used++;
      const [r, e] = await safe(() => translateTitle(env, t));
      if (r) { S.tr[t] = { at: now, ...r }; dirty = true; } else { out.err.translate = e; S.trFailAt = now; dirty = true; }
    }));
  }
  for (const k of Object.keys(S.tr)) if (!titles.includes(k) && now - S.tr[k].at > 6 * 3600e3) { delete S.tr[k]; dirty = true; }
  for (const l of out.live) { const r = S.tr[String(l.title || '').trim()]; if (r) l.tr = { ko: r.ko, ja: r.ja, en: r.en }; }
  // 지금 목록에 없는 채널의 기억은 지운다
  const keepYt = new Set(yt.map(ytId).filter(Boolean));
  for (const k of Object.keys(S.feeds)) if (!keepYt.has(k)) { delete S.feeds[k]; delete S.shorts[k]; dirty = true; }
  if (S.vods || S.uids) { delete S.vods; delete S.uids; dirty = true; } // 예전 Twitch 다시보기 기억은 지운다
  return finish();
}

// 방송 제목을 한국어·일본어·영어로. 닉네임·팀 이름·해시태그·게임 용어·이모지는 그대로 둔다
const TR_SYS = `You translate livestream titles for an Apex Legends esports site. Reply with ONLY a JSON object: {"ko":"...","ja":"...","en":"..."}.
Rules:
- Give a natural, short title in Korean (ko), Japanese (ja) and English (en), the way a streamer of that language would write it.
- Do NOT translate or transliterate: streamer nicknames, player names, team names, handles (@name), hashtags, URLs, emoji, and anything that looks like a nickname or an ID. Copy them exactly.
- Keep game terms that players use as-is (Apex, ALGS, ranked tiers like Predator/Master, scrim, LCQ, legend and map names) or use the usual term in that language (ranked = 랭크 / ランク).
- For the language the title is already written in, copy the title unchanged.
- Never add explanations, quotes or extra words. If the title is only names, symbols or numbers, return it unchanged for all three.`;
async function translateTitle(env, title) {
  const models = String(env.TR_MODELS || '@cf/meta/llama-3.3-70b-instruct-fp8-fast,@cf/meta/llama-3.1-8b-instruct').split(',').map((x) => x.trim()).filter(Boolean);
  let last = new Error('no model');
  for (const model of models) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: 'system', content: TR_SYS }, { role: 'user', content: title.slice(0, 200) }], max_tokens: 400, temperature: 0.2 });
      const txt = typeof r?.response === 'string' ? r.response : JSON.stringify(r?.response ?? r);
      const j = JSON.parse((txt.match(/\{[\s\S]*\}/) || [])[0]);
      const ok = (v) => typeof v === 'string' && v.trim() && v.length <= 300;
      if (!ok(j.ko) || !ok(j.ja) || !ok(j.en)) throw new Error('bad shape');
      return { ko: j.ko.trim(), ja: j.ja.trim(), en: j.en.trim() };
    } catch (e) { last = new Error(`${model.split('/').pop()}: ${String(e?.message || e).slice(0, 80)}`); }
  }
  throw last;
}

// YouTube 채널 공개 피드 → [{ id, title, published, channel, apex }]
//   apex: 제목이나 설명(해시태그 포함)에 Apex·ALGS 등이 있는가. 설명은 길어서 저장하지 않고 이 표시만 남긴다
async function youtubeFeed({ id, f }) {
  const r = await f(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`feed ${r.status}`);
  const xml = await r.text();
  const channel = decode((xml.match(/<author>\s*<name>([^<]*)<\/name>/) || [])[1] || '');
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({ id: (e.match(/<yt:videoId>([^<]+)</) || [])[1], title: decode((e.match(/<title>([^<]*)</) || [])[1]), published: (e.match(/<published>([^<]+)</) || [])[1], channel, apex: isApex(decode((e.match(/<title>([^<]*)</) || [])[1]), decode((e.match(/<media:description>([^<]*)</) || [])[1])) })).filter((x) => x.id && x.published);
}
