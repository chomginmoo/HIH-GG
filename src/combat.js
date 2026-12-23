// 사격: 연사 속도, 탄 퍼짐, 반동, 재장전, 명중 판정
import { falloffMul } from './weapons.js';
import { MOVE } from './config.js';
import { hitTargets } from './targets.js';

const DEG = Math.PI / 180;

export class Gun {
  static instantReload = false; // 역전 버프 (main.js 가 켬)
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
    this.burstLeft = 0;       // 점사: 이번 점사에 남은 발수
    this.drawT = 0;           // 꺼내는 중 남은 시간
    this.swingT = -1;         // 칼: 휘두른 뒤 지난 시간
    this.cycleAt = -1;
    this.pairN = 0;           // 두 발씩 쏘는 총: 이번 짝에서 쏜 발수
  }

  get melee() { return !!this.def.melee; }
  get reloading() { return this.reloadT >= 0; }
  // 산탄총(한 발씩)은 탄창이 얼마나 찼는지, 나머지는 재장전 진행률
  get reloadProgress() {
    if (this.reloadT < 0) return -1;
    if (this.def.reloadEach) return Math.min(0.999, (this.ammo + this.reloadT / this.def.reloadEach) / this.def.mag);
    return Math.min(1, this.reloadT / this.def.reload);
  }

  // 꺼낼 때: 재장전은 처음부터 다시, 점사는 끊김
  equip() {
    this.drawT = this.def.draw;
    this.reloadT = -1; this.sounds = []; this.burstLeft = 0; this.autoReloadAt = -1; this.cycleAt = -1;
    this.recoilP = 0; this.recoilY = 0; this.bloom = 0;
  }

  startReload() {
    const d = this.def;
    if (this.melee || this.reloading || this.ammo >= d.mag || this.drawT > 0) return false;
    // 역전 버프: 장전 시간 없이 바로 가득 (볼트·펌프질은 그대로)
    if (Gun.instantReload && !d.reloadEach) { this.ammo = d.mag; this.burstLeft = 0; this.pairN = 0; this.autoReloadAt = -1; Gun.onInstant && Gun.onInstant(); return true; }
    this.reloadT = 0;
    this.burstLeft = 0; this.pairN = 0;
    this.sounds = d.reloadEach ? [] : [[0.18, 'magOut'], [0.56, 'magIn'], [0.84, d.scope || d.cls === 'secondary' ? 'slide' : 'bolt']];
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

  // 산탄 한 알이 퍼지는 각 (조준하면 조금 좁게)
  pelletSpread(st) { return this.def.pelletSpread * (1 - st.ads * 0.25); }

  // 매 프레임: 발사할 탄 수(칼은 휘두른 횟수)를 돌려준다
  update(dt, now, st, play) {
    const def = this.def;
    this.bloom = Math.max(0, this.bloom - def.spread.bloomDecay * dt);
    if (this.drawT > 0) this.drawT -= dt;
    if (this.swingT >= 0) { this.swingT += dt; if (this.swingT > 0.5) this.swingT = -1; }
    // 쏘지 않으면 반동이 원래 자리로 돌아온다
    if (now - this.lastShot > 0.11) {
      const k = Math.exp(-def.recoil.recover * dt);
      this.recoilP *= k; this.recoilY *= k;
      if (now - this.lastShot > 0.35) this.shotIndex = 0;
    }
    if (this.reloadT >= 0) {
      this.reloadT += dt;
      if (def.reloadEach) {
        // 한 발씩: 넣을 때마다 1발, 다 차면 끝 (중간에 쏘면 멈춤)
        if (this.reloadT >= def.reloadEach) {
          this.reloadT -= def.reloadEach; this.ammo++; play('shell');
          if (this.ammo >= def.mag) { this.reloadT = -1; play('pump'); }
        }
      } else {
        const p = this.reloadT / def.reload;
        while (this.sounds.length && p >= this.sounds[0][0]) play(this.sounds.shift()[1]);
        if (this.reloadT >= def.reload) { this.reloadT = -1; this.ammo = def.mag; }
      }
    }
    // 볼트·펌프: 쏘고 조금 뒤 "철컥"
    if (this.cycleAt > 0 && now >= this.cycleAt) { this.cycleAt = -1; play(def.cycle); }
    if (this.autoReloadAt > 0 && now >= this.autoReloadAt) { this.autoReloadAt = -1; this.startReload(); }

    const ready = !st.sprinting && st.sprintRecover <= 0 && this.drawT <= 0;
    const iv = 60 / def.rpm;
    // 칼: 누르고 있으면 계속 휘두름
    if (this.melee) {
      if (!(st.trigger && ready)) return 0;
      if (this.nextFire < now - iv) this.nextFire = now;
      if (now < this.nextFire) return 0;
      this.nextFire += iv;
      this.swingT = 0;
      this.lastShot = now;
      return 1;
    }
    // 산탄총은 한 발씩 넣는 중에도 쏠 수 있다 (넣기 멈춤)
    if (st.triggerPressed && def.reloadEach && this.reloading && this.ammo > 0) this.reloadT = -1;
    if (st.triggerPressed && this.ammo === 0 && this.reloadT < 0) { play('emptyClick'); this.startReload(); }
    if (!ready || this.reloadT >= 0) { this.burstLeft = 0; return 0; }

    let shots = 0;
    if (def.burst) {
      // 점사: 누르고 있으면 점사를 이어 쏨. 점사 사이 gap 초
      if (this.burstLeft === 0 && st.trigger && this.ammo > 0 && now >= this.nextFire) { this.burstLeft = Math.min(def.burst.n, this.ammo); this.nextFire = Math.max(this.nextFire, now); }
      while (this.burstLeft > 0 && now >= this.nextFire && this.ammo > 0) {
        this.ammo--; shots++; this.burstLeft--;
        this.kick(st);
        this.nextFire += this.burstLeft > 0 ? iv : def.burst.gap;
      }
      if (this.nextFire < now - def.burst.gap) this.nextFire = now - def.burst.gap;
    } else if (st.trigger && this.ammo > 0) {
      if (this.nextFire < now - iv) this.nextFire = now;
      if (!def.auto && !st.triggerPressed) return 0;
      while (now >= this.nextFire && this.ammo > 0) {
        this.nextFire += iv;
        this.ammo--; shots++;
        this.kick(st);
        // 두 발 쏘면 펌프질하는 동안 못 쏨
        if (def.pair && ++this.pairN >= 2) { this.pairN = 0; this.nextFire = now + def.pair.pump; if (this.ammo > 0) this.cycleAt = now + 0.15; }
        if (!def.auto) break;
      }
    }
    if (shots && def.cycle && !def.pair && this.ammo > 0) this.cycleAt = now + 0.32;
    if (shots && this.ammo === 0) this.autoReloadAt = now + 0.3;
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
    this.recoilP = Math.min(8, this.recoilP + up);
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

// 칼: 앞 2.4m 안. 조금 넓게 봐주려고 가운데와 위·아래·양옆 5줄을 쏴서 맞은 것 중 가장 가까운 것
export function traceMelee(world, targets, origin, fwd, right, up, def) {
  const k = Math.tan(7 * DEG);
  let best = null;
  for (const [a, b] of [[0, 0], [k, 0], [-k, 0], [0, k], [0, -k * 0.6]]) {
    const d = [fwd[0] + right[0] * a + up[0] * b, fwd[1] + right[1] * a + up[1] * b, fwd[2] + right[2] * a + up[2] * b];
    const l = Math.hypot(d[0], d[1], d[2]); d[0] /= l; d[1] /= l; d[2] /= l;
    const wh = world.raycast(origin, d, def.range);
    const th = hitTargets(targets, origin, d, wh ? wh.t : def.range);
    if (th && (!best || best.kind !== 'target' || th.t < best.dist)) {
      best = { kind: 'target', target: th.target, part: th.part, dmg: th.part === 'head' ? def.head : def.body, dist: th.t, point: [origin[0] + d[0] * th.t, origin[1] + d[1] * th.t, origin[2] + d[2] * th.t] };
    } else if (!best && wh && a === 0 && b === 0) best = { kind: 'world', point: wh.point, normal: wh.normal, sound: wh.sound, dist: wh.t };
  }
  return best || { kind: 'none' };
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
