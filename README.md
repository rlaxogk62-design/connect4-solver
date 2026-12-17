# 커넥트 4 솔버

판을 그대로 따라 두면, 지금 판에서 어느 칸에 두면 이기는지·비기는지·지는지와 몇 수 만에 끝나는지 알려 주는 페이지입니다.
계산은 모두 브라우저 안에서 합니다.

- 열기: https://rlaxogk62-design.github.io/connect4-solver/
- `index.html` — 빌드된 페이지 하나(엔진·초반 수 기록 포함)
- `src/` — 엔진(`engine.js`, 비트보드 네가맥스), 초반 수 기록 생성기(`gen.js`), 초반 수 기록(`book.txt`), 화면(`page.html`), 빌드(`build.js`), 검증(`test.js`)

다시 빌드: `cd src && node build.js` 후 `dist/index.html`을 `index.html`로 복사합니다.
