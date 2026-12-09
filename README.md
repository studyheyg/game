# 1인칭 1대1 농구

`index.html`을 브라우저에서 열면 플레이할 수 있습니다 (`game.js`는 빌드 결과물).

## 조작
- 마우스: 시선 (골대 기준 좌우 ±57° 락온) / WASD: 이동 / Shift: 달리기
- 클릭 또는 스페이스를 꾹 눌러 파워를 모으고 놓으면 슛 (하얀 막대 = 적정 파워, H로 끄기)
- 90초 동안 AI 수비를 따돌리고 득점 (3점 라인 밖에서 넣으면 2점, 안쪽은 1점)

## 구조 (온라인 대전 대비)
```
src/sim.js    순수 시뮬레이션. step(state, cmds, dt) — 렌더/DOM 의존 없음, 난수는 시드 고정
src/ai.js     AI 수비 → 명령(cmd) 생성
src/input.js  키보드/마우스 → 명령(cmd) 생성
src/view.js   Three.js 렌더링 (상태를 읽기만 함)
src/main.js   고정 타임스텝 루프: cmds = [input, ai] → sim.step
```
명령 형태: `{ mx, mz, aim, pitch, fire, sprint }`. 온라인에서는 `cmds[1]`을 상대 입력으로 교체하면 됩니다.

## 빌드
```bash
npm install
npm run build   # src/ → game.js
```

## 로드맵
1. ✅ Three.js 1인칭 + 락온 카메라, 이동, 일반 슛, AI 수비
2. 드리블 기술 (크로스오버 / 비하인드 백 / 비트윈 더 레그)
3. 슛 종류 (스텝백 / 페이드어웨이)
4. 수비 조작 (스틸 / 블록), 공수 교대
5. 온라인 대전 (WebRTC)
