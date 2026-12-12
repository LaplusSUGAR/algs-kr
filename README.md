# EASY ALGS KR

배포 주소(Pages 활성화 후): https://laplussugar.github.io/algs-kr/

ALGS(Apex Legends Global Series) 결과를 한국 팀 중심으로 보여주는 비공식 팬 사이트입니다. OWticker와 같은 규격(모바일 우선 480px, 하단 탭, 정적 호스팅 + 데이터 파일 1개 + 버전 폴링)으로 만들었습니다.

## 화면

| 경로 | 내용 |
| --- | --- |
| `#/` | 한국 팀 카드, CP 순위 위의 한국 팀 위치, 한국 선수 소속 팀, 진행 중 국제전 요약, 다가오는 경기, 시즌 일정 |
| `#/schedule` | 예정/결과, 한국 팀 경기만 보기, 시리즈별 1위와 한국 팀 결과, 국제전 전체 결과 |
| `#/schedule/scrims` | 스크림 일정, 한국 관련·응원 팀 필터, 출처가 확인된 결과 |
| `#/standings` | 진행 중 국제전 단계 순위와 진출선, LCQ(지역별 · 경기별 탭), `#/standings/champs` 챔피언십(조 편성 · 조별 리그 6경기 · 조별 순위 · 브래킷 · 결승 탭, 앞 단계 결과로 다음 단계 칸 자동 배정) |
| `#/points/cp` | 챔피언십 포인트 (팀/선수, 지역 필터, 32위 직행선, 합산 선수 펼치기) |
| `#/points/pl` | 지역별 프로리그 포인트 (Split 1/2, 최종/정규 시즌 정렬, 진출선) |
| `#/teams?g=players` | 한국 국적 선수·스태프, 현재 소속과 이동 기록, 개인 방송, 선수별 응원 |
| `#/schedule?following=1` | 응원하는 선수의 현재 소속 팀이 대진에 있는 예정 경기 |
| `#/teams?g=market` | 이적시장 (선수·이전 닉네임·팀명·팀 약칭 검색, 한국인·응원 팀·이동 유형 필터) |
| `#/teams`, `#/teams/E36` | 팀 목록·검색, 팀 상세 (로스터 국적, 시즌 성적, 경기 결과, 선수 방송) |
| `#/streams` | ALGS 멀티뷰 소개·링크, 영어(PlayApex)·일본어(RAGE) 공식 중계, 공식 파트너 워치 파티, 한국 선수 개인 방송(Twitch·CHZZK·YouTube·SOOP) |

설정: 다크 모드, 결과 가리기(스포일러 방지), 표에서 한국 팀만 보기.

표기 규칙
- 점수표는 모두 **순위 / 킬 / 종합**(순위 점수 / 킬 점수 / 종합 점수) 세 칸으로 적고, 등수 칸은 `#`로 쓴다 (킬 1개 = 1점이라 순위 점수 = 종합 − 킬). 새 표도 `site/assets/modules/scores.js`의 `PTS_TH`·`ptsTd`·`ptsLine`을 쓴다. 프로리그 포인트(시리즈 순위마다 받는 리그 포인트)는 나뉘지 않으므로 예외.
- 시각은 모두 24시간제 `HH:mm` (`hhmm`).
- 로스터 변경 자동 확인(`scripts/rosters.mjs`, 빌드마다): 공식 API 로스터 변경을 기록하고, Liquipedia LCQ 참가 명단에 먼저 올라온 이동(같은 지역 공식 선수의 이적, 확인 시작 뒤 새로 생긴 차이)은 팀 로스터·팀 CP에 자동 반영한다. 공식 로스터가 같아지면 자동 반영을 거둔다. 기록은 `logs/roster-changes.md`(처음부터 달랐던 명단은 아래 '확인용' 표), 사이트 팀 탭 '로스터 변경', 상태는 `raw/rosters/state.json`.
- 이탈 자동 감지: 매 빌드 [Liquipedia Transfers](https://liquipedia.net/apexlegends/Portal:Transfers)를 비교하고, 변경 시 또는 6시간마다 팀 페이지를 다시 읽는다. 공식 로스터에 LCQ·수동 이동을 적용한 뒤, 해당 시즌 첫 대회부터 오늘까지 탈퇴일이 명확한 전 소속 선수·코치만 제외한다. 소속이 모호하거나 재합류·비활성·날짜 미상이면 유지한다. 변경 기록의 날짜 링크는 근거가 된 팀 페이지다.
- 로스터 최신화 점검: Actions의 build를 `refresh=squads`로 실행하면 Liquipedia 팀 페이지 로스터를 지금 받는다(`refresh=1`은 팀 표·LCQ 명단까지 모두). 공식 로스터와 다른 점 중 따로 확인한 예외는 `config/overrides.json`의 `rosterMoves`로, 공식 API에 선수로 올라 있지만 팀 페이지에서 코치·운영진인 사람은 `config/players.json`의 `role`(필요하면 `title`)로 고친다. 이름 표기만 다른 같은 선수(예: W-L-A2 = Walking L)는 공식 표기를 그대로 둔다(바꾸면 그 선수의 CP가 빠진다).
- LCQ 시각: 공식 API가 네 지역에 똑같은 임시 시각을 넣어 두면 `config/overrides.json`의 `lcqSchedule`로 지역별 시각을 보정한다(빌드 단계). 공식 값이 지역마다 달라지면 자동으로 공식 값을 쓴다.

## 데이터 흐름

```
fetch-liquipedia.mjs  → raw/lp/        (1순위, API 키 필요)
fetch-algs.mjs        → raw/algs/      (공식 API: 메인 시즌 고르기, CP, 국적, 경기별 결과. 요청은 3개씩 동시에, 끝난 지 하루 넘은 시리즈·로고는 매시 한 번만 다시 받음)
fetch-lcq-lp.mjs      → raw/lp/lcq.json        (Liquipedia 위키 원문: LCQ 참가 명단, Challenger Circuit 순위)
fetch-lp-teams.mjs    → raw/lp/teams-src.json  (Liquipedia 팀 표: 팀·선수·로고 아이콘)
fetch-lp-squads.mjs   → raw/lp/squads.json     (Liquipedia 팀 페이지 현재 로스터·들어온 날·나간 날, 선수 페이지 넘겨주기. 이적 표 변경 시 또는 6시간마다 팀 갱신, 전체는 7일마다)
logos.mjs             → site/logos/t/  (팀 로고 64·160px WebP)
build-data.mjs        → site/data/algs-data.js + ver.json (26자 공식 ID는 표 `_u`의 번호로 줄여 냄 → modules/data.js `unpackIds`가 되돌림)
브라우저 실시간 조회    → 경기 중 진행 중인 시리즈만 공식 API에서 10초(+0~3초)마다 직접 확인
worker/live-worker.js → /live.json     (선택: 방문자가 많아지면 서버 한 곳에서 조회하도록 전환)
```

## 방송 상태 (지금 방송 중, 최근 영상)

방송 탭 맨 위의 '지금 방송 중'과 '최근 영상', 메뉴의 방송 중 채널 수, 홈의 방송 중 한 줄은 Cloudflare Worker(`worker/streams`)가 내주는 `streams.json`으로 그린다. `site/assets/config.js`의 `streamsUrl`이 비어 있으면 기능 전체가 꺼진다.

- 채널 목록: 빌드가 `site/data/stream-channels.json`을 만든다(공식 중계, 공식 파트너, 한국 관련 선수·코치). 선수 채널은 공식 API → Liquipedia → `config/players.json`(`twitch`·`youtube`·`chzzk`에 채널 주소) 순으로 합친다. YouTube는 `@핸들` 또는 `/channel/UC…` 주소, 치지직은 32자리 채널 ID가 든 주소여야 한다.
- Worker: 2분마다 예약 실행(cron)이 플랫폼을 확인해 KV 한 칸에 적어 두고, 사이트 요청은 그 값을 바로 받는다. Twitch는 Helix Get Streams, YouTube는 채널 공개 피드로 최근 21일 영상과 방송 중 후보를 얻고 videos.list(1단위)로 방송 중을 확정, 치지직은 공개 채널 라이브 정보(비공식)다. 한 플랫폼이 실패하면 그 플랫폼만 `ok=false`.
- KV 무료 한도(읽기 100,000·쓰기 1,000/일) 안에서 돌아가게: KV 에는 화면에 보이는 게 바뀌었을 때·방송 중 4분에 한 번·아무것도 없을 때 10분에 한 번만 적고, 사이트 요청은 지역 캐시(Cache API 30초)를 먼저 본다. 하루 예상 쓰기 150~400번(예전에는 720번). 간격은 `worker/streams/wrangler.toml` 의 `[vars]`(`LIVE_WRITE_SEC`·`IDLE_WRITE_SEC`·`EDGE_TTL_SEC` 등)에서 바꾼다.
- 배포: Actions의 '방송 상태 Worker 배포'(`worker/streams/**`가 바뀌면 자동). 저장소 Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `YOUTUBE_API_KEY`.
- 화면: 카드를 눌러야 플레이어를 불러온다(Twitch·YouTube). 치지직은 새 창. 결과 가리기 중에는 방송 제목과 미리보기를 숨긴다. 새 영상 표시는 방문자가 방송 탭을 마지막으로 본 시각(브라우저 저장) 기준이다.
- 시험: `node worker/streams/test.mjs` — KV 쓰기·읽기 규칙(바뀐 때만·방송 중 3분·평소 10분·지역 캐시)을 가짜 KV·캐시·fetch로 확인한다(의존성 없음). 24시간 규모는 `node worker/streams/kv-sim.mjs`. `worker/streams/collect.js`의 `collect()`는 fetch·저장소·시각을 밖에서 받는 순수 함수라 따로 시험할 수도 있다.

## 화면 배치 (반응형)

`site/assets/style.css` 끝의 '화면 폭에 따라 끊김 없이 변하는 배치' 묶음이 기준이다.

- 여백(`--gut`)과 글자 크기(`--fs-*`)는 `clamp()`로 화면 폭에 비례해 이어서 변한다. 새 화면을 만들 때 고정 px 대신 이 변수를 쓴다.
- 카드·타일 묶음의 열 수는 `repeat(auto-fit, minmax(칸 최소 폭, 1fr))`로 정한다. 특정 폭에서 열 수를 바꾸는 규칙을 새로 넣지 않는다.
- 카드 안 배치(대표 팀 카드, 규칙 카드)는 카드 폭 기준(container query)으로 바뀐다.
- 글꼴은 Pretendard 한 가지이고 굵기와 크기로만 위계를 만든다. 본문 최소 글자 크기는 11px.
- 규칙 탭의 그림(시즌 흐름, 순위 점수 막대, 매치 포인트, 진행 방식)은 `season.brief`(규칙 파일에서 뽑은 숫자)로 그린다.

## 공식 규정 (규칙 파일)

`config/rules/<시즌>.json`은 공식 규정에서 사이트 로직에 필요한 규칙을 뽑아 적은 파일이고, 빌드의 기준이다(조항 번호는 `_ref`). 규칙과 로직의 대조표는 `docs/rules-year-6.md`.

- 빌드가 읽는 값: 점수표(게임·프로리그 포인트·CP), 챔피언십 직행 32·LCQ 8 자리, LCQ 지역별 일정(부록 D4), 직행 확정 대회.
- 직행 확정: 마지막 플레이오프가 끝나면 공식 CP 상위 32팀을 고정한다(`meta.cpLock`). 그 뒤의 로스터 변경은 시드에만 반영된다.
- LCQ 시각: 공식 API 값이 태평양 시간 임시값이거나 앞 단계보다 이르면 규정의 지역 현지 시각으로 표시한다. 손으로 정하려면 `config/overrides.json`의 `lcqSchedule`.
- 검사: `node scripts/check-rules.mjs` (매 빌드 실행). 실제 지급된 CP, 프로리그 팀 수, LCQ 단계 구성이 규칙 파일과 다르면 `[rules] 경고`를 남긴다.
- 새 시즌: 규칙 파일이 없으면 가장 최근 시즌 것을 쓰고 규칙 탭에 지난 시즌 규정 기준이라고 안내한다.

## 시즌 전환 (자동)

사이트는 한 번에 한 시즌(메인 시즌)을 보여 주고, 메인 시즌은 공식 API의 시즌 목록에서 스스로 고른다(`scripts/season.mjs`).

- 고르는 규칙: 프로리그 일정이 있는 시즌 가운데 첫 프로리그 시작 14일 전을 지난 가장 늦은 시즌. 한 지역 프로리그에서 선수 또는 주장이 등록된 서로 다른 팀이 20개 이상일 때 전환한다. 빈 명단과 코치만 있는 명단은 제외한다. 기존 시즌이 API 목록에서 일시 누락돼도 과거 시즌으로 돌아가지 않는다.
- 챔피언십이 끝나면: 순위 탭 기본 화면이 챔피언십 최종 결과가 되고, 홈 맨 위에 시즌 결과(우승·준우승·3위·관심 팀 순위)가 남는다. 새 시즌이 공식 목록에 보이면 '다음 시즌' 첫 일정을 함께 보여 준다.
- 메인 시즌이 바뀌는 순간: 지난 시즌의 원본·설정·기록을 `archive/<시즌>/`에 복사하고, 마지막 화면 데이터를 `site/data/seasons/<시즌>.js`로 얼린다. 주소에 `?y=year-6`을 붙이면 그 시즌 화면이 그대로 열린다(홈의 '지난 시즌' 링크). 시즌에 묶인 작업 파일(Liquipedia 순위·경기·LCQ·팀 명단, `raw/rosters/state.json`, 출전 경기 수, 로스터 변경 기록)은 비우고 새로 시작한다. 새 시즌 후보의 출전 수는 전환이 확정된 뒤 저장한다. 선수 방송 링크는 계속 사용한다.
- 시즌에 묶인 설정은 그 시즌에만 쓴다: `config/season.json`은 `slug`가 메인 시즌과 같을 때만 이름·일정표 장소·규정 영상과 링크를 쓰고, 다르면 일정표를 공식 대회 목록에서 만든다(날짜·이름·공식 링크). `config/overrides.json`은 `season`이 같을 때만 로스터 이동·대체 출전·LCQ 시각 보정·2부 팀 이름 변경을 쓴다. 점수표·방송·직행 자리 수는 그대로 쓰므로 새 시즌 규정이 바뀌면 고친다.
- Split도 스스로 넘어간다: 시작 14일 전을 지난 가장 늦은 Split을 최신으로 쓰고(출전 팀 명단이 아직 없으면 앞 Split 유지), CP 순위·동률 기준·프로리그 일정·Liquipedia 페이지 이름(`Apex_Legends_Global_Series/<연도>/Split_<n>/…`)이 그 Split을 따른다.
- 강제로 고르기: 저장소 Settings → Variables에 `ALGS_SEASON = year-6`(시즌 slug). 전환 시점을 바꾸려면 `ALGS_SEASON_LEAD_DAYS`(기본 14).

## LIVE 관전

경기 → LIVE 관전(`#/schedule/watch`)에서 진행 중인 시리즈를 선택한다. 대표 응원 팀과 관심 팀을 우선 표시하며 순위표에서 다른 팀을 선택할 수 있다. 누적 점수는 공식 시리즈 집계 기준이며 게임별 기록은 완료된 게임만 표시한다. 진출 기준이 알려진 경기에서는 진출권 안쪽 팀은 첫 탈락 팀과, 바깥쪽 팀은 마지막 진출 팀과 비교한다. 매치 포인트 결승은 기준점과 비교한다.

진출선 주변 순위에는 경계에 있는 다섯 팀과 선택 팀이 표시된다. 점수 차는 표 위에 표시한 한 팀을 기준으로 계산한다. 전체 순위로 전환해도 선택한 팀이 유지된다. 순위가 누락되거나 진출 기준이 없는 경기는 전체 순위만 제공한다.

LIVE 관전과 진출 계산기는 유효한 시리즈 순위를 마지막으로 확인한 한국 시각을 표시한다. 빈 응답이나 요청 실패는 시각을 갱신하지 않는다. 마지막 확인 후 60초 또는 설정된 조회 간격의 3배 중 긴 시간이 지나거나 실시간 서버가 지연을 알리면 갱신 지연을 표시한다. 여러 경기가 동시에 진행되면 상단에는 가장 오래된 확인 시각을 기준으로 표시한다.

## 진출 계산기

순위 → 진출 계산기(`#/standings/sim`)에서 현재 점수와 예상 순위·킬을 입력해 다음 한 게임의 합계와 순위별 필요 킬을 확인한다. 진출 기준을 확인할 수 있는 경기에서는 집계된 순위를 불러오며, 종료된 경기는 한 게임을 추가하는 연습용으로 제공한다.

- 순위와 킬 수를 −/＋로 조절하거나 순위 카드를 눌러 필요한 최소 킬 수를 적용한다. 입력 초기화는 선택한 시리즈와 팀을 유지한다. LIVE 관전으로 돌아가면 계산에 사용한 팀이 선택된다.
- 경계 팀에 입력한 추가 점수 외에는 다른 팀의 점수를 고정한다. 동점은 가능한 순위 범위로 표시한다.
- 매치 포인트는 기준점에 도달한 다음 게임부터 우승할 수 있다.
- 챔피언십 포인트는 추가 CP만 반영하며 직행 명단이 확정되면 계산을 닫는다.

## 팀 전력 분석

팀 상세에서 완료된 공식 시리즈를 전체·프로리그·국제전·LCQ로 나눠 최근 5개 또는 10개까지 비교한다. 프로리그는 최신 Split 네 지역의 전체 팀 기록을 팀 ID로 연결한다. 국제전과 LCQ는 저장된 시리즈의 팀 약칭 기준이다. 이적 전후 기록도 팀 단위로 합산하며 스크림은 제외한다.

게임당 득점과 킬은 합계를 완료 게임 수로 나눈다. 평균 등수와 TOP 5는 시리즈 최종 등수 기준이다. 직전 동일 구간 대비 변화는 두 구간의 시리즈 수가 모두 찰 때만 표시한다. 대회별 경기 수준과 출전 멤버 차이는 보정하지 않는다.

## 한국 선수 센터

현재 로스터와 시즌 이적시장 기록을 합친다. 선수 응원은 브라우저에 `algskr.followPlayers`로 저장하며 팀 응원과 독립적으로 유지한다. 공식 ID를 우선하고 ID가 없는 경우 같은 이름 또는 확인된 이전 닉네임으로 연결한다. 현재 소속이 하나로 확인될 때만 팀 일정을 연결한다. 챔피언십은 조 편성에 따른 대진을 포함하며 개인 출전 확정을 뜻하지 않는다.

## 이적시장

`scripts/transfers.mjs`가 Liquipedia 팀 페이지의 이번 시즌 첫 대회일부터 한국 시간 오늘까지 날짜가 명확한 가입·이탈 기록을 모은다. 영입 또는 이탈 한쪽만 확인되면 별도 기록으로 남긴다. 같은 날짜에 이전 팀이 밝힌 행선지와 새 팀 영입 기록이 일대일로 일치하면 이적으로 연결한다. 선수 이름 변경은 Liquipedia 넘겨주기 정보가 있을 때 연결한다. FA와 은퇴는 이탈 당시 해당 표기가 있는 경우에만 표시하며 현재 계약 여부는 추정하지 않는다.

공식 팀과 명확히 연결된 경우에만 팀 상세 링크와 응원 필터를 제공한다. 기존 로스터 변경 탭에는 공식 명단 변경, 수동 보정과 자동 반영 종료 이력을 유지한다. 이적시장 기록 자체는 CP나 공식 로스터를 수정하지 않는다.

## 스크림 센터

빌드에서 `npm run fetch:scrims`로 6시간마다 [The Drop](https://apexdrop.gg/schedule)의 SCRIM 행을 `raw/scrims.json`에 수집한다. 실패하면 이전 자료를 남기고, 24시간이 지나면 화면에 안내한다. 두 시각 후보가 한 시간 차이이고 한국 날짜가 같으면 날짜만 사용한다. 마운틴 타임과 UTC 시각이 일치해도 잠정 시각으로 표시한다. 공식 일정, CP와 알림에는 넣지 않는다.

일정 출처에는 참가 명단·개별 결과가 없다. 별도로 확인한 자료만 선택 파일 `config/scrims.json`에 아래 형식으로 연결할 수 있다. 키는 수집된 일정의 id이며, 팀은 현재 약칭을 쓴다. 예시 값은 가상이다.

```json
{"season":"year-6","matches":{"경기id":{"source":"https://example.org/results","participants":["T1","T2"],"results":[{"short":"T1","rank":1,"points":41},{"short":"T2","rank":2,"points":35}]}}}
```

명단만 확인했으면 results를 생략한다. 확인된 경기 결과가 있으면 결과 탭에만 표시한다. 지난 일정은 뒤늦게 결과를 연결할 수 있도록 같은 시즌 원본에 보관한다.

### 스크림 일정 검증 (개발용)

`npm run check:scrims`는 [The Drop 공개 일정표](https://apexdrop.gg/schedule)의 SCRIM 행만 읽어 지역·대진과 시각 후보를 출력한다. 운영 빌드와 분리되어 있고 파일을 갱신하지 않는다.

- `provisional`은 화면의 MT(America/Denver)와 UTC가 일치한 후보이며 주최 측 확정은 아니다.
- `time-conflict`는 두 시각이 달라 시작 시각을 비운다. `unverified`는 시간 정보가 누락되거나 모호한 경우다. 이때 `candidateKst`는 검증용으로만 사용한다.
- 2026-12-13 확인한 12월 14~18일 국제 스크림 9건은 모두 1시간 차이가 있었다. [EEC 일정](https://eternalesports.club/pro/calendar)과 교차 확인하기 전에는 시간 알림을 보내지 않는다.
- 참가 명단과 결과는 별도 근거가 필요하다. 조 편성만으로 한국 팀 출전이나 불참을 단정하지 않는다. [스크림 안내 사례](https://www.reddit.com/r/CompetitiveApex/comments/1yiaysm/year_6_championship_scrims_december_11_2026/)에서는 시작 직전 명단이 정해진다. [Overstat](https://overstat.gg/)의 일반 HTML에서는 결과를 확인할 수 없었다.

## 갱신 주기

| 구분 | 주기 | 방식 |
| --- | --- | --- |
| 경기 중 점수 | 약 10초 | 브라우저가 진행 중인 시리즈만 공식 API에서 직접 확인. 탭을 보고 있을 때만 동작. "비공식 실시간"으로 표시 |
| 경기 종료 직후 | 10초 안 | 같은 조회에서 시리즈 종료를 감지해 "비공식 집계"로 표시 |
| 확정 데이터 | 약 5분 | GitHub Actions 빌드가 끝날 때마다 다음 실행을 직접 거는 이어 달리기(예약 실행은 예비). 데이터가 바뀐 경우에만 커밋·배포 |
| 화면 반영 | 30초 | 브라우저가 `ver.json`만 확인하다가 바뀌면 데이터 파일을 다시 받음. 탭을 숨기면 쉬고, 다시 보면 바로 확인 |

화면 오른쪽 위 표시(예: "실시간 · 3초 전", "5분 갱신 · 01:51")를 누르면 갱신 주기와 현재 상태가 나옵니다. 실시간 방식은 `site/assets/config.js`의 `liveMode`로 바꿉니다 (`direct` 기본, `worker`, `off`).

우선순위: 순위·결과·로스터는 Liquipedia가 우선이고, 값이 다르면 `conflicts`에 남깁니다. 챔피언십 포인트는 공식 값, 한국 판별은 공식 API의 선수 국적을 씁니다. 수동 보정은 `config/overrides.json`.

한국 판별 기준: 현재 로스터에서 코치를 뺀 한국 국적 선수가 2명 이상이면 "한국 팀", 1명이면 "한국 선수 소속 팀".

## 실행

```bash
npm run build      # raw/ 에 있는 데이터로 site/data 생성 (네트워크 불필요)
npm run serve      # http://localhost:5173
npm run all        # 공식 API·Liquipedia 수집 후 빌드 (LCQ·로고 수집은 build.yml 순서 참고)
```

### 자동 검사

Node.js 22에서 `npm ci` 후 `npm test`를 실행한다. Windows는 Edge, 그 외 환경은 Chrome을 사용한다. 다른 Chromium 실행 파일은 `CHROME_PATH` 환경 변수로 지정한다.

방송 Worker의 캐시 동작과 가상 40팀의 챔피언십 대진, 일정 필터, 결승 결과를 검사한다. 화면 검사는 390px와 1366px에서 실행한다. GitHub Actions의 `tests` 워크플로는 main 푸시와 PR에서 빌드와 규칙 검사도 실행한다. 규칙 불일치 경고는 로그에서 확인한다.

`raw/algs/snapshot.json`에는 2026-11-01 01:00 KST에 공식 API에서 받은 실제 데이터가 들어 있어 바로 실행해 볼 수 있습니다.

## 배포

1. **사이트**: GitHub 저장소에 올리고 Settings → Pages에서 Source를 GitHub Actions로 설정합니다. `.github/workflows/build.yml`이 30분마다 수집·빌드·배포합니다. Cloudflare Pages를 써도 됩니다 (`site/` 폴더 배포).
2. **Liquipedia**: https://liquipedia.net/api 에서 API 키를 받아 저장소 Secrets에 `LIQUIPEDIA_API_KEY`로 넣습니다. 키가 없으면 공식 API 값으로만 빌드됩니다.
3. **실시간 Worker**: `worker/wrangler.toml`의 `ALLOWED_ORIGIN`을 사이트 주소로 바꾸고 `npm run worker:deploy`. 나온 주소 + `/live.json`을 `site/assets/config.js`의 `liveUrl`에 넣습니다. Cloudflare Workers·Durable Objects의 무료 한도와 요금은 배포 전에 확인하세요.

## 구현 전 확인할 것

- `fetch-liquipedia.mjs`는 LPDB API v3 기준으로 작성했지만 키가 없어 실제 호출은 확인하지 못했습니다. 엔드포인트, 필드 이름, 대회 페이지 이름을 Liquipedia API 문서로 확인하세요.
- 공식 API(`prod-api.algstools.com`)는 공개 문서가 없는 내부 API입니다. 형식이 바뀌면 수집이 실패하고, 빌드는 이전 스냅샷으로 계속됩니다. 요청 간격을 지키고 식별 가능한 User-Agent(`ALGS_KR_UA` 환경 변수)를 쓰세요.
- `config/season.json`의 플레이오프 15위 이하 CP 배점은 규정집 원문으로 채워야 합니다.
- 한국어 중계 채널은 `config/season.json`의 `broadcasts`에 `{"key":"ko","label":"한국어 중계","note":"…","links":[["CHZZK","https://…"]]}` 형태로 넣으면 방송 탭에 나옵니다.
- 선수 CHZZK·YouTube·SOOP 채널은 공식 API에 없습니다. Liquipedia API 키를 넣으면 선수 페이지 링크에서 자동으로 채워지고, 직접 넣으려면 `config/players.json`에 URL을 적습니다.
- 방송 탭의 멀티뷰 그림(`site/assets/multiview.svg`)은 화면 구성을 설명하는 자체 제작 그림입니다. 공식 스크린샷을 쓰려면 사용 허락을 받은 이미지로 바꾸세요.
- 팀 로고는 넣지 않았습니다. 쓰려면 팀별 사용 허락을 받은 이미지를 `site/assets/logos/`에 두세요.

## 출처 표기

Liquipedia 데이터는 CC-BY-SA 3.0입니다. 화면 하단에 출처가 표시됩니다. 이 사이트는 EA·Respawn과 관련이 없습니다.
