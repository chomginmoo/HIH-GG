// 총 수치 (계획서 6장 표 그대로). 4단계에서 40종을 모두 채운다.
// spread·recoil 은 각도(도) 단위.
export const FALLOFF = {
  rifle: { start: 30, end: 45, min: 0.7 },
  smg: { start: 15, end: 25, min: 0.6 },
  shotgun: { start: 8, end: 15, min: 0.2 },
  doubleBarrel: { start: 5, end: 15, min: 0.2 }, // 2연발: 5m부터 줄어 15m에서 20%
  pistol: { start: 20, end: 30, min: 0.7 },
  none: null,
};

// 종류별 기본 반동·퍼짐. 돌격소총은 반동이 거의 없게 (4단계에서 다른 돌격소총 9종도 이것을 쓴다)
export const RIFLE_SPREAD = { hip: 0.9, ads: 0.12, move: 0.6, air: 0.2, crouchMul: 0.7, bloom: 0.12, bloomMax: 0.96, bloomDecay: 7 };
export const RIFLE_RECOIL = { up: 0.24, upVar: 0.06, side: 0.11, recover: 11, adsMul: 0.75, crouchMul: 0.85, kick: 1 };

export const WEAPONS = {
  AssaultRifle_2: {
    name: 'AK 표준형',
    model: 'assets/guns/AssaultRifle_2.glb',
    length: 0.88,
    body: 25, head: 50,
    rpm: 600,
    auto: true,
    mag: 30,
    reload: 2.2,
    falloff: 'rifle',
    adsZoom: 1.3,
    spread: { ...RIFLE_SPREAD },
    recoil: { ...RIFLE_RECOIL },
    sound: 'rifle',
  },
};

// 거리에 따른 데미지 배율
export function falloffMul(weapon, dist) {
  const f = FALLOFF[weapon.falloff];
  if (!f || dist <= f.start) return 1;
  if (dist >= f.end) return f.min;
  return 1 - (1 - f.min) * ((dist - f.start) / (f.end - f.start));
}
