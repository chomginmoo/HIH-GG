// 두 번째 맵: 눈 덮인 마을 (계획서 8장). 좌표: x 0→120 (서→동), z 0→90 (북→남), y 위. 1 = 1m.
// 근접전 위주: 집 15채(단층집 5·2층집 7·상점 3, 그중 3채는 잠김), 여관·교회·제재소·기차역(+객차 2량),
// 북쪽 얼어붙은 강(돌다리 2개, 미끄러움), 남서쪽 숲, 가운데 동쪽 광장, 지하 통로(깊이 -4m, 폭 2.5m).
// 건물은 2층까지, 2층 건물은 천장 해치 사다리로 지붕에 올라감. 점프대·구름다리 없음.
import { Builder, MATS, tint, finishWorld, darkIn, rail, ladder, crate, barrel } from './map.js';

// ── 색
const WALLS = [0xc8553d, 0x3f6e8c, 0x5e8c5a, 0xd9b44a, 0xe8dcc8, 0x8c6a4f, 0x9fb4c0, 0xb86f8a];
const ROOFS = [0x6b3a2e, 0x3d4a5c, 0x4f5a3a, 0x7a2f2f, 0x5c5048, 0x2f3b45];
const K = {
  trim: tint(0xf2efe6), dark: tint(0x4a4440), wood: tint(0x8a5a36), iron: tint(0x3a3e44),
  rail: tint(0x5a4632), lamp: tint(0x2e3236), red: tint(0xb03a2e), green: tint(0x3f6e4a),
  car: tint(0x7a2a28), car2: tint(0x2f5a4a), stone: tint(0xd8d2c6),
};

// ── 로컬 좌표 틀: 집을 0·90·180·270도 돌려 놓기. 로컬 (0,0)~(w,d), 돌리면 바닥 크기가 d×w 가 됨
function frame(B, ox, oz, w, d, rot) {
  const T = (x, z) => (rot === 0 ? [ox + x, oz + z] : rot === 1 ? [ox + d - z, oz + x] : rot === 2 ? [ox + w - x, oz + d - z] : [ox + z, oz + w - x]);
  const N = (nx, nz) => (rot === 0 ? [nx, nz] : rot === 1 ? [-nz, nx] : rot === 2 ? [-nx, -nz] : [nz, -nx]);
  const rect = (x0, z0, x1, z1) => {
    const a = T(x0, z0), b = T(x1, z1);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  };
  const F = {
    T, N, rect,
    box(x0, y0, z0, x1, y1, z1, mat, opt) { const r = rect(x0, z0, x1, z1); B.box(r[0], y0, r[1], r[2], y1, r[3], mat, opt); },
    flat(x0, z0, x1, z1, y, mat, opt) { const r = rect(x0, z0, x1, z1); B.flat(r[0], r[1], r[2], r[3], y, mat, opt); },
    // 로컬 axis 방향 벽 (a0~a1 길이, t0~t1 두께). holes: [{a, b, y0, y1}] (로컬)
    wall(axis, a0, a1, t0, t1, y0, y1, mat, holes = [], opt = {}) {
      const r = axis === 'x' ? rect(a0, t0, a1, t1) : rect(t0, a0, t1, a1);
      const wx = (axis === 'x') === (rot % 2 === 0); // 세상에서 x 방향 벽?
      const hs = holes.map((h) => {
        const q = axis === 'x' ? rect(h.a, t0, h.b, t1) : rect(t0, h.a, t1, h.b);
        return { a: wx ? q[0] : q[1], b: wx ? q[2] : q[3], y0: h.y0, y1: h.y1 };
      });
      if (wx) B.wall('x', r[0], r[2], r[1], r[3], y0, y1, mat, hs, opt);
      else B.wall('z', r[1], r[3], r[0], r[2], y0, y1, mat, hs, opt);
    },
    // 로컬 axis 'x' 면(x = c 평면, z a0~a1) 또는 'z' 면에 붙이는 그림. dir: 면이 보는 쪽
    decal(axis, c, a0, a1, y0, y1, dir, mat, opt) {
      const p0 = axis === 'x' ? T(c, a0) : T(a0, c), p1 = axis === 'x' ? T(c, a1) : T(a1, c);
      const n = axis === 'x' ? N(dir, 0) : N(0, dir);
      if (n[0] !== 0) B.decal('x', p0[0], Math.min(p0[1], p1[1]), Math.max(p0[1], p1[1]), y0, y1, n[0], mat, opt);
      else B.decal('z', p0[1], Math.min(p0[0], p1[0]), Math.max(p0[0], p1[0]), y0, y1, n[1], mat, opt);
    },
    // 계단: 로컬 axis 방향으로 dir 쪽으로 올라감 (한 칸 0.25m)
    stairs(axis, dir, a0, w0, w1, y0, n, tread, mat, opt = {}) {
      for (let i = 0; i < n; i++) {
        const s0 = a0 + dir * i * tread, s1 = a0 + dir * (i + 1) * tread, top = y0 + (i + 1) * 0.25;
        if (axis === 'x') F.box(Math.min(s0, s1), y0, w0, Math.max(s0, s1), top, w1, mat, opt);
        else F.box(w0, y0, Math.min(s0, s1), w1, top, Math.max(s0, s1), mat, opt);
      }
    },
    rail(axis, a0, a1, c, y, opt) {
      const p0 = axis === 'x' ? T(a0, c) : T(c, a0), p1 = axis === 'x' ? T(a1, c) : T(c, a1);
      if (Math.abs(p0[1] - p1[1]) < 1e-6) rail(B, 'x', Math.min(p0[0], p1[0]), Math.max(p0[0], p1[0]), p0[1], y, opt);
      else rail(B, 'z', Math.min(p0[1], p1[1]), Math.max(p0[1], p1[1]), p0[0], y, opt);
    },
  };
  return F;
}

// 로컬 상자에서 h(로컬 [x0, z0, x1, z1]) 부분을 뺀 나머지만 (최대 4조각)
function cutBox(F, x0, y0, z0, x1, y1, z1, mat, opt, h) {
  if (!h || h[2] <= x0 || h[0] >= x1 || h[3] <= z0 || h[1] >= z1) { F.box(x0, y0, z0, x1, y1, z1, mat, opt); return; }
  const za = Math.max(z0, h[1]), zb = Math.min(z1, h[3]);
  if (h[1] - z0 > 1e-3) F.box(x0, y0, z0, x1, y1, h[1], mat, opt);
  if (z1 - h[3] > 1e-3) F.box(x0, y0, h[3], x1, y1, z1, mat, opt);
  if (h[0] - x0 > 1e-3) F.box(x0, y0, za, h[0], y1, zb, mat, opt);
  if (x1 - h[2] > 1e-3) F.box(h[2], y0, za, x1, y1, zb, mat, opt);
}
// 지붕 해치: 2층 천장에서 지붕으로 나가는 구멍 (로컬 x hx~hx+1, z 0.45~1.45) + 사다리.
// 구멍 위 지붕 단(0~2단)을 비우고, 사다리 꼭대기에서 남쪽(로컬 +z) 3단째 위로 올라섬
const HATCH = (hx) => [hx, 0.45, hx + 1.0, 1.45];
function roofHatch(B, F, h, floorY, roofY) {
  const cx = (h[0] + h[2]) / 2, p = F.T(cx, h[3]), n = F.N(0, -1);
  const face = n[0] > 0 ? '+x' : n[0] < 0 ? '-x' : n[1] > 0 ? '+z' : '-z';
  ladder(B, { x: p[0], z: p[1], y0: floorY, y1: roofY + 1.2, face, t: K.dark });
  // 사다리 뒤 받침판 (바닥~천장): 오를 때 몸이 사다리 너머로 밀려 나가지 않게
  F.box(h[0], floorY, h[3], h[2], roofY, h[3] + 0.08, 'wood', { tint: K.wood });
  // 천장 구멍 테두리
  const o = { collide: false, tint: K.dark, noAo: true };
  F.box(h[0] - 0.08, roofY - 0.28, h[1] - 0.08, h[2] + 0.08, roofY - 0.2, h[1], 'wood', o);
  F.box(h[0] - 0.08, roofY - 0.28, h[3], h[2] + 0.08, roofY - 0.2, h[3] + 0.08, 'wood', o);
  F.box(h[0] - 0.08, roofY - 0.28, h[1], h[0], roofY - 0.2, h[3], 'wood', o);
  F.box(h[2], roofY - 0.28, h[1], h[2] + 0.08, roofY - 0.2, h[3], 'wood', o);
  // 열어 둔 뚜껑 (지붕 위, 보기만)
  F.box(h[0], roofY + 0.3, h[1] - 0.06, h[2], roofY + 1.3, h[1], 'wood', { collide: false, tint: K.wood });
}

// 계단식 박공지붕 (보기 + 충돌). 로컬 x 방향이 용마루. y0 에서 시작, 단마다 0.3m 오르고 0.8m 안으로
// hatch: 지붕 해치 구멍 (로컬 [x0, z0, x1, z1]) — 그 자리의 단을 비움
function gable(F, w, d, y0, roofT, snowy, hatch) {
  const steps = Math.ceil((d / 2 + 0.3) / 0.8);
  for (let i = 0; i < steps; i++) {
    const z0 = -0.35 + i * 0.8, z1 = d + 0.35 - i * 0.8;
    if (z1 - z0 < 0.4) break;
    const ya = y0 + i * 0.3, yb = ya + 0.3;
    cutBox(F, -0.35, ya, z0, w + 0.35, yb, z1, 'shingle', { tint: roofT, noAo: true }, hatch);
    // 단마다 앞뒤로 쌓인 눈 (집마다 모양을 조금씩 다르게)
    if (snowy[i % snowy.length]) {
      const sw = Math.min(0.8, (z1 - z0) / 2);
      cutBox(F, -0.3, yb, z0 + 0.02, w + 0.3, yb + 0.1, z0 + sw, 'drift', { collide: false, noAo: true }, hatch);
      cutBox(F, -0.3, yb, z1 - sw, w + 0.3, yb + 0.1, z1 - 0.02, 'drift', { collide: false, noAo: true }, hatch);
    }
  }
  // 굴뚝
  F.box(w * 0.7, y0, d * 0.25, w * 0.7 + 0.7, y0 + steps * 0.3 + 0.9, d * 0.25 + 0.7, 'stone', { noAo: true });
  F.box(w * 0.7 - 0.05, y0 + steps * 0.3 + 0.9, d * 0.25 - 0.05, w * 0.7 + 0.75, y0 + steps * 0.3 + 1.0, d * 0.25 + 0.75, 'drift', { collide: false });
}

// 창문 구멍 (1층은 점프로 넘을 수 있게 창턱 0.6m, 위 2.6m)
// 창문 (예전 1.2m 폭에서 양쪽 0.2m 씩 넓힘). 2층 창문도 창턱 0.6m 라 점프로 넘어 뛰어내릴 수 있음
const WIN1 = (a) => ({ a: a - 0.2, b: a + 1.4, y0: 0.6, y1: 2.7 });
const WIN2 = (a, f = 3.5) => ({ a: a - 0.2, b: a + 1.4, y0: f + 0.6, y1: f + 2.6 });
const DOOR = (a, w = 1.2) => ({ a, b: a + w, y0: 0, y1: 2.3 });
const WT = 0.25; // 벽 두께

// 잠긴 집: 구멍 대신 그림 (엄폐물)
function lockedWalls(F, w, d, h, wallT, wins) {
  F.box(0, 0, 0, w, h, d, 'timber', { tint: wallT });
  for (const [axis, c, dir, a, y0, y1, mat] of wins) {
    if (mat === 'window') F.decal(axis, c, a - 0.2, a + 1.4, y0 > 3 ? y0 - 0.3 : y0 - 0.2, y0 > 3 ? y1 + 0.4 : y1 + 0.5, dir, mat);
    else F.decal(axis, c, a, a + 1.2, y0, y1, dir, mat);
  }
}

// 집 기본형 ① 단층집 8×8m, 높이 약 4m: 방 2칸, 창문 4개, 문 2개
function cottage(B, ox, oz, rot, look) {
  const w = 8, d = 8, H = 3.0;
  const F = frame(B, ox, oz, w, d, rot);
  const o = { tint: look.wall };
  if (look.locked) {
    lockedWalls(F, w, d, H, look.wall, [
      ['z', 0, -1, 2, 0.8, 2.2, 'window'], ['z', 0, -1, 5, 0.8, 2.2, 'window'],
      ['z', d, 1, 1.2, 0, 2.3, 'door'], ['z', d, 1, 5, 0.8, 2.2, 'window'],
      ['x', 0, -1, 3, 0.8, 2.2, 'window'], ['x', w, 1, 5.5, 0, 2.3, 'door'],
    ]);
  } else {
    F.wall('x', 0, w, 0, WT, 0, H, 'timber', [WIN1(2), WIN1(5)], o);
    F.wall('x', 0, w, d - WT, d, 0, H, 'timber', [DOOR(1.2), WIN1(5)], o);
    F.wall('z', WT, d - WT, 0, WT, 0, H, 'timber', [WIN1(3)], o);
    F.wall('z', WT, d - WT, w - WT, w, 0, H, 'timber', [DOOR(5.5)], o);
    // 가운데 칸막이 (문틀만)
    F.wall('z', WT, d - WT, 3.92, 4.08, 0, H, 'timber', [DOOR(3, 1.1)], { tint: K.trim, noTrim: true });
    F.flat(WT, WT, w - WT, d - WT, 0.01, 'floor');
    F.box(WT, H - 0.2, WT, w - WT, H, d - WT, 'timber', { tint: K.trim, collide: false, under: true });
    // 가구: 침대·식탁·찬장 (엄폐물)
    F.box(0.4, 0, 0.4, 2.3, 0.55, 2.4, 'wood');
    F.box(0.4, 0.55, 0.4, 2.3, 0.75, 0.8, 'wood', { tint: K.trim, collide: false });
    F.box(5.2, 0, 3.2, 6.6, 0.8, 4.4, 'wood');
    F.box(6.9, 0, 0.35, 7.7, 1.8, 1.6, 'wood', { tint: K.wood });
    F.flat(1, 4.6, 3.2, 6.8, 0.02, 'rug');
  }
  gable(F, w, d, H, look.roof, look.snowy);
  return F.rect(0, 0, w, d);
}

// 집 기본형 ② 2층집 8×8m, 높이 약 7m: 1층 거실·부엌, 2층 침실 2칸, 계단 1개
function house2(B, ox, oz, rot, look) {
  const w = 8, d = 8, F1 = 3.5, H = 6.4;
  const F = frame(B, ox, oz, w, d, rot);
  const o = { tint: look.wall };
  if (look.locked) {
    lockedWalls(F, w, d, H, look.wall, [
      ['z', 0, -1, 1.5, 0.8, 2.2, 'window'], ['z', 0, -1, 4.5, 4.4, 5.6, 'window'],
      ['z', d, 1, 1.2, 0, 2.3, 'door'], ['z', d, 1, 3.6, 0.8, 2.2, 'window'], ['z', d, 1, 3.6, 4.4, 5.6, 'window'],
      ['x', 0, -1, 3, 0.8, 2.2, 'window'], ['x', 0, -1, 5.3, 4.4, 5.6, 'window'],
    ]);
    gable(F, w, d, H, look.roof, look.snowy);
    return F.rect(0, 0, w, d);
  }
  // 바깥벽: 1층 + 2층 창문
  F.wall('x', 0, w, 0, WT, 0, H, 'timber', [WIN1(1.5), DOOR(4.5), WIN2(1.5), WIN2(4.5)], o);
  F.wall('x', 0, w, d - WT, d, 0, H, 'timber', [DOOR(1.2), WIN1(3.6), WIN2(1.2), WIN2(3.6)], o);
  F.wall('z', WT, d - WT, 0, WT, 0, H, 'timber', [WIN1(3), WIN1(5.5), WIN2(1.5), WIN2(5.3)], o);
  F.wall('z', WT, d - WT, w - WT, w, 0, H, 'timber', [WIN2(1)], o);
  // 층 띠
  F.box(-0.06, F1 - 0.2, -0.06, w + 0.06, F1, d + 0.06, 'timber', { tint: K.trim, collide: false, noAo: true, skip: 'pyny' });
  // 2층 바닥 (계단 구멍 x 6.75~7.75, z 2.7~6.9)
  const hole = F.rect(6.75, 2.7, w - WT, 6.9);
  const fl = F.rect(WT, WT, w - WT, d - WT);
  B.slab(fl[0], fl[1], fl[2], fl[3], F1 - 0.2, F1, 'floor', [hole], { under: true });
  // 계단: 동쪽 벽을 따라 남(z 6.9) → 북(z 2.7) 으로 올라감 (아래 0.85m 는 디딤 자리)
  F.stairs('z', -1, 6.9, 6.75, w - WT, 0, 14, 0.3, 'floor');
  F.rail('z', 2.7, 6.9, 6.75, F1, { tint: K.wood });
  // 1층: 부엌 칸막이(반쯤), 식탁, 난로
  F.wall('z', WT, 3.6, 4.42, 4.58, 0, F1 - 0.2, 'timber', [], { tint: K.trim, noTrim: true });
  F.box(0.4, 0, 0.35, 3.0, 0.9, 1.0, 'wood', { tint: K.wood });       // 부엌 조리대
  F.box(1.6, 0, 4.4, 3.4, 0.8, 5.6, 'wood');                          // 식탁
  F.box(5.0, 0, 0.35, 6.2, 1.1, 1.1, 'stone');                        // 난로
  F.flat(0.6, 5.8, 3.6, 7.5, 0.02, 'rug');
  F.flat(WT, WT, w - WT, d - WT, 0.01, 'floor');
  // 2층: 침실 2칸 (칸막이 z 4, 동쪽 x 5~6.75 는 트여 있음)
  F.wall('x', WT, 5.0, 3.92, 4.08, F1, H, 'timber', [], { tint: K.trim, noTrim: true });
  F.box(0.4, F1, 0.4, 2.4, F1 + 0.55, 2.6, 'wood');                    // 침대
  F.box(0.4, F1, 5.2, 2.4, F1 + 0.55, 7.4, 'wood');
  F.box(3.8, F1, 6.9, 5.0, F1 + 1.6, 7.7, 'wood', { tint: K.wood });  // 옷장
  const hatch = HATCH(3.0);
  cutBox(F, WT, H - 0.2, WT, w - WT, H, d - WT, 'timber', { tint: K.trim, collide: false, under: true }, hatch);
  roofHatch(B, F, hatch, F1, H);
  gable(F, w, d, H, look.roof, look.snowy, hatch);
  return F.rect(0, 0, w, d);
}

// 집 기본형 ③ 상점 7×9m, 높이 약 7m: 1층 가게(진열대 엄폐), 2층 창고, 뒷문. 정면은 로컬 남쪽(z 9)
function shop(B, ox, oz, rot, look) {
  const w = 7, d = 9, F1 = 3.5, H = 6.4;
  const F = frame(B, ox, oz, w, d, rot);
  const o = { tint: look.wall };
  if (look.locked) {
    lockedWalls(F, w, d, H, look.wall, [
      ['z', d, 1, 0.8, 0.8, 2.2, 'window'], ['z', d, 1, 3, 0, 2.3, 'door'], ['z', d, 1, 5, 0.8, 2.2, 'window'],
      ['z', d, 1, 1, 4.4, 5.6, 'window'], ['z', d, 1, 4.8, 4.4, 5.6, 'window'],
      ['x', w, 1, 3, 0.8, 2.2, 'window'], ['z', 0, -1, 4, 0, 2.3, 'door'],
    ]);
  } else {
    F.wall('x', 0, w, d - WT, d, 0, H, 'timber', [WIN1(0.8), DOOR(3), WIN1(5), WIN2(1), WIN2(4.8)], o);
    F.wall('x', 0, w, 0, WT, 0, H, 'timber', [DOOR(4), WIN2(2)], o);                 // 뒷문
    F.wall('z', WT, d - WT, w - WT, w, 0, H, 'timber', [WIN1(3), WIN2(2), WIN2(6)], o);
    F.wall('z', WT, d - WT, 0, WT, 0, H, 'timber', [WIN2(6.5)], o);
    F.box(-0.06, F1 - 0.2, -0.06, w + 0.06, F1, d + 0.06, 'timber', { tint: K.trim, collide: false, noAo: true, skip: 'pyny' });
    // 2층 바닥 (계단 구멍: 서쪽 벽 따라 z 1 → 5.2)
    const hole = F.rect(WT, 1.0, 1.25, 5.2);
    const fl = F.rect(WT, WT, w - WT, d - WT);
    B.slab(fl[0], fl[1], fl[2], fl[3], F1 - 0.2, F1, 'floor', [hole], { under: true });
    F.stairs('z', 1, 1.0, WT, 1.25, 0, 14, 0.3, 'floor');
    F.rail('z', 1.0, 5.2, 1.25, F1, { tint: K.wood });
    F.rail('x', WT, 1.25, 5.2, F1, { tint: K.wood });
    // 1층 가게: 진열대 2줄(1.4m) + 계산대
    F.box(2.2, 0, 2.2, 2.8, 1.4, 6.2, 'wood', { tint: K.wood });
    F.box(4.4, 0, 2.2, 5.0, 1.4, 6.2, 'wood', { tint: K.wood });
    for (const x of [2.15, 4.35]) for (const y of [0.5, 1.0]) F.box(x, y, 2.3, x + 0.7, y + 0.06, 6.1, 'wood', { collide: false });
    F.box(5.6, 0, 6.6, 6.75, 1.05, 8.4, 'wood');
    F.flat(WT, WT, w - WT, d - WT, 0.01, 'floor');
    // 2층 창고: 상자 더미
    const c0 = F.rect(2.0, 0.5, 3.0, 1.5); crate(B, c0[0], c0[1], F1);
    const c1 = F.rect(4.5, 0.5, 5.5, 1.5), c2 = F.rect(5.6, 0.5, 6.6, 1.5), c3 = F.rect(5.6, 0.5, 6.6, 1.5);
    crate(B, c1[0], c1[1], F1); crate(B, c2[0], c2[1], F1); crate(B, c3[0], c3[1], F1 + 1);
    const c4 = F.rect(3.0, 7.0, 4.0, 8.0); crate(B, c4[0], c4[1], F1);
    const b1 = F.rect(5.8, 7.2, 6.4, 7.8); barrel(B, b1[0], b1[1], F1, K.green);
    look.hatch = HATCH(3.1);
    cutBox(F, WT, H - 0.2, WT, w - WT, H, d - WT, 'timber', { tint: K.trim, collide: false, under: true }, look.hatch);
    roofHatch(B, F, look.hatch, F1, H);
    // 간판
    F.box(1.5, 2.75, d + 0.02, 5.5, 3.25, d + 0.12, 'wood', { tint: K.red, collide: false });
  }
  gable(F, w, d, H, look.roof, look.snowy, look.hatch);
  return F.rect(0, 0, w, d);
}


// ── 큰 건물 (돌리지 않음, 세상 좌표)
const W1 = (a, b = a + 1.2) => ({ a: a - 0.2, b: b + 0.2, y0: 0.6, y1: 2.7 });
const W2 = (a, f = 3.5) => ({ a: a - 0.2, b: a + 1.4, y0: f + 0.6, y1: f + 2.6 });
const DR = (a, b, h = 2.4) => ({ a, b, y0: 0, y1: h });

// 여관 x 44~62, z 14~30 (18×16m): 1층 식당·바, 2층 트인 방, 지하 저장고(통로 입구)
function inn(B) {
  const x0 = 44, x1 = 62, z0 = 14, z1 = 30, F1 = 3.5, H = 7.0;
  const st = { tint: K.stone }, tb = { tint: tint(0x6e4a32) };
  // 1층 돌벽, 2층 판자벽
  B.wall('x', x0, x1, z0, z0 + 0.3, 0, F1, 'stone', [W1(47), W1(53), W1(58)], st);
  B.wall('x', x0, x1, z1 - 0.3, z1, 0, F1, 'stone', [DR(46, 47.8), W1(55), W1(58.5)], st);
  B.wall('z', z0 + 0.3, z1 - 0.3, x0, x0 + 0.3, 0, F1, 'stone', [W1(16), DR(20, 21.2), W1(25.5)], st);
  B.wall('z', z0 + 0.3, z1 - 0.3, x1 - 0.3, x1, 0, F1, 'stone', [W1(16), W1(20)], st);
  B.wall('x', x0, x1, z0, z0 + 0.3, F1, H, 'timber', [W2(46.5), W2(52), W2(57.5)], tb);
  B.wall('x', x0, x1, z1 - 0.3, z1, F1, H, 'timber', [W2(46.5), W2(52), W2(57.5)], tb);
  B.wall('z', z0 + 0.3, z1 - 0.3, x0, x0 + 0.3, F1, H, 'timber', [W2(17), W2(26)], tb);
  B.wall('z', z0 + 0.3, z1 - 0.3, x1 - 0.3, x1, F1, H, 'timber', [W2(17), W2(21.5)], tb);
  B.box(x0 - 0.1, F1 - 0.15, z0 - 0.1, x1 + 0.1, F1 + 0.1, z1 + 0.1, 'timber', { tint: K.trim, collide: false, skip: 'pyny', noAo: true });
  // 2층 바닥: 계단 구멍 (동쪽 벽 x 60.5~61.7, z 24.3~28.5)
  B.slab(x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3, F1 - 0.2, F1, 'floor', [[60.5, 24.3, 61.7, 28.5]], { under: true });
  B.stairs('z', -1, 28.5, 60.5, 61.7, 0, 14, 0.3, 'floor');
  // 1층: 바 테이블·식탁·벽난로
  B.box(46, 0, 15.8, 55, 1.1, 16.6, 'wood', { tint: tint(0x5a3a26) });
  B.box(45.9, 1.1, 15.7, 55.1, 1.18, 16.7, 'wood');
  for (let x = 46.5; x < 55; x += 1.6) B.box(x, 1.2, 14.35, x + 0.25, 1.45, 14.6, 'glass', { collide: false });
  B.box(44.3, 1.4, 14.3, 55, 1.48, 14.7, 'wood', { collide: false });
  for (const [x, z] of [[47, 19], [56, 19], [56, 23], [47.5, 26.5], [57, 27]]) {
    B.box(x, 0, z, x + 1.4, 0.78, z + 1.4, 'wood');
    B.box(x - 0.6, 0, z + 0.45, x - 0.1, 0.45, z + 0.95, 'wood', { tint: K.wood });
    B.box(x + 1.5, 0, z + 0.45, x + 2.0, 0.45, z + 0.95, 'wood', { tint: K.wood });
  }
  B.box(x1 - 1.1, 0, 17.6, x1 - 0.3, 1.3, 19.8, 'stone');   // 벽난로
  B.box(x1 - 1.0, 0.2, 18.1, x1 - 0.95, 0.9, 19.3, 'lamp', { collide: false });
  // 지하 저장고 입구 난간 (구멍 x 50.75~53.25, z 24~28.8 — 북쪽 끝에서 내려감)
  rail(B, 'z', 24, 28.8, 50.75, 0, { tint: K.wood });
  rail(B, 'z', 24, 28.8, 53.25, 0, { tint: K.wood });
  rail(B, 'x', 50.75, 53.25, 28.8, 0, { tint: K.wood });
  // 2층: 칸막이 없는 넓은 방 하나 (엄폐물 몇 개만)
  rail(B, 'z', 24.3, 28.5, 60.5, F1, { tint: K.wood });            // 계단 구멍 난간
  rail(B, 'x', 60.5, 61.7, 28.5, F1, { tint: K.wood });            // (북쪽 z 24.3 이 계단 나오는 곳)
  B.box(x0 + 0.3, F1, 15, x0 + 2.4, F1 + 0.55, 17.2, 'wood');      // 침대 2개 (서쪽 벽)
  B.box(x0 + 0.3, F1, 26.8, x0 + 2.4, F1 + 0.55, 29.0, 'wood');
  for (const [x, z] of [[49.5, 19.5], [55.5, 24.5]]) {             // 탁자 + 의자
    B.box(x, F1, z, x + 1.6, F1 + 0.8, z + 1.2, 'wood');
    B.box(x + 0.5, F1, z - 0.7, x + 1.1, F1 + 0.45, z - 0.2, 'wood', { tint: K.wood });
    B.box(x + 0.5, F1, z + 1.4, x + 1.1, F1 + 0.45, z + 1.9, 'wood', { tint: K.wood });
  }
  B.box(52, F1, z1 - 1.0, 54.5, F1 + 1.4, z1 - 0.3, 'wood', { tint: K.wood }); // 찬장 (남쪽 벽)
  crate(B, 58.2, 15, F1); crate(B, 59.3, 15, F1); crate(B, 58.75, 15, F1 + 1);
  barrel(B, 46.5, 22.4, F1, K.red);
  B.flat(48, 18, 58, 26, F1 + 0.02, 'rug');
  // 천장 + 지붕 해치 (로컬 x 10~11 → 세상 x 54~55, 북쪽 벽 가까이)
  const F = frame(B, x0, z0, x1 - x0, z1 - z0, 0);
  const hatch = HATCH(10);
  cutBox(F, 0.3, H - 0.2, 0.3, x1 - x0 - 0.3, H, z1 - z0 - 0.3, 'timber', { tint: K.trim, collide: false, under: true }, hatch);
  roofHatch(B, F, hatch, F1, H);
  // 지붕 (x 방향 용마루)
  gable(F, x1 - x0, z1 - z0, H, tint(0x7a2f2f), [1, 0, 1, 1, 0, 1], hatch);
  // 간판
  B.box(51, 2.7, z1 + 0.02, 55, 3.3, z1 + 0.14, 'wood', { tint: tint(0x2f4a3a), collide: false });
  B.box(51.4, 2.85, z1 + 0.14, 54.6, 3.15, z1 + 0.16, 'paint', { tint: tint(0xe8c860), collide: false });
}

// 교회 x 92~112, z 18~40 (20×22m): 긴 의자 줄이 엄폐물인 예배당, 서쪽 발코니 5m, 지하실(통로 입구)
function church(B) {
  const x0 = 92, x1 = 112, z0 = 18, z1 = 40, H = 8.5;
  const st = { tint: tint(0xe0dbd0) };
  const HI = (a) => ({ a, b: a + 1.2, y0: 4.2, y1: 7.0 });
  B.wall('x', x0, x1, z0, z0 + 0.4, 0, H, 'stone', [W1(104, 105.2), W1(108, 109.2), HI(98)], st);
  B.wall('x', x0, x1, z1 - 0.4, z1, 0, H, 'stone', [W1(100, 101.2), W1(104, 105.2), W1(108, 109.2), DR(96, 97.5), HI(93.5)], st);
  B.wall('z', z0 + 0.4, z1 - 0.4, x0, x0 + 0.4, 0, H, 'stone', [DR(27.5, 30.5, 3.2), HI(21), HI(36)], st);
  B.wall('z', z0 + 0.4, z1 - 0.4, x1 - 0.4, x1, 0, H, 'stone', [{ a: 27.8, b: 30.2, y0: 3.4, y1: 7.2 }], st);
  // 높은 창: 색유리
  for (const [ax, c, a, dir] of [['z', z0, 98, -1], ['z', z1, 93.5, 1], ['x', x0, 21, -1], ['x', x0, 36, -1]]) {
    B.decal(ax, c + (dir > 0 ? 0 : 0), a, a + 1.2, 4.2, 7.0, dir, 'glass');
  }
  B.decal('x', x1 - 0.4, 27.8, 30.2, 3.4, 7.2, -1, 'glass');
  B.box(x0 + 0.4, H - 0.3, z0 + 0.4, x1 - 0.4, H, z1 - 0.4, 'timber', { tint: tint(0x6e4a32), collide: false, under: true });
  // 발코니 (서쪽 x 92.4~96, 높이 5) + 북쪽 벽 따라 계단 (x 102 → 96)
  B.box(x0 + 0.4, 4.75, z0 + 0.4, 96, 5.0, z1 - 0.4, 'floor', { under: true });
  B.stairs('x', -1, 102, z0 + 0.4, 19.6, 0, 20, 0.3, 'floor');
  rail(B, 'z', 19.6, z1 - 0.4, 96, 5.0, { tint: K.wood });
  for (const z of [22, 27, 32, 37]) B.box(95.6, 0, z, 96, 4.75, z + 0.4, 'stone', st); // 발코니 기둥
  for (let z = 20; z < 39; z += 2.2) B.box(92.6, 5, z, 93.4, 5.45, z + 1.6, 'wood');  // 발코니 의자
  // 긴 의자 (높이 1m, 앉으면 숨음): 두 줄, 가운데 통로 z 27.5~30.5
  for (let x = 101; x < 108; x += 1.6) for (const [a, b] of [[19.8, 27], [31, 38.3]]) {
    B.box(x, 0, a, x + 0.5, 0.45, b, 'wood', { tint: K.wood });
    B.box(x + 0.4, 0, a, x + 0.55, 1.0, b, 'wood', { tint: K.wood });
  }
  B.flat(96, 27.6, 109, 30.4, 0.02, 'rug');
  // 제단
  B.box(109, 0, 23, x1 - 0.4, 0.5, 35, 'stone', st);
  B.box(109.6, 0.5, 27.6, 110.8, 1.5, 30.4, 'stone', { tint: tint(0xf2ece0) });
  B.box(110.95, 0.5, 28.7, 111.15, 3.2, 28.9, 'paint', { tint: tint(0xc8a040), collide: false });
  B.box(110.95, 2.4, 28.1, 111.15, 2.6, 29.5, 'paint', { tint: tint(0xc8a040), collide: false });
  // 지하실 입구 난간 (구멍 x 94.5~99.3, z 31.25~33.75 — 동쪽 끝에서 내려감)
  rail(B, 'x', 94.5, 99.3, 31.25, 0, { tint: K.wood });
  rail(B, 'x', 94.5, 99.3, 33.75, 0, { tint: K.wood });
  rail(B, 'z', 31.25, 33.75, 94.5, 0, { tint: K.wood });
  // 지붕 + 종탑 (보기만, 올라갈 수 없음)
  const F = frame(B, x0, z0, x1 - x0, z1 - z0, 0);
  gable(F, x1 - x0, z1 - z0, H, tint(0x3d4a5c), [1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1]);
  B.box(92.6, H, 18.6, 96.6, 15, 22.6, 'stone', st);
  B.box(92.3, 15, 18.3, 96.9, 15.4, 22.9, 'stone', st);
  for (let i = 0; i < 5; i++) B.box(93 + i * 0.4, 15.4 + i * 0.9, 19 + i * 0.4, 96.2 - i * 0.4, 16.3 + i * 0.9, 22.2 - i * 0.4, 'shingle', { tint: tint(0x3d4a5c) });
  B.box(94.5, 20, 20.5, 94.7, 21.6, 20.7, 'paint', { tint: tint(0xc8a040), collide: false });
  B.box(94.0, 20.9, 20.5, 95.2, 21.1, 20.7, 'paint', { tint: tint(0xc8a040), collide: false });
  B.decal('z', 18.6, 93.8, 95.4, 12.4, 14.2, -1, 'window');
}

// 제재소 x 6~28, z 55~68 (22×13m): 통나무 더미, 톱 기계, 2층 다락(서쪽 반), 통로 입구는 1층
function sawmill(B) {
  const x0 = 6, x1 = 28, z0 = 55, z1 = 68, H = 5.5, F1 = 3.5;
  const tb = { tint: tint(0x8a5a36) };
  const BAY = (a, b) => ({ a, b, y0: 1.2, y1: 3.0 });   // 허리 높이 위로 트인 칸
  const W2 = (a) => ({ a: a - 0.2, b: a + 1.4, y0: 4.1, y1: 5.15 }); // 다락 창 (벽 높이 5.5m)
  B.wall('x', x0, x1, z0, z0 + 0.25, 0, H, 'timber', [DR(9, 11.4), BAY(15, 19), BAY(25, 27.2), W2(7.5), W2(11.5)], tb);
  B.wall('x', x0, x1, z1 - 0.25, z1, 0, H, 'timber', [BAY(8, 12), DR(15, 17.4), BAY(20, 26), W2(9)], tb);
  B.wall('z', z0 + 0.25, z1 - 0.25, x0, x0 + 0.25, 0, H, 'timber', [BAY(58, 61), W1(64), W2(57), W2(63)], tb);
  B.wall('z', z0 + 0.25, z1 - 0.25, x1 - 0.25, x1, 0, H, 'timber', [DR(59, 64, 3.2)], tb);
  // 다락 (x 6.25~14, 높이 3.5) + 남쪽 벽 따라 계단 (x 18.2 → 14)
  B.box(x0 + 0.25, F1 - 0.2, z0 + 0.25, 14, F1, z1 - 0.25, 'floor', { under: true });
  B.stairs('x', -1, 18.2, 66.5, z1 - 0.25, 0, 14, 0.3, 'floor');
  rail(B, 'z', z0 + 0.25, 66.5, 14, F1, { tint: K.wood });
  for (const z of [58, 62, 66]) B.box(13.7, 0, z, 14, F1 - 0.2, z + 0.3, 'log');
  // 다락의 짚단·상자
  for (const [x, z] of [[7, 56], [8.1, 56], [7, 57.1], [10, 65.5], [11.1, 65.5]]) crate(B, x, z, F1);
  B.box(7, F1, 60, 9.4, F1 + 1.0, 62.5, 'log');
  // 통나무 더미 (1m, 2m — 점프로 올라가는 엄폐물)
  for (let i = 0; i < 4; i++) B.box(15, i * 0.25, 61 + 0.05 * i, 19, (i + 1) * 0.25, 63 - 0.05 * i, 'log');
  for (let i = 0; i < 8; i++) B.box(15, i * 0.25, 63.5 + 0.04 * i, 19, (i + 1) * 0.25, 65.8 - 0.04 * i, 'log');
  // 톱 기계
  B.box(21, 0, 61, 26, 0.9, 62.4, 'steel');
  B.box(23.2, 0.9, 61.65, 23.8, 1.6, 61.75, 'steel', { collide: false });
  B.box(24.5, 0, 62.6, 26, 1.4, 63.6, 'paint', { tint: K.green });
  B.box(20, 0.9, 61.2, 21, 1.2, 62.2, 'log');
  // 통로 입구 난간 (구멍 x 20~24.8, z 55.75~58.25 — 서쪽 끝에서 내려감)
  rail(B, 'x', 20, 24.8, 58.25, 0, { tint: K.wood });
  rail(B, 'z', 55.75, 58.25, 24.8, 0, { tint: K.wood });
  B.box(x0 + 0.25, H - 0.2, z0 + 0.25, x1 - 0.25, H, z1 - 0.25, 'timber', { tint: tint(0x6e4a32), collide: false, under: true });
  const F = frame(B, x0, z0, x1 - x0, z1 - z0, 0);
  gable(F, x1 - x0, z1 - z0, H, tint(0x4f5a3a), [1, 1, 0, 1, 1, 1, 0, 1, 1]);
  // 바깥 통나무
  for (let i = 0; i < 3; i++) B.box(29, i * 0.3, 60 + i * 0.1, 31.4, (i + 1) * 0.3, 64 - i * 0.1, 'log');
}

// 기차역 x 86~104, z 70~80 (18×10m 역사): 대합실·매표소, 남쪽 승강장, 선로 위 객차 2량
function station(B) {
  const x0 = 86, x1 = 104, z0 = 70, z1 = 80, H = 4.5;
  const pl = { tint: tint(0xe8dcc8) };
  B.wall('x', x0, x1, z0, z0 + 0.3, 0, H, 'plaster', [W1(88), DR(93.5, 95.5, 2.8), W1(98), W1(101.5)], pl);
  B.wall('x', x0, x1, z1 - 0.3, z1, 0, H, 'plaster', [W1(88.5), DR(93.5, 95.5, 2.8), W1(98), W1(101.5)], pl);
  B.wall('z', z0 + 0.3, z1 - 0.3, x0, x0 + 0.3, 0, H, 'plaster', [W1(73), DR(76, 77.2)], pl);
  B.wall('z', z0 + 0.3, z1 - 0.3, x1 - 0.3, x1, 0, H, 'plaster', [W1(72.5), W1(76.5)], pl);
  // 매표소 칸막이 (x 91, 창구)
  B.wall('z', z0 + 0.3, z1 - 0.3, 91, 91.2, 0, H, 'plaster', [{ a: 72, b: 73.6, y0: 1.0, y1: 2.0 }, DR(77, 78.2)], { tint: tint(0xd8ccb8), noTrim: true });
  B.box(89.6, 0, 71.6, 91, 1.0, 74, 'wood');
  B.flat(x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3, 0.01, 'tiles');
  // 대합실 의자
  for (const x of [93, 97.5]) for (const z of [73, 76.5]) {
    B.box(x, 0, z, x + 3, 0.45, z + 0.6, 'wood', { tint: K.wood });
    B.box(x, 0, z + 0.5, x + 3, 0.95, z + 0.65, 'wood', { tint: K.wood });
  }
  B.box(102.4, 0, 70.6, 103.6, 1.6, 71.4, 'stone');
  B.box(x0 + 0.3, H - 0.2, z0 + 0.3, x1 - 0.3, H, z1 - 0.3, 'plaster', { tint: K.trim, collide: false, under: true });
  B.box(x0 - 0.5, H, z0 - 0.5, x1 + 0.5, H + 0.35, z1 + 0.5, 'shingle', { tint: tint(0x2f3b45) });
  B.box(x0 - 0.4, H + 0.35, z0 - 0.4, x1 + 0.4, H + 0.5, z1 + 0.4, 'drift', { collide: false });
  B.box(93, H + 0.35, 74, 95.6, H + 2.0, 76, 'plaster', pl);            // 시계탑
  B.decal('z', 74, 93.6, 95, H + 0.6, H + 1.8, -1, 'lamp');
  B.decal('z', 76, 93.6, 95, H + 0.6, H + 1.8, 1, 'lamp');
  // 승강장 (높이 0.5) + 노란 선
  B.box(64, 0, 80, 110, 0.5, 84.2, 'stone', { tint: tint(0xc8c4bc) });
  B.flat(64, 83.7, 110, 83.95, 0.504, 'paintY');
  for (const x of [70, 80, 100]) { B.box(x, 0.5, 81.6, x + 0.25, 3.6, 81.85, 'paint', { tint: K.iron }); B.box(x - 1, 3.6, 80.4, x + 1.25, 3.75, 83.4, 'shingle', { tint: tint(0x2f3b45) }); }
  for (const x of [74, 90]) { B.box(x, 0.5, 81.2, x + 2.4, 0.95, 81.8, 'wood', { tint: K.wood }); }
}

// 선로 + 멈춘 객차 2량 (안쪽 통로 폭 1.2m, 바닥 1.05m)
function railcar(B, x0, x1, body) {
  const z0 = 84.4, z1 = 87.6, F = 1.0, H = 3.5;
  // 바퀴·하부 (밑으로는 못 기어 들어감)
  B.box(x0 + 0.6, 0.25, z0 + 0.4, x1 - 0.6, F, z1 - 0.4, 'paint', { tint: K.iron });
  for (const x of [x0 + 1.4, x0 + 2.8, x1 - 2.8, x1 - 1.4]) for (const z of [z0 + 0.3, z1 - 0.4]) B.box(x - 0.45, 0.1, z, x + 0.45, 0.9, z + 0.1, 'steel', { collide: false });
  const t = { tint: body };
  const WIN = (a) => ({ a, b: a + 1.0, y0: F + 1.0, y1: F + 1.9 });
  const sideH = [];
  for (let a = x0 + 1.0; a < x1 - 1.5; a += 1.8) if (Math.abs(a + 0.5 - (x0 + x1) / 2) > 1.2) sideH.push(WIN(a));
  const mid = (x0 + x1) / 2;
  sideH.push({ a: mid - 0.6, b: mid + 0.6, y0: F, y1: F + 2.1 });   // 옆문
  B.wall('x', x0, x1, z0, z0 + 0.15, F, H, 'paint', sideH, t);
  B.wall('x', x0, x1, z1 - 0.15, z1, F, H, 'paint', sideH, t);
  const endH = [{ a: 85.4, b: 86.6, y0: F, y1: F + 2.1 }];
  B.wall('z', z0 + 0.15, z1 - 0.15, x0, x0 + 0.15, F, H, 'paint', endH, t);
  B.wall('z', z0 + 0.15, z1 - 0.15, x1 - 0.15, x1, F, H, 'paint', endH, t);
  B.box(x0, F - 0.1, z0, x1, F, z1, 'floor');
  B.box(x0 - 0.1, H, z0 - 0.1, x1 + 0.1, H + 0.25, z1 + 0.1, 'paint', { tint: K.iron });
  B.box(x0, H + 0.25, z0 + 0.2, x1, H + 0.35, z1 - 0.2, 'drift', { collide: false });
  B.box(x0 + 0.15, H - 0.12, z0 + 0.15, x1 - 0.15, H, z1 - 0.15, 'timber', { tint: K.trim, collide: false, under: true });
  // 좌석: 통로(z 85.4~86.6) 양쪽, 1.8m 마다 등받이 칸막이 (엄폐)
  for (let a = x0 + 0.6; a < x1 - 1.0; a += 1.8) {
    if (Math.abs(a + 0.6 - mid) < 1.0) continue;
    for (const [s0, s1] of [[z0 + 0.15, 85.4], [86.6, z1 - 0.15]]) {
      B.box(a, F, s0, a + 1.2, F + 0.45, s1, 'wood', { tint: tint(0x6e3a30) });
      B.box(a, F, s0, a + 0.15, F + 1.3, s1, 'wood', { tint: tint(0x6e3a30) });
    }
  }
  // 옆문 발판
  B.box(mid - 0.6, 0.5, z0 - 0.2, mid + 0.6, 0.75, z0, 'steel', { collide: false });  // 승강장 쪽 (0.5 → 1.0 바로)
  B.box(mid - 0.6, 0, z1, mid + 0.6, 0.5, z1 + 0.5, 'steel');                         // 선로 쪽 (0 → 0.5 → 1.0)
}
function railway(B) {
  // 침목·레일 (보기만) — 동쪽 끝은 경계 밖으로 이어짐
  B.box(54, 0, 84.4, 125, 0.12, 87.6, 'stone', { tint: tint(0x8a8680), noAo: true });
  for (let x = 54.3; x < 125; x += 0.9) B.box(x, 0.12, 84.6, x + 0.25, 0.2, 87.4, 'wood', { tint: K.rail, collide: false, noAo: true });
  for (const z of [85.15, 86.75]) B.box(54, 0.2, z, 125, 0.32, z + 0.1, 'steel', { collide: false, noAo: true });
  railcar(B, 69, 85, K.car);
  railcar(B, 87, 103, K.car2);
  // 두 객차 사이 연결판
  B.box(85, 0.85, 85.4, 87, 1.0, 86.6, 'steel');
  B.box(85, 1.0, 85.35, 87, 3.2, 85.45, 'paint', { tint: K.iron, collide: false });
  B.box(85, 1.0, 86.55, 87, 3.2, 86.65, 'paint', { tint: K.iron, collide: false });
  // 서쪽 끝 차막이
  B.box(54.4, 0.12, 84.8, 55.2, 1.1, 87.2, 'paint', { tint: K.red });
}

// ── 지하 통로: 깊이 -4m(천장 -1m), 폭 2.5m. 여관 ↔ 교회, 여관 ↔ 제재소, 가운데에서 광장 맨홀로 가지
const TUN = [
  [50.75, 24, 53.25, 28.8],    // 여관 지하 저장고 계단 (북 → 남으로 내려감)
  [50.75, 28.8, 53.25, 58.25], // 여관 → 남쪽
  [53.25, 31.25, 94.5, 33.75], // → 교회
  [94.5, 31.25, 99.3, 33.75],  // 교회 지하실 계단 (동 → 서로 내려감)
  [53.25, 42.75, 67.4, 45.25], // → 광장 맨홀
  [24.8, 55.75, 50.75, 58.25], // → 제재소
  [20, 55.75, 24.8, 58.25],    // 제재소 계단 (서 → 동으로 내려감)
];
const HOLES = [[50.75, 24, 53.25, 28.8], [94.5, 31.25, 99.3, 33.75], [20, 55.75, 24.8, 58.25], [66.2, 43.4, 67.4, 44.6]];
const RIVER = { z0: 2.5, z1: 9.5, y: -0.45 };
const FOREST = [0, 70, 44, 90];
const OLDTOWN = [0, 12.5, 38.5, 50.5];

// 바닥 평면을 구멍만 빼고 깔기 (실내 바닥·광장 돌바닥)
function flatCut(B, x0, z0, x1, z1, y, mat, holes = HOLES, opt) {
  const hs = holes.filter((h) => h[2] > x0 && h[0] < x1 && h[3] > z0 && h[1] < z1);
  if (!hs.length) { B.flat(x0, z0, x1, z1, y, mat, opt); return; }
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const xs = [...new Set([x0, x1, ...hs.flatMap((h) => [cl(h[0], x0, x1), cl(h[2], x0, x1)])])].sort((a, b) => a - b);
  const zs = [...new Set([z0, z1, ...hs.flatMap((h) => [cl(h[1], z0, z1), cl(h[3], z0, z1)])])].sort((a, b) => a - b);
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
    if (hs.some((h) => cx > h[0] && cx < h[2] && cz > h[1] && cz < h[3])) continue;
    B.flat(xs[i], zs[j], xs[i + 1], zs[j + 1], y, mat, opt);
  }
}

function tunnel(B) {
  const cs = 0.25, X0 = 18, Z0 = 22, X1 = 101, Z1 = 60;
  const nx = Math.round((X1 - X0) / cs), nz = Math.round((Z1 - Z0) / cs);
  const occ = new Uint8Array(nx * nz);
  for (const [a, b, c, d] of TUN) {
    for (let j = Math.round((b - Z0) / cs); j < Math.round((d - Z0) / cs); j++) for (let i = Math.round((a - X0) / cs); i < Math.round((c - X0) / cs); i++) occ[j * nx + i] = 1;
  }
  const at = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && occ[j * nx + i] === 1;
  const Y0 = -4, Y1 = -1, T = 0.3, m = 'tunnel';
  // 통로 칸과 빈 칸 사이마다 벽 (같은 줄은 이어서 한 상자로)
  for (let j = 0; j <= nz; j++) for (const s of [0, 1]) {
    let run = -1;
    for (let i = 0; i <= nx; i++) {
      const on = i < nx && (s === 0 ? at(i, j) && !at(i, j - 1) : at(i, j - 1) && !at(i, j));
      if (on && run < 0) run = i;
      if (!on && run >= 0) {
        const z = Z0 + j * cs, xa = X0 + run * cs, xb = X0 + i * cs;
        if (s === 0) B.box(xa, Y0, z - T, xb, Y1, z, m); else B.box(xa, Y0, z, xb, Y1, z + T, m);
        run = -1;
      }
    }
  }
  for (let i = 0; i <= nx; i++) for (const s of [0, 1]) {
    let run = -1;
    for (let j = 0; j <= nz; j++) {
      const on = j < nz && (s === 0 ? at(i, j) && !at(i - 1, j) : at(i - 1, j) && !at(i, j));
      if (on && run < 0) run = j;
      if (!on && run >= 0) {
        const x = X0 + i * cs, za = Z0 + run * cs, zb = Z0 + j * cs;
        if (s === 0) B.box(x - T, Y0, za, x, Y1, zb, m); else B.box(x, Y0, za, x + T, Y1, zb, m);
        run = -1;
      }
    }
  }
  for (const [a, b, c, d] of TUN) {
    B.box(a, Y0 - 0.3, b, c, Y0, d, 'cobble');
    B.slab(a, b, c, d, Y1 - 0.1, Y1, m, HOLES, { under: true, collide: false });
  }
  // 계단 3곳 (16칸 × 0.25m = 4m)
  B.stairs('z', -1, 28.8, 50.75, 53.25, Y0, 16, 0.3, m);
  B.stairs('x', 1, 94.5, 31.25, 33.75, Y0, 16, 0.3, m);
  B.stairs('x', -1, 24.8, 55.75, 58.25, Y0, 16, 0.3, m);
  // 광장 맨홀: 사다리 + 쇠 뚜껑 테
  ladder(B, { x: 67.4, z: 44, y0: Y0, y1: 0, face: '-x', exit: '+x', t: K.iron });
  const mo = { tint: K.iron, collide: false, noAo: true };
  B.box(66.0, 0, 43.2, 67.6, 0.06, 43.4, 'paint', mo); B.box(66.0, 0, 44.6, 67.6, 0.06, 44.8, 'paint', mo);
  B.box(66.0, 0, 43.4, 66.2, 0.06, 44.6, 'paint', mo); B.box(67.4, 0, 43.4, 67.6, 0.06, 44.6, 'paint', mo);
  B.box(65.0, 0, 43.0, 65.9, 0.08, 43.9, 'paint', mo); // 옆으로 밀어 둔 뚜껑
  // 천장 등 (8m 마다)
  const lamp = (x, z) => B.box(x - 0.2, Y1 - 0.18, z - 0.2, x + 0.2, Y1 - 0.1, z + 0.2, 'lamp', { collide: false });
  for (let z = 31; z < 58; z += 8) lamp(52, z);
  for (let x = 58; x < 94; x += 8) lamp(x, 32.5);
  for (let x = 58; x < 66; x += 8) lamp(x, 44);
  for (let x = 28; x < 50; x += 8) lamp(x, 57);
  // 통로 곳곳의 나무 상자 (어두운 일직선이라 엄폐물을 조금)
  crate(B, 51.0, 37.5, Y0); crate(B, 74, 31.4, Y0); crate(B, 38, 57.1, Y0); barrel(B, 88, 31.6, Y0, K.green);
}

// 나무 (줄기만 사람을 막음 + 잎은 총알·사람 모두 막음, 2m 위부터라 밑으로 지나갈 수 있음)
function pine(B, x, z, s = 1, collide = true) {
  const o = { collide, noAo: true };
  B.box(x - 0.3 * s, 0, z - 0.3 * s, x + 0.3 * s, 2.6 * s, z + 0.3 * s, 'bark', o);
  const tiers = [[2.0, 3.2, 1.7], [3.2, 4.4, 1.3], [4.4, 5.6, 0.9], [5.6, 6.5, 0.5]];
  for (const [y0, y1, r] of tiers) {
    B.box(x - r * s, y0 * s, z - r * s, x + r * s, y1 * s, z + r * s, 'pine', o);
    B.box(x - r * s * 0.85, y1 * s, z - r * s * 0.85, x + r * s * 0.85, y1 * s + 0.12, z + r * s * 0.85, 'drift', { collide: false, noAo: true });
  }
}
// 눈더미 1m (엄폐물)
function drift(B, x, z, w = 2.0, d = 1.2) {
  B.box(x, 0, z, x + w, 0.8, z + d, 'drift');
  B.box(x + 0.2, 0.8, z + 0.15, x + w - 0.2, 1.0, z + d - 0.15, 'drift');
}
// 수레 1.2m
function cart(B, x, z, along = 'x') {
  const [w, d] = along === 'x' ? [2.4, 1.2] : [1.2, 2.4];
  B.box(x, 0.45, z, x + w, 1.2, z + d, 'wood', { tint: K.wood });
  B.box(x, 0, z, x + w, 0.45, z + d, 'wood', { visual: false });
  B.box(x + 0.1, 1.2, z + 0.1, x + w - 0.1, 1.3, z + d - 0.1, 'drift', { collide: false });
  for (const [a, b] of along === 'x' ? [[x + 0.3, z - 0.08], [x + w - 0.9, z - 0.08], [x + 0.3, z + d], [x + w - 0.9, z + d]] : [[x - 0.08, z + 0.3], [x - 0.08, z + d - 0.9], [x + w, z + 0.3], [x + w, z + d - 0.9]]) {
    if (along === 'x') B.box(a, 0, b, a + 0.6, 0.6, b + 0.08, 'wood', { tint: K.dark, collide: false });
    else B.box(a, 0, b, a + 0.08, 0.6, b + 0.6, 'wood', { tint: K.dark, collide: false });
  }
}
// ── 시야를 끊는 높은 엄폐물 (눈높이 1.6m 보다 높고, 올라설 수 없게 1.9m 이상)
// 장작 헛간 (잠김)
function shed(B, x0, z0, x1, z1) {
  B.box(x0, 0, z0, x1, 2.6, z1, 'timber', { tint: tint(0x6e4c34) });
  B.box(x0 - 0.25, 2.6, z0 - 0.25, x1 + 0.25, 2.85, z1 + 0.25, 'shingle', { tint: K.dark });
  B.box(x0 - 0.2, 2.85, z0 - 0.2, x1 + 0.2, 3.0, z1 + 0.2, 'drift', { collide: false, noAo: true });
  B.decal('z', z0, x0 + 0.6, x0 + 1.5, 0, 2.1, -1, 'door');
}
// 높이 쌓은 장작 (2.4m)
function woodstack(B, x0, z0, x1, z1) {
  B.box(x0, 0, z0, x1, 2.4, z1, 'log');
  B.box(x0 + 0.08, 2.4, z0 + 0.08, x1 - 0.08, 2.55, z1 - 0.08, 'drift', { collide: false, noAo: true });
}
// 건초 마차 (짐칸 2.7m)
function haywagon(B, x0, z0, x1, z1) {
  B.box(x0, 0, z0, x1, 0.9, z1, 'wood', { tint: K.wood, visual: false });
  B.box(x0, 0.5, z0, x1, 0.9, z1, 'wood', { tint: K.wood, collide: false });
  B.box(x0 + 0.1, 0.9, z0 + 0.1, x1 - 0.1, 2.7, z1 - 0.1, 'wood', { tint: tint(0xd8b65a) });
  B.box(x0 + 0.2, 2.7, z0 + 0.2, x1 - 0.2, 2.85, z1 - 0.2, 'drift', { collide: false, noAo: true });
  const along = x1 - x0 > z1 - z0;
  for (const t of [0.2, 0.8]) {
    if (along) { const x = x0 + (x1 - x0) * t; B.box(x - 0.3, 0, z0 - 0.08, x + 0.3, 0.6, z0, 'wood', { tint: K.dark, collide: false }); B.box(x - 0.3, 0, z1, x + 0.3, 0.6, z1 + 0.08, 'wood', { tint: K.dark, collide: false }); }
    else { const z = z0 + (z1 - z0) * t; B.box(x0 - 0.08, 0, z - 0.3, x0, 0.6, z + 0.3, 'wood', { tint: K.dark, collide: false }); B.box(x1, 0, z - 0.3, x1 + 0.08, 0.6, z + 0.3, 'wood', { tint: K.dark, collide: false }); }
  }
}
// 어린 전나무 (잎이 땅까지 내려와 시야를 가림)
function spruce(B, x, z, r = 1.0) {
  const o = { noAo: true };
  for (const [y0, y1, k] of [[0, 1.9, 1], [1.9, 2.9, 0.72], [2.9, 3.7, 0.42]]) {
    const q = r * k;
    B.box(x - q, y0, z - q, x + q, y1, z + q, 'pine', o);
    B.box(x - q * 0.85, y1, z - q * 0.85, x + q * 0.85, y1 + 0.1, z + q * 0.85, 'drift', { collide: false, noAo: true });
  }
}
function streetLamp(B, x, z) {
  B.box(x - 0.1, 0, z - 0.1, x + 0.1, 3.4, z + 0.1, 'paint', { tint: K.lamp });
  B.box(x - 0.25, 3.4, z - 0.25, x + 0.25, 3.8, z + 0.25, 'lamp', { collide: false });
  B.box(x - 0.32, 3.8, z - 0.32, x + 0.32, 3.95, z + 0.32, 'paint', { tint: K.lamp, collide: false });
}

// 숲 오두막 x 18~24, z 78~84
function cabin(B) {
  const F = frame(B, 18, 78, 6, 6, 0), H = 2.8, o = { tint: tint(0x7a5034) };
  F.wall('x', 0, 6, 0, WT, 0, H, 'log', [WIN1(3.5)], o);
  F.wall('x', 0, 6, 6 - WT, 6, 0, H, 'log', [DOOR(2)], o);
  F.wall('z', WT, 6 - WT, 0, WT, 0, H, 'log', [WIN1(2)], o);
  F.wall('z', WT, 6 - WT, 6 - WT, 6, 0, H, 'log', [WIN1(3)], o);
  F.flat(WT, WT, 6 - WT, 6 - WT, 0.01, 'floor');
  F.box(0.4, 0, 0.4, 2.2, 0.5, 2.4, 'wood');
  F.box(3.8, 0, 3.4, 5.2, 0.8, 4.6, 'wood');
  F.box(4.8, 0, 0.35, 5.7, 1.2, 1.2, 'stone');
  F.box(WT, H - 0.15, WT, 6 - WT, H, 6 - WT, 'timber', { tint: K.trim, collide: false, under: true });
  gable(F, 6, 6, H, tint(0x4f5a3a), [1, 1, 1, 1]);
}

export function buildSnowMap(scene, renderer) {
  const DARK = [{ x0: 18, x1: 101, y0: -5, y1: -0.95, z0: 22, z1: 60, k: 0.42 }]; // 지하 통로
  const B = new Builder(DARK);
  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const BLD = []; // 건물 바닥 (눈 발자국·깊은 눈 계산용)
  const addBld = (rc, top, k) => { BLD.push(rc); DARK.push({ x0: rc[0] + 0.15, x1: rc[2] - 0.15, y0: -0.5, y1: top, z0: rc[1] + 0.15, z1: rc[3] - 0.15, k }); };

  // ── 땅: 눈 덮인 바닥(두께 1m, 강·통로 입구만 구멍) + 얼어붙은 강
  B.slab(-40, -40, 160, 130, -1, 0, 'snow', [[-40, RIVER.z0, 160, RIVER.z1], ...HOLES], { noDark: true });
  B.box(-40, RIVER.y - 1, RIVER.z0, 160, RIVER.y, RIVER.z1, 'ice', { noDark: true });
  B.box(-40, RIVER.y, RIVER.z0, 160, 0.05, RIVER.z0 + 0.06, 'stone', { collide: false, noAo: true });
  B.box(-40, RIVER.y, RIVER.z1 - 0.06, 160, 0.05, RIVER.z1, 'stone', { collide: false, noAo: true });
  // 돌다리 2개 (난간 0.8m, 다리 밑은 높이 1.45m — 앉아야 지나감)
  for (const bx of [30, 88]) {
    const st = { tint: K.stone };
    B.box(bx, 1.0, 2.0, bx + 4, 1.25, 10.0, 'stone', st);
    for (let i = 0; i < 5; i++) {
      B.box(bx, 0, 2.0 - (i + 1) * 0.35, bx + 4, 1.25 - i * 0.25, 2.0 - i * 0.35, 'stone', st);
      B.box(bx, 0, 10.0 + i * 0.35, bx + 4, 1.25 - i * 0.25, 10.0 + (i + 1) * 0.35, 'stone', st);
    }
    B.box(bx, RIVER.y, 5.6, bx + 0.6, 1.0, 6.4, 'stone', st);
    B.box(bx + 3.4, RIVER.y, 5.6, bx + 4, 1.0, 6.4, 'stone', st);
    B.box(bx, 1.25, 2.0, bx + 0.35, 2.05, 10.0, 'stone', st);
    B.box(bx + 3.65, 1.25, 2.0, bx + 4, 2.05, 10.0, 'stone', st);
    B.box(bx, 2.05, 2.0, bx + 0.35, 2.15, 10.0, 'drift', { collide: false });
    B.box(bx + 3.65, 2.05, 2.0, bx + 4, 2.15, 10.0, 'drift', { collide: false });
  }
  // 강가의 얼어붙은 배와 나무 말뚝
  B.box(60, RIVER.y, 4.2, 64.5, 0.35, 5.8, 'wood', { tint: tint(0x5a3a26) });
  for (const x of [12, 48, 76, 106]) B.box(x, RIVER.y, 2.6, x + 0.3, 0.9, 2.9, 'log');

  // ── 길 (다져진 눈길)
  B.flat(0, 10, 120, 12.5, 0.003, 'snowroad');
  B.flat(0, 50.5, 64, 53.5, 0.003, 'snowroad');
  B.flat(82, 50.5, 120, 53.5, 0.003, 'snowroad');
  B.flat(38.5, 12.5, 41.2, 50.5, 0.003, 'snowroad');
  B.flat(83, 12.5, 86, 50.5, 0.003, 'snowroad');
  B.flat(56, 66, 120, 70, 0.003, 'snowroad');

  // ── 집 15채 (기본형 3종을 돌리고 색을 바꿔서). 잠긴 집 3채는 엄폐물
  const HOUSES = [
    ['h2', 1.5, 13, 0], ['c', 13, 13, 1], ['s', 24, 13.5, 0], ['c', 2.5, 24.5, 2], ['h2', 14.5, 24, 3],
    ['h2', 27.5, 28, 1], ['s', 4.5, 37, 1], ['c', 16.5, 35, 0, true], ['h2', 28.5, 40, 2], ['c', 42, 37, 3],
    ['h2', 66, 17, 0], ['h2', 87, 41.5, 0], ['s', 99, 42, 1, true], ['h2', 45, 56, 2], ['c', 59, 57, 1, true],
  ];
  const MAKE = { c: cottage, h2: house2, s: shop };
  HOUSES.forEach(([type, x, z, rot, locked], i) => {
    const look = {
      wall: tint(WALLS[(i * 3 + 1) % WALLS.length]), roof: tint(ROOFS[(i * 5 + 2) % ROOFS.length]), locked: !!locked,
      snowy: [r() < 0.85, r() < 0.6, r() < 0.8, r() < 0.5, 1],
    };
    const rc = MAKE[type](B, x, z, rot, look);
    if (!locked) addBld(rc, type === 'c' ? 3.0 : 6.4, 0.74); else BLD.push(rc);
  });

  // ── 큰 건물 4곳 + 객차
  inn(B); addBld([44, 14, 62, 30], 7, 0.7);
  church(B); addBld([92, 18, 112, 40], 8.5, 0.7);
  sawmill(B); addBld([6, 55, 28, 68], 5.5, 0.78);
  station(B); addBld([86, 70, 104, 80], 4.5, 0.76);
  railway(B);
  DARK.push({ x0: 69.2, x1: 84.8, y0: 0.9, y1: 3.5, z0: 84.6, z1: 87.4, k: 0.72 }, { x0: 87.2, x1: 102.8, y0: 0.9, y1: 3.5, z0: 84.6, z1: 87.4, k: 0.72 });
  BLD.push([69, 84.4, 85, 87.6], [87, 84.4, 103, 87.6], [64, 80, 110, 84.2], [54, 84.4, 125, 87.6]);
  cabin(B); addBld([18, 78, 24, 84], 2.8, 0.72);
  // 큰 건물 바닥 (통로 입구 구멍은 비움)
  flatCut(B, 44.3, 14.3, 61.7, 29.7, 0.012, 'floor');
  flatCut(B, 92.4, 18.4, 111.6, 39.6, 0.012, 'floor');
  flatCut(B, 6.25, 55.25, 27.75, 67.75, 0.012, 'floor');
  tunnel(B);

  // ── 광장 x 64~82, z 36~54: 얼어붙은 분수, 맨홀(통로 입구), 맵에서 가장 트인 곳
  flatCut(B, 64, 36, 82, 54, 0.004, 'cobble');
  BLD.push([64, 36, 82, 54]);
  {
    const st = { tint: K.stone };
    B.box(70, 0, 42, 76, 0.8, 42.5, 'stone', st); B.box(70, 0, 47.5, 76, 0.8, 48, 'stone', st);
    B.box(70, 0, 42.5, 70.5, 0.8, 47.5, 'stone', st); B.box(75.5, 0, 42.5, 76, 0.8, 47.5, 'stone', st);
    B.box(70.5, 0, 42.5, 75.5, 0.5, 47.5, 'ice');
    B.box(72.6, 0.5, 44.6, 73.4, 2.2, 45.4, 'stone', st);
    B.box(71.8, 1.8, 43.8, 74.2, 2.05, 46.2, 'stone', st);
    B.box(72.8, 2.05, 44.8, 73.2, 2.7, 45.2, 'stone', st);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2, x = 73 + Math.cos(a) * 1.15, z = 45 + Math.sin(a) * 1.15, h = 0.25 + (k % 3) * 0.15;
      B.box(x - 0.04, 1.8 - h, z - 0.04, x + 0.04, 1.8, z + 0.04, 'ice', { collide: false });
    }
    B.box(71.9, 2.05, 43.9, 74.1, 2.12, 46.1, 'drift', { collide: false });
    for (const [x, z, al] of [[66.5, 40.5, 'z'], [79, 40.5, 'z'], [66.5, 47.5, 'z'], [79, 47.5, 'z']]) {
      B.box(x, 0, z, x + 0.6, 0.45, z + 2.2, 'wood', { tint: K.wood }); B.box(x + (al === 'z' && x < 70 ? 0 : 0.45), 0, z, x + (x < 70 ? 0.15 : 0.6), 0.95, z + 2.2, 'wood', { tint: K.wood });
    }
    for (const [x, z] of [[64.6, 36.6], [81.4, 36.6], [81.4, 49.6], [64.6, 49.6]]) streetLamp(B, x, z);
  }

  // ── 소품: 눈더미(1m)·수레(1.2m)·가로등·장작 더미
  for (const [x, z, w, d] of [[25, 24.5, 2, 1.2], [36.2, 23.5, 1.4, 2.2], [1, 33.6, 1.4, 2.2], [13.4, 32.8, 1.2, 1.6], [25.2, 37, 1.8, 1.2], [19.5, 45.5, 2.2, 1.2],
    [8, 79.5, 2, 1.2], [33, 85.5, 2.2, 1.4], [26.5, 72.5, 1.6, 1.2], [84.5, 57.5, 2, 1.2], [110, 60.5, 2.4, 1.2], [56, 72.5, 2, 1.2], [44, 66.5, 1.6, 1.2], [114, 24, 1.4, 2.2], [76, 28, 2.2, 1.2], [9.2, 69, 1.6, 0.9]]) drift(B, x, z, w, d);
  cart(B, 3, 47.2); cart(B, 32, 24.4, 'z'); cart(B, 55.5, 47.2); cart(B, 88.5, 60); cart(B, 112, 46, 'z'); cart(B, 78.5, 31.5);
  for (const [x, z] of [[11, 12.2], [37, 12.2], [62, 12.2], [80, 12.2], [104, 12.2], [41.6, 30], [41.6, 46], [86.4, 30], [86.4, 46], [20, 53.8], [44, 53.8], [96, 53.8], [62, 69.6], [80, 69.6], [112, 69.6]]) streetLamp(B, x, z);
  for (const [x, z] of [[10, 46], [36.6, 48.2], [62.5, 26], [99, 52.8]]) { B.box(x, 0, z, x + 1.6, 0.6, z + 0.9, 'log'); B.box(x + 0.2, 0.6, z + 0.1, x + 1.4, 1.0, z + 0.8, 'log'); }
  barrel(B, 63, 15, 0, K.red); barrel(B, 63.7, 15.4, 0, K.green); crate(B, 105, 66.4); crate(B, 106, 66.4); crate(B, 105.5, 66.4, 1);
  // 긴 시야 끊기: 길은 엇갈린 두 개로 지그재그, 골목은 갈림길마다 하나
  // 구시가
  spruce(B, 12, 23.2); woodstack(B, 0, 22.3, 1.3, 23.7); spruce(B, 2.6, 34.6, 0.9); woodstack(B, 0, 46, 1.4, 47.6);
  haywagon(B, 39.4, 24, 42.2, 27); woodstack(B, 36, 38.5, 39.4, 39.8);
  // 큰길 (z 50.5~53.5)
  haywagon(B, 16, 49.4, 19, 51.8); woodstack(B, 22.6, 51.6, 24.6, 54.6); spruce(B, 46, 48.2);
  woodstack(B, 58, 50.2, 60, 52.6); haywagon(B, 88, 52.2, 91, 54.6); woodstack(B, 95, 50.2, 97, 52.2);
  shed(B, 108, 50.6, 112, 53.2); haywagon(B, 33.5, 52, 36.5, 54.4); spruce(B, 41.5, 49.6);
  shed(B, 37, 59.5, 41, 62.5); spruce(B, 56, 69.5, 0.9); woodstack(B, 54.4, 56.4, 56, 59);
  // 여관~광장 사이, 동쪽 길(x 83~86), 교회 동쪽
  woodstack(B, 61.8, 30.2, 65.4, 31.8); spruce(B, 57, 34.5, 1.1);
  haywagon(B, 82.6, 20, 85.4, 23); woodstack(B, 85.4, 33, 87.8, 34.6);
  spruce(B, 116, 27); woodstack(B, 112.5, 36, 115.5, 37.4); shed(B, 116, 44, 119.6, 47.5);
  // 남쪽 들판 (큰길과 기차역 사이)
  shed(B, 90, 56, 94, 59); spruce(B, 102, 57.5); spruce(B, 114, 63); shed(B, 75, 58.5, 79, 61.5);
  woodstack(B, 68.4, 60, 70.4, 62.5); shed(B, 31, 70, 35, 73); haywagon(B, 47, 70, 50, 72.4);
  spruce(B, 64, 73); spruce(B, 72, 77); spruce(B, 42, 78.5); spruce(B, 52, 66.5);
  woodstack(B, 76, 65.6, 77.6, 68.2); woodstack(B, 80.4, 67.8, 82, 70.4); spruce(B, 100.5, 63.5, 0.9);
  // 숲 덤불, 선로 뒤 좁은 길 (지그재그)
  spruce(B, 3, 60); spruce(B, 22, 74.5); spruce(B, 35.5, 75.5); spruce(B, 8.5, 83.5); spruce(B, 40.5, 84.5); spruce(B, 21, 87.6, 0.9);
  for (const x of [58, 80, 106]) { woodstack(B, x, 88.6, x + 1.4, 90); woodstack(B, x + 4, 87.6, x + 5.4, 89.0); }
  // 집 벽 아래 쌓인 눈 (보기만, 그 위를 걸으면 85% 속도)
  for (const rc of BLD.slice(0, 15)) {
    const [a, b, c, d] = rc, o = { collide: false, noAo: true };
    B.box(a - 0.9, 0, b - 0.9, c + 0.9, 0.1, b, 'drift', o); B.box(a - 0.9, 0, d, c + 0.9, 0.1, d + 0.9, 'drift', o);
    B.box(a - 0.9, 0, b, a, 0.1, d, 'drift', o); B.box(c, 0, b, c + 0.9, 0.1, d, 'drift', o);
  }

  // ── 남서쪽 숲: 나무 11그루, 오두막 1채, 깊은 눈
  for (const [x, z, s] of [[4, 73.5, 1], [10.5, 76.5, 0.9], [3.5, 82.5, 1.1], [9.5, 87, 1], [14.5, 73, 0.85], [28.5, 75, 1], [30.5, 82, 1.1], [37, 77.5, 0.9], [36, 87, 1], [15, 88, 1], [27, 88.2, 0.9]]) pine(B, x, z, s);

  // ── 경계: 돌담 1.4m + 보이지 않는 높은 벽
  const wall = { tint: K.stone };
  B.box(-0.6, -1.5, -0.6, 120.6, 1.4, 0, 'stone', wall);
  B.box(-0.6, -1.5, 90, 120.6, 1.4, 90.6, 'stone', wall);
  B.box(-0.6, -1.5, 0, 0, 1.4, 90, 'stone', wall);
  B.box(120, -1.5, 0, 120.6, 1.4, 90, 'stone', wall);
  for (const [a, b, c, d] of [[-0.6, -0.6, 120.6, 0], [-0.6, 90, 120.6, 90.6], [-0.6, 0, 0, 90], [120, 0, 120.6, 90]]) B.box(a - 0.05, 1.4, b - 0.05, c + 0.05, 1.52, d + 0.05, 'drift', { collide: false });
  B.box(-1, -12, -1, 0, 60, 92, 'concrete', { visual: false, ghost: true });
  B.box(120, -12, -1, 121, 60, 92, 'concrete', { visual: false, ghost: true });
  B.box(-1, -12, -1, 121, 60, 0, 'concrete', { visual: false, ghost: true });
  B.box(-1, -12, 90, 121, 60, 91, 'concrete', { visual: false, ghost: true });

  // ── 경계 너머 풍경 (보이기만): 숲·먼 집·산
  for (let i = 0; i < 70; i++) {
    const side = i % 4, t = r();
    const x = side === 0 ? -4 - r() * 26 : side === 1 ? 124 + r() * 26 : t * 160 - 20;
    const z = side === 2 ? -4 - r() * 24 : side === 3 ? 94 + r() * 24 : t * 120 - 15;
    pine(B, x, z, 0.9 + r() * 0.8, false);
  }
  for (let x = -20; x < 140; x += 14 + Math.floor(r() * 6)) {
    const z = -26 - Math.floor(r() * 10), h = 4 + Math.floor(r() * 4);
    B.box(x, -0.02, z - 7, x + 8, h, z, 'timber', { collide: false, tint: tint(WALLS[Math.floor(r() * WALLS.length)]) });
    B.box(x - 0.3, h, z - 7.3, x + 8.3, h + 0.5, z + 0.3, 'drift', { collide: false });
  }
  for (const [x, z, w, h] of [[-60, -110, 70, 46], [10, -130, 90, 62], [90, -115, 80, 50], [170, -40, 50, 40], [-90, 20, 40, 34], [175, 60, 50, 36]]) {
    for (let k = 0; k < 6; k++) {
      const s = k / 6;
      B.box(x + w * s * 0.5, -0.02 + h * s, z + w * s * 0.3, x + w - w * s * 0.5, h * (s + 1 / 6), z + w * 0.6 - w * s * 0.3, k > 3 ? 'drift' : 'stone', { collide: false, tint: k > 3 ? null : tint(0xc4ccd8), noAo: true, noDark: true });
    }
  }
  B.flat(-200, -200, 320, 330, -0.05, 'snow');

  // 지하 통로: 다 지은 뒤에 넣어서 벽 색은 그대로, 눈송이·손에 든 총만 어둡게
  DARK.push({ x0: 0, x1: 120, y0: -4.6, y1: -0.6, z0: 0, z1: 90, k: 0.62 });

  const W = finishWorld(B, scene, renderer);

  // 부활 지점 24곳: 골목 7, 건물 안 8, 광장·동쪽 길 5, 숲·남쪽 4 (적이 15m 안에 없고 안 보이는 곳)
  const face = (x, z, tx = 60, tz = 45) => Math.atan2(-(tx - x), -(tz - z));
  const S = (x, y, z, area, yaw) => ({ x, y, z, area, yaw: yaw ?? face(x, z) });
  const spawns = [
    S(11.2, 0, 17, '골목'), S(22.5, 0, 17, '골목'), S(12.5, 0, 28, '골목'), S(25, 0, 31, '골목'), S(15, 0, 40, '골목'), S(26.5, 0, 44, '골목'), S(10, 0, 47.8, '골목'),
    S(49, 0, 21.8, '여관'), S(53, 3.5, 22, '여관 2층', Math.PI / 2), S(104, 0, 29, '교회', Math.PI / 2), S(110.3, 0, 37.5, '교회'),
    S(11, 0, 61, '제재소'), S(96.5, 0, 78.6, '기차역'), S(3.5, 0, 20, '집'), S(68, 0, 24, '집'),
    S(66, 0, 38, '광장'), S(80, 0, 52, '광장'), S(84.5, 0, 28, '동쪽 길'), S(116, 0, 58, '동쪽 길'), S(112, 0, 13.5, '동쪽 길'),
    S(6, 0, 77, '숲'), S(33, 0, 79, '숲'), S(21, 0, 81, '오두막'), S(58, 0, 76, '남쪽'),
  ];
  const targetPaths = [
    { name: '얼어붙은 강', a: [38, RIVER.y, 6], b: [84, RIVER.y, 6], speed: 4.0 },
    { name: '광장', a: [65.5, 0, 39], b: [80.5, 0, 39], speed: 3.6 },
    { name: '큰길', a: [2, 0, 52], b: [36, 0, 52], speed: 4.2, jumpy: true },
    { name: '지하 통로', a: [56, -4, 32.5], b: [90, -4, 32.5], speed: 3.4 },
    { name: '여관 2층', a: [46, 3.5, 22], b: [58, 3.5, 22], speed: 3.0 },
  ];

  const inside = (x, z, rc, m = 0) => x > rc[0] - m && x < rc[2] + m && z > rc[1] - m && z < rc[3] + m;
  // 깊은 눈: 숲, 구시가 골목의 집 벽 가장자리(1m) → 이동 85%
  function speedAt(x, y, z) {
    if (y > 0.2 || y < -0.2) return 1;
    if (inside(x, z, FOREST) && !inside(x, z, [18, 78, 24, 84])) return 0.85;
    if (inside(x, z, OLDTOWN)) {
      for (let i = 0; i < 10; i++) if (inside(x, z, BLD[i], 1.0) && !inside(x, z, BLD[i])) return 0.85;
    }
    return 1;
  }
  const iceAt = (x, y, z) => z > RIVER.z0 && z < RIVER.z1 && y < -0.2 && y > -0.7;
  // 눈 위(발자국이 남는 곳): 바깥 땅, 건물·광장·승강장 밖
  function snowAt(x, y, z) {
    if (Math.abs(y) > 0.15 || x < 0 || x > 120 || z < 0 || z > 90) return false;
    if (z > RIVER.z0 - 0.1 && z < RIVER.z1 + 0.1) return false;
    for (const rc of BLD) if (inside(x, z, rc)) return false;
    return true;
  }

  return {
    ...W, spawns, targetPaths, mats: MATS,
    ladders: B.ladders, pads: B.pads, indoorAt: darkIn(DARK), update() {},
    seaZ: 1e9, seaY: -100, deathY: -50, center: [60, 0, 45], size: [120, 90],
    id: 'snow', name: '눈 덮인 마을', safeDist: 15, fog: [0xdfe6ee, 60, 150], snow: true,
    speedAt, iceAt, snowAt, bld: BLD,
  };
}
