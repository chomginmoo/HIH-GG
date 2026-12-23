// 친구 접속: Trystero(Nostr 신호) 로 P2P 연결.
// - 위치는 잃어버려도 되는 순서 무시 채널로 초당 30번 (30바이트)
// - 인사(닉네임 등)·사격 효과는 확실히 가는 Trystero 액션으로
const TRYSTERO_URL = 'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm';
const APP_ID = 'hih-gg.blockfps.v1';
export const MAX_PLAYERS = 8;
export const SEND_HZ = 30;
// 사람 아이디 모양 (Trystero 아이디는 영문·숫자 20자). 중계로 받은 아이디는 이 모양만 받음
export const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const okId = (v) => typeof v === 'string' && ID_RE.test(v);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0 O 1 I 제외
const POS_CHANNEL_ID = 101;
// 신호(서로 찾기)에 쓰는 공개 Nostr 릴레이. 모두 같은 목록을 써야 서로 만난다.
// Trystero 기본 목록 중 큰 곳 + 한국에서 가까운 일본 릴레이(yabu.me)
export const RELAYS = [
  'wss://relay.primal.net',
  'wss://relay.nostr.net',
  'wss://relay.snort.social',
  'wss://relay.ditto.pub',
  'wss://yabu.me',
];
const POS_BYTES = 30;

export function makeCode() {
  const a = new Uint32Array(5);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => CODE_CHARS[n % CODE_CHARS.length]).join('');
}
export function cleanCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}
export const validCode = (c) => c.length === 5 && [...c].every((ch) => CODE_CHARS.includes(ch));

// ── 위치 패킷
// 0 u8 종류(1) | 1 u8 상태비트 | 2 u16 순번 | 4 u32 보낸 시각(ms)
// 8 f32 x | 12 f32 y | 16 f32 z | 20 i16 yaw | 22 i16 pitch | 24 i16 vx | 26 i16 vy | 28 i16 vz (속도 ×100)
// 상태비트: 1 땅 | 2 앉기 | 4 달리기 | 8 조준 | 16 재장전
export function encodePos(seq, t, p) {
  const b = new ArrayBuffer(POS_BYTES);
  const v = new DataView(b);
  v.setUint8(0, 1);
  v.setUint8(1, p.flags);
  v.setUint16(2, seq & 0xffff, true);
  v.setUint32(4, t >>> 0, true);
  v.setFloat32(8, p.x, true); v.setFloat32(12, p.y, true); v.setFloat32(16, p.z, true);
  let yaw = p.yaw % (Math.PI * 2); if (yaw > Math.PI) yaw -= Math.PI * 2; if (yaw < -Math.PI) yaw += Math.PI * 2;
  v.setInt16(20, Math.round(yaw * 10000), true);
  v.setInt16(22, Math.round(p.pitch * 10000), true);
  const c = (x) => Math.max(-32767, Math.min(32767, Math.round(x * 100)));
  v.setInt16(24, c(p.vx), true);
  v.setInt16(26, c(p.vy), true);
  v.setInt16(28, c(p.vz), true);
  return b;
}
export function decodePos(buf) {
  if (!(buf instanceof ArrayBuffer)) buf = buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : null;
  if (!buf || buf.byteLength !== POS_BYTES) return null;
  const v = new DataView(buf);
  if (v.getUint8(0) !== 1) return null;
  const flags = v.getUint8(1);
  const s = {
    flags, seq: v.getUint16(2, true), t: v.getUint32(4, true),
    x: v.getFloat32(8, true), y: v.getFloat32(12, true), z: v.getFloat32(16, true),
    yaw: v.getInt16(20, true) / 10000, pitch: v.getInt16(22, true) / 10000,
    vx: v.getInt16(24, true) / 100, vy: v.getInt16(26, true) / 100, vz: v.getInt16(28, true) / 100,
  };
  if (![s.x, s.y, s.z].every(Number.isFinite) || Math.abs(s.x) > 1000 || Math.abs(s.y) > 1000 || Math.abs(s.z) > 1000) return null;
  return s;
}

let trysteroP = null;
function loadTrystero() {
  if (!trysteroP) trysteroP = import(TRYSTERO_URL).catch((e) => { trysteroP = null; throw e; });
  return trysteroP;
}
export function preloadNet() { loadTrystero().catch(() => {}); }

const now = () => performance.now();

// 이벤트: onPeer(peerId, hello) / onLeave(peerId) / onPos(peerId, snap, recvMs) / onShot(peerId, data) / onError(msg)
export class Net {
  constructor(handlers) {
    this.h = handlers;
    this.room = null;
    this.code = '';
    this.peers = new Map();   // peerId → {hello, ping, chan, ready}
    this.seq = 0;
    this.me = null;
    this.left = false;
    this.stats = { posSent: 0, posRecv: 0, viaChannel: 0, viaAction: 0 };
  }

  get count() { let n = 1; for (const p of this.peers.values()) if (p.hello) n++; return n; }

  async join(code, me, relayUrls = RELAYS) {
    const T = await loadTrystero();
    this.code = code;
    this.me = { ...me, joinedAt: Date.now() };
    const cfg = { appId: APP_ID, password: 'bf-' + code, maxUsers: MAX_PLAYERS, identity: 'none' };
    if (relayUrls) cfg.relayConfig = { urls: relayUrls };
    const room = T.joinRoom(cfg, 'room-' + code);
    this.room = room;

    const [sendHello, getHello] = this.action(room, 'hello');
    const [sendShot, getShot] = this.action(room, 'shot');
    const [sendPos, getPos] = this.action(room, 'pos');
    const [sendBye, getBye] = this.action(room, 'bye');
    const [sendGame, getGame] = this.action(room, 'g');
    const [sendRl, getRl] = this.action(room, 'rl');      // 중계: 직접 못 이어진 두 사람 사이 메시지를 대신 전달
    const [sendRoster, getRoster] = this.action(room, 'ros'); // 내가 직접 이어진 사람 목록
    this._sendHello = sendHello; this._sendShot = sendShot; this._sendPos = sendPos; this._sendBye = sendBye; this._sendGame = sendGame;
    this._sendRl = sendRl; this._sendRoster = sendRoster;

    room.onPeerJoin(({ peerId }) => {
      if (this.left) return;
      const p = this.peer(peerId);
      // 중계로만 이어져 있던 사람과 직접 이어지면 직접 연결로 바꿈
      p.direct = true; p.via = null;
      this.openChannel(peerId, p);
      sendHello(this.me, peerId);
      sendRoster(this.directIds(), peerId);
    });
    room.onPeerLeave(({ peerId }) => this.dropDirect(peerId));
    getHello((data, peerId) => { const p = this.peer(peerId); if (!p.direct) { p.direct = true; p.via = null; } this.onHello(data, peerId); });
    getRoster((ids, peerId) => this.onRoster(ids, peerId));
    getRl((m, peerId) => this.onRelay(m, peerId));
    getPos((data, peerId) => { this.stats.viaAction++; this.recvPos(peerId, data); });
    getShot((data, peerId) => this.onShotData(data, peerId));
    getBye((_, peerId) => this.drop(peerId)); // 스스로 나감
    // 경기 메시지: {t: 종류, d: 내용}
    getGame((m, peerId) => this.onGameData(m, peerId));
    room.onError?.((err) => {
      if (err && err.code === 'room-full') this.h.onError?.('full', err);
      else if (err && err.code === 'relay-failed') this.h.onError?.('relay', err);
      else console.warn('[net]', err && err.code, err && err.message);
    });

    this.pingTimer = setInterval(() => { this.pingAll(); this.meshTick(); }, 2000);
    this.unload = () => this.leave();
    window.addEventListener('pagehide', this.unload);
    // 내 peerId (경기 메시지에서 "나"를 가리킬 때 씀)
    try { this.selfId = (await Promise.race([room.getSelf(), new Promise((_, no) => setTimeout(no, 8000))])).peerId; } catch { /* 아래 */ }
    if (!this.selfId) this.selfId = 'me-' + Math.random().toString(36).slice(2);
  }

  onHello(data, peerId, relayed = false) {
      if (this.left || !data || typeof data !== 'object') return;
      const p = this.peer(peerId);
      const first = !p.hello;
      p.hello = {
        nick: String(data.nick || '플레이어').slice(0, 10),
        skin: (((data.skin | 0) % 8) + 8) % 8,
        gun: String(data.gun || '').slice(0, 24),
        lo: data.lo && typeof data.lo === 'object' ? { c: String(data.lo.c || '').slice(0, 12), p: String(data.lo.p || '').slice(0, 24), s: String(data.lo.s || '').slice(0, 24) } : null,
        joinedAt: Number(data.joinedAt) || 0,
        rk: Array.isArray(data.rk) ? [Number(data.rk[0]) || 0, Number(data.rk[1]) || 0] : null, // 저장된 전적 [킬, 데스]
        host: data.host === true,
      };
      if (first) this.h.onPeer?.(peerId, p.hello);
      else this.h.onPeerUpdate?.(peerId, p.hello);
      // 중계로 처음 인사를 받았으면 나도 중계로 인사를 돌려줌
      if (first && relayed) this.sendTo('hello', this.me, peerId);
  }
  onShotData(data, peerId) { if (data && typeof data === 'object' && this.peers.get(peerId)?.hello) this.h.onShot?.(peerId, data); }
  onGameData(m, peerId) {
    if (this.left || !m || typeof m !== 'object' || typeof m.t !== 'string') return;
    if (!this.peers.get(peerId)?.hello) return;
    this.h.onGame?.(m.t, m.d, peerId);
  }

  // ── 중계 (한 사람을 거쳐 이어지기)
  // 두 사람이 서로 직접 이어지지 못해도(학교·회사 망, 휴대폰 핫스팟 등), 둘 다와 이어진 다른 사람이 메시지를 대신 전해 준다.
  // 모두 2초마다 "나와 직접 이어진 사람" 목록을 돌리고, 목록에는 있는데 나와 직접 이어지지 않은 사람은 그 목록을 보낸 사람을 거쳐 이음.
  directIds() { const out = []; for (const [id, p] of this.peers) if (p.direct && p.hello) out.push(id); return out; }
  onRoster(ids, from) {
    const r = this.peers.get(from);
    if (!r || !r.direct || !Array.isArray(ids)) return;
    r.roster = new Set(ids.filter(okId).slice(0, MAX_PLAYERS));
    r.rosterAt = now();
  }
  meshTick() {
    if (!this.room || this.left) return;
    this._sendRoster(this.directIds());
    const t = now();
    // 중계할 수 있는 사람(직접 이어졌고 목록을 보내 준 사람)마다
    const relays = [...this.peers].filter(([, p]) => p.direct && p.hello && p.roster && t - p.rosterAt < 7000);
    const seen = new Set();
    for (const [rid, r] of relays) {
      for (const id of r.roster) {
        if (id === this.selfId || seen.has(id)) continue;
        seen.add(id);
        const p = this.peers.get(id);
        if (p && p.direct) continue;
        // 직접 연결이 곧 될 수도 있으니 목록에 3초 넘게 보일 때만 중계로 이음
        if (!this.pending) this.pending = new Map();
        if (!this.pending.has(id)) { this.pending.set(id, t); continue; }
        if (t - this.pending.get(id) < 3000) continue;
        // 방 정원(나 포함 8명)이 차 있으면 중계로 더 받지 않음
        if (!p && this.list().length >= MAX_PLAYERS - 1) continue;
        const q = this.peer(id);
        if (q.via !== rid && !(q.via && this.peers.get(q.via)?.roster?.has(id))) q.via = rid;
        if (!q.hello && (!q.helloAt || t - q.helloAt > 4000)) { q.helloAt = t; this.sendTo('hello', this.me, id); }
      }
    }
    for (const id of [...(this.pending || new Map()).keys()]) if (!seen.has(id) || this.peers.get(id)?.direct) this.pending.delete(id);
    // 중계로 이어진 사람이 더는 어느 목록에도 없으면 나간 것
    for (const [id, p] of [...this.peers]) {
      if (p.direct || !p.via) continue;
      if (!seen.has(id)) this.drop(id);
      else if (!this.peers.get(p.via)?.direct || !this.peers.get(p.via).roster?.has(id)) {
        const alt = relays.find(([, r]) => r.roster.has(id));
        if (alt) p.via = alt[0]; else this.drop(id);
      }
    }
  }
  // 한 사람에게 보내기: 직접 이어졌으면 바로, 아니면 중계로
  sendTo(k, d, id) {
    const p = this.peers.get(id);
    if (!this.room || !p) return;
    if (p.direct) {
      if (k === 'hello') this._sendHello(d, id);
      else if (k === 'shot') this._sendShot(d, id);
      else if (k === 'g') this._sendGame(d, id);
      else if (k === 'bye') this._sendBye(d, id);
      else if (k === 'pos') this._sendPos(d, id);
    } else if (p.via) this._sendRl({ to: id, k, d }, p.via);
  }
  // 중계로만 이어진 사람들에게도 보내기 (직접 이어진 사람에게는 이미 보냈을 때)
  toRelayed(k, d) { for (const [id, p] of this.peers) if (!p.direct && p.via) this._sendRl({ to: id, k, d }, p.via); }
  onRelay(m, from) {
    if (this.left || !m || typeof m !== 'object' || typeof m.k !== 'string') return;
    const src = this.peers.get(from);
    if (!src || !src.direct || !src.hello) return;
    if (m.to) {
      // 남의 메시지를 전해 줌 (나와 직접 이어진 사람에게만, 한 번만 거침)
      if (!okId(m.to)) return;
      const to = this.peers.get(m.to);
      if (to && to.direct && m.to !== from) this._sendRl({ from, k: m.k, d: m.d }, m.to);
      return;
    }
    const id = m.from;
    if (!okId(id) || id === this.selfId) return;
    const p = this.peers.get(id);
    if (p && p.direct) return; // 직접 이어진 사람은 직접 받은 것만
    if (m.k === 'hello') {
      // 중계해 준 사람이 실제로 그 사람과 이어져 있을 때만
      if (!src.roster || !src.roster.has(id)) return;
      const q = this.peer(id);
      if (!q.via) q.via = from;
      this.onHello(m.d, id, true);
      return;
    }
    if (!p || !p.hello || p.via !== from && !src.roster?.has(id)) return;
    if (m.k === 'pos') { if (Array.isArray(m.d) && m.d.length === POS_BYTES) this.recvPos(id, new Uint8Array(m.d).buffer); }
    else if (m.k === 'shot') this.onShotData(m.d, id);
    else if (m.k === 'g') this.onGameData(m.d, id);
    else if (m.k === 'bye') this.drop(id);
  }
  // 직접 연결이 끊김: 중계로 이어질 수 있으면 남겨 두고, 아니면 나간 것으로
  dropDirect(id) {
    const p = this.peers.get(id);
    if (!p) return;
    try { p.chan && p.chan.close(); } catch { /* 무시 */ }
    p.chan = null; p.direct = false; p.roster = null;
    // 그 사람을 거쳐 이어진 사람은 다른 길을 찾거나 나간 것으로
    for (const [oid, o] of [...this.peers]) if (o.via === id) {
      const alt = [...this.peers].find(([rid, r]) => rid !== id && r.direct && r.roster?.has(oid));
      if (alt) o.via = alt[0]; else this.drop(oid);
    }
    const alt = [...this.peers].find(([, r]) => r.direct && r.roster?.has(id));
    if (alt && p.hello) { p.via = alt[0]; return; }
    this.drop(id);
  }

  action(room, name) {
    const a = room.makeAction(name);
    return [
      (d, to) => a.send(d, to ? { target: to } : undefined).catch(() => {}),
      (fn) => a.onMessage((data, ctx) => fn(data, ctx.peerId)),
    ];
  }

  peer(id) {
    let p = this.peers.get(id);
    if (!p) { p = { hello: null, ping: 0, chan: null }; this.peers.set(id, p); }
    return p;
  }

  // 순서·재전송 없는 채널을 직접 하나 더 연다 (양쪽이 같은 번호로 만들면 바로 이어짐)
  openChannel(id, p) {
    try {
      const pc = this.room.getPeers?.()[id]?.connection;
      if (!pc || pc.connectionState === 'closed') return;
      if (p.chan && p.pc === pc) return;
      const ch = pc.createDataChannel('pos', { negotiated: true, id: POS_CHANNEL_ID, ordered: false, maxRetransmits: 0 });
      ch.binaryType = 'arraybuffer';
      ch.onmessage = (e) => { this.stats.viaChannel++; this.recvPos(id, e.data); };
      p.chan = ch; p.pc = pc;
    } catch (e) {
      console.warn('[net] 위치 채널을 못 열어 기본 채널을 씁니다', e);
      p.chan = null;
    }
  }

  recvPos(id, data) {
    const p = this.peers.get(id);
    if (!p || !p.hello) return;
    const s = decodePos(data);
    if (!s) return;
    this.stats.posRecv++;
    this.h.onPos?.(id, s, now());
  }

  sendPos(state) {
    if (!this.room) return;
    const buf = encodePos(this.seq++, Math.round(now()), state);
    let fallback = false;
    for (const p of this.peers.values()) {
      if (!p.hello || !p.direct) continue;
      if (p.chan && p.chan.readyState === 'open' && p.chan.bufferedAmount < 4096) {
        try { p.chan.send(buf); continue; } catch { /* 아래로 */ }
      }
      fallback = true;
    }
    if (fallback) {
      for (const [id, p] of this.peers) {
        if (p.hello && p.direct && !(p.chan && p.chan.readyState === 'open')) this._sendPos(buf, id);
      }
    }
    // 중계로만 이어진 사람: 위치를 숫자 배열로 바꿔 전달 부탁
    let arr = null;
    for (const [id, p] of this.peers) if (p.hello && !p.direct && p.via) { arr = arr || Array.from(new Uint8Array(buf)); this._sendRl({ to: id, k: 'pos', d: arr }, p.via); }
    this.stats.posSent++;
  }

  // to 가 없으면 모두에게
  sendGame(t, d, to) {
    if (!this.room) return;
    if (to) { this.sendTo('g', { t, d }, to); return; }
    this._sendGame({ t, d }); this.toRelayed('g', { t, d });
  }

  sendShot(d) { if (this.room && this.peers.size) { this._sendShot(d); this.toRelayed('shot', d); } }
  sendHello(patch) { Object.assign(this.me, patch); if (this.room) { this._sendHello(this.me); this.toRelayed('hello', this.me); } }

  async pingAll() {
    if (!this.room) return;
    for (const [id, p] of this.peers) {
      if (!p.hello) continue;
      // 중계로 이어진 사람은 중계해 주는 사람까지 핑의 두 배쯤
      if (!p.direct) { const v = this.peers.get(p.via); p.ping = v && v.ping ? v.ping * 2 : 0; continue; }
      this.room.ping(id).then((ms) => {
        if (typeof ms === 'number' && isFinite(ms)) p.ping = p.ping ? Math.round(p.ping * 0.5 + ms * 0.5) : Math.round(ms);
      }).catch(() => {});
    }
  }

  drop(id) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    // 이 사람을 거쳐 이어진 사람은 다른 길로, 없으면 나간 것으로
    for (const [oid, o] of [...this.peers]) if (o.via === id) {
      const alt = [...this.peers].find(([, r]) => r.direct && r.roster?.has(oid));
      if (alt) o.via = alt[0]; else this.drop(oid);
    }
    try { p.chan && p.chan.close(); } catch { /* 무시 */ }
    if (p.hello) this.h.onLeave?.(id, p.hello);
  }

  list() {
    const out = [];
    for (const [id, p] of this.peers) if (p.hello) out.push({ id, ...p.hello, ping: p.ping });
    return out;
  }

  async leave() {
    if (this.left) return;
    this.left = true;
    clearInterval(this.pingTimer);
    window.removeEventListener('pagehide', this.unload);
    const room = this.room;
    this.room = null;
    if (!room) return;
    try { this._sendBye(1); this.toRelayed('bye', 1); } catch { /* 무시 */ }
    for (const p of this.peers.values()) { try { p.chan && p.chan.close(); } catch { /* 무시 */ } }
    this.peers.clear();
    try { await room.leave(); } catch { /* 무시 */ }
  }
}
