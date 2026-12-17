// 친구 접속: Trystero(Nostr 신호) 로 P2P 연결.
// - 위치는 잃어버려도 되는 순서 무시 채널로 초당 30번 (30바이트)
// - 인사(닉네임 등)·사격 효과는 확실히 가는 Trystero 액션으로
const TRYSTERO_URL = 'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm';
const APP_ID = 'hih-gg.blockfps.v1';
export const MAX_PLAYERS = 8;
export const SEND_HZ = 30;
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
    this._sendHello = sendHello; this._sendShot = sendShot; this._sendPos = sendPos; this._sendBye = sendBye; this._sendGame = sendGame;

    room.onPeerJoin(({ peerId }) => {
      if (this.left) return;
      const p = this.peer(peerId);
      this.openChannel(peerId, p);
      sendHello(this.me, peerId);
    });
    room.onPeerLeave(({ peerId }) => this.drop(peerId));
    getHello((data, peerId) => {
      if (this.left || !data || typeof data !== 'object') return;
      const p = this.peer(peerId);
      const first = !p.hello;
      p.hello = {
        nick: String(data.nick || '플레이어').slice(0, 10),
        skin: (((data.skin | 0) % 8) + 8) % 8,
        gun: String(data.gun || '').slice(0, 24),
        lo: data.lo && typeof data.lo === 'object' ? { c: String(data.lo.c || '').slice(0, 12), p: String(data.lo.p || '').slice(0, 24), s: String(data.lo.s || '').slice(0, 24) } : null,
        joinedAt: Number(data.joinedAt) || 0,
        host: data.host === true,
      };
      if (first) this.h.onPeer?.(peerId, p.hello);
      else this.h.onPeerUpdate?.(peerId, p.hello);
    });
    getPos((data, peerId) => { this.stats.viaAction++; this.recvPos(peerId, data); });
    getShot((data, peerId) => { if (data && typeof data === 'object' && this.peers.get(peerId)?.hello) this.h.onShot?.(peerId, data); });
    getBye((_, peerId) => this.drop(peerId));
    // 경기 메시지: {t: 종류, d: 내용}
    getGame((m, peerId) => {
      if (this.left || !m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (!this.peers.get(peerId)?.hello) return;
      this.h.onGame?.(m.t, m.d, peerId);
    });
    room.onError?.((err) => {
      if (err && err.code === 'room-full') this.h.onError?.('full', err);
      else if (err && err.code === 'relay-failed') this.h.onError?.('relay', err);
      else console.warn('[net]', err && err.code, err && err.message);
    });

    this.pingTimer = setInterval(() => this.pingAll(), 2000);
    this.unload = () => this.leave();
    window.addEventListener('pagehide', this.unload);
    // 내 peerId (경기 메시지에서 "나"를 가리킬 때 씀)
    try { this.selfId = (await Promise.race([room.getSelf(), new Promise((_, no) => setTimeout(no, 8000))])).peerId; } catch { /* 아래 */ }
    if (!this.selfId) this.selfId = 'me-' + Math.random().toString(36).slice(2);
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
      if (!p.hello) continue;
      if (p.chan && p.chan.readyState === 'open' && p.chan.bufferedAmount < 4096) {
        try { p.chan.send(buf); continue; } catch { /* 아래로 */ }
      }
      fallback = true;
    }
    if (fallback) {
      for (const [id, p] of this.peers) {
        if (p.hello && !(p.chan && p.chan.readyState === 'open')) this._sendPos(buf, id);
      }
    }
    this.stats.posSent++;
  }

  // to 가 없으면 모두에게
  sendGame(t, d, to) { if (this.room) this._sendGame({ t, d }, to); }

  sendShot(d) { if (this.room && this.peers.size) this._sendShot(d); }
  sendHello(patch) { Object.assign(this.me, patch); if (this.room) this._sendHello(this.me); }

  async pingAll() {
    if (!this.room) return;
    for (const [id, p] of this.peers) {
      if (!p.hello) continue;
      this.room.ping(id).then((ms) => {
        if (typeof ms === 'number' && isFinite(ms)) p.ping = p.ping ? Math.round(p.ping * 0.5 + ms * 0.5) : Math.round(ms);
      }).catch(() => {});
    }
  }

  drop(id) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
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
    try { this._sendBye(1); } catch { /* 무시 */ }
    for (const p of this.peers.values()) { try { p.chan && p.chan.close(); } catch { /* 무시 */ } }
    this.peers.clear();
    try { await room.leave(); } catch { /* 무시 */ }
  }
}
