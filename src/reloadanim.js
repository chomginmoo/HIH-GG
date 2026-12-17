// 재장전 동작 곡선 (1인칭 총 화면과 다른 사람 캐릭터가 같이 씀)
// 탄창이 따로 빠지는 모델이 아니라서, 총을 크게 기울이고 "툭" 치는 손맛으로 표현한다.
//   mag      소총·기관단총·기관총·반자동 저격총: 눕히고 → 탄창 뺌(툭) → 끼움(탁) → 장전 손잡이 당김
//   pistol   권총: 총구를 들어 손잡이 밑을 보이고 → 탄창 → 슬라이드 당김
//   revolver 리볼버: 반대로 젖혀 실린더 열고 → 총구 들어 탄피 털기 → 한 발씩 → 휙 닫기
//   bolt     볼트 저격총: 탄창 갈고 → 볼트 젖혀 당김
//   break    2연발 산탄총: 총열 꺾어 내림 → 탄피 튐 → 두 발 → 탁 닫기
//   tube     바주카포: 어깨에서 내려 눕히고 로켓을 밀어 넣기
//   shell    한 발씩 넣는 산탄총: 눕힌 채 한 발마다 밀어 넣기

export function reloadStyle(def) {
  if (!def || def.melee) return 'none';
  if (def.rocket) return 'tube';
  if (def.reloadEach) return 'shell';
  if (/Revolver/.test(def.key)) return 'revolver';
  if (def.kind === 'shotgun') return 'break';
  if (def.cycle === 'bolt') return 'bolt';
  if (def.kind === 'pistol') return 'pistol';
  return 'mag';
}

const g = (p, c, w) => Math.exp(-(((p - c) / w) ** 2));
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// p: 진행 0~1 (shell 은 한 발 안에서의 진행), 반환: 기울기(rad)·이동(m)·왼손 동작(0~1)
// roll + 는 총 윗면이 왼쪽으로, pitch + 는 총구가 위로, z + 는 몸 쪽으로
export function reloadPose(style, p, out = {}) {
  let roll = 0, pitch = 0, yaw = 0, x = 0, y = 0, z = 0, hand = 0, pull = 0;
  if (style === 'shell') {
    roll = 0.45; pitch = 0.08; yaw = 0.55; x = -0.09; y = 0.02;
    z = -g(p, 0.55, 0.1) * 0.035;          // 한 발 밀어 넣기
    y += g(p, 0.62, 0.07) * 0.012;
    hand = 0.5 + 0.5 * g(p, 0.5, 0.18);
  } else if (style !== 'none') {
    const hold = sm(0, 0.16, p) * (1 - sm(0.86, 1, p));
    if (style === 'mag' || style === 'bolt') {
      roll = hold * (style === 'bolt' ? 0.4 : 0.5); pitch = hold * 0.1; yaw = hold * 0.6; x = -hold * 0.1; y = hold * 0.025;
      y -= g(p, 0.2, 0.035) * 0.03; roll += g(p, 0.2, 0.05) * 0.1;        // 탄창 빼기 (툭)
      y += g(p, 0.56, 0.03) * 0.035; pitch += g(p, 0.56, 0.04) * 0.12;     // 새 탄창 끼우기 (탁)
      if (style === 'mag') {
        z += g(p, 0.83, 0.035) * 0.05; roll -= g(p, 0.83, 0.05) * 0.3; pitch += g(p, 0.83, 0.04) * 0.08; // 장전 손잡이
      } else {
        yaw += g(p, 0.8, 0.05) * 0.22; z += g(p, 0.85, 0.035) * 0.06; roll -= g(p, 0.8, 0.06) * 0.25;    // 볼트
      }
      hand = g(p, 0.24, 0.09) + 0.8 * g(p, 0.5, 0.08);
      pull = g(p, 0.83, 0.06);
    } else if (style === 'pistol') {
      roll = hold * 0.5; pitch = hold * 0.2; yaw = hold * 0.2; x = -hold * 0.08; y = hold * 0.02;
      y -= g(p, 0.22, 0.04) * 0.03;
      y += g(p, 0.56, 0.035) * 0.035; pitch += g(p, 0.56, 0.04) * 0.12;
      z += g(p, 0.84, 0.035) * 0.05; pitch -= g(p, 0.84, 0.04) * 0.12;     // 슬라이드
      hand = g(p, 0.26, 0.1) + 0.8 * g(p, 0.52, 0.08);
      pull = g(p, 0.84, 0.06);
    } else if (style === 'revolver') {
      const lift = sm(0.14, 0.24, p) * (1 - sm(0.36, 0.46, p));
      roll = -hold * 0.8; pitch = hold * 0.05 + lift * 0.6; yaw = hold * 0.15; x = -hold * 0.07; y = hold * 0.02;
      y -= g(p, 0.3, 0.03) * 0.03;                                            // 탄피 털기
      for (const c of [0.52, 0.6, 0.68]) y += g(p, c, 0.025) * 0.012;           // 한 발씩
      roll += g(p, 0.82, 0.04) * 0.7;                                         // 휙 닫기
      hand = g(p, 0.6, 0.14);
    } else if (style === 'tube') {
      // 바주카포: 어깨에서 내려 오른쪽으로 눕히고 로켓을 밀어 넣음 (쑥 → 탁). 화면 가운데는 가리지 않게
      roll = -hold * 0.55; pitch = hold * 0.12; yaw = -hold * 0.12; x = hold * 0.03; y = -hold * 0.1;
      z -= g(p, 0.45, 0.12) * 0.04;                                           // 밀어 넣는 동안
      y += g(p, 0.6, 0.03) * 0.03; pitch += g(p, 0.6, 0.04) * 0.12;          // 탁
      hand = sm(0.15, 0.3, p) * (1 - sm(0.55, 0.7, p));
    } else if (style === 'break') {
      roll = hold * 0.3; pitch = -hold * 0.6; yaw = hold * 0.18; x = -hold * 0.08; y = hold * 0.03;
      pitch += g(p, 0.28, 0.04) * 0.25;                                       // 탄피 튐
      y -= g(p, 0.48, 0.03) * 0.015 + g(p, 0.62, 0.03) * 0.015;               // 두 발
      pitch += g(p, 0.82, 0.04) * 0.6;                                        // 탁 닫기
      hand = g(p, 0.5, 0.14);
    }
  }
  out.roll = roll; out.pitch = pitch; out.yaw = yaw; out.x = x; out.y = y; out.z = z; out.hand = hand; out.pull = pull;
  return out;
}
