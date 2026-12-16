# 블록 FPS

브라우저에서 바로 실행되는 블록 그래픽 1인칭 슈팅 게임. 설치 없이 크롬(크롬북 포함)에서 실행된다.

- 플레이: https://chomginmoo.github.io/HIH-GG/
- 현재 단계: 2단계 (친구 접속 · 방 코드로 최대 8명)

## 친구와 하기
1. 한 명이 **방 만들기** → 화면 위에 5자리 코드가 나온다 (Esc 메뉴에서 코드·초대 링크 복사)
2. 친구는 **코드로 입장**에 코드를 넣거나, 초대 링크(`?r=코드`)를 연다
3. 서버 없이 브라우저끼리 직접 연결된다(P2P). 서로 찾을 때만 공개 Nostr 릴레이를 쓴다
- 2단계에서는 서로 보이고 움직임·사격 효과가 보이지만, 데미지·점수는 3단계에서 열린다

## 구성
- `index.html`, `style.css` — 메뉴와 게임 화면
- `src/` — 게임 코드 (빌드 도구 없음, three.js는 jsDelivr에서 불러옴)
  - `config.js` 이동·몸 수치, `weapons.js` 총 수치, `classes.js` 클래스
  - `map.js` 창고 골목 맵, `player.js` 이동·충돌, `combat.js` 사격
  - `targets.js` 연습 과녁, `viewmodel.js` 1인칭 총, `hud.js` 화면 표시, `audio.js` 효과음
  - `net.js` 접속(Trystero, 위치는 순서·재전송 없는 채널로 초당 30번), `avatar.js` 다른 플레이어 캐릭터·50ms 보간
- `assets/guns/` — 총 모델 (GLB)
- `tools/obj2glb.mjs` — 총 모델 OBJ → GLB 변환기

## 출처
- 총 모델: Quaternius, Ultimate Gun Pack (CC0)
- 3D 라이브러리: three.js (MIT)
- 접속 라이브러리: Trystero (MIT)
