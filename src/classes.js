import { SECONDARIES, KNIFE } from './weapons.js';
// 클래스 5종 (계획서 6장). 주무기는 클래스마다 정해진 것 중 하나, 보조 무기는 모두 같은 3종 중 하나, 3번은 칼
export const CLASSES = {
  assault: { name: '돌격병', hp: 100, speed: 1.0, desc: '돌격소총. 거리 가리지 않는 만능형', primary: ['AssaultRifle_2', 'AssaultRifle2_2', 'AssaultRifle2_3'] },
  breacher: { name: '돌파병', hp: 90, speed: 1.1, desc: '기관단총. 빠르게 파고드는 근거리형', primary: ['SubmachineGun_5', 'SubmachineGun_4'] },
  heavy: { name: '중화기병', hp: 150, speed: 0.85, desc: '대형 불펍·바주카포. 느리지만 오래 버팀', primary: ['Bullpup_1', 'Bullpup_3', 'Bazooka'] },
  sniper: { name: '저격수', hp: 90, speed: 1.0, desc: '저격총. 멀리서 한두 방', primary: ['SniperRifle_1', 'SniperRifle_3', 'SniperRifle_4'] },
  melee: { name: '근접전병', hp: 100, speed: 1.05, desc: '산탄총. 가까이서 한두 방', primary: ['Shotgun_1', 'Shotgun_4', 'Shotgun_SawedOff'] },
};
export const CLASS_LIST = Object.keys(CLASSES);

export const DEFAULT_LOADOUT = { c: 'assault', p: 'AssaultRifle_2', s: 'Pistol_1' };
// 받은 장비 조합이 규칙에 맞는지 확인하고, 틀린 부분은 기본값으로
export function cleanLoadout(lo) {
  const c = lo && CLASSES[lo.c] ? lo.c : DEFAULT_LOADOUT.c;
  const p = lo && CLASSES[c].primary.includes(lo.p) ? lo.p : CLASSES[c].primary[0];
  const s = lo && SECONDARIES.includes(lo.s) ? lo.s : SECONDARIES[0];
  return { c, p, s };
}
// 이 장비로 쓸 수 있는 무기 (주무기·보조·칼)
export const slotsOf = (lo) => [lo.p, lo.s, KNIFE];
