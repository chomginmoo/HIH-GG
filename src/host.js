// 호스트(방장) 전용: 체력·점수·부활·경기 진행. 화면과 상관없는 순수 규칙이라 따로 시험할 수 있다.
// io.send(type, data, to?) — to 가 없으면 모두(호스트 자신 포함)에게
// io.posOf(id) → [x,y,z] | null, io.spawns → [{x,y,z}, ...], io.now() → ms
// io.visible(a, b) → a(눈 위치)에서 b가 보이면 true (없으면 보이는지 따지지 않음)
import { WEAPONS, falloffMul, splashDamage } from './weapons.js';
import { CLASSES, cleanLoadout, slotsOf } from './classes.js';

export const RESPAWN_MS = 3000;
export const PROTECT_MS = 2000;
export const COUNTDOWN_MS = 3000;
export const RESULT_MS = 10000;
export const TARGETS = { ffa: [10, 25, 40], tdm: [30, 50, 75] };
export const TIMES = [5, 8, 10, 15];
export const DEFAULTS = { ffa: { target: 25, time: 8 }, tdm: { target: 50, time: 10 } };
export const TEAM_MAX = 4;        // 팀전은 4대 4까지
export const OVERTIME_MS = 60000; // 팀전 동점이면 연장 1분, 먼저 1킬 하는 팀 승
export const SAFE_DIST = 20;      // 부활 지점 20m 안에 적이 없어야 함 (맵마다 io.safeDist 로 바꿀 수 있음: 마을 15m)
export const MAPS = ['harbor', 'snow']; // 맵 (cfg.map 은 이것 또는 'random')
// 자폭·바다에 빠짐: 이번 목숨에서 마지막으로 때린 사람의 킬 (시간 제한 없음). 때린 사람이 없으면 팀전에서는 상대 팀 점수
export const BUFF_KDA = 0.45;       // 이 이하면 역전 버프
export const BUFF_MIN_D = 5;        // 이번 경기 데스 5 이상, 또는 저장된 전적 데스 5 이상일 때부터 따짐
export const BUFF_DMG = 0.75;       // 역전 버프: 받는 데미지 25% 감소
export const REGEN_DELAY_MS = 6000; // 6초 동안 쏘지도 맞지도 않으면
export const REGEN_PER_S = 8;       // 초당 8씩 회복

const MAX_IN_ROOM = 8;

export class HostMatch {
  constructor(io) {
    this.io = io;
    this.players = new Map();
    this.cfg = { mode: 'ffa', target: 25, time: 8, map: 'harbor' };
    this.mapNow = 'harbor'; // 지금 쓰는 맵 (무작위면 경기 시작 때 고름)
    this.teamK = [0, 0];
    this.overtime = false;
    this.phase = 'lobby';
    this.phaseEnd = 0;
    this.lastBroadcast = 0;
    this.result = null;
    this.rejected = { dead: 0, rate: 0, range: 0, protect: 0, phase: 0, other: 0 };
  }

  now() { return this.io.now(); }

  addPlayer(id, nick, loadout, career) {
    let p = this.players.get(id);
    if (p) { p.nick = nick; if (career) this.setCareer(id, career); return p; }
    if (this.players.size >= MAX_IN_ROOM) return null; // 8명까지 (중계로 들어온 사람도 포함)
    const lo = cleanLoadout(loadout);
    const maxHp = CLASSES[lo.c].hp;
    p = { id, nick, lo, team: this.smallerTeam(), nextLo: null, shotHits: 0, maxHp, hp: maxHp, alive: true, k: 0, d: 0, a: 0, h: 0, streak: 0, best: 0, buff: false, ready: false, protectUntil: 0, respawnAt: 0, lastShot: -1, lastShotT: -1e9, joined: this.now() };
    this.players.set(id, p);
    this.setCareer(id, career, false);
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

  // 클래스·무기 바꾸기. 대기실·결과 화면에서는 바로, 경기 중에는 다음 부활 때 적용.
  // 역전 버프가 있으면 경기 중에도 바로 (체력은 비율 그대로)
  setLoadout(id, loadout) {
    const p = this.players.get(id);
    if (!p) return;
    const lo = cleanLoadout(loadout);
    const inMatch = this.phase === 'play' || this.phase === 'countdown';
    if (inMatch && !(p.buff && p.alive)) { p.nextLo = lo; return; }
    const ratio = p.maxHp ? p.hp / p.maxHp : 1;
    this.applyLoadout(p, lo);
    if (p.alive) p.hp = inMatch ? Math.max(1, Math.round(p.maxHp * ratio)) : p.maxHp;
    this.io.send('lo', { v: p.id, lo, mh: p.maxHp, hp: p.hp });
  }
  // 저장된 내 전적 [킬, 데스] (각자 브라우저에 있음, 방에 들어올 때·경기 끝날 때 받음)
  setCareer(id, c, notify = true) {
    const p = this.players.get(id);
    if (!p) return;
    const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(1e7, Math.floor(v)) : 0);
    p.ck = Array.isArray(c) ? n(c[0]) : 0; p.cd = Array.isArray(c) ? n(c[1]) : 0;
    const was = p.buff;
    this.updateBuff(p);
    if (notify && was !== p.buff) this.broadcast();
  }
  // 역전 버프: ① 이번 경기 데스 5 이상이고 (킬+도움)/데스 ≤ 0.45, 또는 ② 저장된 전적 데스 5 이상이고 킬/데스 ≤ 0.45
  updateBuff(p) {
    const now = p.d >= BUFF_MIN_D && (p.k + p.a) / p.d <= BUFF_KDA;
    const career = (p.cd || 0) >= BUFF_MIN_D && (p.ck || 0) / p.cd <= BUFF_KDA;
    p.buff = now || career;
  }
  // 받는 데미지 (버프면 25% 감소, 최소 1)
  taken(V, dmg) { return V.buff ? Math.max(1, Math.round(dmg * BUFF_DMG)) : dmg; }
  // 때린 기록 (도움 계산·마지막 공격자)
  noteHit(A, V, def) {
    if (A === V) return;
    V.lastHitBy = A.id; V.lastHitAt = this.now(); V.lastHitW = def.name;
    (V.hitters ||= new Set()).add(A.id);
  }
  applyLoadout(p, lo) {
    p.lo = lo; p.nextLo = null;
    p.maxHp = CLASSES[lo.c].hp;
  }

  get tdm() { return this.cfg.mode === 'tdm'; }
  // 사람이 적은 팀 (같으면 빨강). 들어온 순서대로 번갈아 들어가게 됨
  smallerTeam() {
    const n = [0, 0];
    for (const p of this.players.values()) n[p.team]++;
    return n[1] < n[0] ? 1 : 0;
  }
  // 같은 팀이면 true (개인전에서는 늘 false)
  ally(a, b) { return this.tdm && a && b && a !== b && a.team === b.team; }
  // 대기실에서 팀 바꾸기 (상대 팀이 4명이면 안 됨)
  setTeam(id, team) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || (team !== 0 && team !== 1) || p.team === team) return false;
    let n = 0; for (const q of this.players.values()) if (q.team === team) n++;
    if (n >= TEAM_MAX) return false;
    p.team = team;
    this.broadcast();
    return true;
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
    if ((c.mode === 'ffa' || c.mode === 'tdm') && c.mode !== this.cfg.mode) {
      // 모드를 바꾸면 목표·시간은 그 모드 기본값으로
      this.cfg = { mode: c.mode, ...DEFAULTS[c.mode], map: this.cfg.map };
      this.broadcast();
      return;
    }
    if ((MAPS.includes(c.map) || c.map === 'random') && c.map !== this.cfg.map) {
      this.cfg.map = c.map;
      if (c.map !== 'random') this.changeMap(c.map);
      else this.broadcast();
      return;
    }
    if (TARGETS[this.cfg.mode].includes(c.target)) this.cfg.target = c.target;
    if (TIMES.includes(c.time)) this.cfg.time = c.time;
    this.broadcast();
  }

  // 맵 바꾸기 (대기실): 모두 새 맵에서 다시 세움
  changeMap(id) {
    if (!MAPS.includes(id) || id === this.mapNow) { this.broadcast(); return; }
    this.mapNow = id;
    this.io.setMap?.(id);
    this.broadcast();
    for (const p of this.players.values()) this.spawn(p, false);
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
    this.teamK = [0, 0];
    this.overtime = false;
    // 무작위 맵: 시작할 때마다 고름
    if (this.cfg.map === 'random') {
      const id = MAPS[Math.floor(Math.random() * MAPS.length)];
      if (id !== this.mapNow) { this.mapNow = id; this.io.setMap?.(id); }
    }
    this.broadcast(); // 맵이 먼저 바뀌도록 부활보다 앞에 알림
    const used = [];
    for (const p of this.players.values()) {
      Object.assign(p, { k: 0, d: 0, a: 0, h: 0, streak: 0, best: 0, buff: false, lastShot: -1, lastShotT: -1e9 });
      this.updateBuff(p);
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
      if (p.id === id || !p.alive || this.ally(p, this.players.get(id))) continue;
      const pos = this.io.posOf(p.id);
      if (pos) others.push(pos);
    }
    // 경기 시작 때 이미 고른 자리: 개인전은 모두, 팀전은 상대 팀 자리만 피함
    const me = this.players.get(id);
    for (const u of used) if (!this.tdm || !me || u.team !== me.team) others.push([S[u.i].x, S[u.i].y || 0, S[u.i].z]);
    if (!others.length) return Math.floor(Math.random() * S.length);
    const vis = this.io.visible;
    const near = S.map((s) => {
      let m = 1e9;
      for (const o of others) m = Math.min(m, Math.hypot(o[0] - s.x, (o[1] || 0) - (s.y || 0), o[2] - s.z));
      return m;
    });
    const ok = [];
    S.forEach((s, i) => {
      if (used.some((u) => u.i === i) || near[i] < (this.io.safeDist ?? SAFE_DIST)) return;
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
    if (used) used.push({ i: idx, team: p.team });
    if (p.nextLo) this.applyLoadout(p, p.nextLo);
    p.alive = true; p.hp = p.maxHp; p.respawnAt = 0; p.lastHitBy = null; p.hitters = new Set(); p.spawnedAt = this.now();
    p.protectUntil = protect ? this.now() + PROTECT_MS : 0;
    this.io.send('spawn', { v: p.id, p: idx, pr: protect ? PROTECT_MS : 0, mh: p.maxHp, lo: p.lo, m: this.mapNow });
  }

  // 그 사람이 총을 쏘면 부활 보호가 바로 풀림
  onShot(id) { const p = this.players.get(id); if (p) { p.protectUntil = 0; p.lastFireAt = this.now(); } }

  // hit: {v 맞은 사람, part 'head'|'body', dist, w 무기, s 발사 번호, t 쏜 쪽 시각(ms)}
  onHit(shooterId, hit) {
    const A = this.players.get(shooterId), V = this.players.get(hit && hit.v);
    const def = hit && WEAPONS[hit.w];
    if (!A || !V || !def) { this.rejected.other++; return false; }
    if (def.rocket) return this.onRocketHit(A, V, def, hit);
    if (A === V) { this.rejected.other++; return false; }
    if (this.ally(A, V)) { this.rejected.team = (this.rejected.team || 0) + 1; return false; }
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
    const raw = Math.round((head ? def.head : def.body) * falloffMul(def, dist));
    if (raw <= 0) return true; // 데미지 없는 거리 (AWM 20m 안): 맞아도 아무 일 없음
    const dmg = this.taken(V, raw);
    if (head) A.h++;
    V.hp = Math.max(0, V.hp - dmg);
    this.noteHit(A, V, def);
    this.io.send('hp', { v: V.id, hp: V.hp, a: A.id, d: dmg, h: head ? 1 : 0 });
    if (V.hp <= 0) this.kill(A, V, def, head);
    return true;
  }

  // 바주카포: part 'direct'(직격) | 'splash'(폭발, r = 폭발 중심에서 몸까지 거리). 쏜 사람 자신도 맞음.
  // 로켓이 날아가는 동안 쏜 사람이 죽어도 폭발은 그대로 들어감
  onRocketHit(A, V, def, hit) {
    const R = def.rocket;
    if (this.ally(A, V)) { this.rejected.team = (this.rejected.team || 0) + 1; return false; }
    if (!slotsOf(A.lo).includes(hit.w)) { this.rejected.weapon = (this.rejected.weapon || 0) + 1; return false; }
    if (this.phase !== 'play') { this.rejected.phase++; return false; }
    if (!V.alive) { this.rejected.dead++; return false; }
    if (V.protectUntil > this.now()) { this.rejected.protect++; return false; }
    const dist = Number(hit.dist);
    if (!(dist >= 0) || dist > R.speed * R.life + 5) { this.rejected.range++; return false; }
    const direct = hit.part === 'direct';
    const r = Number(hit.r);
    if (!direct && !(r >= 0 && r <= R.radius)) { this.rejected.range++; return false; }
    // 발사 간격 + 한 발에 같은 사람은 한 번, 최대 maxHits 명
    const s = hit.s | 0, t = Number(hit.t) || 0;
    let rk = A.rk;
    if (!rk || rk.s !== s) {
      const minGap = (60000 / def.rpm) * 0.9;
      if (rk && t - rk.t < minGap) { this.rejected.rate++; return false; }
      rk = A.rk = { s, t, ids: new Set() };
    }
    if (rk.ids.has(V.id) || rk.ids.size >= (def.maxHits || 8)) { this.rejected.rate++; return false; }
    rk.ids.add(V.id);
    const dmg = this.taken(V, splashDamage(R, r, direct));
    V.hp = Math.max(0, V.hp - dmg);
    this.noteHit(A, V, def);
    this.io.send('hp', { v: V.id, hp: V.hp, a: A.id, d: dmg, h: direct ? 1 : 0 });
    if (V.hp <= 0) this.kill(A, V, def, false);
    return true;
  }

  kill(A, V, def, head, fell = false) {
    if (A === V) { this.selfDeath(V, { self: 1, w: def.name }); return; }
    V.alive = false; V.d++; V.streak = 0; V.hp = 0;
    V.respawnAt = this.now() + RESPAWN_MS;
    A.k++; A.streak++; A.best = Math.max(A.best, A.streak);
    // 도움: 이번 목숨에서 때린 사람 중 처치한 사람 말고 (나간 사람 빼고)
    for (const id of V.hitters || []) { const q = this.players.get(id); if (q && q !== A && q !== V) { q.a++; this.updateBuff(q); } }
    this.updateBuff(A); this.updateBuff(V);
    // ah·am: 처치한 사람의 남은 체력 (처치 화면에 보여 줌)
    const msg = { k: A.id, v: V.id, w: def.name, h: head ? 1 : 0, s: A.streak, ah: A.hp, am: A.maxHp };
    if (fell) msg.f = 1;
    if (fell === 'self') { delete msg.f; msg.sb = 1; }
    this.io.send('kill', msg);
    if (this.tdm) { this.teamPoint(A.team); return; }
    this.broadcast(true);
    if (A.k >= this.cfg.target) this.finish();
  }

  teamPoint(team) {
    this.teamK[team]++;
    this.broadcast(true);
    if (this.overtime) this.finish('연장전 첫 킬');
    else if (this.teamK[team] >= this.cfg.target) this.finish();
  }

  // 스스로 죽음 (자폭·바다): 이번 목숨에서 마지막으로 때린 사람이 있으면 그 사람의 킬.
  // 없으면 데스만 1, 팀전이면 상대 팀 점수 +1
  selfDeath(V, how) {
    const L = V.lastHitBy && this.players.get(V.lastHitBy);
    if (L && L !== V && !this.ally(L, V)) {
      this.kill(L, V, { name: V.lastHitW || '' }, false, how.self ? 'self' : true);
      return;
    }
    V.alive = false; V.d++; V.streak = 0; V.hp = 0;
    V.respawnAt = this.now() + RESPAWN_MS;
    this.updateBuff(V);
    const tp = this.tdm ? 1 - V.team : -1;
    this.io.send('kill', how.self ? { k: V.id, v: V.id, w: how.w, h: 0, s: 0, self: 1, tp } : { k: null, v: V.id, w: '', h: 0, s: 0, f: 1, tp });
    if (tp >= 0) { this.teamPoint(tp); return; }
    this.broadcast(true);
  }

  // 바다에 떨어짐: 죽은 것으로 치고 데스 1 (selfDeath). 대기실에서는 점수 없이 다시 부활만 한다
  onFell(id) {
    const V = this.players.get(id);
    if (!V) return false;
    // 방금 부활했으면 부활 전에 보낸 "빠졌다"가 늦게 온 것 → 무시
    if (this.now() - (V.spawnedAt ?? -1e9) < 1500) return false;
    // 대기실·카운트다운·결과 화면에서는 죽음으로 치지 않고 바로 다시 세움
    if (this.phase !== 'play') { this.spawn(V, false); return true; }
    if (!V.alive) return false;
    this.selfDeath(V, { fell: 1 });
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
    // 팀전: 킬이 많은 팀 (같으면 -1 = 무승부)
    const winTeam = this.teamK[0] > this.teamK[1] ? 0 : this.teamK[1] > this.teamK[0] ? 1 : -1;
    this.result = {
      reason,
      mode: this.cfg.mode,
      ts: this.teamK.slice(),
      winTeam: this.tdm ? winTeam : null,
      win: mvp ? mvp.id : null,
      mvp: mvp ? [mvp.id, mvp.k] : null,
      head: head ? [head.id, head.h] : null,
      streak: streak ? [streak.id, streak.best] : null,
    };
    this.phase = 'result';
    this.phaseEnd = this.now() + RESULT_MS;
    this.broadcast(true);
  }

  // 체력 회복: 살아 있고 일정 시간 쏘지도 맞지도 않았으면 천천히 (정수가 바뀔 때만, 0.25초마다 알림)
  regen(t) {
    const dt = Math.min(0.5, Math.max(0, (t - (this.lastRegenT ?? t)) / 1000));
    this.lastRegenT = t;
    for (const p of this.players.values()) {
      if (!p.alive || p.hp >= p.maxHp) { p.regenAcc = 0; continue; }
      const quiet = t - Math.max(p.lastFireAt ?? -1e9, p.lastHitAt ?? -1e9, p.spawnedAt ?? -1e9);
      if (quiet < REGEN_DELAY_MS) { p.regenAcc = 0; continue; }
      p.regenAcc = (p.regenAcc || 0) + REGEN_PER_S * dt;
      const add = Math.floor(p.regenAcc);
      if (add >= 2 || (add >= 1 && p.hp + add >= p.maxHp)) {
        p.regenAcc -= add;
        p.hp = Math.min(p.maxHp, p.hp + add);
        this.io.send('hp', { v: p.id, hp: p.hp, a: null, d: 0, h: 0, heal: 1 });
      }
    }
  }

  tick() {
    const t = this.now();
    this.regen(t);
    if (this.phase === 'countdown' && t >= this.phaseEnd) {
      this.phase = 'play';
      this.phaseEnd = t + this.cfg.time * 60000;
      for (const p of this.players.values()) p.protectUntil = 0;
      this.broadcast(true);
    } else if (this.phase === 'play') {
      for (const p of this.players.values()) if (!p.alive && p.respawnAt && t >= p.respawnAt) this.spawn(p, true);
      if (t >= this.phaseEnd) {
        if (this.tdm && !this.overtime && this.teamK[0] === this.teamK[1]) {
          this.overtime = true;
          this.phaseEnd = t + OVERTIME_MS;
          this.broadcast(true);
        } else this.finish(this.overtime ? '연장전 끝 · 무승부' : '시간 종료');
      }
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
      mp: this.mapNow,
      ts: this.teamK,
      ot: this.overtime ? 1 : 0,
      list: [...this.players.values()].map((p) => [p.id, p.nick, p.k, p.d, p.h, p.alive ? 1 : 0, p.ready ? 1 : 0, p.team, p.a, p.buff ? 1 : 0]),
      res: this.result,
    });
  }
}
