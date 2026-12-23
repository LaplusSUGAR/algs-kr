# 디자인 스킬 (외부에서 받은 것)

운영자가 본 유튜브 쇼츠("클로드 웹 디자인")에 나온 도구 중, 이 저장소에서 바로 쓸 수 있는 스킬만 넣었다.
Claude Code 가 이 저장소를 열면 자동으로 보인다. 넣기 전에 SKILL.md 와 스크립트를 읽어 외부로 데이터를 보내는 코드가 없는지 확인했다.

| 폴더 | 원본 (받은 커밋) | 라이선스 | 하는 일 | 부르는 법 |
|---|---|---|---|---|
| `hallmark/` | [Nutlope/hallmark](https://github.com/Nutlope/hallmark) `04977e1` (v2.0.0) | MIT | 새 페이지를 "AI가 만든 티" 없이 설계. 테마 50종, 화면 폭 8가지 점검(`sloplint`) | 새 화면은 자동, 기존 화면은 `/hallmark redesign <경로>`·`/hallmark audit <경로>` 처럼 이름을 불러야만 |
| `unslop/` | [heydamir/unslop](https://github.com/heydamir/unslop) `7b01aa9` | CC BY 4.0 (출처 표기 유지) | 이미 있는 화면의 AI 티(보라 그라데이션, 이모지 라벨, 대문자 자간 라벨…)를 찾아 9단계로 다듬음. 한국어·일본어 화면 규칙(`references/cjk.md`) 포함 | "unslop 해줘", "AI 티 안 나게 다듬어줘" |
| `hairline-create/`, `hairline-adopt/` | [lucasmarkes/hairline](https://github.com/lucasmarkes/hairline) `034f4bf` | MIT | 마우스에 반응하는 가는 선의 입체 그림(HTML 한 장)을 만듦. adopt 는 SVG 로고를 그런 그림으로 | `/hairline-create <아이디어>`, `/hairline-adopt <파일.svg>` |

## 이 사이트와 맞춰 쓸 때 주의

- 이 사이트는 이미 "택티컬 HUD" 디자인 규칙이 있다(`CLAUDE.md` 의 화면 항목, `site/assets/style.css` 끝 "2026-11 디자인 개편"). 스킬 규칙과 부딪치면 **사이트 규칙이 먼저**다. 예: 배지의 대문자·넓은 자간은 Hallmark·Unslop 이 피하라는 것이지만 이 사이트의 의도된 디자인이다.
- Hallmark 의 사진 내려받기(`theme.mjs photos`)는 위키미디어에서, 그림 생성은 `TOGETHER_API_KEY` 가 있을 때만 Together AI 를 쓴다. 이 저장소에는 그 키가 없으니 그림 생성은 꺼진 상태다.
- 화면 점검 스크립트는 로컬 헤드리스 브라우저(Playwright/Puppeteer)를 쓴다.
- 새 버전으로 바꾸려면 원본 저장소에서 같은 폴더(`skills/<이름>`)를 다시 복사하고 위 표의 커밋을 고친다.

## 넣지 않은 것

- **21st.dev**: React 컴포넌트 모음. claude.ai 의 플러그인(커넥터)으로 따로 설치한다.
- **Astryx** ([meta/astryx](https://github.com/meta/astryx)): React 19 + StyleX 로 만든 컴포넌트 라이브러리라, 빌드 도구 없이 순수 JS 로 된 이 사이트에는 쓸 수 없다(사이트를 React 로 다시 짜야 함).
