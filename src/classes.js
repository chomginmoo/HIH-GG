// 클래스 5종 (계획서 6장). 1단계에서는 돌격병만 쓴다.
export const CLASSES = {
  assault: { name: '돌격병', hp: 100, speed: 1.0, primary: ['AssaultRifle_2'] },
  breacher: { name: '돌파병', hp: 90, speed: 1.1, primary: [] },
  heavy: { name: '중화기병', hp: 150, speed: 0.85, primary: [] },
  sniper: { name: '저격수', hp: 90, speed: 1.0, primary: [] },
  melee: { name: '근접전병', hp: 100, speed: 1.05, primary: [] },
};
