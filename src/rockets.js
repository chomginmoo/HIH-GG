// 바주카포 로켓: 곧게 날아가다 벽·땅·사람에 닿으면 터진다.
// 모든 화면이 같은 출발점·방향으로 똑같이 날려서 보여 주고, 데미지는 쏜 사람 화면에서 정해 호스트에게 보낸다.
import * as THREE from 'three';
import { hitTargets } from './targets.js';

function rocketMesh() {
  const g = new THREE.Group();
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 8).rotateX(Math.PI / 2), lam(0x6b7a4a));
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.21), lam(0xd94a3a));
  g.add(body, nose);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.09, 0.08), lam(0x3a3f30));
    f.position.set(0, 0, 0.13); f.rotation.z = (i * Math.PI) / 2; f.translateY(0.05);
    g.add(f);
  }
  // 꼬리 불꽃
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.z = 0.19; glow.scale.set(1, 1, 1.8);
  g.add(glow);
  g.userData.glow = glow;
  return g;
}

export class Rockets {
  constructor(scene, world, fx) {
    this.scene = scene; this.world = world; this.fx = fx;
    this.list = [];
    this.pool = [];
    this._v = new THREE.Vector3();
  }

  // o: 출발점(눈 위치), d: 방향(단위), from: 보이는 출발점(총구). 처음 0.2초 동안 총구에서 실제 경로로 합쳐짐
  spawn({ o, d, from, def, owner, mine, seq, t }) {
    // 한꺼번에 너무 많으면 가장 오래된 것부터 지움 (성능 보호)
    if (this.list.length >= 24) this.remove(0);
    const mesh = this.pool.pop() || rocketMesh();
    mesh.visible = true;
    this.scene.add(mesh);
    const off = from ? [from[0] - o[0], from[1] - o[1], from[2] - o[2]] : [0, 0, 0];
    const rk = { p: [...o], d: [...d], off, def, owner, mine, seq, t, age: 0, puffT: 0, mesh };
    this.list.push(rk);
    this.place(rk);
    return rk;
  }

  place(rk) {
    const k = Math.max(0, 1 - rk.age / 0.2);
    const m = rk.mesh;
    m.position.set(rk.p[0] + rk.off[0] * k, rk.p[1] + rk.off[1] * k, rk.p[2] + rk.off[2] * k);
    m.lookAt(this._v.set(m.position.x + rk.d[0], m.position.y + rk.d[1], m.position.z + rk.d[2]));
    m.userData.glow.scale.set(1, 1, 1.6 + Math.random() * 0.8);
  }

  // targetsFor(rk): 이 로켓이 부딪힐 수 있는 대상, onExplode(rk, point, normal, direct)
  update(dt, targetsFor, onExplode) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const rk = this.list[i];
      const R = rk.def.rocket;
      const step = R.speed * dt;
      rk.age += dt;
      const wh = this.world.raycast(rk.p, rk.d, step);
      const th = hitTargets(targetsFor(rk), rk.p, rk.d, wh ? wh.t : step);
      let hit = null;
      if (th) hit = { point: [rk.p[0] + rk.d[0] * th.t, rk.p[1] + rk.d[1] * th.t, rk.p[2] + rk.d[2] * th.t], normal: [-rk.d[0], -rk.d[1], -rk.d[2]], direct: th.target };
      else if (wh) hit = { point: wh.point, normal: wh.normal, direct: null, water: wh.sound === 'water' };
      else if (rk.age > R.life) hit = { point: [...rk.p], normal: [0, 1, 0], direct: null };
      if (hit) {
        // 벽 바로 앞에서 터지게 (벽 안쪽이 아니라)
        const pt = [hit.point[0] + hit.normal[0] * 0.15, hit.point[1] + hit.normal[1] * 0.15, hit.point[2] + hit.normal[2] * 0.15];
        this.remove(i);
        onExplode(rk, pt, hit.normal, hit.direct, hit.water);
        continue;
      }
      rk.p[0] += rk.d[0] * step; rk.p[1] += rk.d[1] * step; rk.p[2] += rk.d[2] * step;
      this.place(rk);
      rk.puffT -= dt;
      if (rk.puffT <= 0 && rk.age > 0.04) {
        rk.puffT = 0.022;
        const m = rk.mesh.position;
        this.fx.puff([m.x - rk.d[0] * 0.25, m.y - rk.d[1] * 0.25, m.z - rk.d[2] * 0.25], 'smoke', 1, 0.25, 1.3);
      }
    }
  }

  remove(i) {
    const rk = this.list[i];
    this.list.splice(i, 1);
    this.scene.remove(rk.mesh);
    this.pool.push(rk.mesh);
  }

  clear() { while (this.list.length) this.remove(this.list.length - 1); }
}

// 폭발 데미지 비율 계산용: 점에서 상자까지 가장 가까운 거리
export function distToBox(p, b) {
  const dx = Math.max(b.min[0] - p[0], 0, p[0] - b.max[0]);
  const dy = Math.max(b.min[1] - p[1], 0, p[1] - b.max[1]);
  const dz = Math.max(b.min[2] - p[2], 0, p[2] - b.max[2]);
  return Math.hypot(dx, dy, dz);
}

// 폭발 데미지: 직격은 R.direct, 아니면 반경 안에서 가까울수록 max → 가장자리 min
export function splashDamage(R, r, direct) {
  if (direct) return R.direct;
  if (!(r >= 0) || r > R.radius) return 0;
  return Math.round(R.max - (R.max - R.min) * (r / R.radius));
}
