// OBJ(+MTL) → GLB 변환기 (총 모델용, 외부 라이브러리 없음)
// 사용: node tools/obj2glb.mjs <입력.obj> <출력.glb> [실제 길이 m]
// - 총구가 원래 +X 방향인 Quaternius 총을 -Z(앞) 방향으로 돌린다.
// - 길이를 실제 m 단위로 맞추고, 총구 위치를 노드 extras.muzzle 에 기록한다.
import fs from 'node:fs';
import path from 'node:path';

const [, , inObj, outGlb, lenArg] = process.argv;
if (!inObj || !outGlb) {
  console.error('사용: node tools/obj2glb.mjs <입력.obj> <출력.glb> [길이m]');
  process.exit(1);
}
const targetLen = parseFloat(lenArg || '0.9');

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

// 좌표 변환: +X(총구) → -Z, 길이 맞추기
let minX = Infinity, maxX = -Infinity;
for (const v of V) { minX = Math.min(minX, v[0]); maxX = Math.max(maxX, v[0]); }
const s = targetLen / (maxX - minX);
const tf = (v) => [v[2] * s, v[1] * s, -v[0] * s];
const tn = (n) => [n[2], n[1], -n[0]];

// 총구: 앞쪽 끝 4% 구간 꼭짓점의 평균 높이
const front = V.filter((v) => v[0] > maxX - (maxX - minX) * 0.04);
const my = front.reduce((a, v) => a + v[1], 0) / front.length;
const mz = front.reduce((a, v) => a + v[2], 0) / front.length;
const muzzle = tf([maxX, my, mz]);

// 원점을 경계 상자 중심으로
const all = V.map(tf);
const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
for (const v of all) for (let k = 0; k < 3; k++) { bmin[k] = Math.min(bmin[k], v[k]); bmax[k] = Math.max(bmax[k], v[k]); }
const c = [0, 1, 2].map((k) => (bmin[k] + bmax[k]) / 2);
const off = (v) => [v[0] - c[0], v[1] - c[1], v[2] - c[2]];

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
      muzzle: off(muzzle).map((x) => +x.toFixed(4)),
      size: [0, 1, 2].map((k) => +(bmax[k] - bmin[k]).toFixed(4)),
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
console.log(`${name}: ${(out.length / 1024).toFixed(1)}KB, 총구 ${gltf.nodes[0].extras.muzzle}, 크기 ${gltf.nodes[0].extras.size}`);
