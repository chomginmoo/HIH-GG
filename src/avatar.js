// 다른 플레이어의 블록 캐릭터: 받은 위치를 50ms 늦게 보간해서 부드럽게 움직이고,
// 속도·앉기·점프·달리기에 맞춰 팔다리를 움직인다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BODY } from './config.js';
import { WEAPONS } from './weapons.js';
import { reloadStyle, reloadPose } from './reloadanim.js';
import { swingPose, SWING_TIME } from './knifeanim.js';

export const INTERP_DELAY = 50; // ms
const EXTRAP_MAX = 120;         // 패킷이 늦을 때 앞으로 내다보는 최대 시간(ms)

// 셔츠 색 (입장 순서대로 겹치지 않게 고름)
export const SKINS = [
  { name: '주황', shirt: 0xe8812f, dark: 0xb5601c },
  { name: '파랑', shirt: 0x3b7be0, dark: 0x2a5aa8 },
  { name: '초록', shirt: 0x3fae55, dark: 0x2d803e },
  { name: '보라', shirt: 0x8d5ad8, dark: 0x6741a3 },
  { name: '빨강', shirt: 0xd8443a, dark: 0xa3302a },
  { name: '하늘', shirt: 0x37b9d6, dark: 0x2689a0 },
  { name: '노랑', shirt: 0xe3c13a, dark: 0xad9228 },
  { name: '분홍', shirt: 0xe46fa8, dark: 0xad527e },
];
const SKIN_TONES = [0xf0c8a0, 0xe0b088, 0xc99068, 0xa8744e];
const HAIR = [0x3a2a1e, 0x1e1a18, 0x6b4426, 0x8a6a3a];

function canvasTex(draw) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

function faceTex(skin, hair) {
  return canvasTex((g) => {
    g.fillStyle = hex(skin); g.fillRect(0, 0, 16, 16);
    g.fillStyle = hex(hair); g.fillRect(0, 0, 16, 4); g.fillRect(0, 4, 2, 3); g.fillRect(14, 4, 2, 3);
    g.fillStyle = '#ffffff'; g.fillRect(3, 7, 3, 2); g.fillRect(10, 7, 3, 2);
    g.fillStyle = '#1d2330'; g.fillRect(4, 7, 2, 2); g.fillRect(10, 7, 2, 2);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(6, 12, 4, 1);
  });
}
function sideTex(skin, hair) {
  return canvasTex((g) => {
    g.fillStyle = hex(skin); g.fillRect(0, 0, 16, 16);
    g.fillStyle = hex(hair); g.fillRect(0, 0, 16, 5); g.fillRect(9, 5, 7, 4);
  });
}
function backTex(hair) {
  return canvasTex((g) => { g.fillStyle = hex(hair); g.fillRect(0, 0, 16, 16); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 12, 16, 4); });
}
function shirtFront(sk) {
  return canvasTex((g) => {
    g.fillStyle = hex(sk.shirt); g.fillRect(0, 0, 16, 16);
    g.fillStyle = hex(sk.dark); g.fillRect(0, 12, 16, 4); g.fillRect(7, 0, 2, 12);
    g.fillStyle = '#3a3f47'; g.fillRect(2, 3, 4, 4); g.fillRect(10, 3, 4, 4); // 주머니(조끼)
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(2, 3, 4, 1); g.fillRect(10, 3, 4, 1);
  });
}

// 3인칭 총 모델 (한 번만 받아서 복제)
const gunCache = new Map();
function loadGun(url) {
  if (!gunCache.has(url)) {
    gunCache.set(url, new GLTFLoader().loadAsync(url).then((g) => {
      g.scene.traverse((o) => {
        if (o.isMesh) o.material = new THREE.MeshLambertMaterial({ color: o.material.color.clone().multiplyScalar(1.6) });
      });
      return g.scene;
    }).catch(() => null));
  }
  return gunCache.get(url);
}

function box(w, h, d, mat, pivot = [0, 0, 0]) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(pivot[0], pivot[1], pivot[2]);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

const LEG = 0.4; // 허벅지·종아리 길이
const lerpAngle = (a, b, t) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
const damp = (cur, to, k, dt) => cur + (to - cur) * (1 - Math.exp(-k * dt));

export class RemotePlayer {
  constructor(scene, { id, nick, skin = 0, gunUrl }) {
    this.id = id;
    this.nick = nick;
    this.scene = scene;
    this.snaps = [];          // {t(보낸 쪽 ms), x,y,z,yaw,pitch,vx,vy,vz,flags}
    this.offset = null;       // 받은 시각 - 보낸 시각 (가장 작은 값 ≈ 시계 차이 + 최소 지연)
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.flags = 0;
    this.seen = false;
    this.lastRecv = 0;
    this.ping = 0;
    this.walk = 0; this.walkAmt = 0; this.crouchT = 0; this.airT = 0; this.sprintT = 0; this.adsT = 0;
    this.stepDist = 0;
    this.events = [];
    this.flashT = 0;
    this.build(skin, gunUrl);
  }

  build(skinIdx, gunUrl) {
    const sk = SKINS[skinIdx % SKINS.length];
    const tone = SKIN_TONES[(skinIdx * 3 + 1) % SKIN_TONES.length];
    const hair = HAIR[(skinIdx * 5 + 2) % HAIR.length];
    const M = {
      shirt: new THREE.MeshLambertMaterial({ color: sk.shirt }),
      shirtF: new THREE.MeshLambertMaterial({ map: shirtFront(sk) }),
      sleeve: new THREE.MeshLambertMaterial({ color: sk.dark }),
      skin: new THREE.MeshLambertMaterial({ color: tone }),
      pants: new THREE.MeshLambertMaterial({ color: 0x343c48 }),
      boots: new THREE.MeshLambertMaterial({ color: 0x1f2226 }),
      belt: new THREE.MeshLambertMaterial({ color: 0x2a2520 }),
      hair: new THREE.MeshLambertMaterial({ color: hair }),
      face: new THREE.MeshLambertMaterial({ map: faceTex(tone, hair) }),
      side: new THREE.MeshLambertMaterial({ map: sideTex(tone, hair) }),
      back: new THREE.MeshLambertMaterial({ map: backTex(hair) }),
      band: new THREE.MeshLambertMaterial({ color: 0xff4a3d, emissive: 0x220000 }), // 팀전 팔띠
    };
    this.mats = M;

    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body); // 쓰러질 때 통째로 넘어지는 부분
    const hips = new THREE.Group(); hips.position.y = LEG * 2; body.add(hips);
    // 다리: 엉덩이에서 허벅지, 무릎에서 종아리
    const leg = (x) => {
      const thigh = new THREE.Group(); thigh.position.set(x, 0, 0);
      thigh.add(box(0.2, LEG, 0.22, M.pants, [0, -LEG / 2, 0]));
      const shin = new THREE.Group(); shin.position.y = -LEG; thigh.add(shin);
      shin.add(box(0.19, LEG - 0.1, 0.21, M.pants, [0, -(LEG - 0.1) / 2, 0]));
      shin.add(box(0.22, 0.12, 0.3, M.boots, [0, -LEG + 0.06, -0.03]));
      hips.add(thigh);
      return { thigh, shin };
    };
    this.legL = leg(-0.115); this.legR = leg(0.115);

    const upper = new THREE.Group(); hips.add(upper);
    upper.add(box(0.5, 0.08, 0.29, M.belt, [0, 0.03, 0]));
    // 몸통 (-Z 가 앞)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.56, 0.28).translate(0, 0.35, 0),
      [M.shirt, M.shirt, M.shirt, M.shirt, M.shirt, M.shirtF]);
    torso.castShadow = true;
    upper.add(torso);
    // 머리
    const neck = new THREE.Group(); neck.position.y = 0.63; upper.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36).translate(0, 0.18, 0),
      [M.side, M.side, M.hair, M.skin, M.back, M.face]);
    head.castShadow = true;
    neck.add(head);
    // 조준 묶음: 어깨 높이를 축으로 위아래로 돈다 (팔 + 총)
    const aim = new THREE.Group(); aim.position.y = 0.55; upper.add(aim);
    // 총: 모델 원점(손잡이 윗부분)이 오른손에 오도록
    const gunMount = new THREE.Group(); gunMount.position.set(0.12, -0.09, -0.3); aim.add(gunMount);
    this.placeholder = box(0.07, 0.12, 0.7, M.boots, [0, 0, -0.3]);
    gunMount.add(this.placeholder);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.03, -0.65); gunMount.add(this.muzzle);
    this.aimGroup = aim;
    // 팔: 어깨에서 손잡이/앞손잡이까지 이어지도록 방향과 길이를 맞춘다
    this.armR = this.makeArm([0.32, 0.02, 0], [0.12, -0.1, -0.3]);
    this.armL = this.makeArm([-0.32, 0.02, 0], [0.07, -0.06, -0.56]);
    this.gunMount = gunMount;
    if (gunUrl) this.setGun(gunUrl);
    root.traverse((o) => { if (o.isMesh) o.userData.player = this; });
    this.root = root; this.body = body; this.hips = hips; this.upper = upper; this.neck = neck; this.aim = aim;
    root.visible = false;
    this.scene.add(root);
  }

  makeArm(from, to) {
    const M = this.mats;
    const piv = new THREE.Group(); piv.position.fromArray(from); this.aimGroup.add(piv);
    const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const sleeve = box(0.15, 0.15, len * 0.55, M.sleeve, [0, 0, -len * 0.275]);
    const hand = box(0.13, 0.13, len * 0.45 + 0.05, M.skin, [0, 0, -len * 0.55 - (len * 0.45) / 2 + 0.02]);
    piv.add(sleeve, hand);
    // 팀 팔띠: 소매 가운데에 한 줄
    const band = box(0.17, 0.17, 0.08, M.band, [0, 0, -len * 0.3]);
    band.userData.band = true; band.visible = this.team === 0 || this.team === 1;
    piv.add(band);
    // -Z 로 뻗은 팔을 목표 쪽으로 돌린다
    const dir = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
    piv.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    piv.userData.q0 = piv.quaternion.clone();
    return piv;
  }

  // 팀 (0 빨강, 1 파랑, -1 개인전): 팔띠 색
  setTeam(t) {
    if (t === this.team) return;
    this.team = t;
    const on = t === 0 || t === 1;
    if (on) { this.mats.band.color.setHex(t === 0 ? 0xff4a3d : 0x3d8bff); this.mats.band.emissive.setHex(t === 0 ? 0x220000 : 0x000a22); }
    this.root.traverse((o) => { if (o.userData.band) o.visible = on; });
  }

  // 들고 있는 무기 바꾸기 (url = 모델 파일)
  setGun(url) {
    if (!url || url === this.gunUrl) return;
    this.gunUrl = url;
    this.gunDef = Object.values(WEAPONS).find((w) => w.model === url) || null;
    this.rstyle = reloadStyle(this.gunDef);
    loadGun(url).then((src) => {
      if (!src || this.disposed || this.gunUrl !== url) return;
      const g = src.clone(true);
      let ex = {};
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; if (o.userData && o.userData.muzzle) ex = o.userData; });
      const m = ex.muzzle || [0, 0.03, -0.6];
      this.muzzle.position.set(m[0], m[1], m[2]);
      if (this.gun) this.gunMount.remove(this.gun);
      if (this.placeholder) { this.gunMount.remove(this.placeholder); this.placeholder = null; }
      this.gun = g;
      this.gunMount.add(g);
      // 왼손: 긴 총은 앞쪽(총열 40% 지점), 권총은 오른손 옆, 칼은 내림
      const len = -m[2];
      const knife = /Knife/.test(url);
      const to = knife ? [-0.22, -0.4, -0.12] : len < 0.36 ? [0.06, -0.12, -0.32] : [0.08, -0.09 + m[1] * 0.3, -0.3 - len * 0.42];
      this.aimGroup.remove(this.armL);
      this.armL.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      this.armL = this.makeArm([-0.32, 0.02, 0], to);
      this.armL.traverse((o) => { if (o.isMesh) o.userData.player = this; });
    });
  }

  get crouching() { return (this.flags & 2) !== 0; }
  // 죽음: 본인이 보낸 상태비트(32) 또는 호스트의 처치 알림 직후 잠깐 강제
  get dead() { return (this.flags & 32) !== 0 || this.forceDead > 0; }
  get protectedNow() { return (this.flags & 64) !== 0; }
  // dir: 쏜 사람 → 맞은 사람 방향 [x, z] (있으면 그쪽으로 밀려 넘어짐)
  markDead(dir) {
    this.forceDead = 1.0;
    if (dir) { const l = Math.hypot(dir[0], dir[1]) || 1; this.knock = [dir[0] / l * 3.2, dir[1] / l * 3.2]; this.knockOff = [0, 0]; }
  }
  // 맞았을 때: 하얗게 번쩍 + 움찔 (머리면 더 크게)
  hitFx(head) { this.hitT = 0.09; this.flinch = Math.min(1, (this.flinch || 0) + (head ? 1 : 0.55)); this.flinchHead = head; }
  markAlive() { this.forceDead = 0; this.deadT = 0; }
  get onGround() { return (this.flags & 1) !== 0; }
  get sprinting() { return (this.flags & 4) !== 0; }
  get ads() { return (this.flags & 8) !== 0; }
  get height() { return BODY.height - (BODY.height - BODY.crouchHeight) * this.crouchT; }

  // 위치 패킷 받음 (recvMs: 내 performance.now())
  push(s, recvMs) {
    const sample = recvMs - s.t;
    if (this.offset === null || sample < this.offset) this.offset = sample;
    else this.offset += (sample - this.offset) * 0.002; // 시계가 조금씩 어긋나는 것을 따라감
    const last = this.snaps[this.snaps.length - 1];
    if (last && s.t <= last.t) return; // 순서가 바뀌어 늦게 온 패킷은 버림
    this.snaps.push(s);
    if (this.snaps.length > 40) this.snaps.shift();
    this.lastRecv = recvMs;
    if (!this.seen) { this.seen = true; this.root.visible = true; this.sample(s.t); this.apply(1); }
  }

  // 보낸 쪽 시각 rt 의 상태를 계산
  sample(rt) {
    const S = this.snaps;
    if (!S.length) return;
    let a = null, b = null;
    for (let i = S.length - 1; i >= 0; i--) { if (S[i].t <= rt) { a = S[i]; b = S[i + 1] || null; break; } }
    if (!a) { a = S[0]; b = null; rt = a.t; }
    if (b) {
      const k = (rt - a.t) / Math.max(1, b.t - a.t);
      this.tPos = [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k];
      this.tYaw = lerpAngle(a.yaw, b.yaw, k);
      this.tPitch = a.pitch + (b.pitch - a.pitch) * k;
      this.tVel = [b.vx, b.vy, b.vz];
      this.flags = k < 0.5 ? a.flags : b.flags;
    } else {
      // 다음 패킷이 아직 안 옴: 속도로 조금만 앞으로
      const ex = Math.min(EXTRAP_MAX, rt - a.t) / 1000;
      this.tPos = [a.x + a.vx * ex, a.y + Math.max(-2, a.vy * ex), a.z + a.vz * ex];
      this.tYaw = a.yaw; this.tPitch = a.pitch;
      this.tVel = [a.vx, a.vy, a.vz];
      this.flags = a.flags;
    }
    // 오래된 스냅숏 정리 (보간에 필요한 것 하나는 남김)
    while (S.length > 2 && S[1].t < rt - 200) S.shift();
  }

  apply(k) {
    if (!this.tPos) return;
    this.pos.set(this.tPos[0], this.tPos[1], this.tPos[2]);
    this.vel.set(this.tVel[0], this.tVel[1], this.tVel[2]);
    this.yaw = this.tYaw; this.pitch = this.tPitch;
  }

  update(dt, nowMs) {
    if (!this.seen) return;
    if (this.forceDead > 0) this.forceDead -= dt;
    const rt = nowMs - this.offset - INTERP_DELAY;
    const prev = this.pos.clone();
    this.sample(rt);
    this.apply();
    // 순간이동(부활 등)이면 걸음 계산을 건너뜀
    const moved = Math.hypot(this.pos.x - prev.x, this.pos.z - prev.z);
    const hs = Math.hypot(this.vel.x, this.vel.z);

    this.crouchT = damp(this.crouchT, this.crouching ? 1 : 0, 14, dt);
    this.airT = damp(this.airT, this.onGround ? 0 : 1, 12, dt);
    this.sprintT = damp(this.sprintT, this.sprinting && hs > 1 ? 1 : 0, 10, dt);
    this.adsT = damp(this.adsT, this.ads ? 1 : 0, 14, dt);
    this.walkAmt = damp(this.walkAmt, this.onGround ? Math.min(1, hs / 5.5) : 0, 10, dt);
    const stride = this.sprinting ? 2.6 : this.crouching ? 1.4 : 2.1;
    if (moved < 3) {
      this.walk += (moved / stride) * Math.PI * 2;
      if (this.onGround && !this.crouching) {
        this.stepDist += moved;
        if (this.stepDist > stride / 2) { this.stepDist = 0; this.events.push('step'); }
      }
    }

    // 다른 사람의 재장전·점프·착지 소리용
    const f = this.flags;
    if (this._pf !== undefined && !this.dead) {
      if ((f & 16) && !(this._pf & 16)) this.events.push('reload');
      if (!(f & 1) && (this._pf & 1) && this.vel.y > 2) this.events.push('jump');
      if ((f & 1) && !(this._pf & 1)) this.events.push('land');
    }
    this._pf = f;

    // 몸 방향
    this.root.position.copy(this.pos);
    // 쓰러짐 (뒤로 넘어지고 2.5초 뒤 깜빡이다 사라짐)
    if (this.dead) {
      this.deadT = (this.deadT || 0) + dt;
      const k = Math.min(1, this.deadT / 0.4);
      this.body.rotation.x = k * k * Math.PI / 2 * 0.96;
      this.body.position.y = 0.12 * k;
      this.body.position.z = 0.25 * k;
      this.root.visible = this.deadT < 2.4 || (this.deadT < 3 && Math.floor(this.deadT * 12) % 2 === 0);
    } else if (this.deadT) {
      this.deadT = 0; this.body.rotation.x = 0; this.body.position.set(0, 0, 0); this.root.visible = true;
    }
    // 부활 보호 중: 하얗게 깜빡임
    if (this.hitT > 0) this.hitT -= dt;
    const glow = this.hitT > 0 ? 0.75 : this.protectedNow && !this.dead ? 0.25 + 0.2 * Math.sin(nowMs / 70) : 0;
    if (glow !== this._glow) {
      this._glow = glow;
      for (const m of Object.values(this.mats)) m.emissive.setScalar(glow);
    }
    this.root.rotation.y = this.yaw;
    // 처치될 때 밀려남 (0.4초 동안 미끄러지듯)
    if (this.dead && this.knock) {
      this.knockOff[0] += this.knock[0] * dt; this.knockOff[1] += this.knock[1] * dt;
      const k = Math.exp(-7 * dt); this.knock[0] *= k; this.knock[1] *= k;
      this.root.position.x += this.knockOff[0]; this.root.position.z += this.knockOff[1];
    } else if (!this.dead) this.knock = null;
    this.flinch = (this.flinch || 0) * Math.exp(-14 * dt);

    // 다리
    const sw = Math.sin(this.walk);
    const amp = (0.55 + 0.35 * this.sprintT) * this.walkAmt * (1 - this.crouchT * 0.5);
    let tl = sw * amp, tr = -sw * amp;
    let kl = -Math.max(0, -Math.cos(this.walk)) * amp * 1.4 - 0.08, kr = -Math.max(0, Math.cos(this.walk)) * amp * 1.4 - 0.08;
    // 앉기: 무릎을 굽혀 엉덩이를 낮춤
    const c = this.crouchT;
    tl = tl * (1 - c) + (1.25 + tl * 0.3) * c; tr = tr * (1 - c) + (1.05 + tr * 0.3) * c;
    kl = kl * (1 - c) + (-2.1) * c; kr = kr * (1 - c) + (-1.75) * c;
    // 공중: 다리를 모음
    const a = this.airT;
    tl = tl * (1 - a) + 0.85 * a; tr = tr * (1 - a) + 0.3 * a;
    kl = kl * (1 - a) + (-1.45) * a; kr = kr * (1 - a) + (-0.85) * a;
    this.legL.thigh.rotation.x = tl; this.legL.shin.rotation.x = kl;
    this.legR.thigh.rotation.x = tr; this.legR.shin.rotation.x = kr;
    // 발이 땅에 닿게 엉덩이 높이를 맞춤 (공중에서는 그대로)
    const legH = (t, k) => LEG * Math.cos(t) + LEG * Math.cos(t + k);
    const hipGround = Math.max(legH(tl, kl), legH(tr, kr));
    const bounce = Math.abs(Math.cos(this.walk)) * 0.03 * this.walkAmt;
    this.hips.position.y = (hipGround * (1 - a) + LEG * 1.9 * a) - bounce * (1 - c);

    // 상체: 달릴 때 앞으로 기울고, 앉으면 살짝 숙임
    const lean = 0.06 * this.walkAmt + 0.14 * this.sprintT + 0.28 * c;
    this.upper.rotation.x = -lean + (this.flinchHead ? 0.12 : 0.22) * this.flinch;
    this.upper.rotation.y = Math.sin(this.walk) * 0.08 * this.walkAmt;
    // 조준 방향 (상하)
    const p = Math.max(-1.3, Math.min(1.3, this.pitch));
    this.aim.rotation.x = (p + lean) * (1 - this.sprintT) + (-0.75 + lean) * this.sprintT;
    this.aim.rotation.y = -this.upper.rotation.y + 0.55 * this.sprintT;
    this.aim.rotation.z = -0.3 * this.sprintT;
    this.aim.position.z = 0.04 * this.adsT;
    this.neck.rotation.x = (p * 0.7 + lean * 0.8) + (this.flinchHead ? 0.45 : 0.1) * this.flinch;
    this.neck.rotation.y = -this.upper.rotation.y;

    // 총구 반동
    if (this.flashT > 0) { this.flashT -= dt; this.gunMount.position.z = -0.3 + Math.max(0, this.flashT) * 0.6; }
    else this.gunMount.position.z = -0.3;
    this.updateReload(dt);
  }

  // 재장전: 총을 눕혀 돌리고 왼손이 탄창 쪽으로 오가게 (1인칭과 같은 곡선, reloadanim.js)
  updateReload(dt) {
    const d = this.gunDef;
    const on = (this.flags & 16) && !this.dead && d && !d.melee;
    if (on) this.rlT = (this.rlT >= 0 ? this.rlT : 0) + dt; else this.rlT = -1;
    const T = this._rt || (this._rt = reloadPose('none', 0));
    if (on) {
      if (d.reloadEach) reloadPose('shell', (this.rlT % d.reloadEach) / d.reloadEach, T);
      else reloadPose(this.rstyle, Math.min(1, this.rlT / (d.reload || 2)), T);
    } else reloadPose('none', 0, T);
    const R = this._rp || (this._rp = reloadPose('none', 0));
    const k = 1 - Math.exp(-20 * dt);
    for (const key of ['roll', 'pitch', 'yaw', 'x', 'y', 'z', 'hand', 'pull']) R[key] += (T[key] - R[key]) * k;
    const gm = this.gunMount;
    gm.rotation.set(R.pitch * 0.9, R.yaw * 0.8, R.roll);
    gm.position.x = 0.12 + R.x * 1.4;
    gm.position.y = -0.09 + R.y * 1.6;
    gm.position.z += R.z * 1.6;
    // 왼손: 아래로 내려 탄창을 잡았다 올리고(hand), 장전할 때 뒤로 당김(pull)
    const q0 = this.armL && this.armL.userData.q0;
    if (q0) {
      this._qa = this._qa || new THREE.Quaternion();
      this._ea = this._ea || new THREE.Euler();
      this._ea.set(-R.hand * 0.55, R.pull * 0.4, 0);
      this.armL.quaternion.copy(q0).multiply(this._qa.setFromEuler(this._ea));
    }
    this.updateSwing(dt);
  }

  // 칼: 1인칭과 같은 곡선으로 칼을 든 오른손이 크게 원을 그리며 지나감. 오른팔은 손을 따라 방향을 바꿈
  updateSwing(dt) {
    const gm = this.gunMount;
    let u = -1;
    if (this.swT >= 0) { this.swT += dt / SWING_TIME; u = this.swT; if (u >= 1 || this.dead) this.swT = -1; }
    if (!(u > 0 && u < 1)) {
      if (this._swOn) { this._swOn = false; if (this.armR.userData.q0) this.armR.quaternion.copy(this.armR.userData.q0); }
      return;
    }
    this._swOn = true;
    const W = swingPose(u, this.swSide, false, this._sw || (this._sw = {}));
    // 3인칭에서는 팔 전체가 움직이니 손 위치를 더 크게
    gm.position.x += W.x * 3.4;
    gm.position.y += W.y * 3.2;
    gm.position.z += W.z * 2.0;
    gm.rotation.x += W.rx; gm.rotation.y += W.ry; gm.rotation.z += W.rz;
    // 오른팔: 어깨(0.32, 0.02, 0)에서 손(칼 손잡이) 쪽으로
    const v = this._sv || (this._sv = new THREE.Vector3()), f = this._sf || (this._sf = new THREE.Vector3(0, 0, -1));
    v.set(gm.position.x - 0.32, gm.position.y - 0.02, gm.position.z).normalize();
    this.armR.quaternion.setFromUnitVectors(f, v);
  }

  fired() { this.flashT = 0.05; }
  // 칼 휘두르기 (side 1 오른쪽→왼쪽, -1 되돌려 베기)
  swing(side = 1) { this.swT = 0; this.swSide = side; }

  muzzleWorld(out) {
    this.root.updateMatrixWorld(true);
    return this.muzzle.getWorldPosition(out);
  }

  // 이름표 자리
  labelPos(out) { return out.set(this.pos.x, this.pos.y + this.height + 0.32, this.pos.z); }

  // 총알 판정 상자 (3단계에서 데미지용으로 사용)
  boxes() {
    const H = this.height, y = this.pos.y, x = this.pos.x, z = this.pos.z, r = BODY.radius;
    return {
      head: { min: [x - 0.21, y + H - BODY.headSize, z - 0.21], max: [x + 0.21, y + H, z + 0.21] },
      body: { min: [x - r, y, z - r], max: [x + r, y + H - BODY.headSize, z + r] },
    };
  }
  get alive() { return this.seen && !this.dead; }

  dispose() {
    this.disposed = true;
    this.scene.remove(this.root);
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of Object.values(this.mats)) { if (m.map) m.map.dispose(); m.dispose(); }
  }
}
