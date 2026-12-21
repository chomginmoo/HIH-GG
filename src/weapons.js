// 총 수치 (계획서 6장 표 그대로). 성격이 겹치는 총은 빼고 16종(바주카포 포함) + 칼만 쓴다.
// spread·recoil 은 각도(도) 단위. 수치는 모두 이 파일에서 고친다.
export const FALLOFF = {
  rifle: { start: 40, end: 60, min: 0.8 },
  longRifle: { start: 50, end: 75, min: 0.85 }, // M16A4: 긴 총열
  smg: { start: 25, end: 45, min: 0.75 },
  smgShort: { start: 25, end: 40, min: 0.7 },   // 스콜피온형: 25m부터 감소
  shotgun: { start: 10, end: 20, min: 0.3 },
  doubleBarrel: { start: 7, end: 18, min: 0.25 }, // 2연발: 7m부터 줄어 18m에서 25%
  pistol: { start: 25, end: 40, min: 0.8 },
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
    adsZoom: 1.3, scope: 0, adsTime: 0.06, speedMul: 1, fixedSpeed: o.cls === 'secondary' ? 1.1 : 0, range: 300, silent: false, // fixedSpeed: 클래스와 상관없는 이동 속도 (권총·칼)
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
  AssaultRifle_2: gun('AssaultRifle_2', { cls: 'assault', name: 'AKM', body: 14, head: 28, rpm: 600, auto: true, mag: 30, reload: 2.2, falloff: 'rifle', note: '7.62mm. 한 발이 세고 연사는 느림', recoil: { up: 0.28 } }),
  AssaultRifle2_2: gun('AssaultRifle2_2', { cls: 'assault', name: 'M4A1', body: 12, head: 24, rpm: 800, auto: true, mag: 30, reload: 2.0, falloff: 'rifle', note: '5.56mm. 연사 빠르고 반동 적음', spread: { ads: 0.1 }, recoil: { up: 0.21 } }),
  AssaultRifle2_3: gun('AssaultRifle2_3', { cls: 'assault', name: 'M16A4', body: 17, head: 34, rpm: 900, burst: { n: 3, gap: 0.33 }, mag: 30, reload: 2.1, falloff: 'longRifle', note: '5.56mm 3발 점사. 긴 총열이라 멀리서도 셈', recoil: { up: 0.3 } }),
  // ── 돌파병: 기관단총
  SubmachineGun_5: gun('SubmachineGun_5', { cls: 'breacher', name: 'MP5형', body: 15, head: 30, rpm: 900, auto: true, mag: 30, reload: 1.9, falloff: 'smg', sound: 'smg', note: '9mm 기관단총. 돌파병 기본 총' }),
  SubmachineGun_4: gun('SubmachineGun_4', { cls: 'breacher', name: '스콜피온형', body: 15, head: 30, rpm: 1100, auto: true, mag: 30, reload: 1.4, falloff: 'smgShort', speedMul: 1.2 / 1.1, sound: 'smg', note: '작은 탄 기관권총. 이동 120%, 25m부터 약해짐', spread: { hip: 1.25, ads: 0.35 } }),
  // ── 중화기병: 기관총 (모델: Ultimate Low Poly Guns 의 M249·PKM, CC-BY 4.0 TastyTony·Pichuliru)
  //    키 이름(Bullpup_1·3)은 저장된 장비·통신과 맞추려고 그대로 둠
  Bullpup_1: gun('Bullpup_1', { cls: 'heavy', model: 'M249', name: 'M249', body: 18, head: 36, rpm: 800, auto: true, mag: 100, reload: 4.5, falloff: 'rifle', sound: 'heavy', note: '5.56mm 100발. 중화기병 기본 총' }),
  Bullpup_3: gun('Bullpup_3', { cls: 'heavy', model: 'PKM', name: 'PKM', body: 21, head: 42, rpm: 650, auto: true, mag: 100, reload: 4.8, falloff: 'rifle', sound: 'heavy', note: '7.62mm 100발. 한 발이 세고 반동 큼', recoil: { up: 1.0, side: 0.38 } }),
  // 바주카포: 로켓이 날아가 터짐. 직격은 한 방, 폭발은 8m 안에서 가까울수록 셈 (쏜 사람도 다침)
  Bazooka: gun('Bazooka', { cls: 'heavy', name: '바주카포', body: 160, head: 160, rpm: 60, mag: 1, reload: 3.0, falloff: 'none', sound: 'rocket', maxHits: 8, rocket: { speed: 42, radius: 8, kill: 1.5, direct: 160, max: 90, min: 15, life: 5 }, note: '직격·1.5m 안 폭발은 한 방, 폭발 8m (나도 다침)', recoil: { up: 5, upVar: 0.8, side: 1.2, recover: 5, kick: 3 }, spread: { hip: 0.6, ads: 0.1, move: 0.6, air: 1.0 } }),
  // ── 저격수: 저격총 (오른쪽 클릭 = 조준경)
  SniperRifle_1: gun('SniperRifle_1', { cls: 'sniper', name: 'M24', body: 60, head: 200, rpm: 45, mag: 5, reload: 3.0, scope: 4, adsTime: 0.18, sound: 'sniper', cycle: 'bolt', note: '7.62mm 볼트식. 저격수 기본 총' }),
  SniperRifle_3: gun('SniperRifle_3', { cls: 'sniper', name: 'AWM', body: 100, head: 250, minRange: 20, rpm: 35, mag: 5, reload: 3.6, scope: 4, adsTime: 0.22, speedMul: 0.9, sound: 'sniper', cycle: 'bolt', note: '.338 대구경. 몸 한 방(100HP), 20m 안은 데미지 없음, 이동 90%', recoil: { up: 3.4, kick: 2.8 } }),
  SniperRifle_4: gun('SniperRifle_4', { cls: 'sniper', name: 'M110형', body: 34, head: 110, rpm: 200, mag: 10, reload: 2.6, scope: 2, adsTime: 0.15, sound: 'sniper', note: '7.62mm 반자동 지정사수 소총. 조준경 2배', recoil: { up: 1.4, kick: 1.4 } }),
  // ── 근접전병: 산탄총 (한 발에 8알). DP-12형은 두 발씩 쏘고 펌프질, 소드오프는 2발 한꺼번에 재장전
  // DP-12형: 위아래 총열 두 개 → 두 발을 빠르게(0.14초 간격) 쏜 뒤 펌프질(0.45초)
  Shotgun_DP: gun('Shotgun_DP', { cls: 'melee', model: 'Bullpup_3', name: 'DP-12형', body: 12, head: 24, pellets: 8, pelletSpread: 4.5, rpm: 430, pair: { pump: 0.45 }, mag: 10, reload: 3.0, falloff: 'shotgun', sound: 'shotgun', cycle: 'pump', note: '총열 두 개짜리 펌프 산탄총. 두 발 연달아 쏘고 펌프질' }),
  Shotgun_SawedOff: gun('Shotgun_SawedOff', { cls: 'melee', name: '소드오프', body: 20, head: 39, pellets: 8, pelletSpread: 9, rpm: 240, mag: 2, reload: 2.0, falloff: 'doubleBarrel', sound: 'shotgun', note: '총열 자른 2연발. 2발 연속, 7m 넘으면 약함', recoil: { up: 2.2 } }),
  // ── 보조 무기 (모든 클래스)
  Pistol_1: gun('Pistol_1', { cls: 'secondary', name: 'M1911', body: 20, head: 40, rpm: 380, mag: 9, reload: 1.6, falloff: 'pistol', sound: 'pistol', note: '.45구경. 가벼워서 들고 있으면 이동 110%' }),
  Pistol_6: gun('Pistol_6', { cls: 'secondary', name: '데저트 이글', body: 30, head: 95, rpm: 200, mag: 7, reload: 1.9, falloff: 'pistol', sound: 'revolver', fixedSpeed: 1.0, note: '.50 대구경 권총. 한 발이 세고 반동 큼', recoil: { up: 1.6, kick: 1.5 } }),
  Revolver_3: gun('Revolver_3', { cls: 'secondary', name: '파이슨', body: 38, head: 100, rpm: 100, mag: 6, reload: 2.6, falloff: 'pistol', sound: 'revolver', fixedSpeed: 1.0, note: '.357 리볼버. 머리 한 방', recoil: { up: 2.0, kick: 1.8 }, draw: 0.35 }),
  // ── 칼 (3번): 100 — 체력 100 이하는 한 번, 근접전병(120)·중화기병(150)은 두 번. 들고 있으면 이동 115%
  Knife: gun('Knife', { cls: 'knife', name: '칼', body: 100, head: 100, rpm: 130, mag: 0, reload: 0, melee: true, range: 2.4, fixedSpeed: 1.15, sound: 'swing', note: '한 번 베면 처치(근접전병·중화기병은 2번), 이동 115%' }),
};

export const SECONDARIES = ['Pistol_1', 'Pistol_6', 'Revolver_3'];
export const KNIFE = 'Knife';
// 네트워크로 보낼 때 쓰는 번호 (순서를 바꾸지 말 것)
export const WEAPON_LIST = Object.keys(WEAPONS);

// 거리에 따른 데미지 배율
export function falloffMul(weapon, dist) {
  // minRange: 이 거리 안에서는 데미지 없음 (AWM 근접 사용 막기)
  if (weapon.minRange && dist < weapon.minRange) return 0;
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

// 폭발 데미지: 직격은 R.direct, 몸이 폭발 중심에서 R.kill m 안이면 R.direct(즉사),
// 그 밖은 R.max → R.radius 끝에서 R.min 까지 줄어듦. 화면과 방장 판정이 같은 식을 쓴다
export function splashDamage(R, r, direct) {
  if (direct) return R.direct;
  if (!(r >= 0) || r > R.radius) return 0;
  const kill = R.kill || 0;
  if (r <= kill) return R.direct;
  return Math.round(R.max - (R.max - R.min) * ((r - kill) / (R.radius - kill)));
}
