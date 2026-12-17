// 호스트(방장) 전용: 체력·점수·부활·경기 진행. 화면과 상관없는 순수 규칙이라 따로 시험할 수 있다.
// io.send(type, data, to?) — to 가 없으면 모두(호스트 자신 포함)에게
// io.posOf(id) → [x,y,z] | null, io.spawns → [{x,z}, ...], io.now() → ms
import { WEAPONS, falloffMul } from './weapons.js';

export const RESPAWN_MS = 3000;
export const PROTECT_MS = 2000;
export const COUNTDOWN_MS = 3000;
export const RESULT_MS = 10000;
export const TARGETS = [10, 25, 40];
export const TIMES = [5, 8, 10, 15];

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

  addPlayer(id, nick, maxHp = 100) {
    let p = this.players.get(id);
    if (p) { p.nick = nick; return p; }
    p = { id, nick, maxHp, hp: maxHp, alive: true, k: 0, d: 0, h: 0, streak: 0, best: 0, ready: false, protectUntil: 0, respawnAt: 0, lastShot: -1, lastShotT: -1e9, joined: this.now() };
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

  // 부활 지점: 가장 가까운 상대가 가장 먼 곳 (위쪽 3곳 중 무작위로 살짝 섞음)
  pickSpawn(id, used = []) {
    const S = this.io.spawns;
    const others = [];
    for (const p of this.players.values()) {
      if (p.id === id || !p.alive) continue;
      const pos = this.io.posOf(p.id);
      if (pos) others.push(pos);
    }
    for (const i of used) others.push([S[i].x, 0, S[i].z]);
    const score = S.map((s, i) => {
      let m = 1e9;
      for (const o of others) m = Math.min(m, Math.hypot(o[0] - s.x, o[2] - s.z));
      return { i, m };
    }).sort((a, b) => b.m - a.m);
    if (!others.length) return score[Math.floor(Math.random() * score.length)].i;
    const top = score.slice(0, 3).filter((x) => x.m > score[0].m - 12);
    return top[Math.floor(Math.random() * top.length)].i;
  }

  spawn(p, protect = true, used) {
    const idx = this.pickSpawn(p.id, used);
    if (used) used.push(idx);
    p.alive = true; p.hp = p.maxHp; p.respawnAt = 0;
    p.protectUntil = protect ? this.now() + PROTECT_MS : 0;
    this.io.send('spawn', { v: p.id, p: idx, pr: protect ? PROTECT_MS : 0 });
  }

  // 그 사람이 총을 쏘면 부활 보호가 바로 풀림
  onShot(id) { const p = this.players.get(id); if (p) p.protectUntil = 0; }

  // hit: {v 맞은 사람, part 'head'|'body', dist, w 무기, s 발사 번호, t 쏜 쪽 시각(ms)}
  onHit(shooterId, hit) {
    const A = this.players.get(shooterId), V = this.players.get(hit && hit.v);
    const def = hit && WEAPONS[hit.w];
    if (!A || !V || !def || A === V) { this.rejected.other++; return false; }
    if (this.phase !== 'play') { this.rejected.phase++; return false; }
    if (!A.alive || !V.alive) { this.rejected.dead++; return false; }
    if (V.protectUntil > this.now()) { this.rejected.protect++; return false; }
    const dist = Number(hit.dist);
    if (!(dist >= 0) || dist > (def.range || 300)) { this.rejected.range++; return false; }
    // 연사 간격 검사 (같은 발사 번호의 여러 명중 = 산탄은 허용)
    const s = hit.s | 0, t = Number(hit.t) || 0;
    if (s !== A.lastShot) {
      const minGap = (60000 / def.rpm) * 0.9;
      if (A.lastShot >= 0 && t - A.lastShotT < minGap) { this.rejected.rate++; return false; }
      A.lastShot = s; A.lastShotT = t;
    }
    const head = hit.part === 'head';
    const dmg = Math.round((head ? def.head : def.body) * falloffMul(def, dist));
    if (head) A.h++;
    V.hp = Math.max(0, V.hp - dmg);
    this.io.send('hp', { v: V.id, hp: V.hp, a: A.id, d: dmg, h: head ? 1 : 0 });
    if (V.hp <= 0) this.kill(A, V, def, head);
    return true;
  }

  kill(A, V, def, head) {
    V.alive = false; V.d++; V.streak = 0;
    V.respawnAt = this.now() + RESPAWN_MS;
    A.k++; A.streak++; A.best = Math.max(A.best, A.streak);
    this.io.send('kill', { k: A.id, v: V.id, w: def.name, h: head ? 1 : 0, s: A.streak });
    this.broadcast(true);
    if (A.k >= this.cfg.target) this.finish();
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
