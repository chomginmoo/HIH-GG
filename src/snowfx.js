// 눈 덮인 마을 효과: 계속 내리는 눈(눈보라), 눈 위 발자국(10초 동안 남음)
import * as THREE from 'three';

const FLAKES = 1800;
const BOX = [56, 26, 56];          // 카메라 둘레에 눈이 내리는 상자 (가로·높이·세로)
const PRINT_LIFE = 10;             // 발자국이 남는 시간 (초)
const PRINT_FADE = 3;              // 마지막 3초 동안 옅어짐
const MAX_PRINTS = 260;

function flakeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 16, 16);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 신발 자국 모양 (앞꿈치 + 뒤꿈치, 가장자리는 부드럽게)
function printTexture() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.filter = 'blur(1.5px)';
  g.beginPath(); g.ellipse(16, 20, 11, 17, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(16, 50, 9, 10, 0, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SnowFx {
  constructor(scene) {
    this.on = false;
    // 눈송이: 점 1800개. 카메라를 따라다니는 상자 안에서 떨어지고 바람에 흔들림
    const pos = new Float32Array(FLAKES * 3);
    this.seed = new Float32Array(FLAKES * 2);
    for (let i = 0; i < FLAKES; i++) {
      pos[i * 3] = Math.random() * BOX[0]; pos[i * 3 + 1] = Math.random() * BOX[1]; pos[i * 3 + 2] = Math.random() * BOX[2];
      this.seed[i * 2] = 1.4 + Math.random() * 1.4;      // 떨어지는 속도
      this.seed[i * 2 + 1] = Math.random() * Math.PI * 2; // 흔들림 위상
    }
    this.local = pos.slice();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.flakes = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.11, map: flakeTexture(), transparent: true, depthWrite: false, opacity: 0.95, fog: true,
    }));
    this.flakes.frustumCulled = false;
    this.flakes.visible = false;
    scene.add(this.flakes);
    this.t = 0;

    // 발자국: 작은 회색 판 260장 (오래된 것부터 다시 씀). 옅어지면 눈 색에 가까워짐
    const pg = new THREE.PlaneGeometry(0.17, 0.34);
    pg.rotateX(-Math.PI / 2);
    const pm = new THREE.MeshLambertMaterial({
      color: 0xffffff, map: printTexture(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16,
    });
    this.prints = new THREE.InstancedMesh(pg, pm, MAX_PRINTS);
    this.prints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.prints.frustumCulled = false;
    this.pdata = [];
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PRINTS; i++) {
      this.prints.setMatrixAt(i, zero);
      this.prints.setColorAt(i, new THREE.Color(0xffffff));
      this.pdata.push({ age: 1e9 });
    }
    this.prints.visible = false;
    scene.add(this.prints);
    this.pIdx = 0;
    this.side = new Map(); // 사람마다 왼발·오른발 번갈아
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this._c = new THREE.Color(); this._fresh = new THREE.Color(0x6f7f99); this._snow = new THREE.Color(0xeef2f8);
    this._up = new THREE.Vector3(0, 1, 0);
  }

  setOn(on) {
    this.on = on;
    this.flakes.visible = on;
    this.prints.visible = on;
    if (!on) this.clearPrints();
  }

  clearPrints() {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PRINTS; i++) { this.prints.setMatrixAt(i, zero); this.pdata[i].age = 1e9; }
    this.prints.instanceMatrix.needsUpdate = true;
  }

  // 발자국 하나 (who: 왼발·오른발을 번갈아 찍으려고 사람마다 구분)
  step(who, x, y, z, yaw) {
    if (!this.on) return;
    const s = (this.side.get(who) || 1) * -1;
    this.side.set(who, s);
    const ox = Math.cos(yaw) * 0.14 * s, oz = -Math.sin(yaw) * 0.14 * s;
    const i = this.pIdx; this.pIdx = (this.pIdx + 1) % MAX_PRINTS;
    this._q.setFromAxisAngle(this._up, yaw + (Math.random() - 0.5) * 0.15);
    this._m.compose(this._v.set(x + ox, y + 0.012, z + oz), this._q, this._s.set(1, 1, 1));
    this.prints.setMatrixAt(i, this._m);
    this.prints.setColorAt(i, this._fresh);
    this.pdata[i].age = 0;
    this.prints.instanceMatrix.needsUpdate = true;
    this.prints.instanceColor.needsUpdate = true;
  }

  // light: 실내 밝기 (바깥 1, 건물 안 0.6~0.8) → 건물 안에서는 눈이 안 보이게
  update(dt, camera, light = 1) {
    if (!this.on) return;
    this.t += dt;
    const op = Math.max(0, Math.min(1, (light - 0.85) / 0.15));
    this.flakes.material.opacity = 0.95 * op;
    this.flakes.visible = op > 0.02;
    // 눈송이: 상자 좌표 안에서 떨어뜨리고, 카메라 둘레로 감싸서(바닥에 닿으면 위로) 보여 줌
    const L = this.local, P = this.flakes.geometry.attributes.position.array;
    const cx = camera.position.x - BOX[0] / 2, cy = camera.position.y - 8, cz = camera.position.z - BOX[2] / 2;
    const wind = Math.sin(this.t * 0.3) * 0.8 + 1.1;
    for (let i = 0; i < FLAKES; i++) {
      const k = i * 3, sp = this.seed[i * 2], ph = this.seed[i * 2 + 1];
      L[k + 1] -= sp * dt;
      L[k] += (wind + Math.sin(this.t * 1.3 + ph) * 0.6) * dt;
      L[k + 2] += Math.cos(this.t * 1.1 + ph) * 0.5 * dt;
      if (L[k + 1] < 0) L[k + 1] += BOX[1];
      // 카메라가 움직여도 눈송이가 따라오지 않게: 세상 좌표를 상자 크기로 감쌈
      P[k] = cx + (((L[k] - cx) % BOX[0]) + BOX[0]) % BOX[0];
      P[k + 1] = cy + L[k + 1];
      P[k + 2] = cz + (((L[k + 2] - cz) % BOX[2]) + BOX[2]) % BOX[2];
    }
    this.flakes.geometry.attributes.position.needsUpdate = true;
    // 발자국 옅어짐 (마지막 3초) → 10초 뒤 사라짐
    let dirty = false;
    for (let i = 0; i < MAX_PRINTS; i++) {
      const d = this.pdata[i];
      if (d.age > PRINT_LIFE + 1) continue;
      d.age += dt;
      if (d.age > PRINT_LIFE) {
        this._m.makeScale(0, 0, 0); this.prints.setMatrixAt(i, this._m); dirty = true; d.age = 1e9;
      } else if (d.age > PRINT_LIFE - PRINT_FADE) {
        const k = (d.age - (PRINT_LIFE - PRINT_FADE)) / PRINT_FADE;
        this.prints.setColorAt(i, this._c.copy(this._fresh).lerp(this._snow, k));
        this.prints.instanceColor.needsUpdate = true;
      }
    }
    if (dirty) this.prints.instanceMatrix.needsUpdate = true;
  }
}
