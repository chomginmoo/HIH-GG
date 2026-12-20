// 1인칭 총 화면 (팔 없이 총만, 화면 오른쪽 아래). 벽에 파묻히지 않게 따로 그린다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { muzzleFlashTexture } from './textures.js';
import { reloadStyle, reloadPose } from './reloadanim.js';
import { swingPose, SWING_TIME, STRIKE } from './knifeanim.js';

const SCALE = 0.6;
// 모델 원점 = 손잡이 윗부분. 개머리판 길이(max z)와 가늠쇠 높이(sight)로 총마다 자세를 정한다.
function posesFor(ex, kind) {
  const back = (ex.max ? ex.max[2] : 0.2) * SCALE;
  const sight = (ex.sight || 0.06) * SCALE;
  // 조준할 때 기준 높이: 가늠쇠와 총에서 가장 높은 곳(운반 손잡이·가늠자 등) 중 높은 쪽 → 총이 화면 가운데를 가리지 않음
  const top = Math.max(ex.sight || 0.06, ex.max ? ex.max[1] : 0) * SCALE;
  if (kind === 'knife') {
    return {
      hip: { x: 0.15, y: -0.15, z: -0.27, rx: 0.35, ry: 0.35, rz: -0.25 },
      ads: { x: 0.15, y: -0.15, z: -0.27, rx: 0.35, ry: 0.35, rz: -0.25 },
      sprint: { x: 0.12, y: -0.19, z: -0.25, rx: 0.1, ry: 0.6, rz: -0.1 },
    };
  }
  if (kind === 'rocket') {
    // 어깨에 멘 통: 오른쪽 아래로 길게, 뒤쪽 끝은 화면 밖으로
    return {
      hip: { x: 0.2, y: -0.165, z: -0.17 - back, rx: 0.02, ry: 0.035, rz: 0 },
      ads: { x: 0.125, y: -0.1 - sight * 0.4, z: -0.14 - back, rx: 0.01, ry: 0.012, rz: 0 },
      sprint: { x: 0.16, y: -0.2, z: -0.12 - back, rx: -0.35, ry: 0.6, rz: 0.25 },
    };
  }
  const pistol = kind === 'pistol';
  return {
    hip: { x: pistol ? 0.13 : 0.15, y: pistol ? -0.13 : -0.125, z: Math.min(pistol ? -0.27 : -0.24, -0.09 - back), rx: 0, ry: pistol ? 0.03 : 0.06, rz: 0 },
    ads: { x: 0, y: -top - 0.012, z: Math.min(pistol ? -0.25 : -0.21, -0.05 - back), rx: 0.015, ry: 0, rz: 0 },
    sprint: pistol
      ? { x: 0.1, y: -0.2, z: -0.25, rx: 0.55, ry: 0.15, rz: 0.1 }
      : { x: 0.1, y: -0.15, z: Math.min(-0.22, -0.08 - back), rx: -0.3, ry: 0.75, rz: 0.3 },
  };
}

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
    this.hemi = new THREE.HemisphereLight(0xe8f2ff, 0x6b5d4f, 1.6);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.9);
    this.sun.position.set(-0.5, 1, 0.6);
    this.scene.add(this.hemi, this.sun);
    this.root = new THREE.Group();   // 자세
    this.kick = new THREE.Group();   // 반동
    this.root.add(this.kick);
    this.scene.add(this.root);
    this.model = null;
    this.cache = new Map();
    this.poses = posesFor({}, 'rifle');
    this.swingT = -1;
    this.muzzle = new THREE.Object3D();
    this.kick.add(this.muzzle);

    const fm = new THREE.SpriteMaterial({ map: muzzleFlashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.flash = new THREE.Sprite(fm);
    this.flash.visible = false;
    this.flashLife = 0;
    this.muzzle.add(this.flash);

    this.bobPhase = 0; this.bobAmt = 0;
    this.sway = { x: 0, y: 0, vx: 0, vy: 0 };
    this.kz = 0; this.kr = 0; this.kroll = 0;
    this.sprintT = 0;
    this.equipT = 0;
    this.light = 1;
    this.rstyle = 'mag';
    this.rp = reloadPose('none', 0);   // 지금 재장전 자세 (부드럽게 따라감)
    this.rt = reloadPose('none', 0);
    this.swingSide = 1; this.swingHit = false;
    this.sw6 = {};
    this.makeTrail();
  }

  // 칼자국 잔상: 칼끝과 칼날 가운데가 지나간 길을 띠로 그림 (베는 순간에만)
  makeTrail() {
    const N = this.trailN = 18;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 2 * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((N + 1) * 2 * 4), 4));
    const idx = [];
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false;
    // 항상 그리는 대상에 두고 꺼질 때는 그릴 개수만 0 → 처음 휘두를 때 그리기 준비로 화면이 멈칫하지 않음
    g.setDrawRange(0, 0);
    this.scene.add(this.trail);
    this.ghost = new THREE.Object3D();
    this.tipL = new THREE.Vector3(); this.midL = new THREE.Vector3(); this.tv = new THREE.Vector3();
  }

  // 모델을 읽어 두기만 (처음 바꿀 때 멈칫하지 않게)
  preload(url) {
    if (!this.cache.has(url)) {
      this.cache.set(url, new GLTFLoader().loadAsync(url).then((gltf) => {
        const model = gltf.scene;
        let ex = {};
        model.traverse((o) => {
          if (o.userData && o.userData.muzzle) ex = o.userData;
          if (o.isMesh) {
            const c = o.material.color.clone().multiplyScalar(2.4);
            o.material = new THREE.MeshLambertMaterial({ color: c });
          }
        });
        model.scale.setScalar(SCALE);
        return { model, ex };
      }));
    }
    return this.cache.get(url);
  }

  // def: weapons.js 의 무기. 꺼내는 동작은 def.draw 초 동안
  async setWeapon(def) {
    this.want = def;
    const { model, ex } = await this.preload(def.model);
    if (this.want !== def) return; // 기다리는 사이 다른 무기로 바뀜
    if (this.model) this.kick.remove(this.model);
    this.model = model;
    this.kick.add(model);
    this.poses = posesFor(ex, def.melee ? 'knife' : def.rocket ? 'rocket' : def.kind);
    this.melee = !!def.melee;
    // 칼끝·칼날 가운데 (모델 좌표 × 크기)
    const tipZ = (ex.muzzle ? ex.muzzle[2] : -0.25) * SCALE;
    this.tipL.set(0, (ex.muzzle ? ex.muzzle[1] : 0.02) * SCALE, tipZ);
    this.midL.set(0, 0.012 * SCALE, tipZ * 0.42);
    const m = ex.muzzle || [0, 0, -0.44];
    this.muzzle.position.set(m[0] * SCALE, m[1] * SCALE, m[2] * SCALE - 0.015);
    this.drawTime = def.draw || 0.35;
    this.rstyle = reloadStyle(def);
    this.equipT = 0;
    this.swingT = -1;
    this.trail.geometry.setDrawRange(0, 0);
  }
  load(url) { return this.setWeapon({ model: url, kind: 'rifle', draw: 0.35 }); }

  // side: 1 오른쪽→왼쪽, -1 되돌려 베기. hit: 무언가 벴음 (따라가는 동작이 짧고 손이 떨림)
  swing(side = 1, hit = false) { this.swingT = 0; this.swingSide = side; this.swingHit = hit; }
  setSwingHit(hit) { this.swingHit = hit; }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }

  // k: 무기별 반동 세기 (소총 1, 저격·산탄 2 정도)
  fire(k = 1) {
    const m = 0.7 + 0.5 * Math.min(2.5, k);
    this.kz += 0.05 * m; this.kr += 0.07 * m; this.kroll += (Math.random() - 0.5) * 0.08 * m;
    this.flash.visible = true;
    this.flashLife = 0.04;
    this.flash.material.rotation = Math.random() * Math.PI * 2;
    const s = 0.11 + Math.random() * 0.07;
    this.flash.scale.set(s, s, s);
  }

  // 총구가 화면 어디에 있는지 (-1~1)
  muzzleNDC(out) {
    this.root.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    this.muzzle.getWorldPosition(p);
    p.project(this.camera);
    return out.set(p.x, p.y);
  }

  // 잔상: 지금(u)부터 조금 전까지의 칼 자세를 여러 번 계산해 칼끝이 지난 곡선을 만듦 (프레임이 낮아도 매끄럽게)
  updateTrail(u, hide) {
    const on = this.melee && !hide && u > STRIKE[0] && u < STRIKE[1] + 0.12;
    const g = this.trail.geometry;
    g.setDrawRange(0, 0);
    if (!on) return;
    const N = this.trailN, B = this.base, G = this.ghost, W = {};
    const head = Math.min(u, STRIKE[1]), tail = Math.max(STRIKE[0], u - 0.17);
    if (head <= tail) return;
    const pos = this.trail.geometry.attributes.position, col = this.trail.geometry.attributes.color;
    // 끝날 무렵 전체가 옅어짐
    const fade = 1 - smooth(STRIKE[1] - 0.06, STRIKE[1] + 0.12, u);
    for (let i = 0; i <= N; i++) {
      const f = i / N;                 // 0 = 오래된 쪽, 1 = 칼 쪽
      swingPose(tail + (head - tail) * f, this.swingSide, this.swingHit, W);
      G.position.set(B.x + W.x, B.y + W.y, B.z + W.z);
      G.rotation.set(B.rx + W.rx, B.ry + W.ry, B.rz + W.rz);
      G.updateMatrix();
      this.tv.copy(this.tipL).applyMatrix4(G.matrix); pos.setXYZ(i * 2, this.tv.x, this.tv.y, this.tv.z);
      this.tv.copy(this.midL).applyMatrix4(G.matrix); pos.setXYZ(i * 2 + 1, this.tv.x, this.tv.y, this.tv.z);
      const al = Math.pow(f, 1.6) * 0.65 * fade;
      col.setXYZW(i * 2, 0.92, 0.96, 1, al);
      col.setXYZW(i * 2 + 1, 0.8, 0.88, 1, al * 0.3);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    g.setDrawRange(0, Infinity);
  }

  // st: {ads 0~1, sprint, speed(0~1), onGround, crouch, reload(-1 또는 0~1), dx, dy, landDip, dt}
  update(st) {
    const dt = st.dt;
    this.equipT = Math.min(1, this.equipT + dt / (this.drawTime || 0.35));
    if (this.model) this.model.visible = !st.hide;
    this.sprintT += ((st.sprint ? 1 : 0) - this.sprintT) * (1 - Math.exp(-10 * dt));
    const a = st.ads, s = this.sprintT * (1 - a);

    // 걸을 때 흔들림
    const moveAmt = st.onGround ? st.speed : 0;
    this.bobAmt += (moveAmt - this.bobAmt) * (1 - Math.exp(-8 * dt));
    this.bobPhase += dt * (6.5 + this.sprintT * 3.5) * Math.max(0.2, moveAmt);
    const bobK = this.bobAmt * (1 - a * 0.85) * (1 + this.sprintT * 1.2);
    const bx = Math.sin(this.bobPhase) * 0.011 * bobK;
    const by = -Math.abs(Math.cos(this.bobPhase)) * 0.012 * bobK;
    const idle = Math.sin(performance.now() / 900) * 0.002 * (1 - a);

    // 마우스를 따라 살짝 늦게 움직임
    const sw = this.sway;
    const k = 1 - a * 0.7;
    sw.vx += (-st.dx * 0.00016 * k - sw.x) * 60 * dt - sw.vx * 12 * dt;
    sw.vy += (st.dy * 0.00016 * k - sw.y) * 60 * dt - sw.vy * 12 * dt;
    sw.x += sw.vx * dt * 6; sw.y += sw.vy * dt * 6;
    sw.x = Math.max(-0.03, Math.min(0.03, sw.x)); sw.y = Math.max(-0.03, Math.min(0.03, sw.y));

    // 반동 되돌아오기
    const kd = Math.exp(-16 * dt);
    this.kz *= kd; this.kr *= Math.exp(-13 * dt); this.kroll *= kd;

    // 재장전 동작 (reloadanim.js): 목표 자세를 정하고 부드럽게 따라감 (중간에 끊겨도 툭 튀지 않게)
    const T = st.shell >= 0 ? reloadPose('shell', st.shell, this.rt) : st.reload >= 0 ? reloadPose(this.rstyle, st.reload, this.rt) : reloadPose('none', 0, this.rt);
    const rk = 1 - Math.exp(-24 * dt);
    for (const key of ['roll', 'pitch', 'yaw', 'x', 'y', 'z']) this.rp[key] += (T[key] - this.rp[key]) * rk;
    const R = this.rp;
    const rz = R.roll, rx = R.pitch;
    const ry = R.y, ry2 = 0;
    // 칼 휘두르기 (knifeanim.js): 들어 올림 → 벰 → 따라감 → 제자리
    const W = this.sw6;
    let u = -1;
    if (this.swingT >= 0) {
      this.swingT += dt / SWING_TIME;
      u = this.swingT;
      if (u >= 1) this.swingT = -1;
    }
    swingPose(u, this.swingSide, this.swingHit, W);
    // 벴을 때: 칼이 걸리는 순간 손이 살짝 떨림
    let jit = 0;
    if (this.swingHit && u > 0.36 && u < 0.5) jit = (Math.random() - 0.5) * 0.008;

    const crouchK = st.crouch ? 1 : 0;
    const P = {};
    for (const key of ['x', 'y', 'z', 'rx', 'ry', 'rz']) {
      let v = lerp(this.poses.hip[key], this.poses.ads[key], a);
      v = lerp(v, this.poses.sprint[key], s);
      P[key] = v;
    }
    const eq = 1 - smooth(0, 1, this.equipT);
    // 휘두르기를 뺀 바탕 자세 (잔상 계산에도 씀)
    const B = this.base || (this.base = {});
    B.x = P.x + bx + sw.x + R.x - crouchK * 0.01 * (1 - a) + jit;
    B.y = P.y + by + sw.y + idle + ry2 + ry - eq * 0.25 - st.landDip * 0.4 + jit;
    B.z = P.z + R.z;
    B.rx = P.rx + rx - eq * 0.6 + sw.y * 0.8;
    B.ry = P.ry + R.yaw + sw.x * 1.2;
    B.rz = P.rz + rz + crouchK * 0.04 * (1 - a) + jit * 4;
    this.root.position.set(B.x + W.x, B.y + W.y, B.z + W.z);
    this.root.rotation.set(B.rx + W.rx, B.ry + W.ry, B.rz + W.rz);
    this.updateTrail(u, st.hide);
    // 반동: 화면(조준점)이 위로 튀는 것과 따로 놀지 않게, 조준할수록 총은 꺾이지 않고 뒤로만 밀림
    const na = 1 - a;
    this.kick.position.set(0, this.kr * 0.12 * na, this.kz * (1 - a * 0.4));
    this.kick.rotation.set(this.kr * na, 0, this.kroll * na);

    if (this.flashLife > 0) { this.flashLife -= dt; if (this.flashLife <= 0) this.flash.visible = false; }
    // 실내에서는 총도 조금 어둡게
    this.hemi.intensity = 1.6 * this.light;
    this.sun.intensity = 1.9 * this.light;
  }
}
