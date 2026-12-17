// 호스트(방장) 전용: 체력·점수·부활·경기 진행. 화면과 상관없는 순수 규칙이라 따로 시험할 수 있다.
// io.send(type, data, to?) — to 가 없으면 모두(호스트 자신 포함)에게
// io.posOf(id) → [x,y,z] | null, io.spawns → [{x,y,z}, ...], io.now() → ms
// io.visible(a, b) → a(눈 위치)에서 b가 보이면 true (없으면 보이는지 따지지 않음)
import { WEAPONS, falloffMul } from './weapons.js';
import { CLASSES, cleanLoadout, slotsOf } from './classes.js';

export const RESPAWN_MS = 3000;
export const PROTECT_MS = 2000;
export const COUNTDOWN_MS = 3000;
export const RESULT_MS = 10000;
export const TARGETS = [10, 25, 40];
export const TIMES = [5, 8, 10, 15];
export const SAFE_DIST = 20;      // 부활 지점 20m 안에 적이 없어야 함
export const FALL_CREDIT_MS = 3000; // 맞고 3초 안에 바다에 떨어지면 때린 사람의 킬

export class HostMatch {
  constructor(io) {
    this.io = io;
    this.players = new Map();
    this.cfg = { target: 25, time: 8 };
    this.phase = 'lobby';
    this.phaseEnd = 0;
    this.lastBroadcast = 0;
    this.result = null;
    this.rejected = { dead: 0, rate: 0, range: 0, protect: 0, phase: 0, other: 0 };
  }

  now() { return this.io.now(); }

  addPlayer(id, nick, loadout) {
    let p = this.players.get(id);
    if (p) { p.nick = nick; return p; }
    const lo = cleanLoadout(loadout);
    const maxHp = CLASSES[lo.c].hp;
    p = { id, nick, lo, nextLo: null, shotHits: 0, maxHp, hp: maxHp, alive: true, k: 0, d: 0, h: 0, streak: 0, best: 0, ready: false, protectUntil: 0, respawnAt: 0, lastShot: -1, lastShotT: -1e9, joined: this.now() };
    this.players.set(id, p);
    // 경기 중에 들어오면 바로 부활해서 참여
    if (this.phase === 'play' || this.phase === 'countdown') this.spawn(p, this.phase === 'play');
    this.broadcast();
    return p;
  }

  removePlayer(id) {
    this.players.delete(id);
    if (this.phase === 'play' && this.players.size < 2) this.finish('혼자 남아서 경기가 끝났어요');
    this.broadcast();
  }

  // 클래스·무기 바꾸기. 대기실·결과 화면에서는 바로, 경기 중에는 다음 부활 때 적용
  setLoadout(id, loadout) {
    const p = this.players.get(id);
    if (!p) return;
    const lo = cleanLoadout(loadout);
    if (this.phase === 'play' || this.phase === 'countdown') { p.nextLo = lo; return; }
    this.applyLoadout(p, lo);
    if (p.alive) p.hp = p.maxHp;
    this.io.send('lo', { v: p.id, lo, mh: p.maxHp, hp: p.hp });
  }
  applyLoadout(p, lo) {
    p.lo = lo; p.nextLo = null;
    p.maxHp = CLASSES[lo.c].hp;
  }

  setNick(id, nick) { const p = this.players.get(id); if (p) { p.nick = nick; this.broadcast(); } }
  setReady(id, on) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby') return;
    p.ready = !!on;
    this.broadcast();
  }
  setCfg(c) {
    if (this.phase !== 'lobby') return;
    if (TARGETS.includes(c.target)) this.cfg.target = c.target;
    if (TIMES.includes(c.time)) this.cfg.time = c.time;
    this.broadcast();
  }

  // 호스트 자신은 준비 없이도 시작할 수 있고, 나머지는 모두 준비해야 함
  canStart(hostId) {
    if (this.phase !== 'lobby' || this.players.size < 2) return false;
    for (const p of this.players.values()) if (p.id !== hostId && !p.ready) return false;
    return true;
  }

  start() {
    if (this.phase !== 'lobby' || this.players.size < 2) return false;
    this.phase = 'countdown';
    this.phaseEnd = this.now() + COUNTDOWN_MS;
    this.result = null;
    const used = [];
    for (const p of this.players.values()) {
      Object.assign(p, { k: 0, d: 0, h: 0, streak: 0, best: 0, lastShot: -1, lastShotT: -1e9 });
      this.spawn(p, false, used);
    }
    this.broadcast(true);
    return true;
  }

  // 부활 지점 (계획서 8장): 24곳 중 ① 적이 20m 안에 없고 ② 적의 눈에 안 보이는 곳을 추려 무작위로.
  // 그런 곳이 없으면 가장 가까운 적이 가장 먼 곳. 경기 시작 때 이미 고른 자리도 '적'으로 친다
  pickSpawn(id, used = []) {
    const S = this.io.spawns;
    const others = [];
    for (const p of this.players.values()) {
      if (p.id === id || !p.alive) continue;
      const pos = this.io.posOf(p.id);
      if (pos) others.push(pos);
    }
    for (const i of used) others.push([S[i].x, S[i].y || 0, S[i].z]);
    if (!others.length) return Math.floor(Math.random() * S.length);
    const vis = this.io.visible;
    const near = S.map((s) => {
      let m = 1e9;
      for (const o of others) m = Math.min(m, Math.hypot(o[0] - s.x, (o[1] || 0) - (s.y || 0), o[2] - s.z));
      return m;
    });
    const ok = [];
    S.forEach((s, i) => {
      if (used.includes(i) || near[i] < SAFE_DIST) return;
      if (vis) {
        const head = [s.x, (s.y || 0) + 1.6, s.z];
        for (const o of others) if (vis([o[0], (o[1] || 0) + 1.6, o[2]], head)) return;
      }
      ok.push(i);
    });
    if (ok.length) return ok[Math.floor(Math.random() * ok.length)];
    let best = 0;
    for (let i = 1; i < S.length; i++) if (near[i] > near[best]) best = i;
    return best;
  }

  spawn(p, protect = true, used) {
    const idx = this.pickSpawn(p.id, used);
    if (used) used.push(idx);
    if (p.nextLo) this.applyLoadout(p, p.nextLo);
    p.alive = true; p.hp = p.maxHp; p.respawnAt = 0; p.lastHitBy = null;
    p.protectUntil = protect ? this.now() + PROTECT_MS : 0;
    this.io.send('spawn', { v: p.id, p: idx, pr: protect ? PROTECT_MS : 0, mh: p.maxHp, lo: p.lo });
  }

  // 그 사람이 총을 쏘면 부활 보호가 바로 풀림
  onShot(id) { const p = this.players.get(id); if (p) p.protectUntil = 0; }

  // hit: {v 맞은 사람, part 'head'|'body', dist, w 무기, s 발사 번호, t 쏜 쪽 시각(ms)}
  onHit(shooterId, hit) {
    const A = this.players.get(shooterId), V = this.players.get(hit && hit.v);
    const def = hit && WEAPONS[hit.w];
    if (!A || !V || !def || A === V) { this.rejected.other++; return false; }
    if (!slotsOf(A.lo).includes(hit.w)) { this.rejected.weapon = (this.rejected.weapon || 0) + 1; return false; }
    if (this.phase !== 'play') { this.rejected.phase++; return false; }
    if (!A.alive || !V.alive) { this.rejected.dead++; return false; }
    if (V.protectUntil > this.now()) { this.rejected.protect++; return false; }
    const dist = Number(hit.dist);
    if (!(dist >= 0) || dist > (def.melee ? def.range + 0.6 : def.range || 300)) { this.rejected.range++; return false; }
    // 연사 간격 검사 (같은 발사 번호의 여러 명중 = 산탄은 허용)
    const s = hit.s | 0, t = Number(hit.t) || 0;
    if (s !== A.lastShot) {
      const minGap = (60000 / def.rpm) * 0.9;
      if (A.lastShot >= 0 && t - A.lastShotT < minGap) { this.rejected.rate++; return false; }
      A.lastShot = s; A.lastShotT = t; A.shotHits = 0;
    }
    // 산탄: 한 발에 맞을 수 있는 알 수는 pellets 까지
    if (++A.shotHits > def.pellets) { this.rejected.rate++; return false; }
    const head = hit.part === 'head';
    const dmg = Math.round((head ? def.head : def.body) * falloffMul(def, dist));
    if (head) A.h++;
    V.hp = Math.max(0, V.hp - dmg);
    V.lastHitBy = A.id; V.lastHitAt = this.now(); V.lastHitW = def.name;
    this.io.send('hp', { v: V.id, hp: V.hp, a: A.id, d: dmg, h: head ? 1 : 0 });
    if (V.hp <= 0) this.kill(A, V, def, head);
    return true;
  }

  kill(A, V, def, head, fell = false) {
    V.alive = false; V.d++; V.streak = 0; V.hp = 0;
    V.respawnAt = this.now() + RESPAWN_MS;
    A.k++; A.streak++; A.best = Math.max(A.best, A.streak);
    const msg = { k: A.id, v: V.id, w: def.name, h: head ? 1 : 0, s: A.streak };
    if (fell) msg.f = 1;
    this.io.send('kill', msg);
    this.broadcast(true);
    if (A.k >= this.cfg.target) this.finish();
  }

  // 바다에 떨어짐: 죽은 것으로 치고 데스 1. 맞은 지 3초 안이면 때린 사람의 킬.
  // 대기실에서는 점수 없이 다시 부활만 한다
  onFell(id) {
    const V = this.players.get(id);
    if (!V) return false;
    if (this.phase === 'lobby') { this.spawn(V, false); return true; }
    if (this.phase !== 'play' || !V.alive) return false;
    const A = V.lastHitBy && this.players.get(V.lastHitBy);
    if (A && A !== V && this.now() - V.lastHitAt <= FALL_CREDIT_MS) {
      this.kill(A, V, { name: V.lastHitW || '' }, false, true);
      return true;
    }
    V.alive = false; V.d++; V.streak = 0; V.hp = 0;
    V.respawnAt = this.now() + RESPAWN_MS;
    this.io.send('kill', { k: null, v: V.id, w: '', h: 0, s: 0, f: 1 });
    this.broadcast(true);
    return true;
  }

  ranking() {
    return [...this.players.values()].sort((a, b) => b.k - a.k || a.d - b.d || b.h - a.h || a.joined - b.joined);
  }

  finish(reason = '') {
    if (this.phase !== 'play') return;
    const r = this.ranking();
    const best = (key) => r.reduce((m, p) => (p[key] > (m ? m[key] : 0) ? p : m), null);
    const mvp = r[0], head = best('h'), streak = best('best');
    this.result = {
      reason,
      win: mvp ? mvp.id : null,
      mvp: mvp ? [mvp.id, mvp.k] : null,
      head: head ? [head.id, head.h] : null,
      streak: streak ? [streak.id, streak.best] : null,
    };
    this.phase = 'result';
    this.phaseEnd = this.now() + RESULT_MS;
    this.broadcast(true);
  }

  tick() {
    const t = this.now();
    if (this.phase === 'countdown' && t >= this.phaseEnd) {
      this.phase = 'play';
      this.phaseEnd = t + this.cfg.time * 60000;
      for (const p of this.players.values()) p.protectUntil = 0;
      this.broadcast(true);
    } else if (this.phase === 'play') {
      for (const p of this.players.values()) if (!p.alive && p.respawnAt && t >= p.respawnAt) this.spawn(p, true);
      if (t >= this.phaseEnd) this.finish('시간 종료');
    } else if (this.phase === 'result' && t >= this.phaseEnd) {
      this.phase = 'lobby';
      this.result = null;
      for (const p of this.players.values()) { p.ready = false; if (!p.alive) this.spawn(p, false); }
      this.broadcast(true);
    }
    if (t - this.lastBroadcast > 1000) this.broadcast();
  }

  // 경기 상태 알림 (바뀔 때 + 1초마다). 남은 시간은 시계 차이 걱정 없게 "남은 ms" 로 보냄
  broadcast() {
    this.lastBroadcast = this.now();
    this.io.send('match', {
      ph: this.phase,
      left: this.phaseEnd ? Math.max(0, this.phaseEnd - this.now()) : 0,
      cfg: this.cfg,
      list: [...this.players.values()].map((p) => [p.id, p.nick, p.k, p.d, p.h, p.alive ? 1 : 0, p.ready ? 1 : 0]),
      res: this.result,
    });
  }
}
