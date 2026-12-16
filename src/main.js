// 시작, 화면 전환, 게임 루프
import * as THREE from 'three';
import { DEFAULT_SETTINGS, TICK, BODY } from './config.js';
import { WEAPONS } from './weapons.js';
import { CLASSES } from './classes.js';
import { buildMap, buildSky } from './map.js';
import { Player } from './player.js';
import { Effects } from './effects.js';
import { Target } from './targets.js';
import { ViewModel } from './viewmodel.js';
import { Gun, traceShot, spreadDir } from './combat.js';
import { Hud } from './hud.js';
import * as audio from './audio.js';
import { Net, makeCode, cleanCode, validCode, preloadNet, MAX_PLAYERS } from './net.js';
import { RemotePlayer, SKINS } from './avatar.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;

// ── 설정 저장 (브라우저에 남음)
const SKEY = 'blockfps.settings.v1', NKEY = 'blockfps.nick';
let settings = { ...DEFAULT_SETTINGS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch { /* 무시 */ }
const saveSettings = () => { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch { /* 무시 */ } };

// ── 렌더러·장면
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.autoClear = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe3f4, 80, 300);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 700);
camera.rotation.order = 'YXZ';

const hemi = new THREE.HemisphereLight(0xe4f0ff, 0x8c7c68, 1.55);
const sun = new THREE.DirectionalLight(0xfff3df, 2.3);
sun.position.set(68, 70, 52);
sun.target.position.set(30, 0, 30);
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 10, far: 200 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(hemi, sun, sun.target);

const world = buildMap(scene, renderer);
const sky = buildSky(scene);
const fx = new Effects(scene);
const targets = world.targetPaths.map((p, i) => new Target(scene, p, i));
const vm = new ViewModel();
const hud = new Hud();
const player = new Player(world.colliders);
const cls = CLASSES.assault;
const gunDef = WEAPONS[cls.primary[0]];
let gun = new Gun(gunDef);
player.speedMul = cls.speed;

// ── 상태
let state = 'loading';   // loading | menu | play
let mode = 'practice';   // practice | room
let paused = false;
let net = null;
const remotes = new Map(); // peerId → RemotePlayer
let mySkin = 0;
let tickCount = 0;
let joinTimer = null;
let warnedNoDamage = false;
let hp = cls.hp;
let nick = '';
const stats = { shots: 0, hits: 0, heads: 0, kills: 0, bestTtk: 0 };
const ttkStart = new Map();

// ── 입력
const keys = new Set();
const pressed = new Set();
const mouse = { left: false, right: false, leftPressed: false, dx: 0, dy: 0 };
let locked = false;

window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouse.left = mouse.right = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => { if (state === 'play') e.preventDefault(); });
document.addEventListener('mousedown', (e) => {
  if (state !== 'play' || !locked) return;
  if (e.button === 0) { mouse.left = true; mouse.leftPressed = true; }
  if (e.button === 2) mouse.right = true;
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.left = false;
  if (e.button === 2) mouse.right = false;
});
document.addEventListener('mousemove', (e) => {
  if (!locked) return;
  // 일부 기기에서 가끔 튀는 값은 버린다
  if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
  mouse.dx += e.movementX; mouse.dy += e.movementY;
});

function requestLock() {
  audio.initAudio();
  const p = canvas.requestPointerLock ? canvas.requestPointerLock({ unadjustedMovement: true }) : null;
  if (p && p.catch) p.catch(() => { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); });
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (state !== 'play') return;
  if (locked) {
    paused = false; show('pause', false); show('lockPrompt', false);
  } else if (!BF.bot) {
    mouse.left = mouse.right = false; keys.clear();
    if (!$('settings').classList.contains('hidden') || !$('help').classList.contains('hidden')) return;
    paused = true; show('pause', true);
  }
});
document.addEventListener('pointerlockerror', () => {
  if (state === 'play' && !BF.bot) hud.toast('잠시 후 다시 클릭해 주세요');
});
$('lockPrompt').addEventListener('click', requestLock);

// ── 화면(메뉴) 전환
function show(id, on) { $(id).classList.toggle('hidden', !on); }

const nickInput = $('nick');
nickInput.value = (localStorage.getItem(NKEY) || '').slice(0, 10);
nickInput.addEventListener('input', () => { localStorage.setItem(NKEY, nickInput.value.trim().slice(0, 10)); });

$('btnPractice').addEventListener('click', () => startGame('practice'));
$('btnCreate').addEventListener('click', createRoom);
$('btnJoin').addEventListener('click', () => openJoin(''));
$('btnJoinCancel').addEventListener('click', () => show('join', false));
$('btnJoinGo').addEventListener('click', () => joinRoom(cleanCode($('joinCode').value)));
$('joinCode').addEventListener('input', (e) => { const v = cleanCode(e.target.value); if (v !== e.target.value) e.target.value = v; $('joinErr').textContent = ''; });
$('joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoinGo').click(); if (e.key === 'Escape') show('join', false); });
$('btnConnCancel').addEventListener('click', () => { leaveRoom(); show('connecting', false); });
$('btnCopyCode').addEventListener('click', () => copyText(net ? net.code : '', '코드를 복사했어요'));
$('btnCopyLink').addEventListener('click', () => copyText(net ? inviteLink(net.code) : '', '초대 링크를 복사했어요'));
$('btnSettings').addEventListener('click', () => openSettings());
$('btnHelp').addEventListener('click', () => show('help', true));
$('btnHelpClose').addEventListener('click', closeOverlay);
$('btnResume').addEventListener('click', requestLock);
$('btnPauseSettings').addEventListener('click', () => openSettings());
$('btnPauseHelp').addEventListener('click', () => show('help', true));
$('btnQuit').addEventListener('click', toMenu);
nickInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') startGame('practice'); });

function closeOverlay() {
  show('help', false); show('settings', false);
  if (state === 'play' && !locked) { paused = true; show('pause', true); }
}

function readNick() {
  nick = nickInput.value.trim().slice(0, 10) || '플레이어';
  localStorage.setItem(NKEY, nick);
  return nick;
}

function startGame(m) {
  audio.initAudio();
  readNick();
  mode = m;
  state = 'play';
  show('title', false); show('join', false); show('connecting', false);
  hud.show(true);
  const room = mode === 'room';
  for (const t of targets) t.root.visible = !room;
  if (room) hud.hideLabels('');
  $('modeLabel').textContent = room ? '친구 방' : '연습장';
  $('score').classList.toggle('hidden', room);
  $('roomInfo').classList.toggle('hidden', !room);
  $('pauseRoom').classList.toggle('hidden', !room);
  $('btnQuit').textContent = room ? '방 나가기' : '메인 메뉴로';
  if (room) $('roomCode').textContent = net.code;
  hud.setWeapon(gunDef.name, cls.name);
  respawn();
  Object.assign(stats, { shots: 0, hits: 0, heads: 0, kills: 0, bestTtk: 0 });
  hud.setKills(0);
  playStart = performance.now() / 1000;
  fpsSamples.length = 0;
  requestLock();
  if (!locked) show('lockPrompt', true);
}

function toMenu() {
  leaveRoom();
  for (const t of targets) t.root.visible = true;
  state = 'menu'; paused = false;
  show('pause', false); show('lockPrompt', false); hud.show(false);
  show('title', true);
  if (document.pointerLockElement) document.exitPointerLock();
}

function respawn() {
  const list = mode === 'room' ? [...world.spawns.red, ...world.spawns.blue] : world.spawns.red;
  const sp = list[Math.floor(Math.random() * list.length)];
  // 맵 가운데를 바라보며 시작
  player.spawn(sp.x, 0.001, sp.z, Math.atan2(-(30 - sp.x), -(30 - sp.z)));
  hp = cls.hp; hud.setHp(hp, cls.hp);
  gun = new Gun(gunDef);
  vm.equipT = 0;
}

// ── 친구 방 (2단계)
function inviteLink(code) { return `${location.origin}${location.pathname}?r=${code}`; }
function copyText(t, msg) {
  if (!t) return;
  const done = () => hud.toast(msg);
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => fallbackCopy(t, done));
  else fallbackCopy(t, done);
}
function fallbackCopy(t, done) {
  const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch { hud.toast(t, 5000); }
  ta.remove();
}

function openJoin(code) {
  readNick();
  $('joinCode').value = code || '';
  $('joinErr').textContent = '';
  show('join', true);
  setTimeout(() => $('joinCode').focus(), 30);
}

function connecting(title, msg, err = false) {
  $('connTitle').textContent = title;
  $('connMsg').textContent = msg;
  document.querySelector('#connecting .loader').classList.toggle('hidden', err);
  $('btnConnCancel').textContent = err ? '닫기' : '취소';
  show('connecting', true);
}

function netFail(msg) {
  leaveRoom();
  if (state === 'play') toMenu();
  connecting('연결하지 못했어요', msg, true);
}

function makeNet() {
  return new Net({
    onPeer: (id, hello) => {
      addRemote(id, hello);
      hud.sysMessage(`${hello.nick}님이 들어왔어요`);
      if (state === 'play') audio.play('countdown');
      pickSkin();
      // 코드로 들어가는 중이었다면 첫 사람과 이어진 순간 입장
      if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; startGame('room'); }
    },
    onPeerUpdate: (id, hello) => {
      const r = remotes.get(id);
      if (r && (r.skin !== hello.skin || r.nick !== hello.nick)) { removeRemote(id); addRemote(id, hello, r); }
      pickSkin();
    },
    onLeave: (id, hello) => {
      removeRemote(id);
      if (state === 'play') hud.sysMessage(`${hello.nick}님이 나갔어요`);
    },
    onPos: (id, snap, t) => { const r = remotes.get(id); if (r) r.push(snap, t); },
    onShot: (id, d) => remoteShot(id, d),
    onError: (kind) => {
      if (kind === 'full') netFail(`방이 가득 찼어요 (최대 ${MAX_PLAYERS}명)`);
      else if (kind === 'relay' && joinTimer) console.warn('[net] 일부 신호 서버에 연결 실패');
    },
  });
}

// 먼저 들어온 사람과 겹치지 않는 셔츠 색 고르기 (모두 같은 규칙이라 결국 서로 다르게 맞춰짐)
function pickSkin() {
  if (!net) return;
  const used = new Set(net.list().filter((p) => p.joinedAt < net.me.joinedAt || (p.joinedAt === net.me.joinedAt && p.nick < nick)).map((p) => p.skin));
  if (!used.has(mySkin)) return;
  let s = 0; while (used.has(s) && s < SKINS.length - 1) s++;
  mySkin = s;
  net.sendHello({ skin: mySkin });
}

function addRemote(id, hello, old) {
  const r = new RemotePlayer(scene, { id, nick: hello.nick, skin: hello.skin, gunUrl: gunDef.model });
  r.skin = hello.skin;
  if (old) { r.snaps = old.snaps; r.offset = old.offset; if (old.seen) { r.seen = true; r.root.visible = true; } }
  remotes.set(id, r);
}
function removeRemote(id) {
  const r = remotes.get(id);
  if (!r) return;
  r.dispose();
  remotes.delete(id);
  hud.removeLabel('p:' + id);
}

async function createRoom() {
  audio.initAudio();
  readNick();
  leaveRoom();
  const code = makeCode();
  connecting('방 만드는 중…', '잠시만 기다려 주세요');
  net = makeNet();
  mySkin = 0;
  try {
    await net.join(code, { nick, skin: mySkin, gun: gunDef.model });
  } catch (e) {
    console.error(e);
    netFail('접속 기능을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    return;
  }
  if (!net) return; // 그 사이 취소
  history.replaceState(null, '', `?r=${code}`);
  startGame('room');
  hud.toast(`방 코드 ${code} — 친구에게 알려 주세요 (Esc 메뉴에서 복사)`, 6000);
}

async function joinRoom(code) {
  if (!validCode(code)) {
    $('joinErr').textContent = code.length < 5 ? '코드는 5자리예요 (영문·숫자)' : '방 코드에는 0, O, 1, I가 들어가지 않아요. 다시 확인해 주세요';
    return;
  }
  audio.initAudio();
  readNick();
  leaveRoom();
  show('join', false);
  connecting(`방 ${code} 찾는 중…`, '보통 몇 초 안에 연결돼요');
  net = makeNet();
  mySkin = Math.floor(Math.random() * SKINS.length);
  const started = performance.now();
  const tick = () => {
    if (!joinTimer) return;
    const s = Math.floor((performance.now() - started) / 1000);
    $('connMsg').textContent = s < 6 ? '보통 몇 초 안에 연결돼요' : `${s}초째 찾는 중… 친구가 방에 있는지 확인해 주세요`;
  };
  joinTimer = setTimeout(function wait() {
    if (performance.now() - started > 20000) {
      joinTimer = null;
      netFail(`방 ${code}을(를) 찾지 못했어요. 코드가 맞는지, 방을 만든 친구가 아직 게임 안에 있는지 확인해 주세요.`);
      return;
    }
    tick();
    joinTimer = setTimeout(wait, 500);
  }, 500);
  try {
    await net.join(code, { nick, skin: mySkin, gun: gunDef.model });
  } catch (e) {
    console.error(e);
    netFail('접속 기능을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    return;
  }
  history.replaceState(null, '', `?r=${code}`);
}

function leaveRoom() {
  if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
  for (const id of [...remotes.keys()]) removeRemote(id);
  if (net) { net.leave(); net = null; }
  if (location.search.includes('r=')) history.replaceState(null, '', location.pathname);
}

// 위치 보내기 (고정 틱 2번에 1번 = 초당 30번)
function sendPos() {
  const f = (player.onGround ? 1 : 0) | (player.crouching ? 2 : 0) | (player.sprinting ? 4 : 0) | (adsT > 0.5 ? 8 : 0) | (gun.reloading ? 16 : 0);
  net.sendPos({
    x: player.pos[0], y: player.pos[1], z: player.pos[2], yaw: player.yaw, pitch: player.pitch,
    vx: player.vel[0], vy: player.vel[1], vz: player.vel[2], flags: f,
  });
}

// 내 귀 기준으로 소리 방향 (-1 왼쪽 ~ 1 오른쪽)
function panOf(x, z) {
  const dx = x - camera.position.x, dz = z - camera.position.z;
  const l = Math.hypot(dx, dz) || 1;
  // 카메라 오른쪽 벡터 = (cos yaw, 0, -sin yaw)
  return (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / l;
}

function remoteShot(id, d) {
  const r = remotes.get(id);
  if (!r || !r.seen || state !== 'play') return;
  const e = Array.isArray(d.e) && d.e.length === 3 && d.e.every(Number.isFinite) ? d.e : null;
  if (!e) return;
  r.fired();
  const m = r.muzzleWorld(tmpV);
  const from = [m.x, m.y, m.z];
  fx.tracer(from, e);
  fx.flash(from);
  const dist = camera.position.distanceTo(m);
  audio.playAt('rifle', dist, panOf(m.x, m.z));
  if (d.k === 'world' && Array.isArray(d.n) && d.n.length === 3) {
    fx.decal(e, d.n);
    fx.burst(e, d.n, typeof d.s === 'string' ? d.s : 'concrete', 4);
    audio.playImpact(typeof d.s === 'string' ? d.s : 'concrete', Math.hypot(e[0] - camera.position.x, e[1] - camera.position.y, e[2] - camera.position.z));
  }
}

function updateRemotes(dt) {
  const t = performance.now();
  for (const r of remotes.values()) {
    r.update(dt, t);
    for (const ev of r.events) {
      if (ev === 'step' && state === 'play') {
        const dist = camera.position.distanceTo(r.pos);
        if (dist < 30) audio.playStepAt(world.surfaceAt(r.pos.x, r.pos.y, r.pos.z), r.sprinting ? 1.1 : 0.8, dist, panOf(r.pos.x, r.pos.z));
      }
    }
    r.events.length = 0;
  }
}

function pingColor(ms) { return ms < 80 ? 'good' : ms < 150 ? 'mid' : 'bad'; }
function updateBoard(on) {
  $('board').classList.toggle('hidden', !on);
  if (!on) return;
  const list = net ? net.list() : [];
  $('bdCode').textContent = net ? net.code : '';
  $('bdCount').textContent = `${list.length + 1}/${MAX_PLAYERS}명`;
  const rows = [{ nick, skin: mySkin, ping: null, me: true }, ...list];
  const tb = $('bdRows');
  const html = rows.map((p) => {
    const c = '#' + SKINS[p.skin % SKINS.length].shirt.toString(16).padStart(6, '0');
    const ping = p.me ? '<td>나</td>' : p.ping ? `<td class="${pingColor(p.ping)}">${p.ping}ms</td>` : '<td>…</td>';
    return `<tr class="${p.me ? 'me' : ''}"><td><i style="background:${c}"></i>${escapeHtml(p.nick)}</td>${ping}</tr>`;
  }).join('');
  if (tb._html !== html) { tb._html = html; tb.innerHTML = html; }
}
function escapeHtml(t) { return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ── 설정 화면
const sliders = [
  ['sSens', 'oSens', 'sens', (v) => v.toFixed(2)],
  ['sAds', 'oAds', 'adsSens', (v) => `${v.toFixed(2)}배`],
  ['sFov', 'oFov', 'fov', (v) => `${v}°`],
  ['sRes', 'oRes', 'resScale', (v) => `${v}%`],
  ['sVol', 'oVol', 'volume', (v) => `${v}%`],
];
function syncSettingsUI() {
  for (const [s, o, key, fmt] of sliders) { $(s).value = settings[key]; $(o).textContent = fmt(+settings[key]); }
  for (const b of $('sShadow').children) b.classList.toggle('on', b.dataset.v === String(settings.shadows));
  for (const b of $('sCross').children) b.classList.toggle('on', b.dataset.v === settings.crosshair);
}
for (const [s, o, key, fmt] of sliders) {
  $(s).addEventListener('input', () => {
    settings[key] = +$(s).value; $(o).textContent = fmt(settings[key]);
    if (key === 'resScale') userSetRes = true;
    applySettings(); saveSettings();
  });
}
$('sShadow').addEventListener('click', (e) => { if (e.target.dataset.v) { settings.shadows = e.target.dataset.v === 'true'; applySettings(); saveSettings(); syncSettingsUI(); } });
$('sCross').addEventListener('click', (e) => { if (e.target.dataset.v) { settings.crosshair = e.target.dataset.v; saveSettings(); syncSettingsUI(); } });
$('btnReset').addEventListener('click', () => { settings = { ...DEFAULT_SETTINGS }; applySettings(); saveSettings(); syncSettingsUI(); });
$('btnSetClose').addEventListener('click', closeOverlay);
function openSettings() { syncSettingsUI(); show('settings', true); }

let shadowState = null;
let userSetRes = false;
function applySettings() {
  audio.setVolume(settings.volume / 100);
  if (shadowState !== settings.shadows) {
    shadowState = settings.shadows;
    renderer.shadowMap.enabled = settings.shadows;
    sun.castShadow = settings.shadows;
    scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
  }
  resize();
}

function basePixelRatio() { return Math.min(window.devicePixelRatio || 1, 1.25); }
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(basePixelRatio() * (settings.resScale / 100));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  vm.resize(w / h);
}
window.addEventListener('resize', resize);

// 가로 시야각 → 세로 시야각
function vfov(hdeg, aspect, zoom = 1) {
  const v = 2 * Math.atan(Math.tan((hdeg * DEG) / 2) / aspect);
  return (2 * Math.atan(Math.tan(v / 2) / zoom)) / DEG;
}

// ── 게임 루프
let last = performance.now() / 1000;
let acc = 0;
let adsT = 0;
let sprintRecover = 0;
let wasSprinting = false;
let shake = 0;
let crossGap = 14;
const camFx = { bob: 0, roll: 0, sprintFov: 0 };
let fpsFrames = 0, fpsTime = 0, fpsShown = 0;
const fpsSamples = [];
let playStart = 0;
let autoDropped = false;
let menuAngle = 0;
const tmpV = new THREE.Vector3(), fwdV = new THREE.Vector3(), rightV = new THREE.Vector3(), upV = new THREE.Vector3();
const ndc = new THREE.Vector2();
let lastFrameDx = 0, lastFrameDy = 0;

function readInput() {
  const b = BF.bot;
  if (b) return b;
  const k = (c) => (keys.has(c) ? 1 : 0);
  return {
    fwd: k('KeyW') - k('KeyS'),
    side: k('KeyD') - k('KeyA'),
    jump: keys.has('Space'),
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    trigger: mouse.left,
    triggerPressed: mouse.leftPressed,
    ads: mouse.right,
  };
}

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now() / 1000;
  let dt = now - last; last = now;
  if (dt > 0.1) dt = 0.1;

  // FPS
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 0.5) {
    fpsShown = Math.round(fpsFrames / fpsTime); fpsFrames = 0; fpsTime = 0;
    if (state === 'play') { hud.setFps(fpsShown); fpsSamples.push(fpsShown); if (fpsSamples.length > 6) fpsSamples.shift(); }
    checkAutoRes(now);
  }

  if (mode === 'practice') for (const t of targets) t.update(dt, camera.position);
  updateRemotes(dt);
  fx.update(dt);

  if (state === 'play') playFrame(dt, now);
  else menuFrame(dt);

  pressed.clear(); mouse.leftPressed = false;
  render();
}

function menuFrame(dt) {
  menuAngle += dt * 0.05;
  const r = 40;
  camera.position.set(30 + Math.cos(menuAngle) * r, 20, 30 + Math.sin(menuAngle) * r);
  camera.lookAt(30, 2, 32);
  camera.fov = 55; camera.updateProjectionMatrix();
}

function playFrame(dt, now) {
  const inp = readInput();
  const active = !paused && (locked || BF.bot);

  // 마우스 시점 (프레임마다 바로 반영)
  if (active && !BF.bot) {
    const k = 0.0018 * settings.sens * (adsT > 0.5 ? settings.adsSens : 1);
    player.yaw -= mouse.dx * k;
    player.pitch -= mouse.dy * k;
    player.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, player.pitch));
  }
  lastFrameDx = mouse.dx; lastFrameDy = mouse.dy;
  mouse.dx = 0; mouse.dy = 0;

  const fire = active && inp.trigger;
  const adsWant = active && inp.ads && !gun.reloading;
  const sprintWant = active && inp.sprint && !fire && !adsWant;
  if (active && (pressed.has('KeyC') || inp.crouchPressed)) player.toggleCrouch();
  if (active && (pressed.has('KeyR') || inp.reloadPressed)) gun.startReload();
  if (BF.bot) { inp.crouchPressed = false; inp.reloadPressed = false; }

  adsT += ((adsWant ? 1 : 0) - adsT) * Math.min(1, dt / 0.06);
  if (Math.abs(adsT - (adsWant ? 1 : 0)) < 0.01) adsT = adsWant ? 1 : 0;
  player.ads = adsT > 0.5;

  // 이동 (초당 60번 고정)
  acc += dt;
  const pin = active ? { fwd: inp.fwd, side: inp.side, jump: inp.jump, sprint: sprintWant } : { fwd: 0, side: 0, jump: false, sprint: false };
  let steps = 0;
  while (acc >= TICK && steps < 6) {
    player.tick(TICK, pin);
    acc -= TICK; steps++;
    if (net && mode === 'room' && (++tickCount & 1) === 0) sendPos();
    for (const ev of player.events) {
      if (ev === 'step') audio.playStep(world.surfaceAt(player.pos[0], player.pos[1], player.pos[2]), player.sprinting ? 1.2 : 0.8);
      else if (ev === 'land') audio.playStep(world.surfaceAt(player.pos[0], player.pos[1], player.pos[2]), 1.4);
      else if (ev === 'jump') audio.play('jump');
    }
  }
  if (steps === 6) acc = 0;
  if (wasSprinting && !player.sprinting) sprintRecover = 0.12;
  wasSprinting = player.sprinting;
  sprintRecover -= dt;

  // 카메라
  const al = acc / TICK;
  const px = player.prev[0] + (player.pos[0] - player.prev[0]) * al;
  const py = player.prev[1] + (player.pos[1] - player.prev[1]) * al;
  const pz = player.prev[2] + (player.pos[2] - player.prev[2]) * al;
  // 걸음에 맞춘 머리 흔들림, 옆걸음 기울기, 달릴 때 시야 넓어짐
  const kf = 1 - Math.exp(-10 * dt);
  const bobTarget = player.onGround ? Math.min(1, (player.hSpeed || 0) / 5) * (1 - adsT * 0.8) : 0;
  camFx.bob += (bobTarget - camFx.bob) * kf;
  const amp = player.sprinting ? 0.034 : player.crouching ? 0.012 : 0.02;
  const bobY = -Math.sin(player.stepPhase * Math.PI) * amp * camFx.bob;
  const sideV = player.vel[0] * Math.cos(player.yaw) - player.vel[2] * Math.sin(player.yaw);
  camFx.roll += (-sideV / 5.5 * 0.9 * DEG * (1 - adsT * 0.7) - camFx.roll) * kf;
  camFx.sprintFov += ((player.sprinting ? 1 : 0) - camFx.sprintFov) * (1 - Math.exp(-6 * dt));
  camera.position.set(px, py + player.eye + player.stepOffset - player.landDip + bobY, pz);
  shake *= Math.exp(-20 * dt);
  camera.rotation.set(
    player.pitch + gun.recoilP * DEG + (Math.random() - 0.5) * shake,
    player.yaw + gun.recoilY * DEG + (Math.random() - 0.5) * shake,
    camFx.roll,
  );
  const zoom = (1 + (gunDef.adsZoom - 1) * adsT) / (1 + 0.06 * camFx.sprintFov);
  const fv = vfov(settings.fov, camera.aspect, zoom);
  if (Math.abs(camera.fov - fv) > 0.01) { camera.fov = fv; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();

  // 사격
  const gst = {
    trigger: fire, triggerPressed: active && inp.triggerPressed, sprinting: player.sprinting, sprintRecover,
    ads: adsT, hSpeed: player.hSpeed || 0, onGround: player.onGround, crouch: player.crouching,
  };
  const shots = gun.update(dt, now, gst, audio.play);
  for (let i = 0; i < shots; i++) shoot(gst, now);
  if (BF.bot) { BF.bot.triggerPressed = false; }

  // 화면 표시
  const spread = gun.spread(gst);
  const half = Math.tan((camera.fov * DEG) / 2);
  // 조준점 간격 = 실제 탄이 퍼지는 반지름 (점프·착지 때 툭 튀지 않게 부드럽게)
  const gapT = (Math.tan(spread * DEG) / half) * (window.innerHeight / 2) + 3;
  crossGap += (gapT - crossGap) * (1 - Math.exp(-(gapT > crossGap ? 30 : 14) * dt));
  BF.crossGap = crossGap; BF.crossGapTarget = gapT;
  hud.crosshair(crossGap, settings.crosshair, player.sprinting, adsT > 0.5);
  hud.setAmmo(gun.ammo, gunDef.mag);
  hud.setReload(gun.reloadProgress);
  if (mode === 'room' && net) {
    const list = net.list();
    const pings = list.map((p) => p.ping).filter((x) => x > 0);
    hud.setPing(list.length ? (pings.length ? `핑 ${Math.round(pings.reduce((a, b) => a + b, 0) / pings.length)}ms` : '핑 …') : '핑 — (친구를 기다리는 중)');
    hud.set('rc', $('roomCount'), `${list.length + 1}/${MAX_PLAYERS}명`);
  } else hud.setPing('핑 — (혼자)');
  hud.setHint(gun.ammo === 0 && !gun.reloading ? 'R 재장전' : (player.crouching && !player.free(player.pos[0], player.pos[1], player.pos[2], BODY.height) ? '머리 위가 막혀 일어설 수 없음' : ''));
  const tab = active && keys.has('Tab');
  hud.showStats(tab && mode === 'practice', stats);
  updateBoard(tab && mode === 'room');

  // 과녁 이름표 (벽 뒤면 숨김)
  const eye = [camera.position.x, camera.position.y, camera.position.z];
  if (mode === 'room') {
    hud.updateLabels([...remotes.values()].map((r) => {
      const top = r.labelPos(new THREE.Vector3());
      const d = [top.x - eye[0], top.y - 0.25 - eye[1], top.z - eye[2]];
      const dist = Math.hypot(d[0], d[1], d[2]) || 1;
      const hit = world.raycast(eye, [d[0] / dist, d[1] / dist, d[2] / dist], dist);
      return { id: 'p:' + r.id, cls: 'player', name: r.nick, pos: top, visible: r.seen && !hit && dist < 90, dist: dist * 0.6 };
    }), camera, window.innerWidth, window.innerHeight);
  } else hud.updateLabels(targets.map((t) => {
    const top = tmpV.set(t.pos.x, t.pos.y + t.jumpY + t.height + 0.25, t.pos.z).clone();
    const d = [top.x - eye[0], top.y - 0.2 - eye[1], top.z - eye[2]];
    const dist = Math.hypot(d[0], d[1], d[2]);
    const dn = [d[0] / dist, d[1] / dist, d[2] / dist];
    const hit = world.raycast(eye, dn, dist);
    return { id: t.index, name: t.name, pos: top, hp: t.hp, max: t.maxHp, visible: t.alive && !hit && dist < 70, dist };
  }), camera, window.innerWidth, window.innerHeight);
  hud.update(dt, camera, window.innerWidth, window.innerHeight);

  // 1인칭 총
  const inside = px > 16 && px < 44 && pz > 44 && pz < 56;
  vm.light += ((inside ? 0.62 : 1) - vm.light) * Math.min(1, dt * 4);
  vm.update({
    dt, ads: adsT, sprint: player.sprinting, speed: player.moving, onGround: player.onGround,
    crouch: player.crouching, reload: gun.reloadProgress, dx: lastFrameDx, dy: lastFrameDy, landDip: player.landDip,
  });
}

function shoot(gst, now) {
  stats.shots++;
  camera.getWorldDirection(fwdV);
  rightV.set(1, 0, 0).applyQuaternion(camera.quaternion);
  upV.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const spread = gun.spread(gst);
  const o = [camera.position.x, camera.position.y, camera.position.z];
  const d = spreadDir([fwdV.x, fwdV.y, fwdV.z], [rightV.x, rightV.y, rightV.z], [upV.x, upV.y, upV.z], spread);
  const res = traceShot(world, mode === 'room' ? [...remotes.values()] : targets, o, d, gunDef);
  if (net && mode === 'room') {
    const r3 = (a) => a.map((x) => Math.round(x * 100) / 100);
    net.sendShot(res.kind === 'world' ? { e: r3(res.point), k: 'world', n: r3(res.normal), s: res.sound } : { e: r3(res.point), k: res.kind === 'target' ? 'player' : 'none' });
  }

  vm.fire();
  audio.play(gunDef.sound);
  shake += 0.0025;
  // 총구 위치 (화면상 총구를 지나는 광선)
  vm.muzzleNDC(ndc);
  const m = tmpV.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(camera.position).normalize();
  const from = [o[0] + m.x * 0.5, o[1] + m.y * 0.5, o[2] + m.z * 0.5];
  fx.flash([o[0] + fwdV.x * 0.8, o[1] + fwdV.y * 0.8, o[2] + fwdV.z * 0.8]);
  fx.tracer(from, res.point);

  if (res.kind === 'world') {
    fx.decal(res.point, res.normal);
    fx.burst(res.point, res.normal, res.sound, 6);
    audio.playImpact(res.sound, res.dist);
  } else if (res.kind === 'target' && res.target instanceof RemotePlayer) {
    // 2단계: 친구를 맞혀도 데미지는 없음 (3단계에서 열림)
    fx.burst(res.point, [-d[0], -d[1], -d[2]], 'target', 3);
    if (!warnedNoDamage) { warnedNoDamage = true; hud.toast('서로 맞히기(데미지)는 3단계에서 열려요'); }
  } else if (res.kind === 'target') {
    const t = res.target;
    const head = res.part === 'head';
    if (t.hp === t.maxHp) ttkStart.set(t, now);
    const killed = t.damage(res.dmg);
    stats.hits++; if (head) stats.heads++;
    hud.damageNumber(res.point, res.dmg, head);
    fx.burst(res.point, [-d[0], -d[1], -d[2]], 'target', head ? 9 : 5);
    if (killed) {
      stats.kills++;
      const ttk = now - (ttkStart.get(t) ?? now);
      if (ttk > 0 && (!stats.bestTtk || ttk < stats.bestTtk)) stats.bestTtk = ttk;
      hud.setKills(stats.kills);
      hud.hitmarker('kill');
      audio.play('kill');
      hud.killfeed(nick, gunDef.name, t.name, head, true);
      if ([3, 5, 10].includes(stats.kills) || (stats.kills > 10 && stats.kills % 10 === 0)) hud.killStreak(`${nick} ${stats.kills}연속 처치!`);
    } else {
      hud.hitmarker(head ? 'head' : 'body');
      audio.play(head ? 'headshot' : 'hit');
    }
    BF.lastHit = { part: res.part, dmg: res.dmg, dist: res.dist, killed };
  }
}

function checkAutoRes(now) {
  // 크롬북에서 느리면 해상도를 75%로 한 번 낮춘다
  if (state !== 'play' || paused || autoDropped || userSetRes || settings.resScale < 100) return;
  if (now - playStart < 5 || fpsSamples.length < 6) return;
  const avg = fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length;
  if (avg < 48) {
    autoDropped = true;
    settings.resScale = 75; saveSettings(); resize();
    hud.toast('화면이 느려서 해상도를 75%로 낮췄어요 (설정에서 바꿀 수 있음)', 4000);
  }
}

function render() {
  renderer.info.autoReset = false;
  renderer.info.reset();
  renderer.clear();
  renderer.render(scene, camera);
  if (state === 'play') {
    renderer.clearDepth();
    renderer.render(vm.scene, vm.camera);
  }
}

// 자동 시험용 (개발자 도구에서 BF 로 확인 가능)
const BF = {
  bot: null, lastHit: null, player, world, targets, stats, scene,
  get gun() { return gun; }, get state() { return state; }, get fps() { return fpsShown; },
  get adsT() { return adsT; }, camera, settings: () => settings,
  get draw() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
  start: () => startGame('practice'),
  create: () => createRoom(), join: (c) => joinRoom(c), leave: () => toMenu(),
  get net() { return net; }, remotes, get mode() { return mode; },
};
window.BF = BF;

// ── 시작
async function boot() {
  resize();
  applySettings();
  try {
    await vm.load(gunDef.model);
  } catch (e) {
    $('loadMsg').textContent = '총 모델을 불러오지 못했어요. 새로고침해 주세요.';
    console.error(e);
    return;
  }
  // 첫 화면 뒤 장면을 미리 한 번 그려 셰이더를 준비
  menuFrame(0); render();
  state = 'menu';
  show('loading', false);
  preloadNet();
  // 초대 링크(?r=코드)로 들어오면 입장 창을 바로 띄움
  const inv = cleanCode(new URLSearchParams(location.search).get('r'));
  if (validCode(inv)) openJoin(inv);
  requestAnimationFrame(frame);
}
boot();
