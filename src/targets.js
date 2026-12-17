// 움직이는 과녁 (블록 인형). 머리(위 0.3m)와 몸 판정이 따로 있다.
import * as THREE from 'three';
import { BODY } from './config.js';

function chestTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#e8812f'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#ffffff'; g.fillRect(4, 3, 8, 8);
  g.fillStyle = '#d33b2c'; g.fillRect(5, 4, 6, 6);
  g.fillStyle = '#ffffff'; g.fillRect(6, 5, 4, 4);
  g.fillStyle = '#d33b2c'; g.fillRect(7, 6, 2, 2);
  g.fillStyle = '#c96a22'; g.fillRect(0, 13, 16, 3);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function faceTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#d9d4cc'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#2a3440'; g.fillRect(2, 5, 12, 4);
  g.fillStyle = '#7fe0ff'; g.fillRect(4, 6, 2, 2); g.fillRect(10, 6, 2, 2);
  g.fillStyle = '#b8b2a8'; g.fillRect(5, 12, 6, 1);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let tex = null;
// 과녁마다 재질을 따로 만든다 (맞은 과녁만 하얗게 깜빡이도록)
function mats() {
  if (!tex) tex = { chest: chestTexture(), face: faceTexture() };
  return {
    orange: new THREE.MeshLambertMaterial({ color: 0xe8812f }),
    chest: new THREE.MeshLambertMaterial({ map: tex.chest }),
    head: new THREE.MeshLambertMaterial({ color: 0xd9d4cc }),
    face: new THREE.MeshLambertMaterial({ map: tex.face }),
    legs: new THREE.MeshLambertMaterial({ color: 0x3b4656 }),
    boots: new THREE.MeshLambertMaterial({ color: 0x23262b }),
  };
}

function part(w, h, d, mat, px, py, pz, pivotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, pivotY, 0);
  const m = new THREE.Mesh(g, mat);
  m.position.set(px, py, pz);
  return m;
}

export class Target {
  constructor(scene, path, index) {
    this.path = path;
    this.index = index;
    this.name = `과녁 ${index + 1}`;
    this.maxHp = 100;
    this.hp = 100;
    this.u = Math.random();
    this.dest = this.u;
    this.state = 'move';
    this.wait = 0;
    this.pos = new THREE.Vector3();
    this.jumpY = 0; this.jumpV = 0;
    this.crouch = 0; this.crouchT = 0; this.crouchTimer = 2 + Math.random() * 3;
    this.walkPhase = 0;
    this.flash = 0;
    this.deadT = 0;
    this.lastHit = -10;
    this.speed = path.speed;

    const M = mats();
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    // 다리 (엉덩이 기준 회전)
    this.legL = part(0.2, 0.8, 0.22, M.legs, -0.12, 0.8, 0, -0.4);
    this.legR = part(0.2, 0.8, 0.22, M.legs, 0.12, 0.8, 0, -0.4);
    this.legL.add(part(0.22, 0.12, 0.28, M.boots, 0, -0.74, 0.03));
    this.legR.add(part(0.22, 0.12, 0.28, M.boots, 0, -0.74, 0.03));
    this.upper = new THREE.Group();
    this.upper.position.y = 0.8;
    const torsoMats = [M.orange, M.orange, M.orange, M.orange, M.chest, M.orange];
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.28).translate(0, 0.31, 0), torsoMats);
    this.upper.add(torso);
    this.armL = part(0.14, 0.62, 0.18, M.orange, -0.32, 0.58, 0, -0.27);
    this.armR = part(0.14, 0.62, 0.18, M.orange, 0.32, 0.58, 0, -0.27);
    this.upper.add(this.armL, this.armR);
    const headMats = [M.head, M.head, M.head, M.head, M.face, M.head];
    this.head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.32).translate(0, 0.15, 0), headMats);
    this.head.position.y = 0.7;
    this.upper.add(this.head);
    body.add(this.legL, this.legR, this.upper);
    this.root = root; this.body = body;
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.target = this; } });
    scene.add(root);
    this.place();
  }

  place() {
    const { a, b } = this.path;
    this.pos.set(a[0] + (b[0] - a[0]) * this.u, a[1] + (b[1] - a[1]) * this.u, a[2] + (b[2] - a[2]) * this.u);
  }

  get height() { return BODY.height - (BODY.height - BODY.crouchHeight) * this.crouch; }
  get alive() { return this.state !== 'dead'; }

  // 판정 상자 (월드 좌표)
  boxes() {
    const H = this.height, y = this.pos.y + this.jumpY, x = this.pos.x, z = this.pos.z, r = BODY.radius;
    return {
      head: { min: [x - 0.21, y + H - BODY.headSize, z - 0.21], max: [x + 0.21, y + H, z + 0.21] },
      body: { min: [x - r, y, z - r], max: [x + r, y + H - BODY.headSize, z + r] },
    };
  }

  damage(n) {
    this.hp = Math.max(0, this.hp - n);
    this.flash = 0.08;
    this.flinch = 1;
    this.lastHit = performance.now() / 1000;
    if (this.hp <= 0) { this.state = 'dead'; this.deadT = 0; return true; }
    return false;
  }

  update(dt, camPos) {
    const len = Math.hypot(this.path.b[0] - this.path.a[0], this.path.b[2] - this.path.a[2]);
    if (this.state === 'dead') {
      this.deadT += dt;
      // 뒤로 넘어짐
      const k = Math.min(1, this.deadT / 0.35);
      this.body.rotation.x = -k * k * Math.PI / 2;
      this.body.position.y = 0.1 * k;
      if (this.deadT > 1.4) this.root.visible = (Math.floor(this.deadT * 12) % 2) === 0;
      if (this.deadT > 3) {
        // 3초 뒤 길 위 다른 곳에서 다시 나타남
        this.hp = this.maxHp; this.state = 'move';
        this.u = Math.random(); this.dest = this.u; this.place();
        this.body.rotation.x = 0; this.body.position.y = 0; this.root.visible = true;
        this.spawnT = 0.4;
      }
    } else {
      if (this.state === 'pause') {
        this.wait -= dt;
        if (this.wait <= 0) {
          // 다음 목적지: 적어도 길의 25% 떨어진 곳
          let d = Math.random();
          for (let i = 0; i < 6 && Math.abs(d - this.u) < 0.25; i++) d = Math.random();
          this.dest = d; this.state = 'move';
          this.speed = this.path.speed * (0.75 + Math.random() * 0.5);
        }
      } else {
        const du = (this.speed * dt) / len;
        const dir = Math.sign(this.dest - this.u);
        if (Math.abs(this.dest - this.u) <= du) {
          this.u = this.dest; this.state = 'pause'; this.wait = 0.25 + Math.random() * 0.9;
        } else this.u += dir * du;
        this.place();
        this.walkPhase += dt * this.speed * 2.4;
      }
      // 앞길 과녁: 가끔 점프하거나 앉는다
      if (this.path.jumpy) {
        this.crouchTimer -= dt;
        if (this.crouchTimer <= 0) {
          if (Math.random() < 0.5 && this.jumpY === 0) this.jumpV = 6.9;
          else this.crouchT = this.crouchT ? 0 : 1;
          this.crouchTimer = 1.2 + Math.random() * 2.5;
        }
      }
      if (this.jumpV !== 0 || this.jumpY > 0) {
        this.jumpV -= 20 * dt; this.jumpY += this.jumpV * dt;
        if (this.jumpY <= 0) { this.jumpY = 0; this.jumpV = 0; }
      }
      this.crouch += (this.crouchT - this.crouch) * (1 - Math.exp(-12 * dt));
    }

    // 모습
    const moving = this.state === 'move' ? 1 : 0;
    const sw = Math.sin(this.walkPhase) * 0.7 * moving;
    this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
    this.armL.rotation.x = -sw * 0.8; this.armR.rotation.x = sw * 0.8;
    const c = this.crouch;
    this.legL.scale.y = this.legR.scale.y = 1 - c * 0.55;
    this.legL.position.y = this.legR.position.y = 0.8 - c * 0.44;
    this.upper.position.y = 0.8 - c * 0.44 + Math.abs(Math.cos(this.walkPhase)) * 0.03 * moving;
    this.upper.rotation.x = c * 0.25;
    this.head.position.y = 0.7 - c * 0.06;
    this.root.position.set(this.pos.x, this.pos.y + this.jumpY, this.pos.z);
    if (this.state !== 'dead' && camPos) {
      const yaw = Math.atan2(camPos.x - this.pos.x, camPos.z - this.pos.z);
      let d = yaw - this.root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.root.rotation.y += d * (1 - Math.exp(-8 * dt));
    }
    // 맞으면 뒤로 움찔
    this.flinch = (this.flinch || 0) * Math.exp(-14 * dt);
    if (this.state !== 'dead') this.upper.rotation.x -= 0.25 * this.flinch;
    // 맞으면 잠깐 하얗게
    if (this.flash > 0) {
      this.flash -= dt;
      const on = this.flash > 0;
      this.root.traverse((o) => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => m.emissive.setScalar(on ? 0.6 : 0)); } });
    }
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      const s = 1 - Math.max(0, this.spawnT) / 0.4;
      this.root.scale.setScalar(0.4 + 0.6 * s);
    } else this.root.scale.setScalar(1);
  }
}

// 광선이 과녁에 맞는지 (가장 가까운 것)
export function rayBox(o, d, b, maxT) {
  let tmin = 0, tmax = maxT;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-12) { if (o[k] < b.min[k] || o[k] > b.max[k]) return -1; continue; }
    let t1 = (b.min[k] - o[k]) / d[k], t2 = (b.max[k] - o[k]) / d[k];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  return tmin;
}

export function hitTargets(targets, o, d, maxT) {
  let best = null;
  for (const t of targets) {
    if (!t.alive) continue;
    const bx = t.boxes();
    const th = rayBox(o, d, bx.head, maxT);
    const tb = rayBox(o, d, bx.body, maxT);
    let tt = -1, part = null;
    if (th >= 0 && (tb < 0 || th <= tb)) { tt = th; part = 'head'; }
    else if (tb >= 0) { tt = tb; part = 'body'; }
    if (tt >= 0 && (!best || tt < best.t)) best = { target: t, part, t: tt };
  }
  return best;
}
