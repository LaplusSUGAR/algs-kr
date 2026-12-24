# EASY ALGS KR — 작업 인수인계 (Claude용)

이 파일은 이 저장소에서 작업하는 Claude가 처음 읽는 안내서다. 사람이 읽어도 되도록 썼다.
자세한 구조는 `README.md`, 공식 규정 요약은 `docs/rules-year-6.md` 를 함께 본다.

## 사이트

- ALGS(Apex Legends Global Series) 한국 팬 사이트. 주소: https://laplussugar.github.io/algs-kr/
- 저장소: LaplusSUGAR/algs-kr. 정적 GitHub Pages + GitHub Actions 로 5분마다 데이터 갱신.
- 운영자는 한국어로 소통한다. 답은 한국어로. 운영자는 주로 휴대폰으로 본다.
- 화면 언어: 한국어 기본, 일본어·영어 번역(`site/assets/i18n.js`, 아래 "번역" 참고).

## 꼭 지킬 것

- **LaplusSUGAR/algsguide 저장소는 건드리지 않는다.** (운영자가 연결을 거절함)
- **커밋은 main 에 바로.** 봇이 5분마다 데이터를 커밋하므로 항상 `git pull --rebase --autostash` 먼저 하고, 커밋 전에 빌드가 만든 파일을 되돌려 의도한 파일만 올린다:
  `git checkout -- site/data/algs-data.js site/data/ver.json site/index.html` (필요하면 `logs raw` 도)
  - 예외: `site/data/stream-channels.json` 은 채널을 바꿨을 때 함께 커밋한다.
- 커밋 작성자는 운영자 계정(LaplusSUGAR)으로. 운영자 이메일은 개인정보라 파일·채팅·외부 요청에 쓰지 않는다(git 설정에만).
- **API 키 값은 GitHub Secrets 에만** 둔다. 코드·로그·채팅·배포 파일에 쓰지 않는다.
  등록된 Secrets: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET, YOUTUBE_API_KEY
- x.com 링크는 읽을 수 없다(차단). 트윗 내용은 운영자에게 물어본다.
- 자동 갱신을 멈추려면 저장소 변수 `AUTO_REFRESH=off`.

## 데이터 흐름

`scripts/fetch-*.mjs` → `raw/` → `scripts/season.mjs`(메인 시즌 선택·지난 시즌 보관) → `scripts/build-data.mjs` → `site/data/algs-data.js`(ID 압축), `ver.json`, `stream-channels.json`, `seasons/`

- 공식 API(`fetch-algs.mjs`)가 기본, Liquipedia(`fetch-liquipedia.mjs`, `fetch-lp-*.mjs`)가 보조.
- 빌드 때마다 `scripts/check-rules.mjs` 가 규칙 파일과 데이터를 대조한다.
- **LCQ POI 드래프트**: `scripts/poi-maps.mjs` 가 끝난 드래프트의 선택(공식 API `poi-drafts/{id}/pick`)을 받아 좌표(%)와 함께 `site/data/poi-maps.json` 에 적고(받을 때 공식 낙하 지점 목록과 대조해 어긋나면 `[poi] 경고`), 빌드가 `A.poi` 로 싣는다. 화면(`stageMatch` → `poiSection`, LCQ 경기 탭)은 바탕 지도(`site/poi/base/<지도>.webp`, 공식 사이트 그림) 위에 팀 로고 핀을 얹고, 핀에 마우스를 올리면(휴대폰은 누르면) 팀 로고·이름·낙하 지점이 뜬다. 그림 파일은 만들지 않는다. **다음 라운드 자동 반영**: 드래프트는 **앞 라운드가 끝나고 1시간 안에** 열린다(운영자 확인 11-20). 공식 API 의 드래프트 시각(`date`)은 경기 시각을 넣어 둔 값이라 믿지 않는다. 스크립트가 대회마다 끝난 시리즈 수가 늘어난 때를 `ends[대회ID]` 에 적고 그때부터 2시간은 매 실행 확인하며, 빌드가 그 시각을 `A.poi[시리즈].after` 로 싣는다. 시작 전·진행 중 드래프트는 ID·시각·after 만 `A.poi` 에 실리고, 그 경기 탭을 보고 있는 브라우저가 after 부터 2시간(또는 드래프트 시각 15분 전부터) 공식 API(`poi-drafts/{id}`, `/pick`)를 직접 받아(`poiTick`·`poiOpen`, 약 10초마다, 끝나면 멈춤) 선택이 나오는 대로 핀을 보여 준다. 끝나면 빌드가 위 목록으로 확정해 `done` 이 되고 그때부터는 목록을 쓴다. 진행 중 응답 모양은 완료된 드래프트 데이터를 가공해 가짜 API로만 시험했으므로 실제 승자 2R(11-20)에서 확인 필요. 워크플로가 매 실행 이 스크립트를 돌린다(앞 라운드 종료 뒤 2시간·드래프트 시각 앞 2시간~뒤 6시간만 자주 확인, 그 밖에는 6시간에 한 번). 새 지도가 나오면 바탕 그림을 `site/poi/base/` 에 같은 이름(소문자·하이픈, 예 `worlds-edge.webp`)으로 넣는다. 다시 받으려면 `node scripts/poi-maps.mjs --force`(작업 공간에서는 `NODE_USE_ENV_PROXY=1` 필요).
- **결과·POI 그래픽**: `scripts/graphics.mjs` 가 빌드 데이터만으로 경기(시리즈) 하나가 끝나면 결과 그림(표는 좌 1~10위·우 11~20위), 그 경기 POI 드래프트가 끝나면 POI 그림을 `graphics/<시즌>/<대회>/<지역>/` 에 PNG 로 만든다(실제 데이터가 다 있을 때만). 규격은 `docs/graphics-spec.md` — 디자인을 바꾸면 문서·스크립트를 같이 고치고 `SPEC_VER` 를 올린다. 대상 지역은 `config/graphics.json`(기본: 한국 관련 팀이 나온 지역). 빌드 워크플로가 매번 `--plan` 으로 확인하고 필요할 때만 도구를 설치해 그린다.
- 워크플로 `build.yml`: 5분마다 스스로 다시 실행하는 사슬. 동시 실행 제한은 build·deploy 작업에만 걸려 있어 수동 실행이 대기 없이 바로 돈다.

## 운영자가 손으로 고치는 설정

| 파일 | 내용 |
|---|---|
| `config/overrides.json` | `rosterMoves`(로스터 변경: 팀, out, in, date), `rosterAutoIgnore`, `cpSubs`, `cpRosterAdd`, `ccRenames`(챌린저 팀 이름 변경), `schedExtra`(공식에 없는 일정, 예: POI 드래프트), `lcqSchedule`, `lcqSeeds`(확정 LCQ 시드, 지역별 40팀), `lcqCcAlias`, `streams`(코치 등 방송 목록 추가). 시즌별 값은 `SEASON_KEYS` 로 묶여 시즌이 바뀌면 함께 보관된다 |
| `config/players.json` | `players`: 선수·코치별 role, title, country, twitch/youtube/chzzk/soop 주소. `creators`: 대회 선수가 아닌 한국 스트리머·전 프로(kind: streamer / expro, org) |
| `config/season.json` | 공식 중계 채널(`broadcasts`, `apexOnly` 표시) 등 |
| `config/rules/year-6.json` | 공식 규정 숫자(점수, 슬롯, LCQ·챔피언십 방식)와 `brackets`(대진 단계·진출 규칙·진행 그림). Year 7 방식이 바뀌면 이 파일만 고치면 된다 |

JSON 을 고친 뒤에는 꼭 문법을 확인한다(운영자가 따옴표 없이 주소를 넣어 빌드가 깨진 적 있음).

## 방송 기능

- Cloudflare Worker `algs-kr-streams` (`worker/streams/`), 주소 `https://algs-kr-streams.laplussugar.workers.dev/streams.json`. `worker/streams/**` 를 푸시하면 `worker-streams.yml` 이 배포하고, 응답을 점검해 로그에 남긴다(`/debug/chzzk` 점검 경로 포함).
- 확인 방식: Twitch Helix(게임 이름), YouTube 채널 RSS + videos.list(방송 확정), 치지직 비공식 `live-detail`(카테고리).
- Cloudflare 무료 한도(요청당 외부 호출 50회) 때문에 호출 예산(40)을 두고 나눠 갱신한다.
- **2분마다 예약 실행(cron)** 이 방송 상태를 모아 KV 한 칸(`blob` = state + latest)에 적고, 사이트 요청에는 그 값을 바로 돌려준다. KV 저장소는 배포 워크플로가 만들어 wrangler.toml 에 덧붙인다. 사이트는 지난 응답(5분 이내)을 localStorage 에 두고 열자마자 쓴다.
- **KV 무료 한도(읽기 100,000 · 쓰기 1,000/일)** 안에서 대회일에도 넘지 않게(11-18 최적화, 그전에는 매번 적어 하루 720번=72%였고 50% 경고가 났다):
  - 쓰기는 ⓐ 화면에 보이는 게 바뀌었을 때(방송 시작·종료·제목, 새 영상) 바로, ⓑ 방송 중 3분 간격(2분 예약 실행이라 실제 4분에 한 번 = 15번/시간), ⓒ 아무것도 없을 때 10분에 한 번(6번/시간)만. 번역·플랫폼 상태 같은 곁다리는 ⓑⓒ 간격에 묶는다. `LIVE_WRITE_SEC`·`IDLE_WRITE_SEC`·`MIN_WRITE_GAP_SEC`(wrangler.toml `[vars]`).
  - 피드·쇼츠·채널 목록은 '받은 때'를 state 에 적지 않고, 예약 실행 차례(시각)로 돌아가며 받는다(`TURNS`: 피드 6분·쇼츠 30분·채널 10분). 받은 때를 적으면 그 값만 바뀌어도 매번 다시 써야 했다.
  - 읽기는 사이트 요청마다 KV 를 읽지 않고 Cache API(지역 캐시, `EDGE_TTL_SEC` 30초)를 먼저 본다. 응답 헤더 `X-Cache: hit|miss` 로 확인할 수 있다. 점검 경로: `/debug/kv`(지금 KV 상태·오늘 적은 횟수), `/debug/cache`(이 지역에서 Cache API 가 동작하는지).
  - 예상: 평일 150번·대회일 300~400번 안팎(24시간·방송 8시간 시뮬레이션 219번). 규칙은 `worker/streams/test.mjs`, 규모는 `kv-sim.mjs` 로 확인한다(`node worker/streams/test.mjs`, 의존성 없음).
- 채널 목록은 Worker 가 10분마다 다시 읽으므로, 채널 추가는 최대 10분 뒤 반영.

**방송 표출 규칙 (운영자 확정, 11-16 갱신)**
1. 대전제: 선수·코치·스트리머 방송은 **Apex 를 하고 있을 때만** 방송 중으로 친다. Twitch·치지직은 게임(카테고리)으로 판단. YouTube 는 게임 표시가 없어 제목·태그·설명에 Apex/ALGS/에펙 등이 있을 때만(선수·코치·스트리머·공식 파트너·RAGE 모두, 12-24 운영자 요청으로 선수 채널도). **최근 영상·쇼츠도 같은 규칙**(제목·설명). Apex 전용인 영어 공식 중계(playapex)만 거르지 않는다.
2. 카드로 보여 줄 방송은 보기에 따라 정한다(`liveShown`). 나머지는 방송 탭의 접힌 "그 밖의 방송" 목록(같은 플레이어·멀티뷰로 재생 가능).
   - 한국 관련: 한국 선수·코치(한국 국적·한국계) + 한국 스트리머·전 프로. 대회 때는 영어·일본어 공식 중계 + 한국 관련 팀의 공식 팀 화면
   - APAC North: APAC North 팀 선수. 대회 때는 일본어 공식 중계 + APAC North 팀의 공식 팀 화면
   - 내 응원 팀: 고른 팀 선수. 대회 때는 영어·일본어 공식 중계 + 고른 팀의 공식 팀 화면
3. 순서: 공식 중계 → 공식 맵 화면 → 공동 중계(NiceWigg·Greek, 기간 한정) → 공식 팀 화면 → 선수·코치 → 스트리머·전 프로. 홈 "지금 방송 중"은 3칸.
   - (11-22) 영어 공식 중계는 APAC South 를 맡지 않는다: APAC South 보기는 Battlegrounds HQ(`o:aps`)만, 영어 중계는 국제전 기간에만 함께. 경기 옆 '중계 보기'도 그 경기 지역 중계 먼저(`officialLive(region)`).
   - (11-22) 공동 중계: 공식 파트너 `x:nicewigg`·`x:greek`(공식 API partnerStreams 의 Twitch 채널)는 `config/season.json` 의 `coStreams` 규칙대로 '공동 중계' 카드로 공식 중계 바로 다음(`coOn`·`coShown`). `global: true` 면 국제전 기간(`mainEventOn`, 지역 global 대회), `lcq`·`pro` 는 그 지역 LCQ·프로리그 기간(`kindOn`). 지역 대회 때는 그 지역 보기와 영어 중계가 보이는 한국 관련·내 응원 팀 보기에서만. 지금: NiceWigg = 국제전 + Americas LCQ·프로리그, Greek = 국제전만(운영자 확정 11-22). 그 밖에는 '그 밖의 방송'.
   - (11-22) 공식 맵 화면(`algsN_map`)은 **그 경기 지역 보기에서만** 카드로 보인다(`mapRegion`·`mapShown`: 같은 묶음 algsN 에 켜진 팀 시점들의 지역, 없으면 지금 진행 중인 경기의 지역이 하나뿐일 때 그 지역, 국제전이면 모두. 모르면 '그 밖의 방송'). 한국 관련·내 응원 팀 보기는 관심 팀이 나오는 그 지역 경기 중일 때만. 그 지역을 맡는 공식 중계 카드(`BC_REGION`: o:aps=APAC S, o:ja=APAC N, o:en=Americas·EMEA)에 '맵 화면과 같이 보기'(멀티뷰로 둘 다 연다). 운영자 지적(APAC South LCQ 중 다른 지역 보기에 맵 화면이 나옴)으로 고침.
   - (11-22) 같은 채널의 서로 다른 방송(같은 플랫폼에 둘 이상, 예: ESCL 로비 A·B, `simulSet`)은 버튼을 누를 때마다 플레이어에 더하고 빼며 '동시에 보기'로 한 번에 연다(`playMany`·`toggleLive`). 플랫폼만 다른 같은 방송(Twitch·YouTube 동시 송출)은 예전처럼 볼 곳 고르기. 주소 `#/streams?play=a,b` 로 여러 방송을 함께 열 수 있다.
4. **방송 탭 구성(11-22 개편)**: '지금 방송 중'은 묶음으로 나눈다 — `// 공식 중계`(공식 중계·맵 화면·공동 중계 카드) → `// 공식 개인화면`(팀 시점 타일, 지금 보기와 관련 있는 묶음 `rel` 만 펼치고 다른 지역은 접힌 '다른 지역 개인화면') → `// 선수·스트리머`(카드) → 접힌 '그 밖의 방송'(팀 시점은 개인화면 타일에 있으므로 빠짐). 그 아래 공식 중계 채널 → 선수·코치 → 스트리머 → 멀티뷰 안내. 머리 숫자·메뉴 배지(`liveCount`)는 카드 수 + 관련 묶음의 개인화면 수. 2부 팀(xteam)도 지역 보기에서는 관심 팀(`inFocus`). 방송 갱신(`patchLive`)은 만든 HTML 이 지난번과 같으면 DOM 을 건드리지 않는다(썸네일 깜빡임 방지), 접어 둔 목록의 열림 상태는 유지.
   **공식 개인화면 모아 보기**(11-22, `povSection`·`povGroups`, 방송 탭 '전체' 안과 세부 메뉴 '개인화면' `#/streams?s=pov`, **대회 중에만** `povOn`: 진행 중 경기 또는 끝나지 않은 경기의 시작 30분 전~8시간 뒤. 그 밖에는 메뉴·묶음·맵 카드 모두 숨김, 운영자 요청): 켜진 `algsN_teamM`·`algsN_map` 을 묶음(algsN)별 격자로. 묶음 이름표는 그 묶음 팀들의 지역(가장 많은 쪽). 타일(팀 로고·약칭·시청자)을 누르면 플레이어에 더하고 빼며(`toggleLive`), 관심 팀 타일은 테두리 강조·앞쪽, '관심 팀 화면 같이 보기'는 맵 화면 + 관심 팀 3개까지 멀티뷰. 방송 갱신 때는 목록(`#povBody`, '전체'에서는 `#lvBody`)만 다시 그려 재생 중인 화면이 끊기지 않는다. 배포 워크플로 로그 '동작 확인'에 켜진 개인화면 채널과 Twitch 검색(algs1_·algs2_) 결과가 찍힌다.
4. 공식 팀 화면: Twitch `algs1_team1`…`algs4_team20`, `algsN_map` (`config/season.json` 의 `povChannels`). 대회 때만 켜지고 제목 맨 앞이 팀 이름("Team Falcons | ALGS …")이라, 그 이름으로 팀을 찾는다(`povTeam`). algs2~4 는 이름 규칙으로 미리 넣은 것이라 실제로 쓰이는지는 대회 때 확인 필요.
5. 로스터 변경으로 팀을 나간 사람은 방송 목록에서 자동 제외(예: Re9zq).
6. Twitch 다시보기는 운영자 요청으로 제거했다. 최근 영상은 YouTube 영상·쇼츠만(쇼츠는 따로).
7. 플레이어: 멀티뷰(최대 4화면), 시네마 모드. 치지직은 공식 임베드가 없어 새 창으로 이동.
8. 방송 제목은 Worker 가 Workers AI 로 한·일·영 번역해 둔다(`tr`).

## 챔피언십 대기 (2026-11-23~, LCQ 종료 뒤)

- 네 지역 LCQ 결승이 모두 공식 '종료'면(`lcqOver`) 사이트는 **챔피언십 대기**(`champsWait`)로 바뀐다: 순위 탭 기본 화면 = 챔피언십(조 편성이 맨 위), LCQ 는 '이전 결과'(`#/standings/past?e=lcq`), 홈의 LCQ 진행 그림·'지난 대회 결과(LCQ)' 대신 챔피언십 카드(관심 팀의 조, '40팀 확정'). 예전 LCQ 주소(`#/standings?r=emea…`, 공유 링크)는 이전 결과의 LCQ 로 열린다.
- **시드**: 규정 3.8.1대로 진출 40팀 전체를 CP 순으로 1~40번(LCQ 팀도 직행 팀 사이에 들어감, 예: FFS 29번), 지그재그로 A~D조. 진출 40팀은 확정, 조는 공식 발표 전까지 '예상'. 운영자가 준 최종 명단 그림(11-23)과 40팀 순서·조가 같은지 확인했다.
- **공식 조 자동 반영**: `fetch-algs.mjs` 가 LCQ 종료 뒤 매시 한 번 챔피언십 조별 리그 6경기의 출전 명단(`/series/{id}/teams`)을 확인하고, 다 나오면 화면이 그 명단으로 조를 읽어 '공식 조 배정'으로 바뀐다(`champsBracket` 의 `lineG`). 로그: `[algs] 챔피언십 공식 조 확인`.
- **조 확정(11-23 운영자)**: `config/overrides.json` 의 `champsSeeds`(1번부터 약칭 40개, 시즌 키)로 시드·조를 고정해 '확정'으로 표시한다(`fixed`). 40팀이 진출 팀과 다 맞을 때만 쓰고, 아니면 콘솔 경고 후 CP 계산. 공식 API 의 조별 리그 출전 명단이 나오면 그쪽이 우선.
- **대회 묶음이 끝나면 바로 다음 대회 대기(11-23 운영자 요청)**: 홈 대회 카드(`evPick`)는 끝난 대회를 '지난 대회 결과'로 남기지 않고 곧바로 다음 대회(D-n)를, 홈 맨 위 진행 그림(`eventHome`)·대표 팀 카드의 대회 성적(`krStageInfo`)도 결승이 끝나는 즉시 내린다. 끝난 결과는 순위 탭 '이전 결과'.
- 경기가 없는 기간에는 브라우저의 새 데이터 확인(`pollVer`)을 4배 간격(2분)으로, 머리 표시 갱신을 30초로 줄였다. LCQ 대진·챔피언십 시드 계산은 그리기마다 한 번(`perRender`).

## LCQ 시드 (2026-11 확정 사항)

- 네 지역 모두 확정 시드를 `lcqSeeds` 에 넣었다. APAC North 는 운영자가 준 확정표(11-14 재확정본), 나머지는 공식 사이트 POI 드래프트 선택 순서를 지그재그(A: 1·4·5·8…, B: 2·3·6·7…)로 풀어 적은 것.
- 실제 운영은 로스터 변경(영입 포함)으로 오른 CP 와 2부 팀의 챌린저 시리즈 포인트를 모두 반영했다(규정 3.7.1 문구와 다름). 확정본이 없을 때 사이트는 로스터 반영 CP 로 계산한다.
- 2부 팀 약칭이 프로리그 팀과 겹치면 2부 쪽 약칭을 바꾼다(`lcqShortFix`): GROWGaming→GROW, Burger Boys→BURG, VOID ESPORTS→VE, Aura→AURA2. 같은 대회 안 약칭 중복(EMEA MEOW 두 팀)도 팀 ID 로 구분.

## 링크 공유

- 헤더의 공유 버튼(`shareBtn` → `sharePage`)이 휴대폰은 공유 시트, PC는 클립보드 복사(`toast`)로 현재 화면 링크를 내보낸다.
- **공유 주소에는 `#`·`?`·`&`·`=`·`+` 를 쓰지 않는다.** DC인사이드 같은 게시판은 그 뒤를 잘라 링크가 홈으로만 열리고(2026-11 운영자 확인), 미리보기 수집기(카카오톡·디스코드·X)도 `#` 뒤를 못 읽는다. 그래서 화면 상태를 주소 경로에 담는다:
  `…/algs-kr/s/standings/-/r/emea/m/a/pm/storm-point/` = `s/` + 화면 경로 + `-` + `이름/값` 쌍(정렬 규칙: r, m, pm, 나머지는 가나다순). 언어는 브라우저 기본 언어와 다를 때만 `lang/ja` 로, 지난 시즌은 `y/year-5` 로 담는다. 재생 중 방송(`play`)은 뺀다. LCQ 화면은 지금 보는 지역·경기·지도를 명시한다(`shareUrl`).
- 앱과 공유 페이지 빌드는 `site/assets/modules/router.js`의 `sharePath`를 함께 사용한다. 지도 이름은 소문자·하이픈(`storm-point`)으로 담고, 앱은 이름·경로용 이름 둘 다 받는다(`poiSlug`).
- 열릴 때: 자주 공유되는 화면(주요 화면, 팀 전부, LCQ 지역×경기×지도, 팀·방송·규칙의 보기 …)은 빌드(`scripts/share.mjs`)가 실제 파일 `site/s/<경로>/index.html` 로 만든다. 정상(200)이고 og 태그(제목·설명·`assets/og.png`)가 있어 미리보기 카드가 뜬다. 그 밖의 상태(선수 화면, 대회 기록 …)는 `site/404.html` 이 같은 규칙으로 풀어 준다(GitHub Pages 가 없는 경로에 404.html 을 보여 줌; 카드는 없음). 둘 다 열면 곧바로 `#/…` 화면으로 이동한다. 예전 방식 `…/s/standings/?r=emea&m=a` 도 열린다.
- 새 화면·새 보기 값을 만들면 `share.mjs` 의 `PAGES`/`STATES` 에 한 줄(없어도 404.html 이 풀어 주지만 카드가 없다). 페이지 제목은 `setPageTitle`. 사이트 주소가 바뀌면 `SITE_URL` 환경 변수와 `index.html` 의 og 태그를 고친다. 카드는 각 서비스가 캐시를 가지고 있어 바뀐 뒤에도 한동안 예전 모양일 수 있다.

## 화면

- 주 메뉴: 홈·경기·순위·포인트·팀·방송·규칙 7개(휴대폰은 하단 고정, 넓은 화면은 헤더 한 줄).
- 디자인(11-16 개편, 운영자가 준 Stitch 시안 기준 "택티컬 HUD"): 판은 6px 모서리 + 1px 선, 배지는 4px·대문자·넓은 자간, 제목 앞 빗금(/), 선택된 탭은 강조판 + 아래 2px 빨간 선, 홈 맨 위 "다음 경기" 카드(큰 D-day 숫자, 왼쪽 빨간 막대). 글꼴 Inter + Pretendard. **밝은 모드는 기존 색(밝은 바탕 + 검은 머리 + 빨강)**, **어두운 모드는 시안 색**(바탕 #0B0F15, 판 #141B24, 강조판 #1E2836, 선 #283547, 글자 #ECE9E4 / #8A99AD, 빨강 #DA292A·#FF2A2A, 청록 #00E5FF, 호박 #FFAE00, KR 파랑 #3B82F6). 규칙은 style.css 맨 끝 "2026-11 디자인 개편" 층에 모여 있다.
- **게임별 점수 열(g1…g6)**: LCQ·챔피언십 경기 탭 표(`stageGrid`)와 브래킷 단계 표(`stageTable`)의 '종합'과 '다음' 사이(`gameCols`). 표가 충분히 넓을 때만 보인다(CSS 컨테이너 쿼리 `.gtab`, 720px 이상; 브라우저 폭 800px 미만이면 데이터도 받지 않는다). 일반 경기는 g1~g6 고정(시리즈 게임 수, 안 치른 게임은 '–'), 결승(`key === 'f'`)은 게임이 진행될 때마다 g1부터 하나씩 생긴다. 점수는 공식 API 게임 통계(`/series/{id}/matches` 로 시작한 게임을 알고, `/stats/series/{id}/match/number/{n}` 의 팀별 `points`·`kills`·`placement`)를 그 시리즈를 보고 있을 때만 받는다(`loadGames`, 진행 중이면 `livePollMs` 주기, 진행 중 게임은 머리글에 점·숫자 기울임). 끝난 시리즈는 `localStorage('algskr.gm:<시리즈>')` 에 저장해 다시 받지 않는다(최대 40개). 그 게임 1·2·3위 팀의 점수는 금·은·동 글자색(`.m1 .m2 .m3`, 변수 `--gold --silver --bronze`, 밝은/어두운 모드 각각; 게임 다시보기의 게임 결과 표 종합 점수도 같음, `ptsTd(pts, kills, place)`). 6게임 합계 = 시리즈 종합은 실제 데이터로 확인했다. 진행 중 게임의 응답 모양은 완료된 게임 데이터를 가공해 시험했으므로 실제 LCQ(11-20)에서 확인 필요.
- **구조 개편(11-17)**: 메뉴는 헤더 안(`.tabbar`: 휴대폰도 아래 고정 7칸(규칙 포함), PC는 한 줄 7칸, 더보기 없음). 모든 화면은 `render()` 가 맨 앞 `<h1 class="title">` 를 `.ph`(윗줄 `시즌 / 세부 메뉴` + 제목)로 감싸고 그 아래 알약형 세부 메뉴(`.subtabs`, 고정 아님)를 둔다. 새 화면은 본문을 `<h1 class="title">` 로 시작하면 된다. 문의는 푸터·설정 창.
- **대표 응원 팀 색(11-17)**: 대표 팀을 고르면 사이트 강조색(`--apex` 계열)이 그 팀 로고 색으로 바뀌고(`applyTeamTheme`), 헤더에 팀 칩(`#brandTeam`), 경기 카드에 `.match.mine`·'내 팀' 태그가 붙는다. 색은 `node scripts/team-colors.mjs` 가 로고(`site/logos/t/*-160.webp`)에서 뽑아 `config/team-colors.json` 에 적고(무채색 로고는 null → 기본 빨강), 빌드가 `A.teams[].color` 로 싣는다. 새 팀 로고가 생기면 이 스크립트를 다시 돌려 커밋한다(sharp 필요: `npm i --no-save --no-package-lock sharp@0.33`).
- **대표 응원 팀은 어느 보기에서도 관심 팀**: `mainId()` 는 보기 모드와 무관하고, `lvlOf` 가 대표 팀을 항상 'team' 으로 쳐서 한국 팀·APAC North 보기에서도 목록·강조·방송에 끼고 맨 앞에 선다(`focusList`·팀 탭·LCQ 칩·경기 출전 줄). 보기 기준에 안 맞으면(한국 관련이 아닌 팀, APAC North 가 아닌 팀) `outTag` 가 소속 지역을 작은 라벨(`.oreg`)로 붙인다.
- **같은 로고를 쓰는 팀 구분**(11-19 개편): 화면에 표시를 덧붙이지 않고, 로고 그림 아래에 구분 띠를 넣은 파일을 `logos-src/` 에 둔다(운영자 파일이 1순위). RIDDLEORDER ZERO·ONE 은 검은 띠 + 노란 글자(`RID0.png`·`RID1.png`), UNLIMIT·ForFun 아카데미는 팀 색 띠 + 흰 ACADEMY(`UNLIMIT ACADEMY.png`, `FF.png`, `For Fun Academy.png`, 2부 이름으로도 찾도록 같은 그림을 두 이름으로), 지역이 다른 Void Esports 는 OCE·EMEA 띠(`VOID.png`·`VE.png`, 흑백 로고라 밝은 쪽은 검은 띠, `@dark` 는 흰 띠). 컬러 로고는 밝은·어두운 모드 공용이라 `@dark` 도 같은 그림. 운영자 파일 ID 는 파일 내용 해시라(수정 시각 아님) 빌드마다 다시 만들지 않는다. 새로 겹치는 팀이 생기면 같은 방식으로 그림을 만든다.
- **경기 탭 지역 표**(11-22): LCQ·프로리그처럼 지역별 경기는 이름 앞에 지역 색 표(`.sreg`, APAC N 남색·APAC S 청록·EMEA 보라·Americas 파랑). 국제전은 설명 줄의 작은 표(`.mreg`).
- **게임 수 표시**(`gameCount`, 그림 안은 `gcText`): 경기 카드·LCQ 일정표·진행 그림에 '치른 게임/전체'(0/6 → 6/6, 진행 중은 `s.games`, 끝나면 `s.matches`). 매치 포인트 결승은 시작 전 '결승', 시작하면 '결승 N'.
- **점수창 진행 상황**(`gameNow`): 진행 중 시리즈는 `pollDirect` 가 `/series/{id}/matches` 도 받아 끝난 게임 수(`s.gDone`)와 지금 게임 번호(`s.gLive`)를 적고, 점수창 머리·홈 LIVE 카드·진행 그림·경기 카드에 'N매치 진행 중'(게임 중, 빨강) / 'N매치 완료'(게임 사이) / 끝나면 'N매치 완료'. 진행 중 게임 수 칸(0/6)은 끝난 게임 수 기준. 가짜 API 로만 시험했으므로 실제 LCQ(11-20)에서 확인 필요.
- **진행 그림 색 규칙**(`stageFlow`·휴대폰 `flowV`): ▲ 상위(다음 라운드, 청록 실선) · ▼ 하위(패자부활, 회색 점선) · ✕ 탈락(빨강) · ★ 챔피언십(호박). 휴대폰은 날짜(DAY n)로 묶고 경로를 색 띠로 보여 준다.
- **팀 탭(11-19 개편)**: 팀 카드에 CP 순위와 지금 단계 배지(`teamStatusMap`: LCQ 위치·챔피언십 직행·국제전 단계, LCQ 대진은 대회마다 한 번만 계산), 정렬(`?s=name|stage`, 기본 CP 순), '전체'는 지역마다 8팀만 먼저 보이고 '더 보기'(`.team-group.clip`, 검색하면 전부). 팀 상세는 배지 머리·반반 응원 버튼·'다음 경기' 카드(`teamNext`: LCQ 출전 팀은 그 경기 탭으로)·결과 줄(`.td-res`), 1024px 이상은 두 칸(`.td-cols`). 로스터 변경은 날짜 묶음 + 처음 40건. 코치는 선수 기록이 없으면 CP 영역을 숨긴다.
- 쇼츠는 9:16 비율(`.vid.short`, 목록 `.vid-grid.shorts`)로 썸네일과 재생 화면을 보여 준다.
- 방송 탭: 채널 목록은 카드 격자(PC 5칸, 휴대폰 2칸).
- 성능: 하위 모듈은 `modulepreload` 로 app.js 와 같이 받는다(빌드가 importmap 옆에 붙임). 날짜·숫자 포매터 재사용, 같은 내용이면 다시 그리지 않음, 포인트 표 내역은 펼칠 때 생성(`lazy()`).

## 번역

- `site/assets/i18n.js`: 행 `[ko, ja, en]`. 템플릿은 원문 `{n}`/`{t}` → 번역 `{1}`,`{2}`.
- 사전(행)은 `site/assets/i18n-dict.js` 에 있고(12-23 분리), 번역기·`tree()` 등은 `i18n.js`. 한국어 화면은 사전을 받지 않는다(휴대폰 첫 화면 용량). 일본어·영어는 머리 스크립트가 미리 받고 `app.js` 가 `I.ready` 를 기다린 뒤 그린다. 빌드가 두 곳(머리 스크립트·`data-dict`)의 버전을 함께 붙인다.
- 새 행은 기존 행 옆(예: `['더보기', 'その他', 'More'],` 다음)에 넣고, 기준 줄이 실제로 있는지 꼭 확인한다(없으면 조용히 안 들어간다).
- 동적으로 넣는 화면 조각은 `I.tree(el)` 로 번역한다.
- 일본어 줄바꿈(11-22): `tree()` 가 가타카나 합성어(`JA_SPLIT`: ウィナーズ·エリミネーション·グループ…) 뒤에 폭 없는 공백(U+200B)을 넣고, 경기·단계 이름 같은 짧은 이름표는 CSS `:lang(ja) … word-break: keep-all` 로 그 자리에서만 줄을 바꾼다(エリミネーションラウ/ンド 끊김 방지). 새 합성어가 끊기면 `JA_SPLIT` 에 앞쪽 낱말을 더한다.

## 검증 습관

- 바꾼 화면은 Playwright 로 휴대폰(320·390)·PC(1280·1440), 한국어·영어·일본어로 확인. 전체 화면 오류 점검(35개 경로)을 돌린다.
- 데이터 로직을 바꿀 때는 바꾸기 전후 모든 화면 HTML 이 같은지 대조한다.
- 작업 공간에서는 공식 API·Liquipedia·Worker 에 직접 접속이 안 된다. 실제 확인은 GitHub Actions 로그(`gh run view --log`)로 한다.

## 남은 일

- 공식 팀 화면 채널(algs1~4)과 경기 중 "중계 보기"·LIVE 표시는 실제 대회(11-20 LCQ)에서 확인 필요.
- LCQ 승자 2R 이후 POI 드래프트 지도(11-20~22 드래프트)는 자동으로 올라오는지 실제 대회에서 확인 필요(승자 1R 로비 A·B 16장은 11-17 에 만들어 둠).
- Americas 2부 4팀(Coughing Baby, Mugs, Niche, RIQON Gaming)은 챌린저 서킷 순위표와 못 맞춰 포인트·선수가 비어 있다.
- LCQ 끝(11-22). 챔피언십 2027-01-28~31 삿포로 LAN. 공식 조 발표가 나오면 자동으로 공식 조로 바뀌는지 확인 필요.
