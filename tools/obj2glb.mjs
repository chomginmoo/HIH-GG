// OBJ(+MTL) → GLB 변환기 (총 모델용, 외부 라이브러리 없음)
// 사용: node tools/obj2glb.mjs <입력.obj> <출력.glb> <배율 m/단위> [손잡이 위치 0~1]
// - 총구가 원래 +X 방향인 Quaternius 총을 -Z(앞) 방향으로 돌린다.
// - 모든 총을 같은 배율로 줄여 서로 크기가 맞게 한다.
// - 원점 = 손잡이 윗부분(손이 쥐는 곳). 총구·조준선 높이를 노드 extras 에 기록한다.
//   손잡이 위치는 총 길이에 대한 비율(뒤끝 0, 총구 1)로 준다 (tools/guns.json 참고)
import fs from 'node:fs';
import path from 'node:path';

const [, , inObj, outGlb, scaleArg, gripArg] = process.argv;
if (!inObj || !outGlb || !scaleArg) {
  console.error('사용: node tools/obj2glb.mjs <입력.obj> <출력.glb> <배율> [손잡이 0~1]');
  process.exit(1);
}
const scale = parseFloat(scaleArg);
const gripFrac = gripArg != null ? parseFloat(gripArg) : 0.3;

const objText = fs.readFileSync(inObj, 'utf8');
const mtlPath = inObj.replace(/\.obj$/i, '.mtl');
const mats = {};
if (fs.existsSync(mtlPath)) {
  let cur = null;
  for (const line of fs.readFileSync(mtlPath, 'utf8').split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'newmtl') { cur = p[1]; mats[cur] = { kd: [0.5, 0.5, 0.5] }; }
    else if (p[0] === 'Kd' && cur) mats[cur].kd = p.slice(1, 4).map(Number);
  }
}

const V = [], N = [];
const groups = new Map(); // 재질 → [[vi,ni],...] 삼각형 꼭짓점
let curMat = 'default';
for (const line of objText.split(/\r?\n/)) {
  const p = line.trim().split(/\s+/);
  if (p[0] === 'v') V.push(p.slice(1, 4).map(Number));
  else if (p[0] === 'vn') N.push(p.slice(1, 4).map(Number));
  else if (p[0] === 'usemtl') curMat = p[1];
  else if (p[0] === 'f') {
    const idx = p.slice(1).map((s) => {
      const [v, , n] = s.split('/');
      return [parseInt(v, 10) - 1, n ? parseInt(n, 10) - 1 : -1];
    });
    if (!groups.has(curMat)) groups.set(curMat, []);
    const g = groups.get(curMat);
    for (let i = 1; i < idx.length - 1; i++) g.push(idx[0], idx[i], idx[i + 1]);
  }
}

// 좌표 변환: +X(총구) → -Z, 배율 적용
let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
for (const v of V) { minX = Math.min(minX, v[0]); maxX = Math.max(maxX, v[0]); minY = Math.min(minY, v[1]); maxY = Math.max(maxY, v[1]); }
const L = maxX - minX, H = maxY - minY;
const s = scale;
const tf = (v) => [v[2] * s, v[1] * s, -v[0] * s];
const tn = (n) => [n[2], n[1], -n[0]];

// 옆모습 윤곽: 길이 방향 60칸마다 가장 낮은·높은 Y (변을 따라 표본을 찍어 긴 면도 잡음)
const NB = 60, lo = new Array(NB).fill(Infinity), hi = new Array(NB).fill(-Infinity);
for (const tri of groups.values()) for (let t = 0; t < tri.length; t += 3) {
  for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const P = V[tri[t + a][0]], Q = V[tri[t + b][0]];
    for (let u = 0; u <= 1; u += 0.05) {
      const x = P[0] + (Q[0] - P[0]) * u, y = P[1] + (Q[1] - P[1]) * u;
      const i = Math.min(NB - 1, Math.floor(((x - minX) / L) * NB));
      lo[i] = Math.min(lo[i], y); hi[i] = Math.max(hi[i], y);
    }
  }
}
const los = lo.filter(Number.isFinite).sort((a, b) => a - b);
const recvBottom = los[Math.floor(los.length * 0.7)]; // 몸통 아랫선 (손잡이·탄창·개머리판을 뺀 대부분)
const gi = Math.round(gripFrac * NB);
// 조준선: 손잡이 조금 뒤 ~ 앞 85% 사이 윗선의 70% 값 (조준경 달린 총은 조준경 위가 됨)
const tops = hi.slice(Math.max(0, gi - 6), Math.round(NB * 0.85)).filter(Number.isFinite).sort((a, b) => a - b);
const sightY = tops[Math.floor(tops.length * 0.7)];

// 총구: 앞쪽 끝 4% 구간 꼭짓점의 평균 높이
const front = V.filter((v) => v[0] > maxX - L * 0.04);
const my = front.reduce((a, v) => a + v[1], 0) / front.length;
const mz = front.reduce((a, v) => a + v[2], 0) / front.length;
// 원점 = 손잡이 윗부분 (폭 방향은 가운데)
let minZ = Infinity, maxZ = -Infinity;
for (const v of V) { minZ = Math.min(minZ, v[2]); maxZ = Math.max(maxZ, v[2]); }
const G = tf([minX + gripFrac * L, recvBottom, (minZ + maxZ) / 2]);
const off = (v) => [v[0] - G[0], v[1] - G[1], v[2] - G[2]];
const muzzle = off(tf([maxX, my, mz]));
const sight = (sightY - recvBottom) * s;
const all = V.map((v) => off(tf(v)));
const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
for (const v of all) for (let k = 0; k < 3; k++) { bmin[k] = Math.min(bmin[k], v[k]); bmax[k] = Math.max(bmax[k], v[k]); }

// 바이너리 버퍼 구성
const chunks = [];
let byteLen = 0;
const bufferViews = [], accessors = [], primitives = [], materials = [];
function addView(typed, target) {
  const pad = (4 - (byteLen % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); byteLen += pad; }
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  bufferViews.push({ buffer: 0, byteOffset: byteLen, byteLength: buf.length, target });
  chunks.push(buf); byteLen += buf.length;
  return bufferViews.length - 1;
}

for (const [mname, tri] of groups) {
  const key = new Map(); const pos = [], nor = [], ind = [];
  for (const [vi, ni] of tri) {
    const k = vi + ',' + ni;
    let id = key.get(k);
    if (id === undefined) {
      id = pos.length / 3; key.set(k, id);
      pos.push(...off(tf(V[vi])));
      nor.push(...(ni >= 0 ? tn(N[ni]) : [0, 1, 0]));
    }
    ind.push(id);
  }
  const P = new Float32Array(pos), Nn = new Float32Array(nor);
  const I = pos.length / 3 > 65535 ? new Uint32Array(ind) : new Uint16Array(ind);
  const pmin = [Infinity, Infinity, Infinity], pmax = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { pmin[k] = Math.min(pmin[k], P[i + k]); pmax[k] = Math.max(pmax[k], P[i + k]); }
  accessors.push({ bufferView: addView(P, 34962), componentType: 5126, count: P.length / 3, type: 'VEC3', min: pmin, max: pmax });
  const aP = accessors.length - 1;
  accessors.push({ bufferView: addView(Nn, 34962), componentType: 5126, count: Nn.length / 3, type: 'VEC3' });
  const aN = accessors.length - 1;
  accessors.push({ bufferView: addView(I, 34963), componentType: I instanceof Uint32Array ? 5125 : 5123, count: I.length, type: 'SCALAR' });
  const aI = accessors.length - 1;
  const kd = (mats[mname] && mats[mname].kd) || [0.5, 0.5, 0.5];
  materials.push({ name: mname, pbrMetallicRoughness: { baseColorFactor: [...kd, 1], metallicFactor: 0, roughnessFactor: 0.85 } });
  primitives.push({ attributes: { POSITION: aP, NORMAL: aN }, indices: aI, material: materials.length - 1 });
}

const name = path.basename(inObj, path.extname(inObj));
const gltf = {
  asset: { version: '2.0', generator: 'block-fps obj2glb' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{
    name, mesh: 0,
    extras: {
      muzzle: muzzle.map((x) => +x.toFixed(4)),          // 손잡이 기준 총구 위치 (m)
      sight: +sight.toFixed(4),                           // 손잡이 기준 조준선 높이 (m)
      min: bmin.map((x) => +x.toFixed(4)), max: bmax.map((x) => +x.toFixed(4)),
    },
  }],
  meshes: [{ name, primitives }],
  materials, accessors, bufferViews,
  buffers: [{ byteLength: byteLen }],
};
let json = Buffer.from(JSON.stringify(gltf));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
let bin = Buffer.concat(chunks);
bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
const out = Buffer.concat([header, jh, json, bh, bin]);
fs.mkdirSync(path.dirname(outGlb), { recursive: true });
fs.writeFileSync(outGlb, out);
console.log(`${name}: ${(out.length / 1024).toFixed(1)}KB, 총구 ${gltf.nodes[0].extras.muzzle}, 조준선 ${gltf.nodes[0].extras.sight}`);
