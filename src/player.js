// 내 캐릭터 이동·충돌 (상자 충돌 AABB). 초당 60번 고정으로 계산한다.
import { MOVE, BODY } from './config.js';

const EPS = 1e-4;

export class Player {
  constructor(colliders) {
    this.colliders = colliders;
    this.pos = [0, 0, 0];     // 발 가운데
    this.prev = [0, 0, 0];    // 직전 틱 위치 (화면 보간용)
    this.vel = [0, 0, 0];
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.crouching = false;
    this.height = BODY.height;
    this.eye = BODY.eye;      // 부드럽게 바뀌는 눈 높이
    this.stepOffset = 0;      // 계단 오를 때 화면이 튀지 않게
    this.landDip = 0;
    this.landVel = 0;
    this.landSlow = 0;
    this.takeoffSpeed = 0;
    this.wishSpeed = 0;
    this.stepPhase = 0;
    this.jumpHeld = false;
    this.sprinting = false;
    this.moving = 0;          // 0~1 걷는 정도
    this.speedMul = 1;        // 클래스 이동 배율
    this.ads = false;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.stepDist = 0;
    this.events = [];         // 'step', 'land', 'jump'
  }

  spawn(x, y, z, yaw) {
    this.pos = [x, y, z]; this.prev = [x, y, z];
    this.vel = [0, 0, 0]; this.yaw = yaw; this.pitch = 0;
    this.crouching = false; this.height = BODY.height; this.eye = BODY.eye;
    this.stepOffset = 0; this.landDip = 0; this.landVel = 0; this.landSlow = 0; this.onGround = true;
  }

  overlaps(x, y, z, h) {
    const r = BODY.radius;
    const ax0 = x - r, ax1 = x + r, ay0 = y, ay1 = y + h, az0 = z - r, az1 = z + r;
    const out = [];
    for (const c of this.colliders) {
      if (ax1 > c.min[0] + EPS && ax0 < c.max[0] - EPS && ay1 > c.min[1] + EPS && ay0 < c.max[1] - EPS && az1 > c.min[2] + EPS && az0 < c.max[2] - EPS) out.push(c);
    }
    return out;
  }
  free(x, y, z, h) { return this.overlaps(x, y, z, h).length === 0; }

  // 가로 한 축 이동 (계단 자동 오르기 포함)
  moveH(axis, d) {
    if (d === 0) return;
    const p = this.pos, h = this.height, r = BODY.radius;
    const np = [p[0], p[1], p[2]];
    np[axis] += d;
    const hits = this.overlaps(np[0], np[1], np[2], h);
    if (!hits.length) { p[axis] = np[axis]; return; }
    // 계단 오르기: 막은 상자 윗면이 발보다 stepHeight 이하로 높으면 올라선다
    {
      // 공중에서는 아주 낮은 턱(0.12m)만 넘는다 → 컨테이너(2.5m)는 상자 위에서 점프해도 못 올라감
      const maxRise = (this.onGround || this.coyote > 0) ? MOVE.stepHeight : 0.12;
      let top = -Infinity;
      for (const c of hits) top = Math.max(top, c.max[1]);
      const rise = top - p[1];
      if (rise > 0 && rise <= maxRise && this.free(np[0], top + EPS * 2, np[2], h)) {
        p[axis] = np[axis];
        p[1] = top + EPS * 2;
        this.stepOffset -= rise;
        if (this.stepOffset < -0.6) this.stepOffset = -0.6;
        return;
      }
    }
    // 막혔으면 상자 면에 딱 붙인다
    let lim = d > 0 ? Infinity : -Infinity;
    for (const c of hits) {
      if (d > 0) lim = Math.min(lim, c.min[axis] - r - EPS);
      else lim = Math.max(lim, c.max[axis] + r + EPS);
    }
    if (d > 0) p[axis] = Math.max(p[axis], Math.min(np[axis], lim));
    else p[axis] = Math.min(p[axis], Math.max(np[axis], lim));
    // 계산 오차로 벽 안에 있으면 그대로 둔다(아래 안전장치가 처리)
    this.vel[axis] = 0;
  }

  moveV(d) {
    const p = this.pos, h = this.height;
    const ny = p[1] + d;
    const hits = this.overlaps(p[0], ny, p[2], h);
    if (!hits.length) { p[1] = ny; return false; }
    if (d < 0) {
      let top = -Infinity;
      for (const c of hits) top = Math.max(top, c.max[1]);
      p[1] = Math.min(p[1], top + EPS);
      return true; // 착지
    }
    let bot = Infinity;
    for (const c of hits) bot = Math.min(bot, c.min[1]);
    p[1] = Math.max(p[1], bot - h - EPS);
    this.vel[1] = 0;
    return false;
  }

  // 혹시 상자 안에 끼었을 때 가장 가까운 바깥으로 밀어낸다
  unstick() {
    const p = this.pos;
    for (let iter = 0; iter < 4; iter++) {
      const hits = this.overlaps(p[0], p[1], p[2], this.height);
      if (!hits.length) return;
      const c = hits[0], r = BODY.radius;
      const opts = [
        [0, c.min[0] - r - EPS - p[0]], [0, c.max[0] + r + EPS - p[0]],
        [2, c.min[2] - r - EPS - p[2]], [2, c.max[2] + r + EPS - p[2]],
        [1, c.max[1] + EPS - p[1]],
      ];
      opts.sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
      for (const [ax, dd] of opts) {
        const np = [p[0], p[1], p[2]]; np[ax] += dd;
        if (this.free(np[0], np[1], np[2], this.height)) { p[ax] = np[ax]; break; }
      }
      if (iter === 3) { const top = c.max[1]; p[1] = top + EPS; }
    }
  }

  toggleCrouch() {
    if (this.crouching) {
      if (this.free(this.pos[0], this.pos[1], this.pos[2], BODY.height)) {
        this.crouching = false; this.height = BODY.height;
      } else return false; // 머리 위가 막힘
    } else {
      this.crouching = true; this.height = BODY.crouchHeight;
    }
    return true;
  }

  // input: {fwd, side, jump, sprint}  (fwd/side: -1..1)
  tick(dt, input) {
    this.events.length = 0;
    this.prev[0] = this.pos[0]; this.prev[1] = this.pos[1]; this.prev[2] = this.pos[2];

    // 이동 방향
    let fx = input.fwd || 0, sx = input.side || 0;
    const len = Math.hypot(fx, sx);
    if (len > 1) { fx /= len; sx /= len; }
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // 앞 = (-sin, -cos), 오른쪽 = (cos, -sin)
    const wx = -sin * fx + cos * sx;
    const wz = -cos * fx - sin * sx;

    this.sprinting = input.sprint && fx > 0.5 && !this.crouching && !this.ads && this.onGround !== null;
    let speed = MOVE.walkSpeed * this.speedMul;
    if (this.sprinting) speed *= MOVE.sprintMul;
    else if (this.crouching) speed *= MOVE.crouchMul;
    else if (this.ads) speed *= MOVE.adsMul;
    if (input.speedMul) speed *= input.speedMul;

    if (this.landSlow > 0) { speed *= 0.65; this.landSlow -= dt; }
    this.wishSpeed = speed;
    const v = this.vel;
    if (this.onGround) {
      // 마찰: 빠를수록 비례해서, 느릴 때는 일정하게 줄여 딱 멈춘다
      const sp = Math.hypot(v[0], v[2]);
      let spF = 0;
      if (sp > 0) {
        const drop = Math.max(sp, MOVE.stopSpeed) * MOVE.friction * dt;
        const ns = Math.max(0, sp - drop) / sp;
        v[0] *= ns; v[2] *= ns;
        spF = sp * ns;
      }
      // 가속: 원하는 방향의 속도가 목표에 모자란 만큼만 채운다
      if (len > 0.01) {
        const cur = v[0] * wx + v[2] * wz;
        const add = speed - cur;
        if (add > 0) {
          const as = Math.min(MOVE.groundAccel * speed * dt, add);
          v[0] += wx * as; v[2] += wz * as;
        }
        // 옆으로 비틀며 가속해도 최고 속도를 넘지 않게 (연속 점프로 빨라지는 것 방지)
        const lim = Math.max(speed, spF), h2 = Math.hypot(v[0], v[2]);
        if (h2 > lim) { v[0] *= lim / h2; v[2] *= lim / h2; }
      }
    } else if (len > 0.01) {
      // 공중: 방향은 바꿀 수 있지만 뛰기 전 속도(또는 걷기 속도)보다 빨라지지 않는다
      const cur = v[0] * wx + v[2] * wz;
      const add = speed - cur;
      if (add > 0) {
        const as = Math.min(MOVE.airAccel * dt, add);
        v[0] += wx * as; v[2] += wz * as;
      }
      const cap = Math.max(this.takeoffSpeed || 0, speed);
      const hs = Math.hypot(v[0], v[2]);
      if (hs > cap) { v[0] *= cap / hs; v[2] *= cap / hs; }
    }

    // 점프 (살짝 일찍 눌러도, 발판에서 막 떨어진 직후에도 뛰어지게)
    if (input.jump && !this.jumpHeld) this.jumpBuffer = 0.12; else this.jumpBuffer -= dt;
    if (input.jump && this.onGround && this.jumpHeld) this.jumpBuffer = 0.12; // 누르고 있으면 착지하자마자 다시 뜀
    this.jumpHeld = !!input.jump;
    if (this.onGround) this.coyote = 0.08; else this.coyote -= dt;
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      // 계산 간격(1/60초) 오차를 보정해 정확히 1.2m 뜨게
      v[1] = Math.sqrt(2 * MOVE.gravity * MOVE.jumpHeight) + MOVE.gravity * dt * 0.5;
      this.onGround = false; this.coyote = 0; this.jumpBuffer = 0;
      this.takeoffSpeed = Math.hypot(v[0], v[2]);
      this.events.push('jump');
    }

    v[1] -= MOVE.gravity * (v[1] < 0 ? MOVE.fallGravityMul : 1) * dt;
    if (v[1] < -MOVE.maxFall) v[1] = -MOVE.maxFall;
    const wasGround = this.onGround;
    const fallSpeed = -v[1];

    // 빠르게 움직여도 벽을 뚫지 않게 0.1m 이하로 나눠서 이동
    const dx = this.vel[0] * dt, dy = this.vel[1] * dt, dz = this.vel[2] * dt;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / 0.1));
    let landed = false;
    const x0 = this.pos[0], z0 = this.pos[2];
    for (let i = 0; i < n; i++) {
      this.moveH(0, dx / n);
      this.moveH(2, dz / n);
      if (this.moveV(dy / n)) landed = true;
    }
    if (landed) {
      if (!wasGround && fallSpeed > 4) {
        // 착지: 화면이 살짝 눌렸다가 스프링처럼 돌아온다
        this.landVel += Math.min(2.6, fallSpeed * 0.2);
        this.events.push('land');
        if (fallSpeed > MOVE.hardLanding) this.landSlow = 0.18;
      }
      this.onGround = true;
      this.vel[1] = 0;
    } else {
      this.onGround = false;
      if (wasGround) this.takeoffSpeed = Math.hypot(this.vel[0], this.vel[2]); // 걸어서 떨어질 때
      // 계단 내려갈 때 바닥에 붙이기
      if (wasGround && this.vel[1] <= 0) {
        for (let drop = 0.05; drop <= MOVE.stepHeight + 0.001; drop += 0.05) {
          if (!this.free(this.pos[0], this.pos[1] - drop, this.pos[2], this.height)) {
            // 바로 위까지 내린다
            let lo = this.pos[1] - drop, hi = this.pos[1] - drop + 0.05;
            for (let j = 0; j < 6; j++) { const m = (lo + hi) / 2; if (this.free(this.pos[0], m, this.pos[2], this.height)) hi = m; else lo = m; }
            const fall = this.pos[1] - hi;
            this.pos[1] = hi; this.stepOffset += fall;
            if (this.stepOffset > 0.6) this.stepOffset = 0.6;
            this.onGround = true; this.vel[1] = 0;
            break;
          }
        }
      }
    }
    this.unstick();
    if (this.pos[1] < -5) { this.pos[1] = 0.1; this.vel[1] = 0; } // 맵 밖 안전장치

    // 눈 높이·화면 효과
    const eyeT = this.crouching ? BODY.crouchEye : BODY.eye;
    this.eye += (eyeT - this.eye) * (1 - Math.exp(-14 * dt));
    this.stepOffset *= Math.exp(-14 * dt);
    // 착지 스프링 (눌림 → 복귀)
    this.landVel -= (this.landDip * 160 + this.landVel * 16) * dt;
    this.landDip += this.landVel * dt;
    if (this.landDip < 0) { this.landDip = 0; if (this.landVel < 0) this.landVel = 0; }

    const moved = Math.hypot(this.pos[0] - x0, this.pos[2] - z0);
    const hs = Math.hypot(this.vel[0], this.vel[2]);
    this.moving = this.onGround ? Math.min(1, hs / (MOVE.walkSpeed * 0.9)) : 0;
    this.hSpeed = hs;
    // 걸음: 발소리와 화면 흔들림을 같은 박자로
    if (this.onGround && hs > 0.5) {
      this.stepDist += moved;
      const stride = this.sprinting ? 2.6 : this.crouching ? 1.4 : 2.1;
      this.stepPhase = this.stepDist / stride;
      if (this.stepDist > stride) { this.stepDist -= stride; if (!this.crouching) this.events.push('step'); }
    }
  }
}
