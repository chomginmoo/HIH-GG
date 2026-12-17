# 블록 FPS

브라우저에서 바로 실행되는 블록 그래픽 1인칭 슈팅 게임. 설치 없이 크롬(크롬북 포함)에서 실행된다.

- 플레이: https://chomginmoo.github.io/HIH-GG/
- 현재 단계: 3단계 (첫 개인전 · 방 코드로 최대 8명)

## 친구와 하기
1. 한 명이 **방 만들기** → 화면 위에 5자리 코드가 나온다 (Esc 메뉴에서 코드·초대 링크 복사)
2. 친구는 **코드로 입장**에 코드를 넣거나, 초대 링크(`?r=코드`)를 연다
3. 서버 없이 브라우저끼리 직접 연결된다(P2P). 서로 찾을 때만 공개 Nostr 릴레이를 쓴다
4. 대기실에서 모두 [준비]를 누르면 방장이 목표 킬(10·25·40)과 제한 시간(5·8·10·15분)을 정해 시작한다
- 명중은 쏜 사람 화면 기준으로 판정하고 방장(호스트)이 검사해 체력에 반영한다 (죽은 사람·연사 간격·사거리·부활 무적 검사)
- 방장이 나가면 방이 끝난다 (방장 이어받기는 6단계)

## 구성
- `index.html`, `style.css` — 메뉴와 게임 화면
- `src/` — 게임 코드 (빌드 도구 없음, three.js는 jsDelivr에서 불러옴)
  - `config.js` 이동·몸 수치, `weapons.js` 총 수치, `classes.js` 클래스
  - `map.js` 창고 골목 맵, `player.js` 이동·충돌, `combat.js` 사격
  - `targets.js` 연습 과녁, `viewmodel.js` 1인칭 총, `hud.js` 화면 표시, `audio.js` 효과음
  - `host.js` 방장 전용 규칙(체력·점수·부활·경기 진행)
  - `net.js` 접속(Trystero, 위치는 순서·재전송 없는 채널로 초당 30번), `avatar.js` 다른 플레이어 캐릭터·50ms 보간
- `assets/guns/` — 총 모델 (GLB)
- `tools/obj2glb.mjs` — 총 모델 OBJ → GLB 변환기

## 출처
- 총 모델: Quaternius, Ultimate Gun Pack (CC0)
- 3D 라이브러리: three.js (MIT)
- 접속 라이브러리: Trystero (MIT)
