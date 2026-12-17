// 총 수치 (계획서 6장 표 그대로). 성격이 겹치는 총은 빼고 16종 + 칼만 쓴다.
// spread·recoil 은 각도(도) 단위. 수치는 모두 이 파일에서 고친다.
export const FALLOFF = {
  rifle: { start: 30, end: 45, min: 0.7 },
  smg: { start: 15, end: 25, min: 0.6 },
  smgShort: { start: 10, end: 20, min: 0.6 },   // 머신 피스톨: 10m부터 감소
  shotgun: { start: 8, end: 15, min: 0.2 },
  doubleBarrel: { start: 5, end: 15, min: 0.2 }, // 2연발: 5m부터 줄어 15m에서 20%
  pistol: { start: 20, end: 30, min: 0.7 },
  none: null,
};

// 종류별 퍼짐·반동. 돌격소총은 반동이 거의 없게 (1단계에서 맞춘 값)
const SP = {
  rifle: { hip: 0.9, ads: 0.12, move: 0.6, air: 0.2, crouchMul: 0.7, bloom: 0.12, bloomMax: 0.96, bloomDecay: 7 },
  smg: { hip: 1.1, ads: 0.28, move: 0.45, air: 0.2, crouchMul: 0.75, bloom: 0.1, bloomMax: 0.9, bloomDecay: 8 },
  heavy: { hip: 1.3, ads: 0.2, move: 0.8, air: 0.3, crouchMul: 0.7, bloom: 0.1, bloomMax: 1.1, bloomDecay: 6 },
  // 저격총: 조준경 없이 쏘면 크게 퍼지고, 조준경으로 보면 정확
  sniper: { hip: 4.5, ads: 0.0, move: 2.5, air: 3, crouchMul: 0.8, bloom: 0, bloomMax: 0, bloomDecay: 5 },
  shotgun: { hip: 0.4, ads: 0.2, move: 0.3, air: 0.3, crouchMul: 0.9, bloom: 0, bloomMax: 0, bloomDecay: 5 },
  pistol: { hip: 0.75, ads: 0.18, move: 0.4, air: 0.25, crouchMul: 0.8, bloom: 0.25, bloomMax: 1.0, bloomDecay: 6 },
  knife: { hip: 0, ads: 0, move: 0, air: 0, crouchMul: 1, bloom: 0, bloomMax: 0, bloomDecay: 1 },
};
const RC = {
  rifle: { up: 0.24, upVar: 0.06, side: 0.11, recover: 11, adsMul: 0.75, crouchMul: 0.85, kick: 1 },
  smg: { up: 0.17, upVar: 0.05, side: 0.12, recover: 12, adsMul: 0.75, crouchMul: 0.85, kick: 0.7 },
  // 중화기: 한 발이 센 대신 반동이 돌격소총의 2배쯤 (화면도 더 흔들림)
  heavy: { up: 0.5, upVar: 0.12, side: 0.26, recover: 8.5, adsMul: 0.8, crouchMul: 0.8, kick: 2.2 },
  sniper: { up: 2.6, upVar: 0.3, side: 0.35, recover: 7, adsMul: 0.7, crouchMul: 0.85, kick: 2.2 },
  shotgun: { up: 1.8, upVar: 0.25, side: 0.4, recover: 8, adsMul: 0.8, crouchMul: 0.85, kick: 2 },
  pistol: { up: 0.8, upVar: 0.15, side: 0.2, recover: 10, adsMul: 0.8, crouchMul: 0.9, kick: 1.2 },
  knife: { up: 0, upVar: 0, side: 0, recover: 10, adsMul: 1, crouchMul: 1, kick: 0 },
};
// 꺼내는 시간(초)
const DRAW = { rifle: 0.45, smg: 0.38, heavy: 0.6, sniper: 0.6, shotgun: 0.5, pistol: 0.3, knife: 0.25 };

// 공통 기본값을 채운 총 정의
function gun(key, o) {
  const cat = o.cat;
  const kind = { assault: 'rifle', breacher: 'smg', heavy: 'heavy', sniper: 'sniper', melee: 'shotgun', secondary: 'pistol', knife: 'knife' }[o.cls] || cat;
  return {
    key, kind,
    model: `assets/guns/${o.model || key}.glb`,
    auto: false, burst: null, pellets: 1, pelletSpread: 0, reloadEach: 0,
    adsZoom: 1.3, scope: 0, adsTime: 0.06, speedMul: 1, range: 300, silent: false,
    falloff: 'none', sound: 'rifle',
    ...o,
    model: `assets/guns/${o.model || key}.glb`, // o.model 은 파일 이름만 (경로를 덮어쓰지 않게 뒤에서 다시)
    spread: { ...SP[kind], ...(o.spread || {}) },
    recoil: { ...RC[kind], ...(o.recoil || {}) },
    draw: o.draw ?? DRAW[kind],
  };
}

export const WEAPONS = {
  // ── 돌격병: 돌격소총
  AssaultRifle_2: gun('AssaultRifle_2', { cls: 'assault', name: 'AK 표준형', body: 14, head: 28, rpm: 600, auto: true, mag: 30, reload: 2.2, falloff: 'rifle', note: '돌격병 기본 총' }),
  AssaultRifle2_2: gun('AssaultRifle2_2', { cls: 'assault', name: 'M4 표준형', body: 12, head: 24, rpm: 720, auto: true, mag: 30, reload: 2.0, falloff: 'rifle', note: '무난한 만능형', spread: { ads: 0.1 } }),
  AssaultRifle2_3: gun('AssaultRifle2_3', { cls: 'assault', name: 'M4 점사형', body: 17, head: 34, rpm: 900, burst: { n: 3, gap: 0.35 }, mag: 30, reload: 2.1, falloff: 'rifle', note: '3발 점사, 점사 사이 0.35초', recoil: { up: 0.3 } }),
  // ── 돌파병: 기관단총
  SubmachineGun_5: gun('SubmachineGun_5', { cls: 'breacher', name: 'PDW', body: 10, head: 20, rpm: 900, auto: true, mag: 40, reload: 2.0, falloff: 'smg', sound: 'smg', note: '돌파병 기본 총' }),
  SubmachineGun_4: gun('SubmachineGun_4', { cls: 'breacher', name: '머신 피스톨', body: 8, head: 16, rpm: 1100, auto: true, mag: 25, reload: 1.5, falloff: 'smgShort', speedMul: 1.2 / 1.1, sound: 'smg', note: '이동 120%, 10m부터 데미지 감소', spread: { hip: 1.25, ads: 0.35 } }),
  // ── 중화기병: 기관총 (모델: Ultimate Low Poly Guns 의 M249·PKM, CC-BY 4.0 TastyTony·Pichuliru)
  //    키 이름(Bullpup_1·3)은 저장된 장비·통신과 맞추려고 그대로 둠
  Bullpup_1: gun('Bullpup_1', { cls: 'heavy', model: 'M249', name: '대용량 기관총', body: 20, head: 40, rpm: 700, auto: true, mag: 100, reload: 4.5, falloff: 'rifle', sound: 'heavy', note: '중화기병 기본 총' }),
  Bullpup_3: gun('Bullpup_3', { cls: 'heavy', model: 'PKM', name: '중구경 기관총', body: 28, head: 56, rpm: 500, auto: true, mag: 60, reload: 4.0, falloff: 'rifle', sound: 'heavy', note: '한 발이 셈, 연사 느림', recoil: { up: 1.0, side: 0.38 } }),
  // 바주카포: 로켓이 날아가 터짐. 직격은 한 방, 폭발은 4m 안에서 가까울수록 셈 (쏜 사람도 다침)
  Bazooka: gun('Bazooka', { cls: 'heavy', name: '바주카포', body: 160, head: 160, rpm: 60, mag: 1, reload: 3.0, falloff: 'none', sound: 'rocket', speedMul: 0.92, maxHits: 8, rocket: { speed: 42, radius: 4, direct: 160, max: 83, min: 15, life: 5 }, note: '직격 한 방, 폭발 4m (나도 다침)', recoil: { up: 5, upVar: 0.8, side: 1.2, recover: 5, kick: 3 }, spread: { hip: 0.6, ads: 0.1, move: 0.6, air: 1.0 } }),
  // ── 저격수: 저격총 (오른쪽 클릭 = 조준경)
  SniperRifle_1: gun('SniperRifle_1', { cls: 'sniper', name: '볼트 저격총', body: 60, head: 200, rpm: 45, mag: 5, reload: 3.0, scope: 4, adsTime: 0.18, sound: 'sniper', cycle: 'bolt', note: '저격수 기본 총' }),
  SniperRifle_3: gun('SniperRifle_3', { cls: 'sniper', name: '대구경 저격총', body: 75, head: 250, rpm: 35, mag: 5, reload: 3.6, scope: 4, adsTime: 0.22, speedMul: 0.9, sound: 'sniper', cycle: 'bolt', note: '몸 한 방(100HP), 이동 90%', recoil: { up: 3.4, kick: 2.8 } }),
  SniperRifle_4: gun('SniperRifle_4', { cls: 'sniper', name: '반자동 저격총', body: 34, head: 110, rpm: 200, mag: 10, reload: 2.6, scope: 2, adsTime: 0.15, sound: 'sniper', note: '반자동, 조준경 2배', recoil: { up: 1.4, kick: 1.4 } }),
  // ── 근접전병: 산탄총 (한 발에 8알, 한 발씩 재장전)
  Shotgun_1: gun('Shotgun_1', { cls: 'melee', name: '펌프 산탄총', body: 9, head: 18, pellets: 8, pelletSpread: 4.2, rpm: 70, mag: 6, reloadEach: 0.5, falloff: 'shotgun', sound: 'shotgun', cycle: 'pump', note: '근접전병 기본 총' }),
  Shotgun_4: gun('Shotgun_4', { cls: 'melee', name: '반자동 산탄총', body: 7, head: 14, pellets: 8, pelletSpread: 4.8, rpm: 150, mag: 6, reloadEach: 0.45, falloff: 'shotgun', sound: 'shotgun', note: '연사 빠름', recoil: { up: 1.3 } }),
  Shotgun_SawedOff: gun('Shotgun_SawedOff', { cls: 'melee', name: '2연발 산탄총', body: 12, head: 24, pellets: 8, pelletSpread: 6, rpm: 240, mag: 2, reload: 2.0, falloff: 'doubleBarrel', sound: 'shotgun', note: '2발 연속, 8m 넘으면 약함', recoil: { up: 2.2 } }),
  // ── 보조 무기 (모든 클래스)
  Pistol_1: gun('Pistol_1', { cls: 'secondary', name: '표준 권총', body: 15, head: 30, rpm: 400, mag: 12, reload: 1.5, falloff: 'pistol', sound: 'pistol', note: '기본 보조 무기' }),
  Pistol_6: gun('Pistol_6', { cls: 'secondary', name: '자동 권총', body: 11, head: 22, rpm: 900, auto: true, mag: 20, reload: 1.6, falloff: 'pistol', sound: 'pistol', note: '자동 사격', recoil: { up: 0.22, side: 0.14 }, spread: { bloom: 0.1 } }),
  Revolver_3: gun('Revolver_3', { cls: 'secondary', name: '장총열 리볼버', body: 38, head: 76, rpm: 100, mag: 6, reload: 2.6, falloff: 'pistol', sound: 'revolver', note: '머리 한 방', recoil: { up: 2.0, kick: 1.8 }, draw: 0.35 }),
  // ── 칼 (3번): 2번 베면 처치, 들고 있으면 이동 115%
  Knife: gun('Knife', { cls: 'knife', name: '칼', body: 55, head: 55, rpm: 130, mag: 0, reload: 0, melee: true, range: 2.4, speedMul: 1.15, sound: 'swing', note: '2번 베면 처치, 이동 115%' }),
};

export const SECONDARIES = ['Pistol_1', 'Pistol_6', 'Revolver_3'];
export const KNIFE = 'Knife';
// 네트워크로 보낼 때 쓰는 번호 (순서를 바꾸지 말 것)
export const WEAPON_LIST = Object.keys(WEAPONS);

// 거리에 따른 데미지 배율
export function falloffMul(weapon, dist) {
  const f = FALLOFF[weapon.falloff];
  if (!f || dist <= f.start) return 1;
  if (dist >= f.end) return f.min;
  return 1 - (1 - f.min) * ((dist - f.start) / (f.end - f.start));
}

// 모두 맞혔을 때 100HP 처치에 드는 발수와 시간 (계획서 표와 같은지 시험용)
export function killStats(def, hp = 100) {
  const per = def.body * def.pellets;
  const n = Math.ceil(hp / per);
  if (def.melee) return { shots: n, time: (n - 1) * 60 / def.rpm };
  let t = 0;
  const iv = 60 / def.rpm;
  for (let i = 1; i < n; i++) {
    if (def.burst && i % def.burst.n === 0) t += def.burst.gap; else t += iv;
  }
  // 탄창이 모자라면 재장전 시간 포함
  if (def.mag && n > def.mag) t += def.reloadEach ? def.reloadEach * (n - def.mag) : def.reload;
  return { shots: n, time: t };
}
