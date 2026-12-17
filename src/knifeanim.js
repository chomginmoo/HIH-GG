// 칼 휘두르기 자세 (1인칭·다른 사람 캐릭터 공통)
// u: 0~1 진행, side: 1 = 오른쪽 위 → 왼쪽 아래로 베기, -1 = 왼쪽 → 오른쪽으로 되돌려 베기
// 값은 평소 자세에 더하는 양: 위치(x 오른쪽, y 위, z 뒤 m)와 회전(rx 칼끝 위, ry 칼끝 왼쪽, rz 손목 비틀기 rad)
// 단계: 힘 모으기(칼을 들어 젖힘) → 베기(빠르게 가로지름) → 따라가기(조금 더 나감) → 제자리
export const SWING_TIME = 0.42; // 초 (칼 연사 간격 0.46초보다 짧게)

const Z = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
const KEYS = {
  // 오른쪽 위에서 왼쪽 아래로
  1: [
    [0, Z],
    [0.16, { x: 0.02, y: 0.1, z: 0.02, rx: 0.85, ry: -0.35, rz: -0.55 }],   // 오른쪽 어깨 위로 들고 칼끝을 세워 젖힘
    [0.28, { x: -0.05, y: 0.04, z: -0.1, rx: 0.15, ry: 0.5, rz: 0.1 }],     // 앞으로 뻗으며 가운데를 지남
    [0.4, { x: -0.2, y: -0.01, z: -0.07, rx: -0.45, ry: 1.2, rz: 0.5 }],    // 왼쪽 아래까지 벰
    [0.55, { x: -0.23, y: -0.03, z: -0.04, rx: -0.55, ry: 1.32, rz: 0.58 }], // 힘이 남아 조금 더 나감
    [1, Z],
  ],
  // 되돌려 베기: 왼쪽 위에서 오른쪽 아래로 (손등 쪽으로)
  [-1]: [
    [0, Z],
    [0.16, { x: -0.12, y: 0.08, z: 0.0, rx: 0.6, ry: 0.9, rz: 0.65 }],
    [0.28, { x: -0.04, y: 0.02, z: -0.11, rx: 0.1, ry: 0.2, rz: 0.05 }],
    [0.4, { x: 0.06, y: -0.03, z: -0.08, rx: -0.4, ry: -0.55, rz: -0.5 }],
    [0.55, { x: 0.08, y: -0.05, z: -0.05, rx: -0.48, ry: -0.65, rz: -0.55 }],
    [1, Z],
  ],
};
// 구간마다 빠르기: 들 때는 빨리 들었다 멈칫, 벨 때는 점점 빨라졌다가 끝에서 감속, 돌아올 때는 부드럽게
const outQ = (t) => 1 - (1 - t) * (1 - t);
const inQ = (t) => t * t;
const inOutC = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const EASE = [outQ, inQ, outQ, outQ, inOutC];
const KEYS6 = ['x', 'y', 'z', 'rx', 'ry', 'rz'];

// hit: 무언가 벴으면 따라가는 동작이 짧아짐 (칼이 몸에 걸린 느낌)
export function swingPose(u, side = 1, hit = false, out = {}) {
  const K = KEYS[side < 0 ? -1 : 1];
  if (!(u > 0) || u >= 1) { for (const k of KEYS6) out[k] = 0; return out; }
  let i = 0;
  while (i < K.length - 2 && u > K[i + 1][0]) i++;
  const [t0, a0] = K[i], [t1, a1] = K[i + 1];
  let b = a1;
  // 맞혔으면 따라가기 자세를 벤 자리 쪽으로 당김
  if (hit && i + 1 === 4) b = mix(K[3][1], a1, 0.3);
  let a = a0;
  if (hit && i === 4) a = mix(K[3][1], a0, 0.3);
  const t = EASE[i]((u - t0) / (t1 - t0));
  for (const k of KEYS6) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}
function mix(a, b, t) { const o = {}; for (const k of KEYS6) o[k] = a[k] + (b[k] - a[k]) * t; return o; }

// 베는 순간(칼끝이 가장 빠른 구간) — 칼자국 잔상을 이 구간에만 그림
export const STRIKE = [0.16, 0.56];
// 칼날이 화면 가운데(조준점)를 지나는 순간 — 이때 데미지 판정
export const HIT_AT = 0.27;
