// 탄흔, 파편, 탄도선
import * as THREE from 'three';
import { bulletHoleTexture } from './textures.js';

const DUST = {
  fire: 0xff8a2a, spark: 0xffe08a, smoke: 0x76706a,
  concrete: 0xb8b2a6, metal: 0xffd27a, grass: 0x6e9c4a, wood: 0xa8743e, target: 0xff8a3d, hit: 0xd9363e, head: 0xff4a3d, water: 0xd8f0ff,
};

export class Effects {
  constructor(scene) {
    this.scene = scene;
    // 탄흔 (최대 120개, 오래된 것부터 지움)
    this.maxDecals = 120;
    const dg = new THREE.PlaneGeometry(0.11, 0.11);
    const dm = new THREE.MeshBasicMaterial({ map: bulletHoleTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.decals = new THREE.InstancedMesh(dg, dm, this.maxDecals);
    this.decals.count = 0;
    this.decals.frustumCulled = false;
    this.decals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.decals);
    this.decalIdx = 0;

    // 파편 (작은 네모 조각)
    this.maxP = 240;
    const pg = new THREE.BoxGeometry(0.045, 0.045, 0.045);
    const pm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.parts = new THREE.InstancedMesh(pg, pm, this.maxP);
    this.parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.parts.frustumCulled = false;
    this.parts.count = this.maxP;
    this.pdata = [];
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxP; i++) {
      this.pdata.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1, spin: 0, g: 14 });
      this.parts.setMatrixAt(i, zero);
      this.parts.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    scene.add(this.parts);
    this.pIdx = 0;

    // 탄도선
    this.tracers = [];
    const tm = new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
    const tg = new THREE.BoxGeometry(1, 1, 1);
    tg.translate(0, 0, -0.5);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(tg, tm.clone());
      m.visible = false; m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ mesh: m, life: 0 });
    }
    this.tIdx = 0;

    // 총구 빛 (월드를 잠깐 밝힘)
    this.light = new THREE.PointLight(0xffc070, 0, 9, 2);
    scene.add(this.light);
    this.lightLife = 0;
    this.lightMax = 0.05; this.lightPeak = 6;

    // 폭발 불덩이 (커지며 사라지는 공)
    this.balls = [];
    const bg = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false; m.frustumCulled = false; scene.add(m);
      this.balls.push({ mesh: m, life: 0 });
    }
    this.bIdx = 0;

    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  decal(point, normal) {
    const n = this._v.set(normal[0], normal[1], normal[2]);
    const pos = new THREE.Vector3(point[0], point[1], point[2]).addScaledVector(n, 0.004);
    this._q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.floor(Math.random() * 4) * Math.PI / 2);
    this._q.multiply(spin);
    const s = 0.8 + Math.random() * 0.4;
    this._m.compose(pos, this._q, this._s.set(s, s, s));
    this.decals.setMatrixAt(this.decalIdx, this._m);
    this.decalIdx = (this.decalIdx + 1) % this.maxDecals;
    this.decals.count = Math.min(this.maxDecals, this.decals.count + 1);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  burst(point, normal, kind = 'concrete', count = 7) {
    const col = DUST[kind] ?? DUST.concrete;
    for (let i = 0; i < count; i++) {
      const d = this.pdata[this.pIdx];
      d.life = 0.35 + Math.random() * 0.35;
      d.max = d.life;
      d.p.set(point[0] + normal[0] * 0.03, point[1] + normal[1] * 0.03, point[2] + normal[2] * 0.03);
      d.v.set(normal[0] * (1.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.4,
        normal[1] * (1.5 + Math.random() * 2.5) + Math.random() * 2.2,
        normal[2] * (1.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.4);
      d.s = (kind === 'hit' || kind === 'head' ? 1.1 : 0.6) + Math.random() * 0.9;
      d.spin = Math.random() * 6;
      d.g = 14;
      this._c.setHex(col).multiplyScalar(0.75 + Math.random() * 0.4);
      this.parts.setColorAt(this.pIdx, this._c);
      this.pIdx = (this.pIdx + 1) % this.maxP;
    }
    this.parts.instanceColor.needsUpdate = true;
  }

  // 물보라 (바다에 빠졌을 때)
  splash(point) {
    for (let k = 0; k < 4; k++) this.burst(point, [0, 1, 0], 'water', 10);
  }

  tracer(from, to) {
    const t = this.tracers[this.tIdx];
    this.tIdx = (this.tIdx + 1) % this.tracers.length;
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const len = a.distanceTo(b);
    if (len < 1.5) return;
    // 총구 쪽은 살짝 띄워서 시작
    const dir = b.clone().sub(a).normalize();
    const start = a.clone().addScaledVector(dir, 0.6);
    const L = Math.min(len - 0.6, 6 + Math.random() * 6);
    const off = Math.random() * Math.max(0, len - 0.6 - L) * 0.35;
    const mid = start.clone().addScaledVector(dir, off);
    const remain = Math.max(0, len - 0.6 - L - off);
    t.mesh.position.copy(mid);
    t.mesh.lookAt(mid.clone().sub(dir));
    t.mesh.scale.set(0.012, 0.012, L);
    t.mesh.visible = true;
    t.life = 0.05;
    t.speed = dir.clone().multiplyScalar(Math.min(260, remain / 0.05));
  }

  // 연기 한 줌 (로켓 꼬리, 폭발 뒤) : 천천히 위로 뜸
  puff(point, kind = 'smoke', n = 1, speed = 0.6, size = 1.6) {
    for (let i = 0; i < n; i++) {
      const d = this.pdata[this.pIdx];
      d.life = 0.5 + Math.random() * 0.5; d.max = d.life;
      d.p.set(point[0] + (Math.random() - 0.5) * 0.1, point[1] + (Math.random() - 0.5) * 0.1, point[2] + (Math.random() - 0.5) * 0.1);
      d.v.set((Math.random() - 0.5) * speed, (Math.random() - 0.2) * speed, (Math.random() - 0.5) * speed);
      d.s = size * (0.7 + Math.random() * 0.6); d.spin = Math.random() * 3; d.g = kind === 'smoke' ? -1.2 : 4;
      this._c.setHex(DUST[kind] ?? DUST.smoke).multiplyScalar(0.8 + Math.random() * 0.4);
      this.parts.setColorAt(this.pIdx, this._c);
      this.pIdx = (this.pIdx + 1) % this.maxP;
    }
    this.parts.instanceColor.needsUpdate = true;
  }

  // 폭발: 불덩이 + 불꽃·파편 + 연기 + 강한 빛
  explosion(point, radius = 4) {
    const b = this.balls[this.bIdx]; this.bIdx = (this.bIdx + 1) % this.balls.length;
    b.mesh.position.set(point[0], point[1], point[2]); b.life = 0.32; b.r = radius * 0.55; b.mesh.visible = true;
    for (let i = 0; i < 26; i++) {
      const d = this.pdata[this.pIdx];
      const fire = i < 16;
      d.life = 0.35 + Math.random() * 0.4; d.max = d.life;
      d.p.set(point[0], point[1] + 0.1, point[2]);
      const a = Math.random() * Math.PI * 2, u = Math.random() * 1.6 - 0.4, sp = (fire ? 5 : 8) + Math.random() * 6;
      d.v.set(Math.cos(a) * sp * Math.sqrt(1 - Math.min(1, u * u)), Math.abs(u) * sp + 2, Math.sin(a) * sp * Math.sqrt(1 - Math.min(1, u * u)));
      d.s = fire ? 2.6 + Math.random() * 2 : 1 + Math.random(); d.spin = Math.random() * 8; d.g = fire ? 6 : 14;
      this._c.setHex(fire ? (Math.random() < 0.5 ? DUST.fire : DUST.spark) : DUST.concrete).multiplyScalar(0.8 + Math.random() * 0.4);
      this.parts.setColorAt(this.pIdx, this._c);
      this.pIdx = (this.pIdx + 1) % this.maxP;
    }
    this.puff(point, 'smoke', 14, 2.4, 3.2);
    this.light.position.set(point[0], point[1] + 0.5, point[2]);
    this.light.distance = 18; this.lightPeak = 22; this.light.intensity = 22; this.lightLife = this.lightMax = 0.22;
  }

  flash(pos) {
    this.light.position.set(pos[0], pos[1], pos[2]);
    if (this.lightLife > 0 && this.lightPeak > 6) return; // 폭발 빛이 더 셈
    this.light.distance = 9; this.lightPeak = 6;
    this.light.intensity = 6;
    this.lightLife = this.lightMax = 0.05;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.maxP; i++) {
      const d = this.pdata[i];
      if (d.life <= 0) continue;
      any = true;
      d.life -= dt;
      d.v.y -= d.g * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < 0.02) { d.p.y = 0.02; d.v.multiplyScalar(0.3); }
      const s = d.life > 0 ? d.s * Math.min(1, d.life / (d.max * 0.5)) : 0;
      this._e.set(d.spin * d.life * 3, d.spin * d.life * 2, 0);
      this._q.setFromEuler(this._e);
      this._m.compose(d.p, this._q, this._s.set(s, s, s));
      this.parts.setMatrixAt(i, this._m);
    }
    if (any || this._wasAny) this.parts.instanceMatrix.needsUpdate = true;
    this._wasAny = any;

    for (const t of this.tracers) {
      if (!t.mesh.visible) continue;
      t.life -= dt;
      t.mesh.position.addScaledVector(t.speed, dt);
      t.mesh.material.opacity = Math.max(0, t.life / 0.05) * 0.8;
      if (t.life <= 0) t.mesh.visible = false;
    }
    if (this.lightLife > 0) {
      this.lightLife -= dt;
      this.light.intensity = this.lightLife <= 0 ? 0 : this.lightPeak * Math.min(1, this.lightLife / this.lightMax * 1.5);
    }
    for (const b of this.balls) {
      if (!b.mesh.visible) continue;
      b.life -= dt;
      const k = 1 - Math.max(0, b.life) / 0.32;
      b.mesh.scale.setScalar(0.3 + b.r * Math.sqrt(k));
      b.mesh.material.opacity = Math.max(0, 1 - k) * 0.9;
      b.mesh.material.color.setHSL(0.08 - k * 0.05, 1, 0.6 - k * 0.2);
      if (b.life <= 0) b.mesh.visible = false;
    }
  }
}
