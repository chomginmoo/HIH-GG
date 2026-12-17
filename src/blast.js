// 바주카포 폭발 효과. 블록 게임 느낌에 맞게 전부 각진 조각으로 만든다.
//  ① 하얀 섬광 → 주황 불덩이 3개(조금씩 늦게)  ② 바닥을 따라 퍼지는 충격파 고리
//  ③ 불꽃 조각  ④ 오래 떠다니는 불씨  ⑤ 튀었다 떨어져 튕기는 돌 조각
//  ⑥ 피어오르는 검은 연기 기둥 + 바닥을 따라 퍼지는 먼지 고리  ⑦ 그을린 자국
import * as THREE from 'three';

const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);

// 같은 모양 조각 여러 개를 한 번에 그리는 묶음
class Group {
  constructor(scene, n, geo, mat) {
    this.n = n;
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.d = [];
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
      this.d.push({ life: 0, max: 1, delay: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), s0: 1, s1: 1, g: 0, drag: 0, spin: 0, rx: 0, ry: 0, c0: new THREE.Color(), c1: new THREE.Color(), floor: -1e9, bounce: 0, flicker: 0, fadeIn: 0 });
    }
    scene.add(this.mesh);
    this.i = 0; this.active = false;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
  }
  spawn(o) {
    const d = this.d[this.i];
    this.i = (this.i + 1) % this.n;
    d.life = d.max = o.life; d.delay = o.delay || 0;
    d.p.set(o.p[0], o.p[1], o.p[2]); d.v.set(o.v[0], o.v[1], o.v[2]);
    d.s0 = o.s0; d.s1 = o.s1 ?? o.s0; d.g = o.g || 0; d.drag = o.drag || 0;
    d.spin = o.spin || 0; d.rx = Math.random() * 6; d.ry = Math.random() * 6;
    d.c0.setHex(o.c0); d.c1.setHex(o.c1 ?? o.c0);
    d.floor = o.floor ?? -1e9; d.bounce = o.bounce || 0; d.flicker = o.flicker || 0; d.fadeIn = o.fadeIn || 0;
    this.active = true;
  }
  update(dt) {
    if (!this.active) return;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      const d = this.d[i];
      if (d.life <= 0) continue;
      any = true;
      if (d.delay > 0) { d.delay -= dt; this._m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this._m); continue; }
      d.life -= dt;
      const k = 1 - Math.max(0, d.life) / d.max;
      const dr = Math.exp(-d.drag * dt);
      d.v.x *= dr; d.v.z *= dr; d.v.y = d.v.y * dr - d.g * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < d.floor) {
        d.p.y = d.floor;
        if (d.bounce > 0 && d.v.y < -1) { d.v.y = -d.v.y * d.bounce; d.v.x *= 0.6; d.v.z *= 0.6; d.spin *= 0.5; }
        else { d.v.y = 0; d.v.x *= 0.8; d.v.z *= 0.8; d.spin *= 0.8; }
      }
      let s = d.life > 0 ? lerp(d.s0, d.s1, Math.sqrt(k)) : 0;
      s *= Math.min(1, d.life / (d.max * 0.3));               // 끝에 작아지며 사라짐
      if (d.fadeIn) s *= Math.min(1, (d.max - d.life) / d.fadeIn);
      d.rx += d.spin * dt; d.ry += d.spin * 0.7 * dt;
      this._e.set(d.rx, d.ry, 0);
      this._q.setFromEuler(this._e);
      this._m.compose(d.p, this._q, this._s.set(s, s, s));
      this.mesh.setMatrixAt(i, this._m);
      this._c.copy(d.c0).lerp(d.c1, k);
      if (d.flicker) this._c.multiplyScalar(1 - d.flicker * Math.random());
      this.mesh.setColorAt(i, this._c);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
    if (!any) this.active = false;
  }
}

function scorchTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  // 블록 느낌: 4px 칸마다 가운데에서 멀수록 옅게, 가장자리는 들쭉날쭉
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const r = Math.hypot(x - 7.5, y - 7.5) / 8 + (Math.random() - 0.5) * 0.25;
    if (r > 1) continue;
    const a = Math.min(0.85, (1 - r) * 1.4);
    const v = Math.floor(10 + Math.random() * 25);
    g.fillStyle = `rgba(${v},${v - 4},${v - 6},${a})`;
    g.fillRect(x * 4, y * 4, 4, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Blast {
  constructor(scene) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const glow = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.fire = new Group(scene, 90, box, glow);
    this.embers = new Group(scene, 120, box, glow.clone());
    this.debris = new Group(scene, 64, box, new THREE.MeshLambertMaterial());
    this.smoke = new Group(scene, 110, box, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.78, depthWrite: false }));
    this.groups = [this.fire, this.embers, this.debris, this.smoke];

    // 불덩이: 각진 공 (섬광 1 + 불덩이 3) × 2번 폭발분
    const ico = new THREE.IcosahedronGeometry(1, 1);
    this.balls = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(ico, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false; m.frustumCulled = false; scene.add(m);
      this.balls.push({ mesh: m, life: 0, max: 1, delay: 0, r0: 0, r1: 1, hue: 0 });
    }
    this.bIdx = 0;

    // 충격파 고리
    const ring = new THREE.RingGeometry(0.82, 1, 40);
    this.rings = [];
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      m.visible = false; m.frustumCulled = false; scene.add(m);
      this.rings.push({ mesh: m, life: 0, r: 1 });
    }
    this.rIdx = 0;

    // 그을린 자국 (최대 16개, 오래된 것부터 지움)
    this.maxScorch = 16;
    this.scorch = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), this.maxScorch);
    this.scorch.count = 0; this.scorch.frustumCulled = false;
    scene.add(this.scorch);
    this.sIdx = 0;

    this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._z = new THREE.Vector3(0, 0, 1);
  }

  ball(p, r0, r1, life, delay, hue) {
    const b = this.balls[this.bIdx]; this.bIdx = (this.bIdx + 1) % this.balls.length;
    b.mesh.position.set(p[0], p[1], p[2]);
    b.mesh.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    Object.assign(b, { life, max: life, delay, r0, r1, hue });
    b.mesh.visible = true; b.mesh.scale.setScalar(0);
  }

  // point: 폭발 위치, normal: 맞은 면 방향, radius: 폭발 반경(m), water: 물 위
  explode(point, normal = [0, 1, 0], radius = 4, water = false) {
    const [x, y, z] = point;
    const up = normal[1] > 0.6; // 바닥에서 터짐
    const floor = up ? y - 0.12 : y - 1.6;
    const R = radius;

    // ① 섬광 + 불덩이 3개
    const c = [x + normal[0] * 0.5, y + normal[1] * 0.5, z + normal[2] * 0.5];
    this.ball(c, R * 0.2, R * 0.38, 0.07, 0, -1);
    this.ball(c, R * 0.15, R * 0.5, 0.5, 0.02, 0.11);
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * Math.PI * 2;
      this.ball([x + Math.cos(a) * R * 0.22, y + R * 0.2 + Math.random() * R * 0.15, z + Math.sin(a) * R * 0.22], R * 0.1, R * 0.36, 0.45, 0.06 + i * 0.05, 0.07);
    }

    // ② 충격파 고리: 맞은 면을 따라 퍼짐
    const rg = this.rings[this.rIdx]; this.rIdx = (this.rIdx + 1) % this.rings.length;
    rg.mesh.position.set(x + normal[0] * 0.08, y + normal[1] * 0.08, z + normal[2] * 0.08);
    rg.mesh.quaternion.setFromUnitVectors(this._z, this._v.set(normal[0], normal[1], normal[2]));
    rg.life = 0.32; rg.r = R * 1.3; rg.mesh.visible = true;

    // ③ 불꽃 조각: 바깥으로 튀며 노랑 → 주황 → 검붉게
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2, e = rnd(-0.1, 1), sp = rnd(3, 8);
      const h = Math.sqrt(1 - e * e);
      this.fire.spawn({ p: [x, y + 0.2, z], v: [Math.cos(a) * h * sp + normal[0] * 2, Math.abs(e) * sp + 1.5, Math.sin(a) * h * sp + normal[2] * 2], life: rnd(0.35, 0.8), s0: rnd(0.25, 0.45), s1: rnd(0.45, 0.8), g: -1.5, drag: 3.2, spin: rnd(2, 6), c0: 0xffd060, c1: 0x6a1004, flicker: 0.25 });
    }

    // ④ 불씨: 작고 오래, 천천히 떠다니며 깜빡임
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(2, 9);
      this.embers.spawn({ p: [x, y + 0.3, z], v: [Math.cos(a) * sp * 0.6, rnd(3, 9), Math.sin(a) * sp * 0.6], life: rnd(0.9, 2.2), s0: rnd(0.05, 0.1), s1: 0.03, g: 3.2, drag: 1.6, spin: 8, c0: 0xffe27a, c1: 0xff4a10, flicker: 0.6, floor, bounce: 0.2 });
    }

    // ⑤ 돌 조각: 높이 튀었다 바닥에 튕김. 몇 개는 시커멓게 그을림
    if (!water) {
      for (let i = 0; i < 22; i++) {
        const a = Math.random() * Math.PI * 2, sp = rnd(3, 9);
        const c = Math.random() < 0.35 ? 0x2c2622 : [0xb8b2a6, 0x9a9184, 0x7d766c, 0x8a5a36][i % 4];
        this.debris.spawn({ p: [x + rnd(-0.3, 0.3), y + 0.2, z + rnd(-0.3, 0.3)], v: [Math.cos(a) * sp + normal[0] * 3, rnd(4, 10), Math.sin(a) * sp + normal[2] * 3], life: rnd(1.4, 2.4), s0: rnd(0.08, 0.22), g: 18, drag: 0.4, spin: rnd(5, 14), c0: c, floor, bounce: 0.38 });
      }
    }

    // ⑥ 연기: 처음 뭉게 + 늦게 피어오르는 기둥 + 바닥 먼지 고리
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(1.5, 4);
      this.smoke.spawn({ p: [x, y + 0.4, z], v: [Math.cos(a) * sp, rnd(0.5, 2.5), Math.sin(a) * sp], life: rnd(1.1, 1.8), delay: rnd(0.08, 0.18), s0: rnd(0.45, 0.7), s1: rnd(1.0, 1.5), g: -0.9, drag: 2.4, spin: rnd(0.3, 1.2), c0: 0x3a3532, c1: 0xa8a29a, fadeIn: 0.12 });
    }
    for (let i = 0; i < 10; i++) {
      this.smoke.spawn({ p: [x + rnd(-0.4, 0.4), y + 0.8 + i * 0.15, z + rnd(-0.4, 0.4)], v: [rnd(-0.3, 0.3), rnd(2.2, 3.4), rnd(-0.3, 0.3)], life: rnd(1.8, 2.6), delay: 0.2 + i * 0.06, s0: rnd(0.45, 0.7), s1: rnd(1.1, 1.6), g: -0.3, drag: 0.9, spin: rnd(0.2, 0.8), c0: 0x2e2a28, c1: 0x8c867f, fadeIn: 0.2 });
    }
    if (up && !water) {
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + rnd(-0.1, 0.1), sp = rnd(7, 10);
        this.smoke.spawn({ p: [x, y + 0.15, z], v: [Math.cos(a) * sp, rnd(0.2, 0.8), Math.sin(a) * sp], life: rnd(0.9, 1.4), s0: rnd(0.35, 0.55), s1: rnd(1.0, 1.4), g: 0, drag: 4.5, spin: rnd(0.5, 2), c0: 0xa8957a, c1: 0xcfc6b8, fadeIn: 0.05, floor: y + 0.1 });
      }
    }
    if (water) {
      // 물기둥
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, sp = rnd(0.5, 2.5);
        this.debris.spawn({ p: [x, y, z], v: [Math.cos(a) * sp, rnd(6, 12), Math.sin(a) * sp], life: rnd(0.8, 1.3), s0: rnd(0.12, 0.25), g: 16, spin: 3, c0: 0xd8f0ff, floor: y - 0.3 });
      }
    }

    // ⑦ 그을린 자국
    if (!water) {
      const s = R * rnd(0.75, 0.95);
      this._v.set(normal[0], normal[1], normal[2]);
      this._q.setFromUnitVectors(this._z, this._v);
      this._q.multiply(new THREE.Quaternion().setFromAxisAngle(this._z, Math.random() * Math.PI * 2));
      this._m.compose(new THREE.Vector3(x - normal[0] * 0.1, y - normal[1] * 0.1, z - normal[2] * 0.1).addScaledVector(this._v, 0.01), this._q, this._s.set(s, s, s));
      this.scorch.setMatrixAt(this.sIdx, this._m);
      this.sIdx = (this.sIdx + 1) % this.maxScorch;
      this.scorch.count = Math.min(this.maxScorch, this.scorch.count + 1);
      this.scorch.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt) {
    for (const g of this.groups) g.update(dt);
    for (const b of this.balls) {
      if (!b.mesh.visible) continue;
      if (b.delay > 0) { b.delay -= dt; continue; }
      b.life -= dt;
      const k = 1 - Math.max(0, b.life) / b.max;
      b.mesh.scale.setScalar(lerp(b.r0, b.r1, Math.sqrt(k)));
      const m = b.mesh.material;
      if (b.hue < 0) { m.color.setRGB(1, 0.92, 0.7); m.opacity = (1 - k) * 0.9; }      // 하얀 섬광
      else { m.color.setHSL(Math.max(0, b.hue - k * 0.09), 1, 0.5 - k * 0.3); m.opacity = (1 - k * k) * 0.95; }
      b.mesh.rotation.y += dt * 1.5;
      if (b.life <= 0) b.mesh.visible = false;
    }
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.life -= dt;
      const k = 1 - Math.max(0, r.life) / 0.32;
      r.mesh.scale.setScalar(0.4 + r.r * Math.sqrt(k));
      r.mesh.material.opacity = (1 - k) * 0.6;
      if (r.life <= 0) r.mesh.visible = false;
    }
  }
}
