// 사격: 연사 속도, 탄 퍼짐, 반동, 재장전, 명중 판정
import { falloffMul } from './weapons.js';
import { MOVE } from './config.js';
import { hitTargets } from './targets.js';

const DEG = Math.PI / 180;

export class Gun {
  constructor(def) {
    this.def = def;
    this.ammo = def.mag;
    this.reloadT = -1;        // 재장전 진행 시간 (-1 = 안 함)
    this.nextFire = 0;
    this.bloom = 0;
    this.recoilP = 0;         // 화면 반동 (도)
    this.recoilY = 0;
    this.shotIndex = 0;
    this.lastShot = -10;
    this.driftSign = Math.random() < 0.5 ? -1 : 1;
    this.autoReloadAt = -1;
    this.sounds = [];         // 재장전 효과음 예약
  }

  get reloading() { return this.reloadT >= 0; }
  get reloadProgress() { return this.reloadT >= 0 ? Math.min(1, this.reloadT / this.def.reload) : -1; }

  startReload() {
    if (this.reloading || this.ammo >= this.def.mag) return false;
    this.reloadT = 0;
    this.sounds = [[0.18, 'magOut'], [0.56, 'magIn'], [0.84, 'bolt']];
    return true;
  }

  // 현재 탄 퍼짐 (도)
  spread(st) {
    const s = this.def.spread;
    let v = s.hip + (s.ads - s.hip) * st.ads;
    // 공중에서는 이동 속도 때문에 퍼지는 몫을 30%만 (점프 중에도 조준점이 작게 유지됨)
    v += s.move * Math.min(1.4, st.hSpeed / MOVE.walkSpeed) * (1 - st.ads * 0.85) * (st.onGround ? 1 : 0.3);
    if (!st.onGround) v += s.air * (1 - st.ads * 0.7);
    if (st.crouch) v *= s.crouchMul;
    // 점프대로 날아가는 중: 쏠 수는 있지만 탄이 크게 퍼진다
    if (st.launched) v += 5 * (1 - st.ads * 0.4);
    v += this.bloom * (1 - st.ads * 0.5);
    return v;
  }

  // 매 프레임: 발사할 탄 수를 돌려준다
  update(dt, now, st, play) {
    const def = this.def;
    this.bloom = Math.max(0, this.bloom - def.spread.bloomDecay * dt);
    // 쏘지 않으면 반동이 원래 자리로 돌아온다
    if (now - this.lastShot > 0.11) {
      const k = Math.exp(-def.recoil.recover * dt);
      this.recoilP *= k; this.recoilY *= k;
      if (now - this.lastShot > 0.35) this.shotIndex = 0;
    }
    if (this.reloadT >= 0) {
      this.reloadT += dt;
      const p = this.reloadT / def.reload;
      while (this.sounds.length && p >= this.sounds[0][0]) play(this.sounds.shift()[1]);
      if (this.reloadT >= def.reload) { this.reloadT = -1; this.ammo = def.mag; }
    }
    if (this.autoReloadAt > 0 && now >= this.autoReloadAt) { this.autoReloadAt = -1; this.startReload(); }

    let shots = 0;
    const canFire = st.trigger && !st.sprinting && st.sprintRecover <= 0 && this.reloadT < 0;
    if (st.triggerPressed && this.ammo === 0 && this.reloadT < 0) { play('emptyClick'); this.startReload(); }
    if (canFire && this.ammo > 0) {
      const iv = 60 / def.rpm;
      if (this.nextFire < now - iv) this.nextFire = now;
      if (!def.auto && !st.triggerPressed) return 0;
      while (now >= this.nextFire && this.ammo > 0) {
        this.nextFire += iv;
        this.ammo--; shots++;
        this.kick(st);
        if (!def.auto) break;
      }
      if (this.ammo === 0) this.autoReloadAt = now + 0.3;
    }
    return shots;
  }

  kick(st) {
    const r = this.def.recoil, s = this.def.spread;
    let m = 1;
    if (st.ads > 0.5) m *= r.adsMul;
    if (st.crouch) m *= r.crouchMul;
    const i = this.shotIndex++;
    // 처음 몇 발은 위로, 이후엔 한쪽으로 흐른다
    const up = (r.up + (Math.random() - 0.5) * 2 * r.upVar) * (i < 3 ? 1.15 : 1) * m;
    if (i === 8) this.driftSign = Math.random() < 0.5 ? -1 : 1;
    const side = ((Math.random() - 0.5) * 2 * r.side + (i > 6 ? this.driftSign * r.side * 0.55 : 0)) * m;
    this.recoilP = Math.min(6, this.recoilP + up);
    this.recoilY = Math.max(-4, Math.min(4, this.recoilY + side));
    this.bloom = Math.min(s.bloomMax, this.bloom + s.bloom);
    this.lastShot = performance.now() / 1000;
  }
}

// 한 발 쏘기. 결과를 돌려준다.
export function traceShot(world, targets, origin, dir, def) {
  const wh = world.raycast(origin, dir, 300);
  const maxT = wh ? wh.t : 300;
  const th = hitTargets(targets, origin, dir, maxT);
  if (th) {
    const dist = th.t;
    const base = th.part === 'head' ? def.head : def.body;
    const dmg = Math.round(base * falloffMul(def, dist));
    const point = [origin[0] + dir[0] * dist, origin[1] + dir[1] * dist, origin[2] + dir[2] * dist];
    return { kind: 'target', target: th.target, part: th.part, dmg, dist, point };
  }
  if (wh) return { kind: 'world', point: wh.point, normal: wh.normal, sound: wh.sound, dist: wh.t };
  return { kind: 'none', point: [origin[0] + dir[0] * 300, origin[1] + dir[1] * 300, origin[2] + dir[2] * 300], dist: 300 };
}

// 원뿔 안에서 무작위 방향 (spreadDeg = 반지름 각)
export function spreadDir(fwd, right, up, spreadDeg) {
  const r = Math.tan(spreadDeg * DEG) * Math.sqrt(Math.random());
  const a = Math.random() * Math.PI * 2;
  const x = Math.cos(a) * r, y = Math.sin(a) * r;
  const d = [fwd[0] + right[0] * x + up[0] * y, fwd[1] + right[1] * x + up[1] * y, fwd[2] + right[2] * x + up[2] * y];
  const l = Math.hypot(d[0], d[1], d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
}
