// 창고 골목 맵 (계획서 8장). 좌표: x 0→60 (서→동), z 0→60 (북→남), y 위. 1 = 1m.
// 빨강 기지 x 0~8, 파랑 기지 x 52~60.
import * as THREE from 'three';
import { getTexture } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 재질: tex 텍스처, tile 텍스처 한 장이 덮는 m, local=상자마다 한 장, sound 발소리 종류
const MATS = {
  brick: { tex: 'brick', tile: 2, sound: 'concrete' },
  block: { tex: 'block', tile: 2, sound: 'concrete' },
  plaster: { tex: 'plaster', tile: 2, sound: 'concrete' },
  plasterBlue: { tex: 'plaster', tile: 2, color: 0xb9cde0, sound: 'concrete' },
  concrete: { tex: 'concrete', tile: 2, sound: 'concrete' },
  barrier: { tex: 'concrete', tile: 1, color: 0xe6e2d8, sound: 'concrete' },
  tiles: { tex: 'tiles', tile: 4, sound: 'concrete' },
  asphalt: { tex: 'asphalt', tile: 2, sound: 'concrete' },
  grass: { tex: 'grass', tile: 2, sound: 'grass' },
  crate: { tex: 'crate', local: true, sound: 'wood' },
  wood: { tex: 'wood', tile: 1, sound: 'wood' },
  containerRed: { tex: 'metal', tile: 1, color: 0xc2533a, sound: 'metal' },
  containerBlue: { tex: 'metal', tile: 1, color: 0x4f7fbf, sound: 'metal' },
  containerGreen: { tex: 'metal', tile: 1, color: 0x5d9150, sound: 'metal' },
  steel: { tex: 'steel', tile: 1, sound: 'metal' },
  roof: { tex: 'roof', tile: 2, sound: 'metal' },
  barrel: { tex: 'barrel', local: true, color: 0xd0533c, sound: 'metal' },
  barrelBlue: { tex: 'barrel', local: true, color: 0x3f74b5, sound: 'metal' },
  window: { tex: 'window', local: true, sound: 'concrete' },
  door: { tex: 'door', local: true, sound: 'wood' },
  trim: { tex: 'concrete', tile: 1, color: 0x9a968c, sound: 'concrete' },
  paint: { color: 0xf2c94c, flat: true, overlay: true },
  white: { color: 0xeeeeee, flat: true, overlay: true },
  padRed: { color: 0xd9534f, flat: true, overlay: true },
  padBlue: { color: 0x4a86d4, flat: true, overlay: true },
  cityA: { tex: 'block', tile: 3, color: 0xb8b4ac, sound: 'concrete' },
  cityB: { tex: 'brick', tile: 3, color: 0xc8b8a8, sound: 'concrete' },
  cityC: { tex: 'plaster', tile: 3, color: 0xc0c8d0, sound: 'concrete' },
};

// 창고 안 (어둡게 칠할 영역)
const WAREHOUSE = { x0: 16, x1: 44, z0: 44, z1: 56, y1: 8 };
const inWarehouse = (x, y, z) => x > WAREHOUSE.x0 + 0.05 && x < WAREHOUSE.x1 - 0.05 && z > WAREHOUSE.z0 + 0.05 && z < WAREHOUSE.z1 - 0.05 && y < 7.75;

class Builder {
  constructor() {
    this.groups = new Map();
    this.colliders = [];
  }
  g(mat) {
    if (!this.groups.has(mat)) this.groups.set(mat, { p: [], n: [], uv: [], c: [] });
    return this.groups.get(mat);
  }
  // 사각형 면 하나. v: 네 꼭짓점(반시계), nrm: 법선, uvs: 네 uv
  quad(mat, v, nrm, uvs, shadeFn) {
    const G = this.g(mat);
    const idx = [0, 1, 2, 0, 2, 3];
    for (const i of idx) {
      const p = v[i];
      G.p.push(p[0], p[1], p[2]);
      G.n.push(nrm[0], nrm[1], nrm[2]);
      G.uv.push(uvs[i][0], uvs[i][1]);
      const s = shadeFn ? shadeFn(p, nrm) : 1;
      G.c.push(s, s, s);
    }
  }
  // 상자. faces: 그릴 면 (기본 전부, 바닥에 닿은 아랫면 제외)
  box(x0, y0, z0, x1, y1, z1, mat, opt = {}) {
    const m = MATS[mat];
    if (opt.collide !== false) this.colliders.push({ min: [x0, y0, z0], max: [x1, y1, z1], mat });
    if (opt.visual === false) return;
    const T = m.tile || 1;
    const local = m.local;
    const uvf = (a, b, a0, b0, sa, sb) => (local ? [(a - a0) / sa, (b - b0) / sb] : [a / T, b / T]);
    const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
    const shade = (p, n) => {
      let s = 1;
      if (n[1] === 0) {
        // 벽 아랫부분 살짝 어둡게 (가짜 그림자)
        const floorY = p[1] < 0.02 ? 0 : (Math.abs(p[1] - 4) < 0.02 && inWarehouse(p[0], 4.5, p[2])) ? 4 : null;
        if (floorY !== null) s *= 0.72;
      }
      const cx = p[0] + n[0] * 0.02, cy = p[1] + n[1] * 0.02, cz = p[2] + n[2] * 0.02;
      if (inWarehouse(cx, cy, cz) && !opt.noDark) s *= 0.62;
      if (opt.shade) s *= opt.shade;
      return s;
    };
    const skip = opt.skip || '';
    // +X
    if (!skip.includes('px')) this.quad(mat, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0],
      [uvf(-z1, y0, -z1, y0, sz, sy), uvf(-z0, y0, -z1, y0, sz, sy), uvf(-z0, y1, -z1, y0, sz, sy), uvf(-z1, y1, -z1, y0, sz, sy)], shade);
    // -X
    if (!skip.includes('nx')) this.quad(mat, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0],
      [uvf(z0, y0, z0, y0, sz, sy), uvf(z1, y0, z0, y0, sz, sy), uvf(z1, y1, z0, y0, sz, sy), uvf(z0, y1, z0, y0, sz, sy)], shade);
    // +Z
    if (!skip.includes('pz')) this.quad(mat, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1],
      [uvf(x0, y0, x0, y0, sx, sy), uvf(x1, y0, x0, y0, sx, sy), uvf(x1, y1, x0, y0, sx, sy), uvf(x0, y1, x0, y0, sx, sy)], shade);
    // -Z
    if (!skip.includes('nz')) this.quad(mat, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1],
      [uvf(-x1, y0, -x1, y0, sx, sy), uvf(-x0, y0, -x1, y0, sx, sy), uvf(-x0, y1, -x1, y0, sx, sy), uvf(-x1, y1, -x1, y0, sx, sy)], shade);
    // +Y
    if (!skip.includes('py')) this.quad(mat, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0],
      [uvf(x0, -z1, x0, -z1, sx, sz), uvf(x1, -z1, x0, -z1, sx, sz), uvf(x1, -z0, x0, -z1, sx, sz), uvf(x0, -z0, x0, -z1, sx, sz)], shade);
    // -Y (땅에 붙은 상자는 생략)
    if (y0 > 0.001 && !skip.includes('ny')) this.quad(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0],
      [uvf(x0, z0, x0, z0, sx, sz), uvf(x1, z0, x0, z0, sx, sz), uvf(x1, z1, x0, z0, sx, sz), uvf(x0, z1, x0, z0, sx, sz)], shade);
  }
  // 바닥에 까는 평면 (충돌 없음)
  flat(x0, z0, x1, z1, y, mat) {
    const m = MATS[mat]; const T = m.tile || 1;
    const sh = (p) => (inWarehouse(p[0], p[1] + 0.1, p[2]) ? 0.62 : 1);
    this.quad(mat, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0],
      [[x0 / T, -z1 / T], [x1 / T, -z1 / T], [x1 / T, -z0 / T], [x0 / T, -z0 / T]], sh);
  }
  // 벽에 붙이는 장식 사각형 (창문·문). axis: 'x' 면이면 x 고정
  decal(axis, c, a0, a1, y0, y1, dir, mat) {
    const o = c + dir * 0.03;
    if (axis === 'x') {
      const v = dir > 0 ? [[o, y0, a1], [o, y0, a0], [o, y1, a0], [o, y1, a1]] : [[o, y0, a0], [o, y0, a1], [o, y1, a1], [o, y1, a0]];
      this.quad(mat, v, [dir, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    } else {
      const v = dir > 0 ? [[a0, y0, o], [a1, y0, o], [a1, y1, o], [a0, y1, o]] : [[a1, y0, o], [a0, y0, o], [a0, y1, o], [a1, y1, o]];
      this.quad(mat, v, [0, 0, dir], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
  }
  // 구멍(문·창문)이 있는 벽. axis 'x': x 방향으로 뻗은 벽 (두께는 z)
  wall(axis, a0, a1, t0, t1, y0, y1, mat, holes = []) {
    const cuts = [a0, a1];
    for (const h of holes) cuts.push(h.a, h.b);
    const pts = [...new Set(cuts.filter((v) => v >= a0 && v <= a1))].sort((p, q) => p - q);
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      if (q - p < 1e-6) continue;
      const covering = holes.filter((h) => h.a <= p + 1e-6 && h.b >= q - 1e-6).sort((u, v) => u.y0 - v.y0);
      let segs = [[y0, y1]];
      for (const h of covering) {
        const next = [];
        for (const [s0, s1] of segs) {
          if (h.y1 <= s0 || h.y0 >= s1) { next.push([s0, s1]); continue; }
          if (h.y0 > s0) next.push([s0, h.y0]);
          if (h.y1 < s1) next.push([h.y1, s1]);
        }
        segs = next;
      }
      for (const [s0, s1] of segs) {
        if (axis === 'x') this.box(p, s0, t0, q, s1, t1, mat);
        else this.box(t0, s0, p, t1, s1, q, mat);
      }
    }
  }
}

// 6m 건물 + 창문 장식 + 아래 띠
function building(B, x0, z0, x1, z1, h, mat, r) {
  B.box(x0, 0, z0, x1, h, z1, mat);
  B.box(x0 - 0.06, 0, z0 - 0.06, x1 + 0.06, 0.45, z1 + 0.06, 'trim', { collide: false, skip: 'py' });
  B.box(x0 - 0.15, h, z0 - 0.15, x1 + 0.15, h + 0.3, z1 + 0.15, 'trim', { collide: false });
  const faces = [
    ['z', z0, x0, x1, -1], ['z', z1, x0, x1, 1], ['x', x0, z0, z1, -1], ['x', x1, z0, z1, 1],
  ];
  for (const [axis, c, a0, a1, dir] of faces) {
    const len = a1 - a0;
    const n = Math.floor((len - 1) / 3);
    if (n < 1) continue;
    const start = a0 + (len - n * 3) / 2 + 0.9;
    for (let i = 0; i < n; i++) {
      const a = start + i * 3;
      if (r() < 0.85) B.decal(axis, c, a, a + 1.2, 3.4, 4.7, dir, 'window');
      if (r() < 0.3) B.decal(axis, c, a, a + 1.2, 1.0, 2.2, dir, 'window');
      else if (r() < 0.12) B.decal(axis, c, a + 0.05, a + 1.15, 0.45, 2.5, dir, 'door');
    }
  }
}

// 창고 선반: 기둥 + 선반 판 + 가운데 뒷판 + 작은 상자 (보이는 그대로 충돌)
function rack(B, x0, z0, x1, z1, h, r) {
  const zm = (z0 + z1) / 2;
  for (const x of [x0, x1 - 0.08]) for (const z of [z0, z1 - 0.08]) B.box(x, 0, z, x + 0.08, h, z + 0.08, 'steel');
  B.box(x0 + 0.08, 0.3, zm - 0.03, x1 - 0.08, h, zm + 0.03, 'steel');
  for (const y of [0.1, 0.95, 1.8]) B.box(x0, y, z0, x1, y + 0.06, z1, 'wood');
  B.box(x0, h - 0.06, z0, x1, h, z1, 'wood');
  for (const y of [0.16, 1.01, 1.86]) {
    for (let x = x0 + 0.2; x < x1 - 0.6; x += 0.7 + r() * 0.5) {
      if (r() < 0.35) continue;
      const s = 0.4 + r() * 0.2, front = r() < 0.5;
      const zz = front ? z0 + 0.06 : zm + 0.06;
      if (y + s < h - 0.06 && (y > 1 ? y + s < h - 0.06 : y + s < 0.95)) B.box(x, y, zz, x + s, y + s, zz + s, 'crate');
    }
  }
}

function crate(B, x, z, y = 0, s = 1) { B.box(x, y, z, x + s, y + s, z + s, 'crate'); }
function barrel(B, x, z, y = 0, mat = 'barrel') { B.box(x, y, z, x + 0.6, y + 0.9, z + 0.6, mat); }

export function buildMap(scene, renderer) {
  const B = new Builder();
  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // ── 땅 (충돌용 하나 + 보이는 바닥 여러 장)
  B.box(-1, -1, -1, 61, 0, 61, 'asphalt', { visual: false });
  B.flat(0, 0, 8, 60, 0, 'grass');
  B.flat(52, 0, 60, 60, 0, 'grass');
  B.flat(8, 0, 52, 20, 0, 'asphalt');
  B.flat(8, 20, 20, 40, 0, 'asphalt');
  B.flat(40, 20, 52, 40, 0, 'asphalt');
  B.flat(20, 20, 40, 40, 0, 'tiles');
  B.flat(8, 40, 52, 44, 0, 'asphalt');
  B.flat(8, 44, 16, 60, 0, 'asphalt');
  B.flat(44, 44, 52, 60, 0, 'asphalt');
  B.flat(16, 56, 44, 60, 0, 'asphalt');
  B.flat(16, 44, 44, 56, 0, 'concrete');
  // 바깥 땅 (벽 너머)
  B.flat(-80, -80, 140, -1, -0.05, 'asphalt');
  B.flat(-80, 61, 140, 140, -0.05, 'asphalt');
  B.flat(-80, -1, -1, 61, -0.05, 'asphalt');
  B.flat(61, -1, 140, 61, -0.05, 'asphalt');

  // 도로 표시 (노란 점선)
  for (let x = 10; x < 50; x += 4) { B.flat(x, 7.9, x + 2, 8.1, 0.001, 'paint'); B.flat(x, 41.9, x + 2, 42.1, 0.001, 'paint'); }
  // 부활 지점 표시
  const spawnZ = [8, 16, 26, 34, 44, 52];
  for (const z of spawnZ) { B.flat(3.2, z - 0.8, 4.8, z + 0.8, 0.001, 'padRed'); B.flat(55.2, z - 0.8, 56.8, z + 0.8, 0.001, 'padBlue'); }

  // ── 바깥벽 (높이 4m)
  B.box(-1, 0, -1, 0, 4, 61, 'block', { skip: 'nx' });
  B.box(60, 0, -1, 61, 4, 61, 'block', { skip: 'px' });
  B.box(0, 0, -1, 60, 4, 0, 'block', { skip: 'nz' });
  B.box(0, 0, 60, 60, 4, 61, 'block', { skip: 'pz' });
  B.box(-1.1, 4, -1.1, 61.1, 4.2, 0.1, 'trim', { collide: false });
  B.box(-1.1, 4, 59.9, 61.1, 4.2, 61.1, 'trim', { collide: false });
  B.box(-1.1, 4, 0.1, 0.1, 4.2, 59.9, 'trim', { collide: false });
  B.box(59.9, 4, 0.1, 61.1, 4.2, 59.9, 'trim', { collide: false });

  // ── 건물 (높이 6m)
  building(B, 8, 0, 52, 4, 6, 'brick', r);          // 북쪽 끝
  building(B, 8, 12, 22, 20, 6, 'plaster', r);      // 북서
  building(B, 26, 12, 34, 20, 6, 'brick', r);       // 북쪽 가운데
  building(B, 38, 12, 52, 20, 6, 'plasterBlue', r); // 북동
  building(B, 8, 20, 20, 28, 6, 'brick', r);        // 서쪽 위
  building(B, 40, 20, 52, 28, 6, 'brick', r);       // 동쪽 위
  building(B, 8, 32, 20, 40, 6, 'plasterBlue', r);  // 서쪽 아래
  building(B, 40, 32, 52, 40, 6, 'plaster', r);     // 동쪽 아래

  // ── 북쪽 골목 상자
  crate(B, 17, 6); crate(B, 42, 8.5); crate(B, 43, 8.5);
  barrel(B, 11.2, 4.3); barrel(B, 48.3, 11.1, 0, 'barrelBlue');

  // ── 중앙 광장: 컨테이너 + 네 귀퉁이 상자
  B.box(28, 0, 29, 32, 2.5, 31, 'containerRed');
  crate(B, 22.5, 22.5); crate(B, 36.5, 22.5); crate(B, 22.5, 36.5); crate(B, 36.5, 36.5);

  // ── 통로·기지 엄폐물
  barrel(B, 13, 28.3); barrel(B, 46.4, 31.1, 0, 'barrelBlue');
  for (const z of [9, 21, 37, 49]) {
    B.box(6.6, 0, z, 7.2, 1, z + 2, 'barrier');
    B.box(52.8, 0, z, 53.4, 1, z + 2, 'barrier');
  }
  crate(B, 0.5, 0.5); crate(B, 0.5, 58.5); crate(B, 58.5, 0.5); crate(B, 58.5, 58.5);
  crate(B, 1.5, 0.5); crate(B, 57.5, 58.5);

  // ── 창고 뒤쪽 골목
  B.box(9, 0, 57, 11, 1.4, 58.6, 'containerGreen');
  crate(B, 46, 57); crate(B, 47, 57); crate(B, 46, 58);
  barrel(B, 13, 45); barrel(B, 50.4, 46, 0, 'barrelBlue'); barrel(B, 20, 58.6);
  B.box(33, 0, 57.2, 37, 2.5, 59.6, 'containerBlue');

  // ── 2층 창고 (28×12, 1층 높이 4m)
  const W = WAREHOUSE, T = 0.3, H = 8;
  const DOOR = 3, WIN0 = 5.2, WIN1 = 6.6;
  B.wall('x', W.x0, W.x1, W.z0, W.z0 + T, 0, H, 'block', [
    { a: 21, b: 23, y0: 0, y1: DOOR }, { a: 37, b: 39, y0: 0, y1: DOOR },
    { a: 19.5, b: 22, y0: WIN0, y1: WIN1 }, { a: 25, b: 27.5, y0: WIN0, y1: WIN1 },
    { a: 32.5, b: 35, y0: WIN0, y1: WIN1 }, { a: 38, b: 40.5, y0: WIN0, y1: WIN1 },
  ]);
  B.wall('x', W.x0, W.x1, W.z1 - T, W.z1, 0, H, 'block', [{ a: 29, b: 31, y0: 0, y1: DOOR }]);
  B.wall('z', W.z0 + T, W.z1 - T, W.x0, W.x0 + T, 0, H, 'block', [{ a: 46, b: 48.5, y0: 0, y1: DOOR }]);
  B.wall('z', W.z0 + T, W.z1 - T, W.x1 - T, W.x1, 0, H, 'block', [{ a: 46, b: 48.5, y0: 0, y1: DOOR }]);
  // 지붕
  B.box(W.x0 - 0.2, H - 0.3, W.z0 - 0.2, W.x1 + 0.2, H, W.z1 + 0.2, 'roof');
  // 창틀
  for (const [a, b] of [[19.5, 22], [25, 27.5], [32.5, 35], [38, 40.5]]) {
    B.box(a - 0.1, WIN0 - 0.12, W.z0 - 0.1, b + 0.1, WIN0, W.z0 + T + 0.1, 'trim');
  }
  // 2층 바닥 (계단 구멍 제외) : 윗면 y=4
  const S0 = 3.7, S1 = 4;
  const ix0 = W.x0 + T, ix1 = W.x1 - T, iz0 = W.z0 + T, iz1 = W.z1 - T;
  B.box(ix0, S0, iz0, ix1, S1, 50, 'concrete');
  B.box(18.3, S0, 50, 41.7, S1, iz1, 'concrete');
  B.box(ix0, S0, 54.8, 18.3, S1, iz1, 'concrete');
  B.box(41.7, S0, 54.8, ix1, S1, iz1, 'concrete');
  // 계단 (양쪽 끝, 16칸 × 0.25m)
  for (let i = 0; i < 16; i++) {
    const za = 50 + 0.3 * i, zb = za + 0.3, top = (i + 1) * 0.25;
    B.box(ix0, 0, za, 18.3, top, zb, 'steel');
    B.box(41.7, 0, za, ix1, top, zb, 'steel');
  }
  // 2층 난간
  B.box(18.3, S1, 50, 18.4, S1 + 1, 54.5, 'steel');
  B.box(41.6, S1, 50, 41.7, S1 + 1, 54.5, 'steel');
  B.box(ix0, S1, 49.9, 18.4, S1 + 1, 50, 'steel');
  B.box(41.6, S1, 49.9, ix1, S1 + 1, 50, 'steel');
  // 1층: 근접전 구역 (선반, 상자, 드럼통)
  rack(B, 23, 49, 27, 50, 2.6, r);
  rack(B, 33, 49, 37, 50, 2.6, r);
  crate(B, 19.5, 52); crate(B, 20.5, 52); crate(B, 19.5, 53);
  crate(B, 29, 46.5); crate(B, 30, 46.5);
  crate(B, 25.5, 52.8, 0, 1.5);
  crate(B, 32, 53); crate(B, 33, 53);
  crate(B, 39.5, 51.5); crate(B, 40.5, 51.5);
  B.box(28.4, 0, 51.6, 30.6, 0.15, 52.8, 'wood');
  barrel(B, 25, 45); barrel(B, 35.5, 54.6); barrel(B, 22, 54.8, 0, 'barrelBlue');
  // 2층: 창문 옆 엄폐 상자 (과녁 길 z 45.6~47.4 은 비움)
  crate(B, 20, 49, S1); crate(B, 21, 49, S1);
  crate(B, 27, 52, S1); crate(B, 28, 52, S1);
  crate(B, 32, 49, S1);
  crate(B, 38, 52.5, S1); crate(B, 38, 53.5, S1);
  crate(B, 35.5, 50.8, S1);

  // ── 벽 너머 도시 (보이기만 함)
  const cityMats = ['cityA', 'cityB', 'cityC'];
  const ring = [];
  for (let x = -10; x < 70; x += 10 + Math.floor(r() * 4)) ring.push([x, -26, x + 9, -6], [x, 66, x + 9, 86]);
  for (let z = -2; z < 62; z += 10 + Math.floor(r() * 4)) ring.push([-26, z, -6, z + 9], [66, z, 86, z + 9]);
  for (const [a, b, c, d] of ring) {
    const h = 9 + Math.floor(r() * 18);
    const mat = cityMats[Math.floor(r() * 3)];
    B.box(a, 0, b, c, h, d, mat, { collide: false });
    const faces = [['z', d, a, c, 1], ['z', b, a, c, -1], ['x', c, b, d, 1], ['x', a, b, d, -1]];
    for (const [axis, cc, a0, a1, dir] of faces) {
      for (let y = 2.5; y < h - 1.5; y += 3) for (let s = a0 + 1; s < a1 - 1.4; s += 2.4) {
        if (r() < 0.8) B.decal(axis, cc, s, s + 1.2, y, y + 1.4, dir, 'window');
      }
    }
  }

  // ── 메시 만들기
  const meshes = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  for (const [mat, G] of B.groups) {
    const m = MATS[mat];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(G.n, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(G.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(G.c, 3));
    geo.computeBoundingSphere();
    const material = new THREE.MeshLambertMaterial({
      map: m.tex ? getTexture(m.tex, Math.min(4, maxAniso)) : null,
      color: m.color ?? 0xffffff,
      vertexColors: true,
    });
    if (m.overlay) { material.polygonOffset = true; material.polygonOffsetFactor = -2; material.polygonOffsetUnits = -2; }
    const mesh = new THREE.Mesh(geo, material);
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = !m.overlay && !m.flat;
    mesh.receiveShadow = true;
    mesh.userData.mat = mat;
    scene.add(mesh);
    meshes.push(mesh);
  }

  const colliders = B.colliders;

  // 바닥 재질 (발소리용)
  function surfaceAt(x, y, z) {
    if (y < 0.05) {
      if (x < 8 || x > 52) return 'grass';
      return 'concrete';
    }
    let best = null;
    for (const c of colliders) {
      if (Math.abs(c.max[1] - y) < 0.06 && x >= c.min[0] - 0.36 && x <= c.max[0] + 0.36 && z >= c.min[2] - 0.36 && z <= c.max[2] + 0.36) { best = c; break; }
    }
    return best ? (MATS[best.mat].sound || 'concrete') : 'concrete';
  }

  // 광선 판정: 가장 가까운 상자
  function raycast(o, d, maxDist = 300) {
    let bestT = maxDist, best = null, bestAxis = -1, bestSign = 0;
    const inv = [1 / d[0], 1 / d[1], 1 / d[2]];
    for (const c of colliders) {
      let tmin = 0, tmax = bestT, axis = -1, sign = 0;
      let ok = true;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-12) {
          if (o[k] < c.min[k] || o[k] > c.max[k]) { ok = false; break; }
          continue;
        }
        let t1 = (c.min[k] - o[k]) * inv[k], t2 = (c.max[k] - o[k]) * inv[k];
        let s = -1;
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
        if (t1 > tmin) { tmin = t1; axis = k; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) { ok = false; break; }
      }
      if (ok && axis >= 0 && tmin < bestT) { bestT = tmin; best = c; bestAxis = axis; bestSign = sign; }
    }
    if (!best) return null;
    const normal = [0, 0, 0]; normal[bestAxis] = bestSign;
    return {
      t: bestT,
      point: [o[0] + d[0] * bestT, o[1] + d[1] * bestT, o[2] + d[2] * bestT],
      normal, mat: best.mat, sound: MATS[best.mat].sound || 'concrete',
    };
  }

  const spawns = {
    red: spawnZ.map((z) => ({ x: 4, z, yaw: -Math.PI / 2 })),
    blue: spawnZ.map((z) => ({ x: 56, z, yaw: Math.PI / 2 })),
  };

  // 움직이는 과녁 5개의 길 (1단계 연습용)
  const targetPaths = [
    { name: '광장', a: [24, 0, 26], b: [36, 0, 26], speed: 3.6 },
    { name: '북쪽 골목', a: [12, 0, 8.6], b: [47, 0, 8.6], speed: 5.2 },
    { name: '서쪽 통로', a: [9.5, 0, 30], b: [19, 0, 30], speed: 3.0 },
    { name: '창고 2층', a: [21, 4, 46.5], b: [39, 4, 46.5], speed: 3.2 },
    { name: '창고 앞길', a: [12, 0, 42], b: [48, 0, 42], speed: 4.6, jumpy: true },
  ];

  return { meshes, colliders, surfaceAt, raycast, spawns, targetPaths, mats: MATS };
}

// 하늘과 구름
export function buildSky(scene) {
  const geo = new THREE.SphereGeometry(500, 24, 12);
  const top = new THREE.Color(0x4f95e0), mid = new THREE.Color(0xa8d0f5), bot = new THREE.Color(0xdcebf7);
  const cols = [];
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 500;
    const c = y > 0.15 ? mid.clone().lerp(top, Math.min(1, (y - 0.15) / 0.6)) : bot.clone().lerp(mid, Math.max(0, (y + 0.05) / 0.2));
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);

  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.92 });
  const parts = [];
  let s = 3;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 16; i++) {
    const n = 2 + Math.floor(r() * 3);
    const a = r() * Math.PI * 2, dist = 90 + r() * 170;
    const cx = 30 + Math.cos(a) * dist, cy = 70 + r() * 30, cz = 30 + Math.sin(a) * dist;
    for (let j = 0; j < n; j++) {
      const w = 14 + r() * 22, d = 8 + r() * 14;
      const g = new THREE.BoxGeometry(w, 4 + r() * 3, d);
      g.translate(cx + (r() - 0.5) * 20, cy + r() * 2, cz + (r() - 0.5) * 12);
      parts.push(g);
    }
  }
  const clouds = new THREE.Mesh(mergeGeometries(parts), cloudMat);
  scene.add(clouds);
  return { sky, clouds };
}
