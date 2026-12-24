// 화물항 맵 (계획서 8장). 좌표: x 0→120 (서→동), z 0→90 (북→남), y 위. 1 = 1m.
// 부두 땅(y 0)은 z 69 까지, 그 남쪽은 바다(수면 y -1.5). 화물선은 z 71~87.
// 건물 5채(하역 창고·사무동·관제탑·냉동 창고·정비소), 컨테이너 야적장, 크레인 A·B, 화물선.
import * as THREE from 'three';
import { getTexture } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SEA_Z = 69;      // 부두 끝. 이보다 남쪽은 바다
export const SEA_Y = -1.5;    // 수면
export const DEATH_Y = -0.8;  // 발이 이보다 내려가면 바다에 빠진 것

// 재질: tex 텍스처, tile 텍스처 한 장이 덮는 m, local=상자마다 한 장, sound 발소리·탄착 소리 종류
// basic=빛을 받지 않고 늘 밝게(전등·점프대), overlay=바닥에 겹쳐 그리는 표시
export const MATS = {
  concrete: { tex: 'concrete', tile: 2, sound: 'concrete' },
  quay: { tex: 'concrete', tile: 3, color: 0xd9d4c8, sound: 'concrete' },
  asphalt: { tex: 'asphalt', tile: 2, sound: 'concrete' },
  tiles: { tex: 'tiles', tile: 4, sound: 'concrete' },
  plaster: { tex: 'plaster', tile: 2, sound: 'concrete' },
  brick: { tex: 'brick', tile: 2, sound: 'concrete' },
  block: { tex: 'block', tile: 2, sound: 'concrete' },
  trim: { tex: 'concrete', tile: 1, color: 0x9a968c, sound: 'concrete' },
  wood: { tex: 'wood', tile: 1, sound: 'wood' },
  crate: { tex: 'crate', local: true, sound: 'wood' },
  barrel: { tex: 'barrel', local: true, sound: 'metal' },
  window: { tex: 'window', local: true, sound: 'concrete' },
  roof: { tex: 'roof', tile: 2, sound: 'metal' },
  steel: { tex: 'steel', tile: 1, sound: 'metal' },
  paint: { tex: 'steel', tile: 1, sound: 'metal' },          // 칠한 철 (색은 상자마다 tint)
  clad: { tex: 'cladding', tile: 2.4, sound: 'metal' },      // 골판 외벽 (tint)
  panel: { tex: 'panel', tile: 2, sound: 'metal' },          // 냉동 창고 단열 패널
  hull: { tex: 'hull', tile: 3, sound: 'metal' },            // 선체 (tint)
  deck: { tex: 'deck', tile: 2, sound: 'metal' },
  grate: { tex: 'grate', tile: 1, sound: 'metal' },
  hazard: { tex: 'hazard', tile: 1, sound: 'metal' },
  container: { tex: 'metal', tile: 1.2, sound: 'metal' },    // 컨테이너 몸통 (tint)
  cdoor: { tex: 'cdoor', local: true, sound: 'metal' },      // 컨테이너 문 (tint)
  pad: { tex: 'pad', local: true, basic: true, sound: 'metal' },
  padMark: { tex: 'pad', local: true, overlay: true, flat: true },
  water: { tex: 'water', tile: 5, sound: 'water', noShadow: true },
  tire: { tex: 'tire', local: true, sound: 'wood' },
  lamp: { color: 0xfff1c4, basic: true, flat: true },
  glass: { color: 0x8fb4c8, flat: true, sound: 'metal' },
  paintY: { color: 0xf2c94c, flat: true, overlay: true },
  white: { color: 0xeeeeee, flat: true, overlay: true },
  farA: { tex: 'block', tile: 3, color: 0xb8b4ac, sound: 'concrete' },
  farB: { tex: 'brick', tile: 3, color: 0xc8b8a8, sound: 'concrete' },
  farC: { tex: 'plaster', tile: 3, color: 0xc0c8d0, sound: 'concrete' },
  // 눈 덮인 마을
  snow: { tex: 'snow', tile: 3, sound: 'snow' },
  snowroad: { tex: 'snowroad', tile: 3, sound: 'snow', overlay: true, flat: true },
  drift: { tex: 'snow', tile: 2, sound: 'snow' },              // 눈더미·지붕 눈
  ice: { tex: 'ice', tile: 4, color: 0x9cc2de, sound: 'ice' },
  stone: { tex: 'stone', tile: 2, sound: 'concrete' },
  cobble: { tex: 'cobble', tile: 2, sound: 'concrete' },
  timber: { tex: 'timber', tile: 2, sound: 'wood' },           // 판자 벽 (tint)
  shingle: { tex: 'shingle', tile: 1.5, sound: 'wood' },       // 지붕 (tint)
  floor: { tex: 'wood', tile: 1.5, sound: 'wood' },            // 실내 마루
  bark: { tex: 'bark', tile: 1, sound: 'wood' },
  pine: { tex: 'pine', tile: 2, sound: 'wood' },
  log: { tex: 'log', tile: 1, sound: 'wood' },
  rug: { tex: 'rug', local: true, overlay: true, flat: true },
  tunnel: { tex: 'stone', tile: 2, color: 0xb0aaa0, sound: 'concrete' },
  door: { tex: 'door', local: true, sound: 'wood' },
};

// 같은 평면에 겹칠 때 앞에 보일 순서 (클수록 앞). 바닥·큰 벽 < 벽 마감 < 바닥판 < 띠·지붕 < 물건
const LAYER = {
  plaster: 1, brick: 1, block: 1, clad: 1, panel: 1, hull: 1,
  deck: 2, wood: 2, grate: 2,
  tiles: 3, trim: 3, roof: 3,
  timber: 1, stone: 1, tunnel: 1, snow: 1,
  floor: 2, ice: 2, cobble: 2,
  shingle: 3, drift: 3, log: 3, bark: 3, pine: 3,
  steel: 4, paint: 4, container: 4, cdoor: 4, crate: 4, barrel: 4, tire: 4, hazard: 4, window: 4, glass: 4, lamp: 4, pad: 4,
};

// 두 상자가 맞닿은 안쪽 면 지우기: 반대쪽을 보는 면이 같은 평면에서 완전히 덮으면 보이지 않는 면.
// (벽 조각 끝면 등. 남겨 두면 비스듬히 볼 때 벽 위로 줄처럼 비쳐 보임)
const SEE_THROUGH = new Set(['glass', 'water', 'padMark', 'paintY', 'white', 'lamp']);
function dropInner(groups) {
  const all = [];
  for (const [mat, G] of groups) {
    if (SEE_THROUGH.has(mat)) continue;
    G.cut = new Map(); // 면 번호 → 남은 조각들 (없으면 그대로)
    G.q.forEach((q, i) => { if (q) all.push({ q, G, i }); });
  }
  const E = 1e-4;
  const byPlane = new Map();
  for (const f of all) {
    const key = (f.q.k >> 1) + ':' + Math.round(f.q.c * 1000);
    if (!byPlane.has(key)) byPlane.set(key, []);
    byPlane.get(key).push(f);
  }
  for (const list of byPlane.values()) {
    if (list.length < 2) continue;
    for (const a of list) {
      let rest = [[a.q.a0, a.q.a1, a.q.b0, a.q.b1]];
      for (const b of list) {
        if ((a.q.k & 1) === (b.q.k & 1)) continue; // 반대 방향끼리만 맞닿음
        const B = b.q;
        if (B.a1 <= a.q.a0 + E || B.a0 >= a.q.a1 - E || B.b1 <= a.q.b0 + E || B.b0 >= a.q.b1 - E) continue;
        // 사각형 빼기: 겹치지 않는 부분만 남김 (최대 4조각)
        const next = [];
        for (const [x0, x1, y0, y1] of rest) {
          if (B.a1 <= x0 + E || B.a0 >= x1 - E || B.b1 <= y0 + E || B.b0 >= y1 - E) { next.push([x0, x1, y0, y1]); continue; }
          const cx0 = Math.max(x0, B.a0), cx1 = Math.min(x1, B.a1);
          if (B.a0 > x0 + E) next.push([x0, B.a0, y0, y1]);
          if (B.a1 < x1 - E) next.push([B.a1, x1, y0, y1]);
          if (B.b0 > y0 + E) next.push([cx0, cx1, y0, B.b0]);
          if (B.b1 < y1 - E) next.push([cx0, cx1, B.b1, y1]);
        }
        rest = next;
        if (!rest.length) break;
      }
      if (rest.length !== 1 || rest[0][0] !== a.q.a0 || rest[0][1] !== a.q.a1 || rest[0][2] !== a.q.b0 || rest[0][3] !== a.q.b1) a.G.cut.set(a.i, rest);
    }
  }
  for (const G of groups.values()) if (G.cut) { applyCuts(G); delete G.cut; }
}
// 잘린 면을 남은 조각으로 바꿔 넣음 (uv·색은 원래 네 모서리에서 이어서 계산)
function applyCuts(G) {
  if (!G.cut.size) return;
  const P = [], N = [], UV = [], Cc = [], Qn = [];
  const n = G.q.length;
  const corner = [0, 1, 2, 5]; // 면 하나 = 꼭짓점 6개 (0,1,2,0,2,3)
  for (let i = 0; i < n; i++) {
    const pieces = G.cut.get(i);
    const base = i * 6;
    if (!pieces) {
      for (let k = 0; k < 6; k++) {
        P.push(G.p[(base + k) * 3], G.p[(base + k) * 3 + 1], G.p[(base + k) * 3 + 2]);
        N.push(G.n[(base + k) * 3], G.n[(base + k) * 3 + 1], G.n[(base + k) * 3 + 2]);
        UV.push(G.uv[(base + k) * 2], G.uv[(base + k) * 2 + 1]);
        Cc.push(G.c[(base + k) * 3], G.c[(base + k) * 3 + 1], G.c[(base + k) * 3 + 2]);
      }
      Qn.push(G.q[i]);
      continue;
    }
    const q = G.q[i], ax = q.k >> 1, [o0, o1] = [0, 1, 2].filter((x) => x !== ax);
    const cs = corner.map((k) => {
      const v = base + k;
      return { p: [G.p[v * 3], G.p[v * 3 + 1], G.p[v * 3 + 2]], uv: [G.uv[v * 2], G.uv[v * 2 + 1]], c: [G.c[v * 3], G.c[v * 3 + 1], G.c[v * 3 + 2]], n: [G.n[v * 3], G.n[v * 3 + 1], G.n[v * 3 + 2]] };
    });
    // (a,b) 위치의 값: 네 모서리 사이를 이어서
    const at = (a, b, f) => {
      const t = (a - q.a0) / (q.a1 - q.a0 || 1), u = (b - q.b0) / (q.b1 - q.b0 || 1);
      const pick = (ea, eb) => cs.find((c) => Math.abs(c.p[o0] - ea) < 1e-6 && Math.abs(c.p[o1] - eb) < 1e-6)[f];
      const c00 = pick(q.a0, q.b0), c10 = pick(q.a1, q.b0), c11 = pick(q.a1, q.b1), c01 = pick(q.a0, q.b1);
      return c00.map((_, j) => c00[j] * (1 - t) * (1 - u) + c10[j] * t * (1 - u) + c11[j] * t * u + c01[j] * (1 - t) * u);
    };
    for (const [x0, x1, y0, y1] of pieces) {
      // 원래 모서리 순서(감김 방향)를 그대로 두고 좌표만 조각 크기로
      const vs = cs.map((c) => {
        const a = Math.abs(c.p[o0] - q.a0) < 1e-6 ? x0 : x1, b = Math.abs(c.p[o1] - q.b0) < 1e-6 ? y0 : y1;
        const p = c.p.slice(); p[o0] = a; p[o1] = b;
        return { p, uv: at(a, b, 'uv'), c: at(a, b, 'c'), n: c.n };
      });
      for (const k of [0, 1, 2, 0, 2, 3]) { const v = vs[k]; P.push(...v.p); N.push(...v.n); UV.push(...v.uv); Cc.push(...v.c); }
      Qn.push({ k: q.k, c: q.c, a0: x0, a1: x1, b0: y0, b1: y1 });
    }
  }
  G.p = P; G.n = N; G.uv = UV; G.c = Cc; G.q = Qn;
}
function removeQuads(G, drop) {
  const n = G.q.length;
  if (!drop.some((d) => d)) return;
  const keep = (arr, w) => { const out = []; for (let i = 0; i < n; i++) if (!drop[i]) for (let k = i * 6 * w; k < (i + 1) * 6 * w; k++) out.push(arr[k]); return out; };
  G.p = keep(G.p, 3); G.n = keep(G.n, 3); G.uv = keep(G.uv, 2); G.c = keep(G.c, 3);
  G.q = G.q.filter((_, i) => !drop[i]);
}

// 같은 재질 안에서 다른 면에 완전히 덮인(같은 평면·같은 방향) 면을 지움
function dropCovered(G) {
  const n = G.q.length;
  const idx = [];
  for (let i = 0; i < n; i++) if (G.q[i]) idx.push(i);
  idx.sort((i, j) => G.q[i].k - G.q[j].k || G.q[i].c - G.q[j].c);
  const drop = new Uint8Array(n);
  const E = 1e-4;
  for (let s0 = 0; s0 < idx.length;) {
    let s1 = s0 + 1;
    const a = G.q[idx[s0]];
    while (s1 < idx.length && G.q[idx[s1]].k === a.k && G.q[idx[s1]].c - a.c < E) s1++;
    if (s1 - s0 > 1) {
      for (let x = s0; x < s1; x++) {
        const A = G.q[idx[x]];
        for (let y = s0; y < s1; y++) {
          if (x === y || drop[idx[y]]) continue;
          const Bq = G.q[idx[y]];
          // 똑같은 크기면 뒤의 것만 지움
          const same = Math.abs(A.a0 - Bq.a0) < E && Math.abs(A.a1 - Bq.a1) < E && Math.abs(A.b0 - Bq.b0) < E && Math.abs(A.b1 - Bq.b1) < E;
          if (same ? idx[y] < idx[x] : Bq.a0 <= A.a0 + E && Bq.a1 >= A.a1 - E && Bq.b0 <= A.b0 + E && Bq.b1 >= A.b1 - E) { drop[idx[x]] = 1; break; }
        }
      }
    }
    s0 = s1;
  }
  removeQuads(G, drop);
}

export const tint = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const dim = (t, k) => [t[0] * k, t[1] * k, t[2] * k];
const C = {
  yellow: tint(0xe3b23c), crane: tint(0xe8b52e), dark: tint(0x55595e), gray: tint(0x9aa0a6),
  red: tint(0xc0503a), blue: tint(0x4a78b0), green: tint(0x5b8f4e), white: tint(0xf2f2ee),
  clad: tint(0x8aa3b5), cladGreen: tint(0x8ea888), freeze: tint(0xdfe9f0),
  hullTop: tint(0x2f4a6e), hullBot: tint(0x9a3a2e), hullIn: tint(0x8c9298), house: tint(0xf0efe8),
  orange: tint(0xe0782c), cream: tint(0xe9dfc6), teal: tint(0x3f8f8c),
};
const BOX_COLORS = [0xb5452f, 0x3d6fae, 0x4f8a45, 0xd9822b, 0x8a9096, 0x2f8c8c, 0xd7b43a, 0xd6d9d6, 0x7d2f3a, 0x46557a];

// 실내(어둡게 칠할 곳). k = 밝기 배율. world.indoorAt() 으로 총 모형 밝기도 맞춘다
const DARK = [
  { x0: 6.3, x1: 33.7, y0: -1, y1: 9.6, z0: 6.3, z1: 29.7, k: 0.66 },       // 하역 창고
  { x0: 44.3, x1: 61.7, y0: -1, y1: 11.75, z0: 4.3, z1: 15.7, k: 0.76 },    // 사무동
  { x0: 44.3, x1: 48.1, y0: 11.75, y1: 14.5, z0: 11.7, z1: 15.7, k: 0.76 }, // 사무동 옥상 계단실
  { x0: 95.3, x1: 104.7, y0: -1, y1: 19.6, z0: 8.3, z1: 17.7, k: 0.78 },    // 관제탑
  { x0: 88.3, x1: 113.7, y0: -1, y1: 6.7, z0: 30.3, z1: 47.7, k: 0.6 },     // 냉동 창고
  { x0: 4.3, x1: 15.7, y0: -1, y1: 4.7, z0: 42.3, z1: 57.7, k: 0.68 },      // 정비소
  { x0: 20.4, x1: 80, y0: -1, y1: 3.6, z0: 73, z1: 85, k: 0.42 },           // 선창
  { x0: 86.3, x1: 98.7, y0: 4, y1: 15.7, z0: 73.3, z1: 84.7, k: 0.78 },     // 선교
];
let DARK_CUR = DARK; // 지금 짓는 맵의 실내 목록
export const darkIn = (list) => (x, y, z) => {
  let k = 1;
  for (const v of list) if (x > v.x0 && x < v.x1 && y > v.y0 && y < v.y1 && z > v.z0 && z < v.z1 && v.k < k) k = v.k;
  return k;
};
function darkAt(x, y, z) {
  let k = 1;
  for (const v of DARK_CUR) if (x > v.x0 && x < v.x1 && y > v.y0 && y < v.y1 && z > v.z0 && z < v.z1 && v.k < k) k = v.k;
  return k;
}

export class Builder {
  // dark: 이 맵의 실내(어둡게 칠할 곳) 목록
  constructor(dark = DARK) {
    DARK_CUR = dark;
    this.groups = new Map();
    this.colliders = [];
    this.ladders = [];
    this.pads = [];
  }
  g(mat) {
    if (!this.groups.has(mat)) this.groups.set(mat, { p: [], n: [], uv: [], c: [], q: [] });
    return this.groups.get(mat);
  }
  // 사각형 면 하나. v: 네 꼭짓점(반시계), nrm: 법선, uvs: 네 uv, t: 색(tint)
  quad(mat, v, nrm, uvs, shadeFn, t) {
    const G = this.g(mat);
    // 겹치는 면을 찾으려고 면마다 평면·범위를 적어 둠 (축에 맞는 면만)
    const ax = nrm.findIndex((x) => Math.abs(x) > 0.999);
    if (ax >= 0) {
      const [o0, o1] = [0, 1, 2].filter((i) => i !== ax);
      G.q.push({ k: ax * 2 + (nrm[ax] > 0 ? 1 : 0), c: v[0][ax], a0: Math.min(v[0][o0], v[2][o0]), a1: Math.max(v[0][o0], v[2][o0]), b0: Math.min(v[0][o1], v[2][o1]), b1: Math.max(v[0][o1], v[2][o1]) });
    } else G.q.push(null);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const p = v[i];
      G.p.push(p[0], p[1], p[2]);
      G.n.push(nrm[0], nrm[1], nrm[2]);
      G.uv.push(uvs[i][0], uvs[i][1]);
      const s = shadeFn ? shadeFn(p, nrm) : 1;
      if (t) G.c.push(s * t[0], s * t[1], s * t[2]); else G.c.push(s, s, s);
    }
  }
  // 상자. opt: collide(false=보이기만), visual(false=충돌만), skip 면, tint 색, ghost(사람만 막음), shot(총알만 막음)
  box(x0, y0, z0, x1, y1, z1, mat, opt = {}) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const m = MATS[mat];
    if (opt.collide !== false) {
      const c = { min: [x0, y0, z0], max: [x1, y1, z1], mat };
      if (opt.ghost) c.ghost = true;
      if (opt.shot) c.shot = true;
      this.colliders.push(c);
    }
    if (opt.visual === false) return;
    const T = m.tile || 1;
    const local = m.local;
    const uvf = (a, b, a0, b0, sa, sb) => (local ? [(a - a0) / sa, (b - b0) / sb] : [a / T, b / T]);
    const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
    const ao = !opt.noAo && sy > 0.25 && sy <= 5;
    const noDark = opt.noDark || m.basic;
    const shade = (p, n) => {
      let s = 1;
      if (ao && n[1] === 0 && p[1] === y0) s *= 0.76; // 바닥에 닿는 곳 살짝 어둡게 (가짜 그림자)
      if (!noDark) s *= darkAt(p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02);
      if (opt.shade) s *= opt.shade;
      return s;
    };
    const t = opt.tint;
    const skip = opt.skip || '';
    if (!skip.includes('px')) this.quad(mat, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0],
      [uvf(-z1, y0, -z1, y0, sz, sy), uvf(-z0, y0, -z1, y0, sz, sy), uvf(-z0, y1, -z1, y0, sz, sy), uvf(-z1, y1, -z1, y0, sz, sy)], shade, t);
    if (!skip.includes('nx')) this.quad(mat, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0],
      [uvf(z0, y0, z0, y0, sz, sy), uvf(z1, y0, z0, y0, sz, sy), uvf(z1, y1, z0, y0, sz, sy), uvf(z0, y1, z0, y0, sz, sy)], shade, t);
    if (!skip.includes('pz')) this.quad(mat, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1],
      [uvf(x0, y0, x0, y0, sx, sy), uvf(x1, y0, x0, y0, sx, sy), uvf(x1, y1, x0, y0, sx, sy), uvf(x0, y1, x0, y0, sx, sy)], shade, t);
    if (!skip.includes('nz')) this.quad(mat, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1],
      [uvf(-x1, y0, -x1, y0, sx, sy), uvf(-x0, y0, -x1, y0, sx, sy), uvf(-x0, y1, -x1, y0, sx, sy), uvf(-x1, y1, -x1, y0, sx, sy)], shade, t);
    if (!skip.includes('py')) this.quad(mat, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0],
      [uvf(x0, -z1, x0, -z1, sx, sz), uvf(x1, -z1, x0, -z1, sx, sz), uvf(x1, -z0, x0, -z1, sx, sz), uvf(x0, -z0, x0, -z1, sx, sz)], shade, t);
    if ((y0 > 0.001 || opt.under) && !skip.includes('ny')) this.quad(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0],
      [uvf(x0, z0, x0, z0, sx, sz), uvf(x1, z0, x0, z0, sx, sz), uvf(x1, z1, x0, z0, sx, sz), uvf(x0, z1, x0, z0, sx, sz)], shade, t);
  }
  // 바닥에 까는 평면 (충돌 없음). 네 모서리 기준으로 어둡게 칠하므로 실내 바닥은 따로 깐다
  flat(x0, z0, x1, z1, y, mat, opt = {}) {
    const m = MATS[mat]; const T = m.tile || 1;
    const sh = (p) => (opt.noDark ? 1 : darkAt(p[0], p[1] + 0.05, p[2]));
    const uv = m.local
      ? [[0, 0], [1, 0], [1, 1], [0, 1]]
      : [[x0 / T, -z1 / T], [x1 / T, -z1 / T], [x1 / T, -z0 / T], [x0 / T, -z0 / T]];
    this.quad(mat, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], uv, sh, opt.tint);
  }
  // 벽에 붙이는 장식 사각형 (창문·문). axis 'x' 면이면 x 고정. dir: 면이 바라보는 쪽
  decal(axis, c, a0, a1, y0, y1, dir, mat, opt = {}) {
    const o = c + dir * 0.03;
    const sh = (p, n) => darkAt(p[0] + n[0] * 0.02, p[1], p[2] + n[2] * 0.02);
    if (axis === 'x') {
      const v = dir > 0 ? [[o, y0, a1], [o, y0, a0], [o, y1, a0], [o, y1, a1]] : [[o, y0, a0], [o, y0, a1], [o, y1, a1], [o, y1, a0]];
      this.quad(mat, v, [dir, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], sh, opt.tint);
    } else {
      const v = dir > 0 ? [[a0, y0, o], [a1, y0, o], [a1, y1, o], [a0, y1, o]] : [[a1, y0, o], [a0, y0, o], [a0, y1, o], [a1, y1, o]];
      this.quad(mat, v, [0, 0, dir], [[0, 0], [1, 0], [1, 1], [0, 1]], sh, opt.tint);
    }
  }
  // 구멍(문·창문)이 있는 벽. axis 'x': x 방향으로 뻗은 벽 (두께 t0~t1 은 z). holes: [{a, b, y0, y1}]
  // 창문에는 창턱·인방을, 문에는 인방을 붙인다 (보기만)
  wall(axis, a0, a1, t0, t1, y0, y1, mat, holes = [], opt = {}) {
    const cuts = [a0, a1];
    for (const h of holes) cuts.push(h.a, h.b);
    const pts = [...new Set(cuts.filter((v) => v >= a0 && v <= a1))].sort((p, q) => p - q);
    const bo = { tint: opt.tint };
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
        if (s1 - s0 < 1e-6) continue;
        if (axis === 'x') this.box(p, s0, t0, q, s1, t1, mat, bo);
        else this.box(t0, s0, p, t1, s1, q, mat, bo);
      }
    }
    if (opt.noTrim) return;
    const tm = opt.trimMat || 'trim', tt = opt.trimTint;
    for (const h of holes) {
      const e0 = t0 - 0.07, e1 = t1 + 0.07;
      const lin = Math.min(h.y1 + 0.14, y1);
      const v = { collide: false, tint: tt, noAo: true };
      if (h.y1 < y1 - 0.05) {
        if (axis === 'x') this.box(h.a - 0.1, h.y1, e0, h.b + 0.1, lin, e1, tm, v);
        else this.box(e0, h.y1, h.a - 0.1, e1, lin, h.b + 0.1, tm, v);
      }
      if (h.y0 > y0 + 0.2) {
        if (axis === 'x') this.box(h.a - 0.1, h.y0 - 0.1, e0 - 0.04, h.b + 0.1, h.y0, e1 + 0.04, tm, v);
        else this.box(e0 - 0.04, h.y0 - 0.1, h.a - 0.1, e1 + 0.04, h.y0, h.b + 0.1, tm, v);
      }
    }
  }
  // 구멍 뚫린 바닥판. holes: [[x0, z0, x1, z1], ...]
  slab(x0, z0, x1, z1, y0, y1, mat, holes = [], opt = {}) {
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const xs = [x0, x1], zs = [z0, z1];
    for (const h of holes) { xs.push(cl(h[0], x0, x1), cl(h[2], x0, x1)); zs.push(cl(h[1], z0, z1), cl(h[3], z0, z1)); }
    const ux = [...new Set(xs)].sort((a, b) => a - b), uz = [...new Set(zs)].sort((a, b) => a - b);
    for (let j = 0; j < uz.length - 1; j++) {
      if (uz[j + 1] - uz[j] < 1e-6) continue;
      const cz = (uz[j] + uz[j + 1]) / 2;
      let run = null;
      for (let i = 0; i < ux.length - 1; i++) {
        const cx = (ux[i] + ux[i + 1]) / 2;
        const hole = holes.some((h) => cx > h[0] && cx < h[2] && cz > h[1] && cz < h[3]);
        if (!hole && run === null) run = ux[i];
        if (hole && run !== null) { this.box(run, y0, uz[j], ux[i], y1, uz[j + 1], mat, opt); run = null; }
      }
      if (run !== null) this.box(run, y0, uz[j], ux[ux.length - 1], y1, uz[j + 1], mat, opt);
    }
  }
  // 계단. axis 방향으로 dir(+1/-1) 쪽으로 올라간다. w0~w1: 폭(다른 축). n칸, 한 칸 0.25m
  // fill: 칸 아래를 어디까지 채울지 (기본: 계단 시작 높이). thin: 칸마다 얇은 판
  stairs(axis, dir, a0, w0, w1, y0, n, tread, mat, opt = {}) {
    const rise = opt.rise || 0.25;
    const fill = opt.fill ?? y0;
    for (let i = 0; i < n; i++) {
      const s0 = a0 + dir * i * tread, s1 = a0 + dir * (i + 1) * tread;
      const top = y0 + (i + 1) * rise;
      const bot = opt.thin ? top - 0.25 : fill;
      if (axis === 'x') this.box(s0, bot, w0, s1, top, w1, mat, opt);
      else this.box(w0, bot, s0, w1, top, s1, mat, opt);
    }
    return a0 + dir * n * tread;
  }
}

// ── 작은 소품들
export function crate(B, x, z, y = 0, s = 1) { B.box(x, y, z, x + s, y + s, z + s, 'crate'); }
export function barrel(B, x, z, y = 0, t = C.red) {
  B.box(x, y, z, x + 0.6, y + 0.9, z + 0.6, 'barrel', { tint: t });
  B.box(x + 0.08, y + 0.9, z + 0.08, x + 0.52, y + 0.94, z + 0.52, 'paint', { collide: false, tint: dim(t, 0.7) });
}
export function pallet(B, x, z, y = 0) { B.box(x, y, z, x + 1.2, y + 0.14, z + 1.0, 'wood'); }
// 화물 묶음: 팔레트 위 상자 (한 단 1m) — 한 단짜리는 점프로 올라갈 수 있다
export function cargo(B, x, z, y = 0, n = 1) {
  pallet(B, x, z, y);
  for (let i = 0; i < n; i++) B.box(x + 0.08, y + 0.14 + i * 0.86, z + 0.06, x + 1.12, y + 1.0 + i * 0.86, z + 0.94, 'crate');
}
// 난간: axis 방향으로 a0~a1, 다른 축 좌표 c, 바닥 높이 y
export function rail(B, axis, a0, a1, c, y, opt = {}) {
  const t = opt.tint || C.yellow, h = opt.h || 1.0;
  const len = a1 - a0;
  const n = Math.max(1, Math.round(len / 1.6));
  const bx = (p0, y0, q0, p1, y1, q1, o) => (axis === 'x' ? B.box(p0, y0, q0, p1, y1, q1, 'paint', o) : B.box(q0, y0, p0, q1, y1, p1, 'paint', o));
  for (let i = 0; i <= n; i++) {
    const a = a0 + (len * i) / n;
    bx(Math.max(a0, a - 0.03), y, c - 0.03, Math.min(a1, a + 0.03), y + h, c + 0.03, { tint: t, noAo: true });
  }
  bx(a0, y + h - 0.06, c - 0.035, a1, y + h, c + 0.035, { tint: t, noAo: true });
  bx(a0, y + h * 0.5, c - 0.02, a1, y + h * 0.5 + 0.04, c + 0.02, { tint: t, collide: false, noAo: true });
}
// 사다리. face: 사다리가 붙은 면이 바라보는 쪽('+x' 등). x·z: 그 면 위의 사다리 가운데. y0 → y1(나가는 바닥 높이)
// exit: 꼭대기에서 밀어 줄 방향 (기본: 벽 쪽)
const DIRS = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
export function ladder(B, { x, z, y0, y1, face, exit, w = 0.8, cage = false, t = C.dark }) {
  const [nx, nz] = DIRS[face];
  const along = nx !== 0 ? 'z' : 'x'; // 사다리 폭 방향
  // 법선 방향 거리 d0~d1, 폭 방향 u0~u1 로 상자 만들기
  const bx = (d0, d1, u0, u1, ya, yb, o) => {
    if (along === 'z') {
      const xa = x + nx * d0, xb = x + nx * d1;
      B.box(Math.min(xa, xb), ya, z + u0, Math.max(xa, xb), yb, z + u1, 'paint', o);
    } else {
      const za = z + nz * d0, zb = z + nz * d1;
      B.box(x + u0, ya, Math.min(za, zb), x + u1, yb, Math.max(za, zb), 'paint', o);
    }
  };
  const vis = { collide: false, tint: t, noAo: true };
  const hw = w / 2;
  bx(0.02, 0.12, -hw - 0.03, -hw + 0.03, y0, y1 + 1.0, vis);
  bx(0.02, 0.12, hw - 0.03, hw + 0.03, y0, y1 + 1.0, vis);
  for (let y = y0 + 0.3; y < y1 + 0.05; y += 0.3) bx(0.05, 0.09, -hw, hw, y - 0.02, y + 0.02, vis);
  if (cage) {
    for (let y = y0 + 2.4; y < y1 + 1.0; y += 1.0) {
      bx(0.12, 0.85, -hw - 0.12, -hw - 0.08, y, y + 0.04, vis);
      bx(0.12, 0.85, hw + 0.08, hw + 0.12, y, y + 0.04, vis);
      bx(0.81, 0.85, -hw - 0.12, hw + 0.12, y, y + 0.04, vis);
    }
    for (const u of [-hw - 0.1, 0, hw + 0.1]) bx(0.8, 0.84, u - 0.02, u + 0.02, y0 + 2.4, y1 + 1.0, vis);
  }
  // 오르는 칸 (보이지 않음)
  const min = [0, y0 - 0.05, 0], max = [0, y1 + 1.0, 0];
  if (along === 'z') { min[0] = Math.min(x, x + nx * 0.72); max[0] = Math.max(x, x + nx * 0.72); min[2] = z - hw; max[2] = z + hw; }
  else { min[2] = Math.min(z, z + nz * 0.72); max[2] = Math.max(z, z + nz * 0.72); min[0] = x - hw; max[0] = x + hw; }
  const E = exit ? DIRS[exit] : [-nx, -nz];
  B.ladders.push({ min, max, n: [nx, 0, nz], exit: [E[0], 0, E[1]], top: y1, bottom: y0 });
}
// 건물 바깥 테두리 띠 (보이기만). 예전엔 건물 전체를 덮는 판이라 실내·옥상에서 바닥·가슴 높이 판으로 보였다
export function band(B, x0, y0, z0, x1, y1, z1, mat = 'trim', opt = { collide: false }) {
  // x0..x1·z0..z1: 띠의 바깥 끝 (벽보다 조금 밖). 안쪽 두께는 벽 안으로 0.3m
  const t = 0.3;
  B.box(x0, y0, z0, x1, y1, z0 + t, mat, opt);
  B.box(x0, y0, z1 - t, x1, y1, z1, mat, opt);
  B.box(x0, y0, z0 + t, x0 + t, y1, z1 - t, mat, opt);
  B.box(x1 - t, y0, z0 + t, x1, y1, z1 - t, mat, opt);
}
// 점프대: 밟으면 to 로 T초 동안 날아간다
function jumpPad(B, x, z, y, to, T) {
  B.box(x - 1.15, y, z - 1.15, x + 1.15, y + 0.08, z + 1.15, 'hazard', { noAo: true });
  B.box(x - 0.9, y + 0.08, z - 0.9, x + 0.9, y + 0.16, z + 0.9, 'pad', { noAo: true });
  B.pads.push({ min: [x - 0.95, y, z - 0.95], max: [x + 0.95, y + 0.6, z + 0.95], to, T, from: [x, y + 0.16, z] });
  B.flat(to[0] - 0.75, to[2] - 0.75, to[0] + 0.75, to[2] + 0.75, to[1] + 0.012, 'padMark', { noDark: true });
}
// 컨테이너 (6.06 × 2.44 × 2.6). along: 긴 방향. door: 문 달린 끝('+' 또는 '-')
const CL = 6.06, CW = 2.44, CH = 2.6;
function container(B, x0, y0, z0, along, hex, door = '+') {
  const t = tint(hex), td = dim(t, 0.62);
  const [x1, z1] = along === 'x' ? [x0 + CL, z0 + CW] : [x0 + CW, z0 + CL];
  const y1 = y0 + CH;
  B.box(x0, y0, z0, x1, y1, z1, 'container', { tint: t, skip: y0 > 0.01 ? 'ny' : '' });
  const v = { collide: false, tint: td, noAo: true };
  for (const cx of [x0, x1 - 0.16]) for (const cz of [z0, z1 - 0.16]) B.box(cx - 0.02, y0, cz - 0.02, cx + 0.18, y1, cz + 0.18, 'paint', v);
  if (along === 'x') {
    B.decal('x', door === '+' ? x1 : x0, z0 + 0.1, z1 - 0.1, y0 + 0.12, y1 - 0.12, door === '+' ? 1 : -1, 'cdoor', { tint: t });
    B.box(x0 + 0.16, y1 - 0.14, z0 - 0.02, x1 - 0.16, y1, z0 + 0.06, 'paint', v);
    B.box(x0 + 0.16, y1 - 0.14, z1 - 0.06, x1 - 0.16, y1, z1 + 0.02, 'paint', v);
  } else {
    B.decal('z', door === '+' ? z1 : z0, x0 + 0.1, x1 - 0.1, y0 + 0.12, y1 - 0.12, door === '+' ? 1 : -1, 'cdoor', { tint: t });
    B.box(x0 - 0.02, y1 - 0.14, z0 + 0.16, x0 + 0.06, y1, z1 - 0.16, 'paint', v);
    B.box(x1 - 0.06, y1 - 0.14, z0 + 0.16, x1 + 0.02, y1, z1 - 0.16, 'paint', v);
  }
  return y1;
}
// 가로등 (높이 h). 기둥만 부딪힌다
export function lightPole(B, x, z, h = 11, dir = [1, 0]) {
  B.box(x - 0.16, 0, z - 0.16, x + 0.16, h, z + 0.16, 'paint', { tint: C.gray, noAo: true });
  B.box(x - 0.3, 0, z - 0.3, x + 0.3, 0.5, z + 0.3, 'concrete');
  const ax = x + dir[0] * 1.4, az = z + dir[1] * 1.4;
  B.box(Math.min(x, ax) - 0.08, h - 0.2, Math.min(z, az) - 0.08, Math.max(x, ax) + 0.08, h - 0.05, Math.max(z, az) + 0.08, 'paint', { collide: false, tint: C.gray });
  B.box(ax - 0.35, h - 0.45, az - 0.25, ax + 0.35, h - 0.2, az + 0.25, 'paint', { collide: false, tint: C.dark });
  B.box(ax - 0.3, h - 0.47, az - 0.2, ax + 0.3, h - 0.45, az + 0.2, 'lamp', { collide: false });
}
function bollard(B, x, z) {
  B.box(x - 0.25, 0, z - 0.25, x + 0.25, 0.55, z + 0.25, 'paint', { tint: C.dark });
  B.box(x - 0.35, 0.55, z - 0.35, x + 0.35, 0.68, z + 0.35, 'paint', { tint: C.dark });
}
// 콘크리트 방호벽 (1m 이하, 점프로 넘을 수 있음)
export function barrier(B, x, z, along = 'x') {
  const [w, d] = along === 'x' ? [2.4, 0.6] : [0.6, 2.4];
  B.box(x, 0, z, x + w, 0.35, z + d, 'concrete');
  if (along === 'x') {
    B.box(x, 0.35, z + 0.15, x + w, 0.95, z + 0.45, 'concrete');
    B.box(x + 0.4, 0.6, z + 0.13, x + 0.9, 0.75, z + 0.47, 'hazard', { collide: false });
  } else {
    B.box(x + 0.15, 0.35, z, x + 0.45, 0.95, z + d, 'concrete');
    B.box(x + 0.13, 0.6, z + 0.4, x + 0.47, 0.75, z + 0.9, 'hazard', { collide: false });
  }
}
// 지게차 (dir: 포크가 향하는 쪽 '+x' | '-x')
function forklift(B, x, z, dir = '+x') {
  const s = dir === '+x' ? 1 : -1;
  B.box(x - 1.0, 0.25, z - 0.6, x + 0.9, 1.25, z + 0.6, 'paint', { tint: C.orange });
  B.box(x - 1.15, 0, z - 0.68, x - 0.55, 0.6, z + 0.68, 'tire', { collide: false });
  B.box(x + 0.35, 0, z - 0.68, x + 0.9, 0.6, z + 0.68, 'tire', { collide: false });
  B.box(x - 0.6, 1.25, z - 0.55, x + 0.5, 1.32, z + 0.55, 'paint', { tint: C.dark });
  for (const zz of [z - 0.55, z + 0.47]) for (const xx of [x - 0.6, x + 0.42]) B.box(xx, 1.32, zz, xx + 0.08, 2.3, zz + 0.08, 'paint', { tint: C.dark, collide: false });
  B.box(x - 0.6, 2.3, z - 0.55, x + 0.5, 2.38, z + 0.55, 'paint', { tint: C.dark });
  const mx = x + s * 1.0;
  B.box(Math.min(mx, mx + s * 0.15), 0, z - 0.5, Math.max(mx, mx + s * 0.15), 2.6, z + 0.5, 'paint', { tint: C.dark });
  for (const zz of [z - 0.42, z + 0.28]) B.box(Math.min(mx, mx + s * 1.2), 0.05, zz, Math.max(mx, mx + s * 1.2), 0.12, zz + 0.14, 'paint', { tint: C.gray, collide: false });
}
// 트럭 (머리 + 평판 짐칸). along x, 머리가 +x 쪽
function truck(B, x, z, hex = 0x3d6fae, load = true) {
  const t = tint(hex);
  B.box(x + 6.6, 0.5, z, x + 9, 3.0, z + 2.5, 'paint', { tint: t });
  B.decal('x', x + 9, z + 0.3, z + 2.2, 1.7, 2.7, 1, 'glass');
  B.decal('z', z + 2.5, x + 7.4, x + 8.6, 1.8, 2.6, 1, 'glass');
  B.decal('z', z, x + 7.4, x + 8.6, 1.8, 2.6, -1, 'glass');
  B.box(x, 0.9, z + 0.05, x + 6.6, 1.3, z + 2.45, 'paint', { tint: C.dark });
  for (const wx of [x + 0.6, x + 2.0, x + 7.4]) {
    B.box(wx, 0, z - 0.05, wx + 1.0, 1.0, z + 0.45, 'tire', { collide: false });
    B.box(wx, 0, z + 2.05, wx + 1.0, 1.0, z + 2.55, 'tire', { collide: false });
  }
  B.box(x + 0.3, 0, z + 0.5, x + 6.3, 0.9, z + 2.0, 'paint', { tint: C.dark, noAo: true });
  if (load) container(B, x + 0.27, 1.3, z + 0.03, 'x', BOX_COLORS[(x | 0) % BOX_COLORS.length], '-');
}
// 선반 (axis 방향으로 긴). 기둥 + 선반 판 + 가운데 뒷판 + 작은 상자 (보이는 그대로 부딪힘)
function rack(B, axis, x0, z0, x1, z1, h, r) {
  for (const x of [x0, x1 - 0.08]) for (const z of [z0, z1 - 0.08]) B.box(x, 0, z, x + 0.08, h, z + 0.08, 'paint', { tint: C.blue, noAo: true });
  for (const y of [0.1, 0.95, 1.8]) B.box(x0, y, z0, x1, y + 0.06, z1, 'wood');
  B.box(x0, h - 0.06, z0, x1, h, z1, 'wood');
  const [a0, a1, b0, b1] = axis === 'x' ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
  const bm = (b0 + b1) / 2;
  if (axis === 'x') B.box(x0 + 0.08, 0.3, bm - 0.03, x1 - 0.08, h, bm + 0.03, 'steel');
  else B.box(bm - 0.03, 0.3, z0 + 0.08, bm + 0.03, h, z1 - 0.08, 'steel');
  for (const y of [0.16, 1.01, 1.86]) {
    for (let a = a0 + 0.2; a < a1 - 0.6; a += 0.7 + r() * 0.5) {
      if (r() < 0.35) continue;
      const s = 0.36 + r() * 0.16;
      const b = r() < 0.5 ? b0 + 0.04 : bm + 0.05;
      if (y + s >= (y > 1.5 ? h - 0.06 : y + 0.79)) continue;
      if (axis === 'x') B.box(a, y, b, a + s, y + s, b + s, 'crate');
      else B.box(b, y, a, b + s, y + s, a + s, 'crate');
    }
  }
}

// ── 건물들
// 앞뒤로 오가는 꺾인 계단 (사무동·선교 공용). x0~x0+3.8, z0~z0+3.7, 층마다 4m.
// 아래층 바닥은 z < z0 쪽에서 이어진다. 한 층: A(서쪽, +z로 0→2m) → 층참 → B(동쪽, -z로 2→4m)
function switchback(B, x0, z0, base, floors, mat = 'steel') {
  for (let f = 0; f < floors; f++) {
    const y = base + f * 4;
    // 1층 계단만 아래를 꽉 채우고, 위층 계단은 칸마다 얇은 판 → 아래층 계단 위 머리 공간이 3.75m 로 일정
    // (예전엔 위층 계단 아래를 시작 높이까지 채워서 아래층 계단 끝의 천장이 2m 뿐이라 점프하면 화면이 천장을 뚫었다)
    const op = f === 0 ? { fill: base } : { thin: true };
    B.stairs('z', 1, z0, x0, x0 + 1.8, y, 8, 0.3, mat, op);
    B.box(x0, f === 0 ? base : y + 1.75, z0 + 2.4, x0 + 3.8, y + 2, z0 + 3.7, mat);
    B.stairs('z', -1, z0 + 2.4, x0 + 2.0, x0 + 3.8, y + 2, 8, 0.3, mat, op);
  }
  B.box(x0 + 1.8, base, z0, x0 + 2.0, base + floors * 4, z0 + 2.4, 'plaster'); // 두 계단 사이 칸막이
}

function warehouse(B, r) {
  // 하역 창고 x 6~34, z 6~30. 벽 10m, 캐트워크 5m, 지붕 10m
  const X0 = 6, X1 = 34, Z0 = 6, Z1 = 30, T = 0.3, H = 10, CWK = 1.5, CY = 5;
  const ix0 = X0 + T, ix1 = X1 - T, iz0 = Z0 + T, iz1 = Z1 - T;
  const o = { tint: C.clad };
  const win = (a, b) => ({ a, b, y0: 5.9, y1: 8.4 });
  B.flat(ix0, iz0, ix1, iz1, 0.01, 'concrete');
  // 북쪽 벽: 캐트워크 높이 큰 창 3개
  B.wall('x', X0, X1, Z0, Z0 + T, 0, H, 'clad', [win(9, 14), win(17, 23), win(26, 30)], o);
  // 남쪽 벽: 하역문 2개 + 캐트워크 창 2개
  B.wall('x', X0, X1, Z1 - T, Z1, 0, H, 'clad', [
    { a: 9, b: 14.5, y0: 0, y1: 4.4 }, { a: 22, b: 27.5, y0: 0, y1: 4.4 }, win(15.5, 21), win(28.5, 32.5),
  ], o);
  // 서쪽 벽
  B.wall('z', iz0, iz1, X0, X0 + T, 0, H, 'clad', [win(9, 14), win(18, 24), { a: 26, b: 28, y0: 1.3, y1: 2.8 }], o);
  // 동쪽 벽: 사람 문 + 1층 창 + 캐트워크 창
  B.wall('z', iz0, iz1, X1 - T, X1, 0, H, 'clad', [
    { a: 18, b: 20.5, y0: 0, y1: 3 }, { a: 9, b: 12.5, y0: 1.2, y1: 2.7 }, { a: 24, b: 27, y0: 1.2, y1: 2.7 }, win(13.5, 17.5), win(22, 28),
  ], o);
  // 하역문 위 차양 + 경고 줄무늬 기둥
  for (const a of [9, 22]) {
    B.box(a - 0.3, 4.6, Z1, a + 5.8, 4.75, Z1 + 1.4, 'paint', { tint: C.gray });
    B.box(a - 0.14, 0, Z1, a, 4.4, Z1 + 0.12, 'hazard', { collide: false });
    B.box(a + 5.5, 0, Z1, a + 5.64, 4.4, Z1 + 0.12, 'hazard', { collide: false });
  }
  // 지붕 (사다리 구멍 하나)
  B.slab(X0, Z0, X1, Z1, H - 0.4, H, 'roof', [[30.4, 6.3, 31.6, 7.45]]);
  band(B, X0 - 0.2, H - 0.5, Z0 - 0.2, X1 + 0.2, H - 0.3, Z1 + 0.2);
  // 지붕 난간벽 0.5m (구름다리 ① 자리 z 8~10 은 비움)
  B.box(X0, H, Z0, X1, H + 0.5, Z0 + 0.25, 'trim');
  B.box(X0, H, Z1 - 0.25, X1, H + 0.5, Z1, 'trim');
  B.box(X0, H, Z0 + 0.25, X0 + 0.25, H + 0.5, 6.95, 'trim');          // 서쪽 z 6.95~7.85 는 바깥 사다리 자리
  B.box(X0, H, 7.85, X0 + 0.25, H + 0.5, Z1 - 0.25, 'trim');
  B.box(X1 - 0.25, H, Z0 + 0.25, X1, H + 0.5, 8, 'trim');
  B.box(X1 - 0.25, H, 10, X1, H + 0.5, Z1 - 0.25, 'trim');
  // 지붕 위: 채광창 둔덕, 환풍기, 실외기 (엄폐물)
  for (const [x, z] of [[11, 12], [11, 19], [24, 12], [24, 19]]) {
    B.box(x, H, z, x + 4, H + 0.6, z + 2.2, 'paint', { tint: C.gray });
    B.box(x + 0.2, H + 0.6, z + 0.2, x + 3.8, H + 0.62, z + 2.0, 'glass', { collide: false });
  }
  for (const [x, z] of [[17.5, 9], [30, 26.5], [8.5, 27]]) {
    B.box(x, H, z, x + 1, H + 0.8, z + 1, 'steel');
    B.box(x - 0.1, H + 0.8, z - 0.1, x + 1.1, H + 0.95, z + 1.1, 'steel', { collide: false });
  }
  B.box(27, H, 15.4, 29.6, H + 1.4, 17.4, 'paint', { tint: C.white });
  B.decal('z', 17.4, 27.3, 29.3, H + 0.2, H + 1.2, 1, 'grate');
  // 캐트워크 (5m, 벽 따라 한 바퀴)
  B.box(ix0, CY - 0.2, iz0, ix1, CY, iz0 + CWK, 'grate');
  B.box(ix0, CY - 0.2, iz1 - CWK, ix1, CY, iz1, 'grate');
  B.box(ix0, CY - 0.2, iz0 + CWK, ix0 + CWK, CY, iz1 - CWK, 'grate');
  B.box(ix1 - CWK, CY - 0.2, iz0 + CWK, ix1, CY, iz1 - CWK, 'grate');
  for (let x = ix0 + 3; x < ix1 - 1; x += 4) {
    B.box(x, CY - 0.6, iz0, x + 0.15, CY - 0.2, iz0 + CWK, 'paint', { collide: false, tint: C.dark });
    B.box(x, CY - 0.6, iz1 - CWK, x + 0.15, CY - 0.2, iz1, 'paint', { collide: false, tint: C.dark });
  }
  // 계단 두 곳 (서쪽은 북쪽으로, 동쪽은 남쪽으로 오름) + 캐트워크로 잇는 층참
  const ci0 = ix0 + CWK, ci1 = ix1 - CWK; // 캐트워크 안쪽 가장자리 x 7.8 / 32.2
  B.stairs('z', -1, 22, ci0, ci0 + 1.4, 0, 20, 0.3, 'steel', { fill: 0 });
  B.box(ci0, CY - 0.2, 14.6, ci0 + 1.4, CY, 16, 'grate');
  B.stairs('z', 1, 14, ci1 - 1.4, ci1, 0, 20, 0.3, 'steel', { fill: 0 });
  B.box(ci1 - 1.4, CY - 0.2, 20, ci1, CY, 21.4, 'grate');
  rail(B, 'z', 14.6, 16, ci0 + 1.45, CY); rail(B, 'x', ci0, ci0 + 1.4, 14.55, CY);
  rail(B, 'z', 20, 21.4, ci1 - 1.45, CY); rail(B, 'x', ci1 - 1.4, ci1, 21.45, CY);
  // 캐트워크 안쪽 난간 (층참 닿는 곳은 비움)
  const zi0 = iz0 + CWK, zi1 = iz1 - CWK;
  rail(B, 'x', ci0, ci1, zi0, CY);
  rail(B, 'x', ci0, ci1, zi1, CY);
  rail(B, 'z', zi0, 14.6, ci0, CY); rail(B, 'z', 16, zi1, ci0, CY);
  rail(B, 'z', zi0, 20, ci1, CY); rail(B, 'z', 21.4, zi1, ci1, CY);
  // 지붕으로 가는 사다리 (북쪽 벽 안쪽, 캐트워크 → 지붕 구멍). 꼭대기에서 남쪽(지붕)으로 나간다
  ladder(B, { x: 31, z: iz0, y0: CY, y1: H, face: '+z', exit: '+z', cage: true });
  // 바깥에서 지붕으로 가는 사다리 (서쪽 벽 북쪽 끝, 땅 → 지붕)
  ladder(B, { x: X0, z: 7.4, y0: 0, y1: H, face: '-x', cage: true });
  // 1층: 컨테이너 하나, 화물 상자·팔레트, 지게차, 선반
  container(B, 12.5, 0, 16.5, 'x', 0x3d6fae, '+');
  // 넓게 비운 바닥에 엄폐물 몇 개만 (한 단 화물은 점프로 오를 수 있음)
  for (const [x, z, n] of [[10.5, 10, 1], [20.5, 11, 2], [21.8, 11, 1], [26.5, 21, 1], [14.5, 23.5, 1]]) cargo(B, x, z, 0, n);
  forklift(B, 22, 25, '+x');
  for (const [x, z] of [[29, 11], [29.7, 11.7], [24.8, 27.6]]) barrel(B, x, z, 0, r() < 0.5 ? C.red : C.blue);
  for (let x = 10; x < 32; x += 7) for (const z of [12, 24]) B.box(x, H - 1.2, z, x + 1.6, H - 1.1, z + 0.3, 'lamp', { collide: false });
}

function office(B) {
  // 사무동 x 44~62, z 4~16. 바닥 0·4·8, 옥상 12
  const X0 = 44, X1 = 62, Z0 = 4, Z1 = 16, T = 0.3;
  const ix0 = X0 + T, ix1 = X1 - T, iz0 = Z0 + T, iz1 = Z1 - T;
  const o = { tint: C.cream };
  const W = (a, b, f, y0 = 1.0, y1 = 3.2) => ({ a, b, y0: f * 4 + y0, y1: f * 4 + y1 });
  B.flat(ix0, iz0, ix1, iz1, 0.01, 'tiles');
  const nh = [], sh = [], eh = [], wh = [];
  for (let f = 0; f < 3; f++) {
    nh.push(W(49, 52, f), W(54, 56.5, f), W(58.5, 61, f));
    if (f === 0) sh.push(W(49, 52.5, f, 0.9, 3.4), { a: 53.8, b: 55.4, y0: 0, y1: 2.4 }, W(58, 61.2, f, 0.9, 3.4));
    else if (f === 1) sh.push(W(49, 52.5, f, 0.9, 3.4), W(53.6, 57, f, 0.9, 3.4), W(58, 61.2, f, 0.9, 3.4));
    else sh.push(W(48.8, 51.8, f, 0.9, 3.4), { a: 52.5, b: 54.5, y0: 8, y1: 10.4 }, W(55.4, 57.2, f, 0.9, 3.4), W(58, 61.2, f, 0.9, 3.4));
    eh.push(W(5, 8, f), W(11, 15, f));
    if (f > 0) wh.push(W(5, 8, f), W(13, 15, f));
  }
  eh.push({ a: 8.7, b: 10.5, y0: 0, y1: 2.4 });   // 동쪽 끝 복도 문
  wh.push({ a: 9, b: 11, y0: 0, y1: 2.4 });       // 서쪽 계단실 문
  B.wall('x', X0, X1, Z0, Z0 + T, 0, 12, 'plaster', nh, o);
  B.wall('x', X0, X1, Z1 - T, Z1, 0, 12, 'plaster', sh, o);
  B.wall('z', iz0, iz1, X0, X0 + T, 0, 12, 'plaster', wh, o);
  B.wall('z', iz0, iz1, X1 - T, X1, 0, 12, 'plaster', eh, o);
  for (const y of [3.85, 7.85]) band(B, X0 - 0.08, y, Z0 - 0.08, X1 + 0.08, y + 0.2, Z1 + 0.08);
  band(B, X0 - 0.05, 0, Z0 - 0.05, X1 + 0.05, 0.5, Z1 + 0.05);
  // 바닥판·옥상 (계단 구멍 x 44.3~48.1, z 12~15.7)
  const hole = [ix0, 12, 48.1, iz1 + 0.01];
  for (const y of [4, 8]) B.slab(ix0, iz0, ix1, iz1, y - 0.25, y, 'tiles', [hole]);
  B.slab(X0, Z0, X1, Z1, 11.75, 12, 'roof', [hole]);
  band(B, X0 - 0.15, 11.6, Z0 - 0.15, X1 + 0.15, 11.8, Z1 + 0.15);
  switchback(B, ix0, 12, 0, 3);
  // 층마다 넓은 방 하나: 계단실 옆벽만 남기고, 기둥 두 개와 책상·캐비닛을 엄폐물로
  for (let f = 0; f < 3; f++) {
    const y0 = f * 4, y1 = y0 + 3.75;
    B.box(48.1, y0, 12, 48.25, y1, iz1, 'plaster', { tint: C.white }); // 계단실 옆벽 (계단 구멍으로 떨어지지 않게)
    for (const x of [52.6, 57.6]) B.box(x, y0, 9.2, x + 0.5, y1, 9.7, 'plaster', o);
    const bx = (a, b, c, e, g, h, m, op) => B.box(a, b + y0, c, e, g + y0, h, m, op);
    const cab = { tint: C.gray };
    // 창가 책상 (낮은 엄폐물). 층마다 배치를 조금 바꿈
    bx(49.5, 0, 5.4, 51.1, 0.75, 6.2, 'wood'); bx(59, 0, 6.2, 60.6, 0.75, 7.0, 'wood');
    bx(50, 0, 12.8, 51.6, 0.75, 13.6, 'wood'); bx(58.4, 0, 12.6, 61, 0.75, 13.6, 'wood');
    if (f === 1) { bx(54.4, 0, 5.2, 56, 0.75, 6.0, 'wood'); bx(54.6, 0, 13.4, 55.4, 1.9, 13.9, 'paint', cab); }
    else { bx(54, 0, 4.4, 56.8, 1.9, 4.9, 'paint', cab); bx(54.4, 0, 12.8, 56, 0.75, 13.6, 'wood'); }
    if (f === 2) bx(61, 0, 9, 61.6, 1.1, 10, 'paint', { tint: C.blue });
    bx(45, 0, 4.5, 46, 1.0, 5.5, 'crate');
    for (const x of [50, 55, 60]) B.box(x, y1 - 0.06, 9.3, x + 1.2, y1, 9.9, 'lamp', { collide: false });
  }
  // 옥상 난간벽 1m (서쪽 z 8~10 은 구름다리 ① 자리)
  const PH = 13;
  B.box(X0, 12, Z0, X1, PH, Z0 + 0.25, 'plaster', o);
  B.box(X0, 12, Z1 - 0.25, X1, PH, Z1, 'plaster', o);
  B.box(X1 - 0.25, 12, Z0 + 0.25, X1, PH, Z1 - 0.25, 'plaster', o);
  B.box(X0, 12, Z0 + 0.25, X0 + 0.25, PH, 8, 'plaster', o);
  B.box(X0, 12, 10, X0 + 0.25, PH, 11.4, 'plaster', o);
  // 난간벽 위 덮개 (난간벽마다 따로 → 구름다리 ① 들어오는 자리(서쪽 z 8~10)는 비움)
  const cap = (x0, z0, x1, z1) => B.box(x0 - 0.06, PH, z0 - 0.06, x1 + 0.06, PH + 0.1, z1 + 0.06, 'trim', { collide: false });
  cap(X0, Z0, X1, Z0 + 0.25); cap(X0, Z1 - 0.25, X1, Z1); cap(X1 - 0.25, Z0 + 0.25, X1, Z1 - 0.25);
  cap(X0, Z0 + 0.25, X0 + 0.25, 8); cap(X0, 10, X0 + 0.25, 11.4);
  // 옥상 계단실 (북쪽으로 문)
  B.wall('x', X0, 48.4, 11.4, 11.7, 12, 14.5, 'plaster', [{ a: 46.3, b: 48.1, y0: 12, y1: 14.3 }], o);
  B.box(48.1, 12, 11.7, 48.4, 14.5, Z1 - 0.25, 'plaster', o);
  B.box(X0, 12, 11.7, X0 + 0.3, 14.5, Z1, 'plaster', o);
  B.box(X0 + 0.3, 12, Z1 - 0.3, 48.1, 14.5, Z1, 'plaster', o);
  B.box(X0, 14.5, 11.4, 48.5, 14.8, Z1, 'roof');
  // 옥상 물탱크·실외기·안테나
  B.box(57, 12, 6, 60, 14.2, 9, 'paint', { tint: C.blue });
  B.box(56.8, 14.2, 5.8, 60.2, 14.35, 9.2, 'paint', { tint: C.dark, collide: false });
  B.box(52, 12, 13, 54.4, 13.2, 14.6, 'paint', { tint: C.white });
  B.box(52, 12, 5.2, 53.2, 13.0, 6.4, 'steel');
  B.box(60.6, 12, 13.6, 60.8, 17, 13.8, 'paint', { tint: C.gray, collide: false });
}

function tower(B) {
  // 관제탑 x 95~105, z 8~18. 5·10·15m 층, 꼭대기 20m (사다리로만). 나선 계단이 가운데 기둥을 돈다
  const X0 = 95, X1 = 105, Z0 = 8, Z1 = 18, T = 0.3, TOP = 20;
  const ix0 = X0 + T, ix1 = X1 - T, iz0 = Z0 + T, iz1 = Z1 - T;
  const CORE = [98.6, 11.6, 101.4, 14.4];   // 가운데 기둥
  const LANE = [97.2, 10.2, 102.8, 15.8];   // 계단 도는 칸
  B.flat(ix0, iz0, ix1, iz1, 0.01, 'tiles');
  const band = (a, b, lv) => ({ a, b, y0: lv + 1.0, y1: lv + 3.4 });
  const top = (a, b) => ({ a, b, y0: 16.0, y1: 18.8 });
  const o = { tint: C.white };
  B.wall('x', X0, X1, Z0, Z0 + T, 0, TOP, 'plaster', [band(96, 104, 5), band(96, 104, 10), top(95.6, 104.4), { a: 97, b: 103, y0: 1.2, y1: 2.6 }], o);
  B.wall('x', X0, X1, Z1 - T, Z1, 0, TOP, 'plaster', [band(95.8, 98.8, 5), band(102, 104.2, 5), band(95.8, 99, 10), band(102, 104.2, 10), top(95.6, 104.4),
    { a: 99.5, b: 101.5, y0: 10, y1: 12.4 }, { a: 96, b: 97.6, y0: 0, y1: 2.4 }], o);
  B.wall('z', iz0, iz1, X0, X0 + T, 0, TOP, 'plaster', [band(9, 17, 5), band(9, 17, 10), top(8.6, 17.4), { a: 12.2, b: 14, y0: 0, y1: 2.4 }], o);
  B.wall('z', iz0, iz1, X1 - T, X1, 0, TOP, 'plaster', [band(9, 17, 5), band(9, 17, 10), top(8.6, 17.4), { a: 10, b: 16, y0: 1.2, y1: 2.6 }], o);
  band(B, X0 - 0.06, 0, Z0 - 0.06, X1 + 0.06, 1.0, Z1 + 0.06, 'concrete');
  for (const y of [4.85, 9.85, 14.85]) band(B, X0 - 0.12, y, Z0 - 0.12, X1 + 0.12, y + 0.25, Z1 + 0.12);
  B.box(CORE[0], 0, CORE[1], CORE[2], TOP, CORE[3], 'concrete');
  // 5·10m 층: 계단 칸을 둘러싼 회랑. 15m 층: 마지막 두 변 위만 비움. 20m 꼭대기: 사다리 구멍
  for (const y of [5, 10]) B.slab(ix0, iz0, ix1, iz1, y - 0.25, y, 'tiles', [LANE]);
  B.slab(ix0, iz0, ix1, iz1, 14.75, 15, 'tiles', [[97.2, 10.2, 101.9, 11.6], [97.2, 11.6, 98.6, 14.4], CORE]); // 동쪽 0.5m 더 비워 계단에서 머리가 걸리지 않게
  B.slab(X0, Z0, X1, Z1, TOP - 0.4, TOP, 'concrete', [[99.2, 14.4, 100.8, 15.3]]);
  // 나선 계단: 모서리 층참 + 변마다 5칸 (한 바퀴 5m), 3바퀴
  const corner = [[97.2, 14.4], [101.4, 14.4], [101.4, 10.2], [97.2, 10.2]];
  for (let rev = 0; rev < 3; rev++) {
    for (let s = 0; s < 4; s++) {
      const h = rev * 5 + s * 1.25;
      const [cx, cz] = corner[s];
      if (!(rev === 0 && s === 0)) B.box(cx, rev === 0 ? 0 : h - 0.3, cz, cx + 1.4, h, cz + 1.4, 'steel');
      const op = rev === 0 ? { fill: 0 } : { thin: true };
      if (s === 0) B.stairs('x', 1, 98.6, 14.4, 15.8, h, 5, 0.56, 'steel', op);
      if (s === 1) B.stairs('z', -1, 14.4, 101.4, 102.8, h, 5, 0.56, 'steel', op);
      if (s === 2) B.stairs('x', -1, 101.4, 10.2, 11.6, h, 5, 0.56, 'steel', op);
      if (s === 3) B.stairs('z', 1, 11.6, 97.2, 98.6, h, 5, 0.56, 'steel', op);
    }
  }
  for (const y of [5, 10, 15]) B.box(97.2, y - 0.3, 14.4, 98.6, y, 15.8, 'steel'); // 바퀴 끝 층참 (남서 모서리)
  // 회랑 난간 (계단 칸 가장자리, 남서 모서리 입구는 비움)
  const g = { tint: C.gray };
  for (const y of [5, 10]) {
    rail(B, 'z', 10.2, 14.4, 97.15, y, g);
    rail(B, 'x', 97.2, 102.8, 10.15, y, g);
    rail(B, 'z', 10.2, 15.8, 102.85, y, g);
    rail(B, 'x', 98.6, 102.8, 15.85, y, g);
  }
  rail(B, 'z', 10.2, 14.4, 97.15, 15, g);
  rail(B, 'x', 97.2, 101.9, 10.15, 15, g);
  rail(B, 'z', 10.2, 11.6, 101.95, 15, g);
  // 15m 관제실: 창가 조종대
  const dk = { tint: C.dark };
  B.box(ix0, 15, iz0, ix1, 15.95, iz0 + 0.7, 'paint', dk);
  B.box(ix1 - 0.7, 15, iz0 + 0.7, ix1, 15.95, iz1, 'paint', dk);
  B.box(ix0 + 2, 15, iz1 - 0.7, ix1 - 0.7, 15.95, iz1, 'paint', dk);
  for (const [x, z] of [[97, 9], [101, 9], [104.2, 13]]) B.box(x, 15.95, z, x + 0.8, 16.4, z + 0.05, 'glass', { collide: false });
  // 꼭대기로 가는 사다리 (기둥 남쪽 면, 15 → 20)
  ladder(B, { x: 100, z: CORE[3], y0: 15, y1: TOP, face: '+z' });
  // 꼭대기: 난간벽 0.8m + 안테나 + 레이더
  B.box(X0, TOP, Z0, X1, TOP + 0.8, Z0 + 0.25, 'plaster', o);
  B.box(X0, TOP, Z1 - 0.25, X1, TOP + 0.8, Z1, 'plaster', o);
  B.box(X0, TOP, Z0 + 0.25, X0 + 0.25, TOP + 0.8, Z1 - 0.25, 'plaster', o);
  B.box(X1 - 0.25, TOP, Z0 + 0.25, X1, TOP + 0.8, Z1 - 0.25, 'plaster', o);
  band(B, X0 - 0.06, TOP + 0.8, Z0 - 0.06, X1 + 0.06, TOP + 0.9, Z1 + 0.06); // 난간벽 위 덮개 (테두리만)
  B.box(103, TOP, 9, 103.3, TOP + 6, 9.3, 'paint', { tint: C.red, collide: false });
  B.box(102.9, TOP + 6, 8.9, 103.4, TOP + 6.3, 9.4, 'lamp', { collide: false });
  B.box(96.4, TOP, 9.4, 97.6, TOP + 1.6, 10.6, 'paint', { tint: C.gray });
  B.box(95.8, TOP + 1.6, 9.9, 98.2, TOP + 1.8, 10.1, 'paint', { tint: C.white, collide: false });
  crate(B, 103.4, 9.4); crate(B, 103.4, 16.2); barrel(B, 95.6, 8.6, 0, C.blue);
}

function freezer(B, r) {
  // 냉동 창고 x 88~114, z 30~48. 1층 넓은 홀(선반 두 줄), 지붕 7m
  const X0 = 88, X1 = 114, Z0 = 30, Z1 = 48, T = 0.3, H = 7;
  const ix0 = X0 + T, ix1 = X1 - T, iz0 = Z0 + T, iz1 = Z1 - T;
  const o = { tint: C.freeze };
  B.flat(ix0, iz0, ix1, iz1, 0.01, 'tiles', { tint: C.freeze });
  // 남쪽(부두 쪽) 하역문 3개, 서쪽(야적장 쪽) 큰 문 2개와 창, 북쪽 창, 동쪽 문
  B.wall('x', X0, X1, Z1 - T, Z1, 0, H, 'panel', [
    { a: 91.5, b: 95.5, y0: 0, y1: 4 }, { a: 99.5, b: 103.5, y0: 0, y1: 4 }, { a: 107.5, b: 111.5, y0: 0, y1: 4 },
  ], o);
  B.wall('x', X0, X1, Z0, Z0 + T, 0, H, 'panel', [
    { a: 90, b: 96, y0: 1.2, y1: 3.4 }, { a: 104, b: 110, y0: 1.2, y1: 3.4 }, { a: 98, b: 100, y0: 0, y1: 2.4 },
  ], o);
  B.wall('z', iz0, iz1, X0, X0 + T, 0, H, 'panel', [
    { a: 32.5, b: 36, y0: 0, y1: 3.6 }, { a: 40.5, b: 44, y0: 0, y1: 3.6 }, { a: 36.8, b: 39.8, y0: 1.2, y1: 3.4 }, { a: 44.8, b: 47, y0: 1.2, y1: 3.4 },
  ], o);
  B.wall('z', iz0, iz1, X1 - T, X1, 0, H, 'panel', [{ a: 34, b: 35.6, y0: 0, y1: 2.4 }, { a: 42, b: 46, y0: 1.2, y1: 3.4 }], o);
  band(B, X0 - 0.05, 4.6, Z0 - 0.05, X1 + 0.05, 5.0, Z1 + 0.05, 'paint', { collide: false, tint: C.blue });
  band(B, X0 - 0.05, 0, Z0 - 0.05, X1 + 0.05, 0.4, Z1 + 0.05, 'concrete');
  for (const a of [91.5, 99.5, 107.5]) {
    B.box(a - 0.3, 4.3, Z1, a + 4.3, 4.45, Z1 + 1.2, 'paint', { tint: C.gray });
    B.box(a - 0.25, 0, Z1, a - 0.05, 0.9, Z1 + 0.3, 'tire', { collide: false });
    B.box(a + 4.05, 0, Z1, a + 4.25, 0.9, Z1 + 0.3, 'tire', { collide: false });
  }
  // 지붕 + 난간벽 (북쪽 x 99.5~101.5 은 구름다리 ③, 동쪽 z 39.4~40.6 은 사다리 자리)
  B.box(X0, H - 0.3, Z0, X1, H, Z1, 'roof');
  band(B, X0 - 0.15, H - 0.4, Z0 - 0.15, X1 + 0.15, H - 0.25, Z1 + 0.15);
  B.box(X0, H, Z1 - 0.25, X1, H + 0.5, Z1, 'trim');
  B.box(X0, H, Z0, 99.5, H + 0.5, Z0 + 0.25, 'trim');
  B.box(101.5, H, Z0, X1, H + 0.5, Z0 + 0.25, 'trim');
  B.box(X0, H, Z0 + 0.25, X0 + 0.25, H + 0.5, Z1 - 0.25, 'trim');
  B.box(X1 - 0.25, H, Z0 + 0.25, X1, H + 0.5, 39.4, 'trim');
  B.box(X1 - 0.25, H, 40.6, X1, H + 0.5, Z1 - 0.25, 'trim');
  // 지붕 냉각기·배관 (엄폐물)
  for (const [x, z] of [[104, 33.5], [107.5, 33.5], [92, 37.5], [104.5, 42], [109.5, 44.5]]) {
    B.box(x, H, z, x + 2.4, H + 1.3, z + 1.4, 'paint', { tint: C.white });
    B.decal('z', z + 1.4, x + 0.3, x + 2.1, H + 0.2, H + 1.1, 1, 'grate');
    B.decal('z', z, x + 0.3, x + 2.1, H + 0.2, H + 1.1, -1, 'grate');
  }
  B.box(102.4, H, 36, 103, H + 0.6, 46, 'paint', { tint: C.gray });
  ladder(B, { x: X1, z: 40, y0: 0, y1: H, face: '+x', cage: true });
  // 선반 두 줄만 (가운데는 넓게 비워 하역문에서 안쪽까지 보인다) + 팔레트 몇 개
  const h = 3.2;
  rack(B, 'x', 91.5, 35.2, 98.5, 36.3, h, r);
  rack(B, 'x', 103.5, 41.6, 110.5, 42.7, h, r);
  cargo(B, 100, 37.5, 0, 1); cargo(B, 95.5, 42.5, 0, 1);
  cargo(B, 110.5, 46, 0, 1); cargo(B, 89, 38.4, 0, 2); cargo(B, 112.2, 38.5, 0, 1);
  for (const x of [93, 101, 109]) {
    B.box(x, H - 1.1, 39.2, x + 2.4, H - 0.3, 40.2, 'paint', { tint: C.white, collide: false });
    for (const z of [35.4, 43.2]) B.box(x, H - 0.36, z, x + 1.4, H - 0.3, z + 0.3, 'lamp', { collide: false });
  }
}

function workshop(B) {
  // 정비소 x 4~16, z 42~58. 1층, 옥상 5m
  const X0 = 4, X1 = 16, Z0 = 42, Z1 = 58, T = 0.3, H = 5;
  const iz0 = Z0 + T, iz1 = Z1 - T;
  B.flat(X0 + T, iz0, X1 - T, iz1, 0.01, 'concrete');
  B.wall('x', X0, X1, Z0, Z0 + T, 0, H, 'brick', [{ a: 11.5, b: 12.9, y0: 0, y1: 2.3 }, { a: 6, b: 9.5, y0: 1.2, y1: 2.8 }]);
  B.wall('x', X0, X1, Z1 - T, Z1, 0, H, 'brick', [{ a: 8.5, b: 13.5, y0: 1.1, y1: 3.0 }]);
  B.wall('z', iz0, iz1, X0, X0 + T, 0, H, 'brick', [{ a: 44, b: 47.5, y0: 1.2, y1: 2.8 }, { a: 51, b: 55, y0: 1.2, y1: 2.8 }]);
  // 동쪽: 큰 셔터문(열림) + 창
  B.wall('z', iz0, iz1, X1 - T, X1, 0, H, 'brick', [{ a: 45, b: 51.5, y0: 0, y1: 3.8 }, { a: 53, b: 56.5, y0: 1.1, y1: 3.0 }]);
  B.box(X1 - 0.05, 3.8, 44.8, X1 + 0.35, 4.3, 51.7, 'paint', { tint: C.gray, collide: false });
  B.box(X1, 0, 44.7, X1 + 0.12, 3.9, 44.9, 'hazard', { collide: false });
  B.box(X1, 0, 51.6, X1 + 0.12, 3.9, 51.8, 'hazard', { collide: false });
  // 지붕 + 난간벽 (남쪽 x 5.4~6.6 은 사다리 자리)
  B.box(X0, H - 0.3, Z0, X1, H, Z1, 'roof');
  band(B, X0 - 0.15, H - 0.45, Z0 - 0.15, X1 + 0.15, H - 0.3, Z1 + 0.15);
  B.box(X0, H, Z0, X1, H + 0.6, Z0 + 0.25, 'trim');
  B.box(X0, H, Z1 - 0.25, 5.4, H + 0.6, Z1, 'trim');
  B.box(6.6, H, Z1 - 0.25, X1, H + 0.6, Z1, 'trim');
  B.box(X0, H, Z0 + 0.25, X0 + 0.25, H + 0.6, Z1 - 0.25, 'trim');
  B.box(X1 - 0.25, H, Z0 + 0.25, X1, H + 0.6, Z1 - 0.25, 'trim');
  B.box(9, H, 47, 11, H + 1.0, 48.4, 'paint', { tint: C.white });
  B.box(12.5, H, 54, 13.3, H + 1.6, 54.8, 'steel');
  ladder(B, { x: 6, z: Z1, y0: 0, y1: H, face: '+z' });
  // 안: 차량 리프트 + 자동차, 작업대, 공구함, 타이어
  for (const [x, z] of [[6.6, 44.2], [6.6, 49.4], [11.2, 44.2], [11.2, 49.4]]) B.box(x, 0, z, x + 0.25, 2.1, z + 0.25, 'paint', { tint: C.red });
  B.box(6.6, 1.95, 44.2, 11.45, 2.1, 49.65, 'paint', { tint: C.dark });
  B.box(7.1, 2.1, 44.5, 11.0, 3.0, 49.3, 'paint', { tint: C.teal });
  B.box(7.6, 3.0, 45.5, 10.4, 3.6, 48.4, 'paint', { tint: C.teal });
  B.box(7.5, 3.0, 45.5, 7.6, 3.6, 48.4, 'glass', { collide: false });
  B.box(4.3, 0, 52, 5.1, 0.95, 57.4, 'wood');
  B.box(4.3, 0, 56.8, 6.4, 1.9, 57.7, 'paint', { tint: C.red });
  for (const [x, z, n] of [[13.6, 55.6, 3], [14.4, 54.4, 2], [5, 42.8, 2]]) for (let i = 0; i < n; i++) B.box(x, i * 0.3, z, x + 0.8, i * 0.3 + 0.3, z + 0.8, 'tire');
  barrel(B, 14.6, 42.8, 0, C.green); barrel(B, 13.8, 42.8, 0, C.red);
  crate(B, 10, 55.8);
  B.box(9, 4.6, 50.5, 11, 4.7, 51, 'lamp', { collide: false });
}

function ship(B) {
  // 화물선: x 14~100, z 71~87. 선창 바닥 0, 갑판 4, 선교 8·12, 선교 옥상 16
  const Z0 = 71, Z1 = 87, DY = 4;
  const top = { tint: C.hullTop }, bot = { tint: C.hullBot }, inn = { tint: C.hullIn };
  // 뱃머리는 계단 모양으로 좁아진다
  const bow = [[14, 16, 76.5, 81.5], [16, 18, 74.5, 83.5], [18, 20, 72.6, 85.4]];
  for (const [a, b, z0, z1] of bow) {
    B.box(a, -3, z0, b, DY, z1, 'hull', { visual: false });
    B.box(a, -3, z0, b, -1.4, z1, 'hull', { ...bot, skip: 'py' });
    B.box(a, -1.4, z0, b, DY, z1, 'hull', { ...top, collide: false, skip: 'py' });
    B.flat(a, z0, b, z1, DY, 'deck');
    B.box(a, DY, z0, b, DY + 1, z0 + 0.4, 'hull', top);
    B.box(a, DY, z1 - 0.4, b, DY + 1, z1, 'hull', top);
  }
  B.box(14, DY, 76.9, 14.4, DY + 1, 81.1, 'hull', top);
  B.box(16, DY, 74.9, 16.4, DY + 1, 76.5, 'hull', top); B.box(16, DY, 81.5, 16.4, DY + 1, 83.1, 'hull', top);
  B.box(18, DY, 73, 18.4, DY + 1, 74.5, 'hull', top); B.box(18, DY, 83.5, 18.4, DY + 1, 85, 'hull', top);
  B.box(20, DY, 71.4, 20.4, DY + 1, 72.6, 'hull', top); B.box(20, DY, 85.4, 20.4, DY + 1, 86.6, 'hull', top);
  // 본체 선체 x 20~100 (속은 꽉 찬 상자, 선창 바닥 윗면 0)
  B.box(20, -3, Z0, 100, 0, Z1, 'hull', { visual: false });
  B.flat(20.4, 73, 80, 85, 0.01, 'steel');
  B.box(20, -3, Z0 - 0.01, 100, -1.4, Z0 + 0.4, 'hull', bot);
  B.box(20, -3, Z1 - 0.4, 100, -1.4, Z1 + 0.01, 'hull', bot);
  B.box(99.6, -3, Z0, 100.01, -1.4, Z1, 'hull', bot);
  // 옆 선체 (수선 위 ~ 난간벽 꼭대기 5m). 북쪽은 경사로 두 곳만 갑판 높이(4m)
  let x = 20;
  for (const [a, b] of [[24.2, 26.6], [64, 66.4]]) {
    B.box(x, -1.4, Z0, a, DY + 1, Z0 + 0.4, 'hull', top);
    B.box(a, -1.4, Z0, b, DY, Z0 + 0.4, 'hull', top);
    x = b;
  }
  B.box(x, -1.4, Z0, 100, DY + 1, Z0 + 0.4, 'hull', top);
  B.box(20, -1.4, Z1 - 0.4, 100, DY + 1, Z1, 'hull', top);
  B.box(99.6, -1.4, Z0 + 0.4, 100, DY + 1, Z1 - 0.4, 'hull', top);
  B.box(14, 2.2, Z0 - 0.03, 100, 2.5, Z0, 'paint', { collide: false, tint: C.white });
  B.box(14, 2.2, Z1, 100, 2.5, Z1 + 0.03, 'paint', { collide: false, tint: C.white });
  // 선창 벽 (x 20~80, z 73~85). 바깥쪽은 꽉 찬 칸
  B.box(20.4, 0, Z0 + 0.4, 80.3, 3.6, 73, 'hull', inn);
  B.box(20.4, 0, 85, 80.3, 3.6, Z1 - 0.4, 'hull', inn);
  B.box(20, 0, 73, 20.4, 3.6, 85, 'hull', inn);
  B.box(80, 0, 73, 99.6, 3.6, 85, 'hull', inn);
  B.box(80.3, 0, Z0 + 0.4, 99.6, 3.6, 73, 'hull', { visual: false });
  B.box(80.3, 0, 85, 99.6, 3.6, Z1 - 0.4, 'hull', { visual: false });
  // 갑판 (해치 4곳 구멍)
  const HX = [28, 45, 55, 72];
  B.slab(20.4, Z0 + 0.4, 99.6, Z1 - 0.4, 3.6, DY, 'deck', HX.map((h) => [h - 1.2, 77.8, h + 1.2, 80.2]));
  const gr = { tint: C.green };
  for (const h of HX) {
    B.box(h - 1.4, DY, 77.6, h + 1.4, DY + 0.4, 77.8, 'paint', gr);
    B.box(h - 1.4, DY, 80.2, h + 1.4, DY + 0.4, 80.4, 'paint', gr);
    B.box(h - 1.4, DY, 77.8, h - 1.2, DY + 0.4, 80.2, 'paint', gr);
    B.box(h + 1.2, DY, 77.8, h + 1.4, DY + 0.4, 80.2, 'paint', gr);
    B.box(h - 1.4, DY, 80.6, h + 1.4, DY + 0.2, 83.2, 'paint', gr);                    // 열어 둔 해치 뚜껑
    B.box(h - 0.6, 0, 77.6, h + 0.6, 3.6, 77.8, 'steel');                                // 사다리 받침판
    ladder(B, { x: h, z: 77.8, y0: 0, y1: DY + 0.4, face: '+z' });
  }
  // 선창 안: 기둥, 칸막이 2개, 화물 (어두운 근접전)
  for (const px of [34, 50, 64]) for (const pz of [76, 82]) B.box(px - 0.3, 0, pz - 0.3, px + 0.3, 3.6, pz + 0.3, 'steel');
  B.wall('z', 73, 85, 40, 40.3, 0, 3.6, 'hull', [{ a: 74.2, b: 76.6, y0: 0, y1: 2.6 }, { a: 81.4, b: 83.8, y0: 0, y1: 2.6 }], { tint: C.hullIn, noTrim: true });
  B.wall('z', 73, 85, 60, 60.3, 0, 3.6, 'hull', [{ a: 77.6, b: 80.4, y0: 0, y1: 2.6 }], { tint: C.hullIn, noTrim: true });
  container(B, 22, 0, 73.4, 'x', 0x8a9096, '+');
  container(B, 73.5, 0, 82.2, 'x', 0xd9822b, '-');
  for (const [cx, cz, n] of [[31, 74, 2], [32.3, 74, 1], [24, 82.8, 1], [36.5, 83, 2], [43, 74, 1], [47.5, 83.2, 2],
    [52, 74.2, 1], [57, 83, 1], [66, 74, 2], [67.3, 74, 1], [70.5, 81.5, 1], [77.5, 74.5, 2]]) cargo(B, cx, cz, 0, n);
  for (const [bx, bz] of [[38.6, 79], [61.2, 76.2], [78.6, 79.6]]) barrel(B, bx, bz, 0, C.blue);
  for (let lx = 24; lx < 80; lx += 8) { const lz = (lx / 8) % 2 ? 81.6 : 76.2; B.box(lx, 3.5, lz, lx + 0.8, 3.6, lz + 0.3, 'lamp', { collide: false }); }
  // 갑판 위: 컨테이너 엄폐물, 계류 기둥, 윈치, 돛대
  container(B, 31, DY, 82.3, 'x', 0xb5452f, '+');
  container(B, 26.6, DY, 73.6, 'x', 0xd7b43a, '-');
  container(B, 49, DY, 73.6, 'x', 0x3d6fae, '-');
  container(B, 49, DY + CH, 73.6, 'x', 0xd6d9d6, '+');
  container(B, 61, DY, 82.3, 'x', 0x4f8a45, '+');
  cargo(B, 58, 74.2, DY, 1); cargo(B, 68, 84.2, DY, 2); cargo(B, 23, 84, DY, 1);
  for (const [bx, bz] of [[22, 72.2], [22, 85.2], [97.6, 72.2], [97.6, 85.6], [40, 85.3], [80, 72.3]]) B.box(bx, DY, bz, bx + 0.5, DY + 0.6, bz + 0.5, 'paint', { tint: C.dark });
  B.box(16.5, DY, 77.5, 18.5, DY + 1.0, 80.5, 'paint', { tint: C.dark });
  B.box(19, DY, 78.7, 19.4, DY + 12, 79.1, 'paint', { tint: C.white });
  B.box(17.5, DY + 9, 78.75, 20.9, DY + 9.2, 79.05, 'paint', { tint: C.white, collide: false });
  bridgeHouse(B);
}

function bridgeHouse(B) {
  // 선교 x 86~99, z 73~85. 갑판(4) 위에 4·8·12m 층, 옥상 16m
  const X0 = 86, X1 = 99, Z0 = 73, Z1 = 85, T = 0.3;
  const ix0 = X0 + T, ix1 = X1 - T, iz0 = Z0 + T, iz1 = Z1 - T;
  const o = { tint: C.house };
  const port = (a, b, lv) => ({ a, b, y0: lv + 1.2, y1: lv + 2.6 });
  const big = (a, b) => ({ a, b, y0: 13.0, y1: 15.2 });
  B.flat(ix0, iz0, ix1, iz1, 4.01, 'tiles');
  B.wall('x', X0, X1, Z0, Z0 + T, 4, 16, 'plaster', [
    { a: 88.5, b: 90, y0: 4, y1: 6.4 }, port(91.5, 93.5, 4), port(87.5, 89.5, 8), port(91.5, 93.5, 8), big(86.6, 98.4), { a: 88.5, b: 90, y0: 12, y1: 14.4 },
  ], o);
  B.wall('x', X0, X1, Z1 - T, Z1, 4, 16, 'plaster', [
    { a: 88.5, b: 90, y0: 4, y1: 6.4 }, port(91.5, 93.5, 4), port(87.5, 89.5, 8), port(91.5, 93.5, 8), big(86.6, 95.4), { a: 88.5, b: 90, y0: 12, y1: 14.4 },
  ], o);
  B.wall('z', iz0, iz1, X0, X0 + T, 4, 16, 'plaster', [
    { a: 77.5, b: 80.5, y0: 4, y1: 6.6 }, port(74.5, 76.5, 4), port(81.5, 83.5, 4), port(74.5, 77, 8), port(81, 83.5, 8), big(73.6, 84.4),
  ], o);
  B.wall('z', iz0, iz1, X1 - T, X1, 4, 16, 'plaster', [port(74.5, 77, 8), big(74, 77.5)], o);
  for (const y of [7.85, 11.85]) band(B, X0 - 0.08, y, Z0 - 0.08, X1 + 0.08, y + 0.2, Z1 + 0.08, 'trim', { collide: false, tint: C.blue });
  // 층 바닥 (계단 구멍 x 94.9~98.7, z 78~81.7 — 사무동과 같은 꺾인 계단)
  const SX = 94.9, SZ = 78;
  for (const y of [8, 12]) B.slab(ix0, iz0, ix1, iz1, y - 0.25, y, 'tiles', [[SX, SZ, SX + 3.8, SZ + 3.7]]);
  B.slab(X0, Z0, X1, Z1, 15.7, 16, 'roof', []);
  switchback(B, SX, SZ, 4, 2);
  rail(B, 'z', SZ, SZ + 3.7, SX - 0.05, 12, { tint: C.white });
  rail(B, 'x', SX, SX + 3.8, SZ + 3.75, 12, { tint: C.white });
  rail(B, 'x', SX, SX + 1.8, SZ - 0.05, 12, { tint: C.white });
  // 양쪽 날개 (12m). 남쪽 날개 서쪽 끝은 트여 있다(점프대 착지)
  B.box(X0, 11.7, 85, X1, 12, 87, 'grate');
  B.box(X0, 11.7, 71, X1, 12, 73, 'grate');
  const w = { tint: C.white };
  rail(B, 'x', X0, X1, 86.95, 12, w); rail(B, 'z', 85, 87, X1 - 0.05, 12, w);
  rail(B, 'x', X0, X1, 71.05, 12, w); rail(B, 'z', 71, 73, X1 - 0.05, 12, w); rail(B, 'z', 71, 73, X0 + 0.05, 12, w);
  ladder(B, { x: 96.5, z: Z1, y0: 12, y1: 16, face: '+z' });
  // 옥상 (16m): 북·동·남 난간벽 (서쪽은 크레인 B에서 뛰어내리는 쪽, 남쪽 사다리 자리는 비움)
  B.box(X0, 16, Z0, X1, 16.6, Z0 + 0.25, 'plaster', o);
  B.box(X0, 16, Z1 - 0.25, 95.9, 16.6, Z1, 'plaster', o);
  B.box(97.1, 16, Z1 - 0.25, X1, 16.6, Z1, 'plaster', o);
  B.box(X1 - 0.25, 16, Z0 + 0.25, X1, 16.6, Z1 - 0.25, 'plaster', o);
  B.box(95.4, 16, 77.6, 98, 21, 80.4, 'paint', { tint: C.red });
  B.box(95.3, 20.2, 77.5, 98.1, 21.2, 80.5, 'paint', { tint: C.dark, collide: false });
  B.box(90, 16, 78.8, 90.4, 20.5, 79.2, 'paint', { tint: C.white, collide: false });
  B.box(88.8, 20.2, 78.85, 91.6, 20.35, 79.15, 'paint', { tint: C.white, collide: false });
  // 안: 조타대, 탁자, 침대, 사물함
  B.box(87, 12, 78, 88.2, 13.1, 80, 'paint', { tint: C.dark });
  B.box(ix0, 12, iz0, 93, 13.0, iz0 + 0.6, 'paint', { tint: C.dark });
  B.box(89, 4, 77.5, 91.4, 4.75, 79.2, 'wood');
  B.box(ix0, 8, 81.8, 88.4, 8.6, iz1, 'wood');
  B.box(90.5, 8, 73.4, 92.5, 9.9, 74, 'paint', { tint: C.gray });
  crate(B, 92.5, 82.6, 4);
  for (const ly of [7.7, 11.7, 15.65]) B.box(90, ly - 0.05, 78.8, 91.2, ly, 79.3, 'lamp', { collide: false });
  B.box(88, 9.2, 71.5, 94, 10.4, 72.9, 'paint', { tint: C.orange, collide: false }); // 구명정
}

function crane(B, x0, z0 = 37, z1 = 80) {
  // 크레인: x0~x0+4, 다리 z 49.6/65.6, 빔 위 18m (엄폐물 없음)
  const t = { tint: C.crane };
  const LZ = [49.6, 65.6];
  for (const lx of [x0, x0 + 3.2]) for (const lz of LZ) {
    B.box(lx, 0, lz, lx + 0.8, 17.5, lz + 0.8, 'paint', t);
    B.box(lx - 0.15, 0, lz - 0.3, lx + 0.95, 0.6, lz + 1.1, 'paint', { tint: C.dark });
  }
  for (const lz of LZ) {
    B.box(x0 + 0.8, 16.4, lz + 0.1, x0 + 3.2, 17.5, lz + 0.7, 'paint', t);
    B.box(x0 + 0.8, 8.0, lz + 0.15, x0 + 3.2, 8.6, lz + 0.65, 'paint', t);
  }
  for (const lx of [x0, x0 + 3.2]) B.box(lx + 0.1, 11, LZ[0] + 0.8, lx + 0.7, 11.6, LZ[1], 'paint', t);
  // 빔: 위가 걷는 길 (18m)
  B.box(x0, 17.5, z0, x0 + 4, 18, z1, 'grate', { noAo: true });
  B.box(x0, 16.6, z0, x0 + 0.5, 17.5, z1, 'paint', { ...t, noAo: true });
  B.box(x0 + 3.5, 16.6, z0, x0 + 4, 17.5, z1, 'paint', { ...t, noAo: true });
  B.box(x0, 18, z0, x0 + 0.12, 18.08, z1, 'hazard', { collide: false });
  B.box(x0 + 3.88, 18, z0, x0 + 4, 18.08, z1, 'hazard', { collide: false });
  // 빔 아래: 운전실, 균형추, 트롤리와 집게 (모두 빔 아래라 빔 위 엄폐물이 아님)
  B.box(x0 + 2.4, 14.6, 46, x0 + 4.4, 16.6, 48.6, 'paint', { tint: C.white });
  B.decal('z', 46, x0 + 2.6, x0 + 4.2, 15.2, 16.3, -1, 'glass');
  B.box(x0 + 0.3, 14, z0, x0 + 3.7, 16.6, z0 + 3.2, 'concrete');
  B.box(x0 + 0.4, 15.4, 71, x0 + 3.6, 16.6, 74, 'paint', { tint: C.dark });
  for (const cx of [x0 + 1.2, x0 + 2.7]) B.box(cx, 9.3, 72.4, cx + 0.06, 15.4, 72.5, 'steel', { collide: false });
  B.box(x0 + 0.2, 8.8, 71.6, x0 + 3.8, 9.3, 73.4, 'paint', { tint: C.yellow, collide: false });
  // 다리에 사다리 (남서쪽 다리 바깥면, 0 → 18). 꼭대기에서 빔 위로
  ladder(B, { x: x0, z: LZ[1] + 0.4, y0: 0, y1: 18, face: '-x', exit: '+x', cage: true });
}

// ── 바닥 그리드 (가로 4m 칸). 사람 충돌·총알 판정이 근처 상자만 보게 한다
// 다 지은 Builder → 메시(재질마다 하나)·충돌 그리드·광선 판정. 두 맵이 같이 쓴다
export function finishWorld(B, scene, renderer, bounds) {
  // ── 같은 재질에서 다른 면에 완전히 덮인 면은 뺌 (같은 자리에 두 장이 겹쳐 번쩍이는 것 방지)
  dropInner(B.groups);
  for (const G of B.groups.values()) dropCovered(G);

  // ── 메시 만들기 (재질마다 하나로 합쳐 한 번에 그림)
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
    const params = { map: m.tex ? getTexture(m.tex, Math.min(4, maxAniso)) : null, color: m.color ?? 0xffffff, vertexColors: true };
    const material = m.basic ? new THREE.MeshBasicMaterial(params) : new THREE.MeshLambertMaterial(params);
    // 다른 재질끼리 같은 평면에 겹치면(벽 윗면과 지붕, 벽과 띠 등) 늘 같은 쪽이 앞에 보이게 순서를 줌.
    // 순서가 없으면 화면마다 이긴 쪽이 바뀌어 번쩍번쩍 깜빡임
    const tier = m.overlay ? 6 : LAYER[mat] || 0;
    if (tier) { material.polygonOffset = true; material.polygonOffsetFactor = -0.5 * tier; material.polygonOffsetUnits = -tier; }
    const mesh = new THREE.Mesh(geo, material);
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = !m.overlay && !m.flat && !m.noShadow && !m.basic;
    mesh.receiveShadow = !m.basic;
    mesh.userData.mat = mat;
    scene.add(mesh);
    meshes.push(mesh);
  }

  const colliders = B.colliders;
  const grid = new Grid(colliders, 4, ...(bounds || [-12, -12, 132, 104]));
  // 사람 충돌용 (총알 전용 수면 판은 뺌)
  const query = (x0, z0, x1, z1) => grid.query(x0, z0, x1, z1).filter((c) => !c.shot);

  // 바닥 재질 (발소리용)
  function surfaceAt(x, y, z) {
    for (const c of grid.query(x - 0.36, z - 0.36, x + 0.36, z + 0.36)) {
      if (c.shot || c.ghost) continue;
      if (Math.abs(c.max[1] - y) < 0.06 && x >= c.min[0] - 0.36 && x <= c.max[0] + 0.36 && z >= c.min[2] - 0.36 && z <= c.max[2] + 0.36) return MATS[c.mat].sound || 'concrete';
    }
    return 'concrete';
  }

  // 광선 판정: 그리드 칸을 따라가며 가장 가까운 상자 (보이지 않는 경계벽은 통과)
  function hitBox(c, o, d, inv, limit) {
    let tmin = 0, tmax = limit, axis = -1, sign = 0;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-12) {
        if (o[k] < c.min[k] || o[k] > c.max[k]) return null;
        continue;
      }
      let t1 = (c.min[k] - o[k]) * inv[k], t2 = (c.max[k] - o[k]) * inv[k];
      let s = -1;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = k; sign = s; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    return axis >= 0 ? [tmin, axis, sign] : null;
  }
  function raycast(o, d, maxDist = 300) {
    const inv = [1 / d[0], 1 / d[1], 1 / d[2]];
    const gx0 = grid.x0, gz0 = grid.z0, gx1 = grid.x0 + grid.nx * grid.cs, gz1 = grid.z0 + grid.nz * grid.cs;
    let t0 = 0, t1 = maxDist;
    for (const [k, lo, hi] of [[0, gx0, gx1], [2, gz0, gz1]]) {
      if (Math.abs(d[k]) < 1e-12) { if (o[k] < lo || o[k] > hi) return null; continue; }
      let a = (lo - o[k]) * inv[k], b = (hi - o[k]) * inv[k];
      if (a > b) { const tt = a; a = b; b = tt; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (t0 > t1) return null;
    const cs = grid.cs;
    let cx = grid.ix(o[0] + d[0] * (t0 + 1e-6)), cz = grid.iz(o[2] + d[2] * (t0 + 1e-6));
    const sx = d[0] > 0 ? 1 : -1, sz = d[2] > 0 ? 1 : -1;
    const fx = Math.abs(d[0]) >= 1e-12, fz = Math.abs(d[2]) >= 1e-12;
    const dX = fx ? cs / Math.abs(d[0]) : Infinity, dZ = fz ? cs / Math.abs(d[2]) : Infinity;
    let tX = fx ? ((gx0 + (cx + (sx > 0 ? 1 : 0)) * cs) - o[0]) * inv[0] : Infinity;
    let tZ = fz ? ((gz0 + (cz + (sz > 0 ? 1 : 0)) * cs) - o[2]) * inv[2] : Infinity;
    const s = ++grid.stamp;
    let bestT = maxDist, best = null, bestAxis = -1, bestSign = 0;
    for (let guard = 0; guard < 400; guard++) {
      for (const c of grid.cells[cz * grid.nx + cx]) {
        if (c._s === s) continue;
        c._s = s;
        if (c.ghost) continue;
        const h = hitBox(c, o, d, inv, bestT);
        if (h && h[0] < bestT) { bestT = h[0]; best = c; bestAxis = h[1]; bestSign = h[2]; }
      }
      const exit = Math.min(tX, tZ, t1);
      if (bestT <= exit || exit >= t1) break;
      if (tX < tZ) { cx += sx; tX += dX; } else { cz += sz; tZ += dZ; }
      if (cx < 0 || cx >= grid.nx || cz < 0 || cz >= grid.nz) break;
    }
    if (!best) return null;
    const normal = [0, 0, 0]; normal[bestAxis] = bestSign;
    return {
      t: bestT,
      point: [o[0] + d[0] * bestT, o[1] + d[1] * bestT, o[2] + d[2] * bestT],
      normal, mat: best.mat, sound: MATS[best.mat].sound || 'concrete',
    };
  }

  return { meshes, colliders, query, surfaceAt, raycast, grid };
}

class Grid {
  constructor(list, cs = 4, x0 = -12, z0 = -12, x1 = 132, z1 = 104) {
    this.cs = cs; this.x0 = x0; this.z0 = z0;
    this.nx = Math.ceil((x1 - x0) / cs); this.nz = Math.ceil((z1 - z0) / cs);
    this.cells = Array.from({ length: this.nx * this.nz }, () => []);
    this.stamp = 0;
    for (const c of list) {
      c._s = 0;
      const i0 = this.ix(c.min[0]), i1 = this.ix(c.max[0]), j0 = this.iz(c.min[2]), j1 = this.iz(c.max[2]);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cells[j * this.nx + i].push(c);
    }
  }
  ix(x) { return Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.x0) / this.cs))); }
  iz(z) { return Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.z0) / this.cs))); }
  query(x0, z0, x1, z1, out = []) {
    const s = ++this.stamp;
    const i0 = this.ix(x0), i1 = this.ix(x1), j0 = this.iz(z0), j1 = this.iz(z1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      for (const c of this.cells[j * this.nx + i]) if (c._s !== s) { c._s = s; out.push(c); }
    }
    return out;
  }
}

export function buildMap(scene, renderer) {
  const B = new Builder();
  let seed = 11;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // ── 땅: 부두(z 0~69) 충돌 + 바닥 그림
  B.box(-60, -1, -60, 180, 0, SEA_Z, 'asphalt', { visual: false });
  B.flat(0, 0, 120, 26, 0, 'asphalt');
  B.flat(0, 26, 40, 50, 0, 'asphalt');
  B.flat(76, 26, 120, 50, 0, 'asphalt');
  B.flat(40, 26, 76, 50, 0, 'concrete');         // 야적장
  B.flat(0, 50, 120, SEA_Z, 0, 'quay');          // 부두
  // 부두 끝 벽 (바다 쪽) + 노란 끝선 + 방충 타이어
  B.box(-60, -4, SEA_Z - 0.6, 180, 0, SEA_Z, 'quay', { collide: false, skip: 'py' });
  B.flat(-60, SEA_Z - 0.7, 180, SEA_Z - 0.35, 0.004, 'paintY');
  for (let x = -40; x < 170; x += 6) B.box(x, -1.2, SEA_Z, x + 1.0, -0.2, SEA_Z + 0.4, 'tire', { collide: false });
  // 바깥 땅 (경계 너머, 보이기만)
  B.flat(-200, -200, 320, 0, -0.02, 'asphalt');
  B.flat(-200, 0, 0, SEA_Z, -0.02, 'asphalt');
  B.flat(120, 0, 320, SEA_Z, -0.02, 'asphalt');
  // 바다 (총알이 수면에서 멈추도록 얇은 판, 바닷속 바닥은 끝없이 떨어지지 않게)
  // (보이는 수면은 아래 seaMesh 셰이더로 따로 그림)
  B.box(-60, SEA_Y - 0.1, SEA_Z, 180, SEA_Y, 140, 'water', { visual: false, shot: true });
  B.box(-60, -12, SEA_Z, 180, -11, 140, 'concrete', { visual: false, ghost: true });

  // 도로·야적장 표시
  for (let x = 2; x < 118; x += 4) B.flat(x, 20.9, x + 2, 21.1, 0.004, 'paintY');
  for (let z = 27; z < 49; z += 4) { B.flat(81.9, z, 82.1, z + 2, 0.004, 'paintY'); B.flat(37.9, z, 38.1, z + 2, 0.004, 'paintY'); }
  B.flat(0, 49.85, 120, 50.15, 0.004, 'white');
  for (const x of [41.1, 50.1, 59.1, 68.1]) for (const z of [27.5, 40.1]) {
    B.flat(x, z, x + 6.66, z + 0.12, 0.004, 'white'); B.flat(x, z + 8.2, x + 6.66, z + 8.32, 0.004, 'white');
    B.flat(x, z, x + 0.12, z + 8.32, 0.004, 'white'); B.flat(x + 6.54, z, x + 6.66, z + 8.32, 0.004, 'white');
  }
  for (const z of [49.85, 50.15, 65.85, 66.15]) B.box(0, 0, z - 0.06, 120, 0.06, z + 0.06, 'steel', { collide: false, noAo: true }); // 크레인 레일

  // ── 바깥 울타리 (북·서·동, 3.2m) + 보이지 않는 경계벽 (높이 60m, 총알은 통과)
  B.box(-0.4, 0, -0.4, 120.4, 3.2, 0, 'block');
  B.box(-0.4, 0, 0, 0, 3.2, SEA_Z - 0.6, 'block');
  B.box(120, 0, 0, 120.4, 3.2, SEA_Z - 0.6, 'block');
  B.box(-0.5, 3.2, -0.5, 120.5, 3.35, 0.1, 'trim', { collide: false });
  B.box(-0.5, 3.2, 0.1, 0.1, 3.35, SEA_Z - 0.6, 'trim', { collide: false });
  B.box(119.9, 3.2, 0.1, 120.5, 3.35, SEA_Z - 0.6, 'trim', { collide: false });
  // 울타리 위 철망 (보이기만, 6m). 경비실 지붕 등에서 보면 넘어갈 수 있을 것 같은데 보이지 않는 벽에 막혀
  // '앞으로 못 가는' 것처럼 보였다 → 경계를 눈에 보이게
  const FT = 6.2, fv = { collide: false, noAo: true };
  for (let x = 0; x <= 120; x += 2.5) B.box(x - 0.03, 3.35, -0.25, x + 0.03, FT, -0.19, 'steel', fv);
  for (let z = 2.5; z < SEA_Z - 0.6; z += 2.5) {
    B.box(-0.25, 3.35, z - 0.03, -0.19, FT, z + 0.03, 'steel', fv);
    B.box(120.19, 3.35, z - 0.03, 120.25, FT, z + 0.03, 'steel', fv);
  }
  for (let y = 3.85; y < FT; y += 0.45) {
    B.box(0, y, -0.25, 120, y + 0.04, -0.19, 'steel', fv);
    B.box(-0.25, y, 0, -0.19, y + 0.04, SEA_Z - 0.6, 'steel', fv);
    B.box(120.19, y, 0, 120.25, y + 0.04, SEA_Z - 0.6, 'steel', fv);
  }
  B.box(-1, -12, -1, 0, 60, 92, 'concrete', { visual: false, ghost: true });
  B.box(120, -12, -1, 121, 60, 92, 'concrete', { visual: false, ghost: true });
  B.box(-1, -12, -1, 121, 60, 0, 'concrete', { visual: false, ghost: true });
  B.box(-1, -12, 90, 121, 60, 91, 'concrete', { visual: false, ghost: true });
  // 북쪽 정문 (x 78~86, 철문) + 경비실
  B.box(78, 0, 0, 86, 2.4, 0.12, 'paint', { tint: C.gray, collide: false });
  for (let x = 78.2; x < 86; x += 0.4) B.box(x, 0, 0.12, x + 0.06, 2.4, 0.18, 'steel', { collide: false });
  B.box(87.5, 0, 1, 90.5, 2.7, 3.6, 'plaster', { tint: C.white });
  B.box(87.3, 2.7, 0.8, 90.7, 2.9, 3.8, 'trim');
  B.decal('z', 3.6, 88, 89.4, 1.0, 2.2, 1, 'window');
  B.decal('x', 87.5, 1.4, 2.6, 1.0, 2.2, -1, 'window');

  // ── 건물
  warehouse(B, r);
  office(B);
  tower(B);
  freezer(B, r);
  workshop(B);
  ship(B);
  crane(B, 30);
  crane(B, 81.5);

  // ── 구름다리 ① 창고 지붕(10) ↔ 사무동 옥상(12), z 8~10, 계단 달림
  B.box(34, 9.7, 8, 39, 10, 10, 'grate');
  B.stairs('x', 1, 39, 8, 10, 10, 8, 0.4, 'grate', { thin: true });
  B.box(42.2, 11.7, 8, 44, 12, 10, 'grate');
  rail(B, 'x', 34, 39, 7.95, 10); rail(B, 'x', 34, 39, 10.05, 10);
  for (let i = 0; i < 8; i++) { rail(B, 'x', 39 + i * 0.4, 39.4 + i * 0.4, 7.95, 10.25 + i * 0.25); rail(B, 'x', 39 + i * 0.4, 39.4 + i * 0.4, 10.05, 10.25 + i * 0.25); }
  rail(B, 'x', 42.2, 44, 7.95, 12); rail(B, 'x', 42.2, 44, 10.05, 12);
  B.box(38.7, 0, 8.7, 39.3, 9.7, 9.3, 'paint', { tint: C.gray });
  B.box(34, 9.4, 8.1, 44, 9.7, 8.3, 'paint', { tint: C.gray, collide: false });
  B.box(34, 9.4, 9.7, 44, 9.7, 9.9, 'paint', { tint: C.gray, collide: false });

  // ── 구름다리 ② 사무동 3층(8) ↔ 컨테이너 3단(7.8), x 52.5~54.5, 철제
  B.box(52.5, 7.75, 16, 54.5, 8, 27.8, 'grate');
  rail(B, 'z', 16, 27.8, 52.45, 8); rail(B, 'z', 16, 27.8, 54.55, 8);
  for (const x of [52.5, 54.2]) B.box(x, 0, 21.5, x + 0.3, 7.75, 21.8, 'paint', { tint: C.gray });
  B.box(52.5, 7.45, 16, 52.7, 7.75, 27.8, 'paint', { tint: C.gray, collide: false });
  B.box(54.3, 7.45, 16, 54.5, 7.75, 27.8, 'paint', { tint: C.gray, collide: false });

  // ── 구름다리 ③ 관제탑 2층(10) ↔ 냉동 창고 지붕(7), x 99.5~101.5, 경사(계단식) 다리
  for (let i = 0; i < 12; i++) {
    const tp = 10 - i * 0.25;
    B.box(99.5, tp - 0.3, 18 + i, 101.5, tp, 19 + i, 'grate', { noAo: true });
    rail(B, 'z', 18 + i, 19 + i, 99.45, tp); rail(B, 'z', 18 + i, 19 + i, 101.55, tp);
  }
  for (const x of [99.5, 101.2]) B.box(x, 0, 23.8, x + 0.3, 8.4, 24.1, 'paint', { tint: C.gray });

  // ── 컨테이너 야적장 (x 41.4~74.5, z 27.8~48.2). 대부분 1단이고 빈 칸을 많이 둬 남북·동서로 멀리 보인다.
  //    3단은 구름다리 ② 가 닿는 한 줄(저격 자리), 2단은 남서 한 줄(점프대 착지)뿐
  const SLOT = CW + 0.25;
  const cells = [
    // [x0, z0, 북→남 단수, 사다리 [칸, 면, 시작단, 끝단, 위치]]
    [41.4, 27.8, [1, 0, 0], [[0, 's', 0, 1, 1.2]]],
    [50.4, 27.8, [3, 1, 0], [[1, 's', 0, 1, 1.2], [0, 's', 1, 3, 4.4], [0, 'n', 0, 3, 0.9]]], // 북쪽(구름다리 ② 아래)에서 땅 → 3단
    [59.4, 27.8, [0, 0, 1], [[2, 'n', 0, 1, 4.6]]],
    [68.4, 27.8, [1, 0, 0], [[0, 's', 0, 1, 3.0]]],
    [41.4, 40.4, [0, 0, 2], [[2, 'n', 0, 2, 3.0]]],
    [50.4, 40.4, [0, 1, 0], [[1, 'n', 0, 1, 3.0]]],
    [59.4, 40.4, [1, 0, 0], [[0, 's', 0, 1, 3.0]]],
    [68.4, 40.4, [0, 0, 0], []],
  ];
  let ci = 0;
  for (const [x0, z0, hs, lads] of cells) {
    for (let s = 0; s < 3; s++) for (let l = 0; l < hs[s]; l++) {
      container(B, x0, l * CH, z0 + s * SLOT, 'x', BOX_COLORS[(ci * 7 + s * 3 + l) % BOX_COLORS.length], (s + l + ci) % 2 ? '+' : '-');
      ci++;
    }
    for (const [s, side, a, b, off] of lads) {
      const zs = z0 + s * SLOT;
      if (side === 'n') ladder(B, { x: x0 + off, z: zs, y0: a * CH, y1: b * CH, face: '-z' });
      if (side === 's') ladder(B, { x: x0 + off, z: zs + CW, y0: a * CH, y1: b * CH, face: '+z' });
      if (side === 'e') ladder(B, { x: x0 + CL, z: zs + off, y0: a * CH, y1: b * CH, face: '+x' });
    }
  }
  // 빈 칸에 쌓은 상자 (1m → 2m → 컨테이너 2.6m 로 점프해서 오를 수 있음)
  crate(B, 70.2, 33.6); crate(B, 70.2, 33.6, 1); crate(B, 71.2, 34.4); crate(B, 69.0, 34.6);
  crate(B, 52.2, 42.0); crate(B, 52.2, 42.0, 1); crate(B, 53.2, 41.0); crate(B, 51.0, 41.2);
  crate(B, 43.6, 31.2); barrel(B, 45.4, 31.4, 0, C.green);
  // 비운 칸의 낮은 엄폐물 (1m: 서면 너머가 보이고, 앉으면 숨는다)
  barrier(B, 61, 30.6); barrier(B, 64, 31.8); barrier(B, 44, 33.5); cargo(B, 59.8, 34.2, 0, 1);
  barrier(B, 43, 42.5, 'z'); cargo(B, 46.5, 41, 0, 1); barrier(B, 62.5, 44.5); barrier(B, 70, 41.5);
  cargo(B, 71.2, 45.6, 0, 1); barrier(B, 73.4, 44, 'z');
  // 통로의 작은 엄폐물
  cargo(B, 48.2, 39.2, 0, 1); barrel(B, 57.4, 36.2); barrel(B, 58.1, 36.5, 0, C.blue); cargo(B, 66.0, 39.2, 0, 2);
  crate(B, 75.0, 30.0); crate(B, 75.0, 31.0); barrel(B, 40.2, 46.8, 0, C.blue);

  // ── 점프대 5개 (밟으면 착지 표시로 날아감)
  jumpPad(B, 20, 41, 0, [20, 10, 23], 1.5);           // 창고 앞 → 창고 지붕
  jumpPad(B, 37, 55, 0, [44.4, 5.2, 47.0], 1.2);      // 부두 → 야적장 남서 컨테이너 2단
  jumpPad(B, 40, 61, 0, [40, 4, 76.5], 1.2);          // 부두 → 화물선 갑판
  jumpPad(B, 78, 85.3, 4, [89.5, 12, 86], 1.2);       // 갑판 → 선교 12m
  jumpPad(B, 87, 57, 0, [96, 7, 43], 1.3);            // 부두 동쪽 → 냉동 창고 지붕

  // ── 경사로 2개: 부두 ↔ 갑판(4m). 계단 + 다리판
  const gangway = (sx, dir, lx0) => {
    const end = B.stairs('x', dir, sx, 66.4, 68.8, 0, 16, 0.35, 'steel', { fill: 0 });
    B.box(lx0, 0, 66.4, lx0 + 2.4, 4, 69, 'steel');
    B.box(lx0, 3.8, 69, lx0 + 2.4, 4, 71.4, 'grate');
    rail(B, 'z', 69, 71.4, lx0 + 0.05, 4); rail(B, 'z', 69, 71.4, lx0 + 2.35, 4);
    rail(B, 'x', lx0, lx0 + 2.4, 66.35, 4);
    for (let i = 0; i < 16; i++) {
      const a = sx + dir * i * 0.35, b = a + dir * 0.35;
      rail(B, 'x', Math.min(a, b), Math.max(a, b), 68.85, (i + 1) * 0.25);
    }
  };
  gangway(18.6, 1, 24.2);
  gangway(72, -1, 64);

  // ── 부두 소품: 계류 기둥, 가로등, 방호벽, 화물, 지게차, 트럭, 컨테이너 몇 개
  for (const x of [4, 12, 34, 42, 50, 56, 76, 90, 98, 106, 114]) bollard(B, x, SEA_Z - 1.2);
  for (const [x, z, d] of [[24, 47, [1, 0]], [58, 53, [0, 1]], [78, 47.5, [-1, 0]], [104, 55, [0, 1]], [2, 38, [1, 0]], [36, 21.5, [0, -1]], [86, 22, [-1, 0]]]) lightPole(B, x, z, 11, d);
  container(B, 104, 0, 60.5, 'x', 0x2f8c8c, '+');
  container(B, 104, CH, 60.5, 'x', 0xd6d9d6, '-');
  ladder(B, { x: 107, z: 60.5, y0: 0, y1: CH * 2, face: '-z' });
  barrier(B, 12, 64); barrier(B, 52, 60.5); barrier(B, 90, 64.5); barrier(B, 76, 54, 'z'); barrier(B, 34, 59, 'z');
  cargo(B, 56, 57, 0, 1); cargo(B, 86, 62.5, 0, 1); barrier(B, 66, 60.5); barrier(B, 26, 56, 'z'); barrier(B, 46, 55);
  cargo(B, 96, 54.5, 0, 1); cargo(B, 112, 62, 0, 1); cargo(B, 4.6, 61, 0, 1);
  for (const [x, z, tt] of [[30.2, 60.5, C.red], [30.9, 60.2, C.blue], [70.5, 64, C.red], [116, 52, C.green], [116.7, 52.4, C.red]]) barrel(B, x, z, 0, tt);
  forklift(B, 18, 32.6, '+x');
  truck(B, 106, 51, 0xc0503a, false);
  // 북쪽 도로 (창고·사무동과 야적장 사이)
  barrier(B, 40, 23.4); barrier(B, 72, 18); cargo(B, 46, 18.5, 0, 1);
  // 동쪽 (야적장 ↔ 냉동 창고 사이, 관제탑 주변)
  cargo(B, 84.5, 36.5, 0, 1); barrier(B, 79.4, 41, 'z'); crate(B, 86, 28.5); crate(B, 86, 29.5);
  cargo(B, 92, 22.5, 0, 1); barrel(B, 106.4, 19.6, 0, C.blue);
  // 북동 구석: 헛간 + 연료 탱크
  const sh = { tint: C.cladGreen };
  B.box(110, 0, 20, 118, 3.2, 20.3, 'clad', sh);
  B.box(117.7, 0, 20.3, 118, 3.2, 26, 'clad', sh);
  B.box(110, 0, 20.3, 110.3, 3.2, 26, 'clad', sh);
  B.box(109.8, 3.2, 19.8, 118.2, 3.4, 26.2, 'roof');
  cargo(B, 114, 22, 0, 1); cargo(B, 115.4, 22.5, 0, 2);
  for (const [x, z] of [[108, 3], [113, 3]]) {
    B.box(x, 0, z, x + 3.6, 4.2, z + 3.6, 'paint', { tint: C.white });
    B.box(x + 0.4, 4.2, z + 0.4, x + 3.2, 4.6, z + 3.2, 'paint', { tint: C.white });
  }
  // 서쪽 (정비소 주변), 창고와 사무동 사이 골목
  cargo(B, 1.4, 40, 0, 1); barrier(B, 18.5, 47, 'z'); barrel(B, 2, 30.6); barrel(B, 2.6, 31.2, 0, C.blue);
  crate(B, 36, 1.4); crate(B, 37, 1.4); crate(B, 36.5, 1.4, 1); barrel(B, 42.4, 13.6);

  // ── 경계 너머 풍경 (보이기만)
  const farMats = ['farA', 'farB', 'farC'];
  for (let x = -40; x < 160; x += 12 + Math.floor(r() * 5)) {
    const h = 8 + Math.floor(r() * 16), d = 8 + Math.floor(r() * 6);
    const z1 = -10 - Math.floor(r() * 8);
    B.box(x, -0.02, z1 - d, x + 10, h, z1, farMats[Math.floor(r() * 3)], { collide: false });
    for (let y = 2.5; y < h - 1.5; y += 3) for (let s = x + 1; s < x + 8.6; s += 2.4) if (r() < 0.8) B.decal('z', z1, s, s + 1.2, y, y + 1.4, 1, 'window');
  }
  for (let z = 4; z < 60; z += 13) B.box(-26, -0.02, z, -12, 6 + Math.floor(r() * 6), z + 10, farMats[Math.floor(r() * 3)], { collide: false });
  // 동쪽 너머: 다른 부두의 컨테이너 더미와 크레인
  for (let z = 6; z < 64; z += 3.2) for (let x = 132; x < 170; x += 7) {
    const n = 1 + Math.floor(r() * 4);
    for (let l = 0; l < n; l++) B.box(x, l * CH - 0.02, z, x + CL, (l + 1) * CH - 0.02, z + CW, 'container', { collide: false, tint: tint(BOX_COLORS[Math.floor(r() * BOX_COLORS.length)]) });
  }
  for (const cx of [150, 178]) {
    for (const lz of [52, 66]) for (const lx of [cx, cx + 4]) B.box(lx, 0, lz, lx + 1, 26, lz + 1, 'paint', { tint: C.crane, collide: false });
    B.box(cx, 25, 30, cx + 5, 27, 96, 'paint', { tint: C.crane, collide: false });
  }
  // 남쪽 바다: 방파제와 등대, 멀리 지나는 배
  B.box(-80, SEA_Y - 1, 150, 110, SEA_Y + 2.5, 156, 'concrete', { collide: false });
  B.box(104, SEA_Y + 2.5, 149, 110, SEA_Y + 16, 155, 'paint', { collide: false, tint: C.white });
  B.box(103.9, SEA_Y + 6, 148.9, 110.1, SEA_Y + 9, 155.1, 'paint', { collide: false, tint: C.red });
  B.box(104.5, SEA_Y + 16, 149.5, 109.5, SEA_Y + 18, 154.5, 'lamp', { collide: false });
  B.box(-60, SEA_Y - 2, 118, 10, SEA_Y + 5, 130, 'hull', { collide: false, tint: C.hullTop });
  B.box(-8, SEA_Y + 5, 119, 6, SEA_Y + 14, 129, 'paint', { collide: false, tint: C.house });
  for (let x = -54; x < -12; x += 6.2) B.box(x, SEA_Y + 5, 119.5, x + 6, SEA_Y + 5 + CH * (1 + (Math.round(x) & 1)), 128.5, 'container', { collide: false, tint: tint(BOX_COLORS[Math.abs(Math.round(x)) % BOX_COLORS.length]) });

  const W = finishWorld(B, scene, renderer);
  const { meshes, colliders, query, surfaceAt, raycast } = W;

  // 부활 지점 24곳: 부두 11, 건물 1·2층 안 10, 선창·선교 3 (크레인·관제탑 꼭대기·옥상에는 없음)
  const face = (x, z, tx = 60, tz = 50) => Math.atan2(-(tx - x), -(tz - z));
  const S = (x, y, z, area, yaw) => ({ x, y, z, area, yaw: yaw ?? face(x, z) });
  const spawns = [
    S(40, 0, 3, '부두'), S(39, 0, 22.5, '부두'), S(71, 0, 21, '부두'), S(112, 0, 9.5, '부두'), S(112, 0, 57, '부두'),
    S(95, 0, 62, '부두'), S(74, 0, 62, '부두'), S(62, 0, 63.5, '부두'), S(49, 0, 63.5, '부두'), S(21, 0, 60, '부두'), S(7, 0, 64.5, '부두'),
    S(10.5, 0, 26.5, '하역 창고'), S(27, 0, 26.8, '하역 창고'), S(30.5, 0, 9.6, '하역 창고'),
    S(55.5, 0, 11.4, '사무동'), S(50.5, 4, 7.6, '사무동'),
    S(96.2, 0, 16.8, '관제탑'), S(96.2, 5, 9.2, '관제탑', Math.PI),
    S(90, 0, 46.6, '냉동 창고'), S(111, 0, 31.6, '냉동 창고'),
    S(9.6, 0, 53, '정비소'),
    S(25, 0, 79.4, '선창', -Math.PI / 2), S(76.5, 0, 78.6, '선창', Math.PI / 2), S(90.5, 8, 80.5, '선교', -Math.PI / 2),
  ];

  // 움직이는 과녁 5개의 길 (연습용)
  const targetPaths = [
    { name: '부두', a: [44, 0, 58.4], b: [80, 0, 58.4], speed: 4.6, jumpy: true },
    { name: '야적장 통로', a: [42, 0, 38], b: [74, 0, 38], speed: 3.6 },
    { name: '사무동 2층 복도', a: [49, 4, 9.6], b: [61, 4, 9.6], speed: 3.0 },
    { name: '갑판', a: [33, 4, 76.9], b: [47, 4, 76.9], speed: 3.8 },
    { name: '창고 캐트워크', a: [9, 5, 7.05], b: [31, 5, 7.05], speed: 3.2 },
  ];

  const sea = seaMesh();
  scene.add(sea);
  meshes.push(sea);
  function update(t) {
    sea.material.uniforms.uT.value = t;
  }

  return {
    meshes, colliders, query, surfaceAt, raycast, spawns, targetPaths, mats: MATS,
    ladders: B.ladders, pads: B.pads, indoorAt: darkIn(DARK), update,
    seaZ: SEA_Z, seaY: SEA_Y, deathY: DEATH_Y, center: [60, 0, 45], size: [120, 90],
    id: 'harbor', name: '화물항', safeDist: 20, fog: [0xcfe3f4, 100, 230], snow: false,
    speedAt: () => 1, iceAt: () => false, snowAt: () => false,
  };
}

// 바다: 물결(여러 방향 사인파 합) 법선, 비스듬히 볼수록 하늘이 비치고(프레넬), 해 반사, 부두 끝 거품.
// 조금 비쳐 보여서 가라앉는 사람도 보임
function seaMesh() {
  const geo = new THREE.PlaneGeometry(720, 451);
  geo.rotateX(-Math.PI / 2);
  geo.translate(60, SEA_Y, SEA_Z + 225.5);
  const sun = new THREE.Vector3(38, 70, 22).normalize(); // main.js 해 방향 (98,70,67) - (60,0,45)
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uT: { value: 0 }, uSun: { value: sun }, uEdgeZ: { value: SEA_Z },
      uDeep: { value: new THREE.Color(0x14405f) }, uShallow: { value: new THREE.Color(0x24687e) },
      uHor: { value: new THREE.Color(0x9fc2e0) }, uZen: { value: new THREE.Color(0x4f95e0) },
    }]),
    vertexShader: `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uT; uniform vec3 uSun, uDeep, uShallow, uHor, uZen; uniform float uEdgeZ;
      varying vec3 vW;
      #include <common>
      #include <fog_pars_fragment>
      vec2 wv(vec2 p, vec2 d, float f, float s, float a) { return d * (a * f * cos(dot(p, d) * f + uT * s)); }
      void main() {
        vec2 p = vW.xz;
        vec2 g = wv(p, vec2(0.857, 0.514), 0.35, 1.1, 0.34) + wv(p, vec2(-0.573, 0.819), 0.62, 1.7, 0.2)
               + wv(p, vec2(0.196, -0.981), 1.35, 2.6, 0.08) + wv(p, vec2(0.958, -0.287), 2.8, 3.9, 0.04)
               + wv(p, vec2(-0.83, -0.56), 5.1, 5.3, 0.018);
        float dist = length(cameraPosition - vW);
        g *= mix(1.0, 0.3, smoothstep(15.0, 140.0, dist)); // 멀리는 잔물결을 줄여 줄무늬 지글거림 방지
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(cameraPosition - vW);
        float nv = max(dot(n, v), 0.0);
        float fres = 0.04 + 0.96 * pow(1.0 - nv, 4.0);
        float e = vW.z - uEdgeZ;
        vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 50.0, e));
        col *= 0.8 + 0.35 * max(dot(n, uSun), 0.0);
        // 하늘 반사: 물결 따라 반사 방향이 바뀌어 위쪽 파란 하늘·지평선이 섞여 보임
        vec3 r = reflect(-v, n);
        vec3 sky = mix(uHor, uZen, smoothstep(0.0, 0.5, r.y));
        col = mix(col, sky, min(fres, 0.5));
        vec3 h = normalize(uSun + v);
        col += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, h), 0.0), 400.0) * 1.4;
        // 부두 벽에 부딪히는 흰 거품
        float foam = smoothstep(1.6, 0.0, e) * (0.55 + 0.45 * sin(p.x * 1.7 + uT * 1.4 + sin(p.x * 0.31) * 3.0));
        col = mix(col, vec3(0.9, 0.95, 1.0), clamp(foam, 0.0, 1.0) * 0.55);
        gl_FragColor = vec4(col, mix(0.8, 0.97, fres));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.matrixAutoUpdate = false; m.updateMatrix();
  m.userData.mat = 'water';
  return m;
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
  for (let i = 0; i < 18; i++) {
    const n = 2 + Math.floor(r() * 3);
    const a = r() * Math.PI * 2, dist = 110 + r() * 180;
    const cx = 60 + Math.cos(a) * dist, cy = 75 + r() * 30, cz = 45 + Math.sin(a) * dist;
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
