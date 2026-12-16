# 블록 FPS

브라우저에서 바로 실행되는 블록 그래픽 1인칭 슈팅 게임. 설치 없이 크롬(크롬북 포함)에서 실행된다.

- 플레이: https://chomginmoo.github.io/HIH-GG/
- 현재 단계: 1단계 (혼자 뛰어다니며 쏘기 · 연습장)

## 구성
- `index.html`, `style.css` — 메뉴와 게임 화면
- `src/` — 게임 코드 (빌드 도구 없음, three.js는 jsDelivr에서 불러옴)
  - `config.js` 이동·몸 수치, `weapons.js` 총 수치, `classes.js` 클래스
  - `map.js` 창고 골목 맵, `player.js` 이동·충돌, `combat.js` 사격
  - `targets.js` 연습 과녁, `viewmodel.js` 1인칭 총, `hud.js` 화면 표시, `audio.js` 효과음
- `assets/guns/` — 총 모델 (GLB)
- `tools/obj2glb.mjs` — 총 모델 OBJ → GLB 변환기

## 출처
- 총 모델: Quaternius, Ultimate Gun Pack (CC0)
- 3D 라이브러리: three.js (MIT)
