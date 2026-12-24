// 시작, 화면 전환, 게임 루프
import * as THREE from 'three';
import { DEFAULT_SETTINGS, TICK, BODY } from './config.js';
import { WEAPONS } from './weapons.js';
import { CLASSES, cleanLoadout, slotsOf } from './classes.js';
import { ClassMenu } from './classmenu.js';
import { playIntro } from './intro.js';
import { startXmas } from './xmas.js';
import { buildMap, buildSky } from './map.js';
import { buildSnowMap } from './snowmap.js';
import { SnowFx } from './snowfx.js';
import { Player } from './player.js';
import { Effects } from './effects.js';
import { Target } from './targets.js';
import { ViewModel } from './viewmodel.js';
import { Gun, traceShot, traceMelee, spreadDir } from './combat.js';
import { Hud } from './hud.js';
import * as audio from './audio.js';
import { Net, makeCode, cleanCode, validCode, preloadNet, MAX_PLAYERS, ID_RE } from './net.js';
import { RemotePlayer, SKINS } from './avatar.js';
import { HostMatch, RESPAWN_MS } from './host.js';
import { Rockets, distToBox, splashDamage } from './rockets.js';
import { SWING_TIME, HIT_AT } from './knifeanim.js';
import { loadRecords, saveRecords, clearRecords } from './records.js';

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
scene.fog = new THREE.Fog(0xcfe3f4, 100, 230); // 100m 보다 먼 곳은 안개로 흐리게 (계획서 8장)
// 가까운 면을 0.12m 로: 멀리 있는 면끼리 깊이가 덜 겹쳐 번쩍임이 줄어듦 (몸 반지름 0.35m 라 벽에 잘리지 않음)
const camera = new THREE.PerspectiveCamera(60, 1, 0.12, 700);
camera.rotation.order = 'YXZ';

const hemi = new THREE.HemisphereLight(0xe4f0ff, 0x8c7c68, 1.55);
const sun = new THREE.DirectionalLight(0xfff3df, 2.3);
sun.position.set(98, 70, 67);
sun.target.position.set(60, 0, 45);
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 260 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(hemi, sun, sun.target);

const sky = buildSky(scene);
const fx = new Effects(scene);
const vm = new ViewModel();
const hud = new Hud();
const player = new Player({ query: () => [], ladders: [], pads: [] });
// ── 맵 (화물항 / 눈 덮인 마을). world 는 지금 맵의 내용을 바꿔 끼우는 그릇 — 다른 모듈은 같은 객체를 계속 씀
const MAP_BUILD = { harbor: buildMap, snow: buildSnowMap };
const MAP_NAME = { harbor: '화물항', snow: '눈 덮인 마을', random: '무작위' };
const MKEY = 'hihgg.map';
const worlds = {}, targetsOf = {};
const world = {};
const targets = [];
let curMap = null;
const snowFx = new SnowFx(scene);
const rockets = new Rockets(scene, world, fx);
const ATMO = { hemi: hemi.intensity, sun: sun.intensity, skyColor: sky.sky.material.color.getHex() };
// 맵 바꾸기 (처음 짓는 맵은 그때 지음). 바뀌었으면 true
function useMap(id) {
  if (!MAP_BUILD[id]) id = 'harbor';
  if (id === curMap) return false;
  if (!worlds[id]) worlds[id] = MAP_BUILD[id](scene, renderer);
  for (const [k, w] of Object.entries(worlds)) for (const m of w.meshes) m.visible = k === id;
  for (const k of Object.keys(world)) delete world[k];
  Object.assign(world, worlds[id]);
  curMap = id;
  player.query = world.query; player.ladders = world.ladders; player.pads = world.pads;
  // 과녁 (연습용)도 맵마다
  for (const t of targets) t.root.visible = false;
  if (!targetsOf[id]) targetsOf[id] = world.targetPaths.map((p, i) => new Target(scene, p, i));
  targets.length = 0; targets.push(...targetsOf[id]);
  for (const t of targets) t.root.visible = mode !== 'room';
  // 안개·하늘·빛: 마을은 눈보라 (60m 부터 흐림, 흐린 하늘)
  scene.fog.color.setHex(world.fog[0]); scene.fog.near = world.fog[1]; scene.fog.far = world.fog[2];
  const snowy = !!world.snow;
  sky.sky.material.color.setHex(snowy ? 0xb4bfcc : ATMO.skyColor);
  sky.clouds.visible = !snowy;
  hemi.intensity = snowy ? ATMO.hemi * 1.05 : ATMO.hemi;
  sun.intensity = snowy ? ATMO.sun * 0.55 : ATMO.sun;
  snowFx.setOn(snowy);
  fx.decals.count = 0; fx.decalIdx = 0;
  rockets.clear();
  return true;
}
let wantMap = 'harbor'; // 연습·메뉴에서 고른 맵 (브라우저에 저장)
try { const m = localStorage.getItem(MKEY); if (MAP_BUILD[m]) wantMap = m; } catch { /* 무시 */ }
// ── 장비 (4단계): 고른 것(wantLo)은 브라우저에 저장. 지금 쓰는 것(lo)은 방에서는 호스트가 정해 준 것
const LKEY = 'blockfps.loadout.v1';
let wantLo = cleanLoadout(null);
try { wantLo = cleanLoadout(JSON.parse(localStorage.getItem(LKEY) || 'null')); } catch { /* 무시 */ }
let lo = { ...wantLo };
let cls = CLASSES[lo.c];
let guns = [];            // [주무기, 보조, 칼]
let slot = 0, lastSlot = 1;
let gun = null, gunDef = WEAPONS[lo.p];

// ── 상태
let state = 'loading';   // loading | menu | play
let mode = 'practice';   // practice | room
let paused = false;
let net = null;
const remotes = new Map(); // peerId → RemotePlayer
let mySkin = 0;
let tickCount = 0;
let joinTimer = null;
// 개인전 (3단계)
let isHost = false, hostId = null, host = null;
let match = null, matchAt = 0;         // 호스트가 마지막으로 보낸 경기 상태와 받은 시각
useMap(wantMap);
let dead = false, deadAt = 0, deathBy = null;
let protectUntil = 0;
const underwater = { on: false, el: Object.assign(document.createElement('div'), { id: 'underwater' }) };
Object.assign(underwater.el.style, { position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', transition: 'opacity .25s',
  background: 'radial-gradient(ellipse at 50% 0%, rgba(60,140,170,.55), rgba(10,45,70,.85))', zIndex: '2' });
document.body.appendChild(underwater.el);
let fellAt = 0, fellSentAt = 0;          // 바다에 빠진 시각 (0 = 아님)
let shotSeq = 0;
let shotClock = 0; // 발사 시각(ms). 한 프레임에 여러 발이 나가도 연사 간격만큼 벌려 둠
let myReady = false;
let lastCount = -1;
let maxHp = cls.hp;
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
let wheelAcc = 0;
document.addEventListener('wheel', (e) => {
  if (state !== 'play' || !locked) return;
  wheelAcc += Math.sign(e.deltaY);
}, { passive: true });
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
    paused = false; show('pause', false); show('lockPrompt', false); show('lobby', false);
  } else if (!BF.bot) {
    mouse.left = mouse.right = false; keys.clear();
    if (!$('settings').classList.contains('hidden') || !$('help').classList.contains('hidden') || classMenu.isOpen) return;
    paused = true;
    if (mode === 'room' && phase() === 'result') return; // 결과 화면이 떠 있음
    if (mode === 'room' && phase() === 'lobby') { renderLobby(); show('lobby', true); } else show('pause', true);
  }
});
document.addEventListener('pointerlockerror', () => {
  if (state === 'play' && !BF.bot) hud.toast('잠시 후 다시 클릭해 주세요');
});
$('lockPrompt').addEventListener('click', requestLock);

// ── 채팅 (5단계): Enter 전체, T 팀 (팀전). 방 안에서만
let chatOpen = false, chatTeam = false, lastChatAt = 0;
const chatInput = $('chatInput');
function openChat(team) {
  if (mode !== 'room' || !net) return;
  chatOpen = true; chatTeam = team && isTdm();
  keys.clear(); mouse.left = false;
  $('chatMode').textContent = chatTeam ? '팀' : '전체';
  $('chatMode').classList.toggle('team', chatTeam);
  show('chatBox', true);
  chatInput.value = '';
  chatInput.focus();
  setTimeout(() => { if (chatInput.value.length <= 1 && /^[tTㅅ\n]?$/.test(chatInput.value)) chatInput.value = ''; }, 0);
}
function closeChat() { chatOpen = false; show('chatBox', false); chatInput.blur(); }
function sendChat() {
  const m = chatInput.value.replace(/\s+/g, ' ').trim().slice(0, 80);
  closeChat();
  if (!m || !net) return;
  const now = performance.now();
  if (now - lastChatAt < 600) { hud.chat('', '조금 천천히 보내 주세요', -1, false, true); return; }
  lastChatAt = now;
  const d = { m, tm: chatTeam ? 1 : 0 };
  if (chatTeam) { for (const r of remotes.values()) if (ally(r.id)) net.sendGame('chat', d, r.id); }
  else net.sendGame('chat', d);
  hud.chat(nick, m, teamOf(me()), chatTeam);
}
function onChat(d, from) {
  if (!d || typeof d.m !== 'string' || mode !== 'room') return;
  const m = d.m.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!m || (d.tm && !ally(from))) return;
  hud.chat(nickOf(from), m, teamOf(from), !!d.tm);
}
chatInput.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendChat(); }
  else if (e.key === 'Escape') { e.preventDefault(); closeChat(); }
});
chatInput.addEventListener('blur', () => { if (chatOpen) closeChat(); });

// ── 화면(메뉴) 전환
function show(id, on) { $(id).classList.toggle('hidden', !on); }

const nickInput = $('nick');
try { nickInput.value = (localStorage.getItem(NKEY) || '').slice(0, 10); } catch { /* 저장소가 막힌 브라우저 */ }
nickInput.addEventListener('input', () => { try { localStorage.setItem(NKEY, nickInput.value.trim().slice(0, 10)); } catch { /* 무시 */ } });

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
$('btnLbCopy').addEventListener('click', () => copyText(net ? net.code : '', '코드를 복사했어요'));
$('btnLbLink').addEventListener('click', () => copyText(net ? inviteLink(net.code) : '', '초대 링크를 복사했어요'));
$('lbRows').addEventListener('click', (e) => { if (e.target.closest('[data-invite]')) copyText(net ? inviteLink(net.code) : '', '초대 링크를 복사했어요. 친구에게 보내 주세요'); });
$('btnLbLeave').addEventListener('click', toMenu);
$('btnLbSettings').addEventListener('click', () => openSettings());
$('btnWarm').addEventListener('click', () => { show('lobby', false); requestLock(); });
$('btnReady').addEventListener('click', () => {
  if (isHost) { if (host && host.canStart(net.selfId)) host.start(); return; }
  myReady = !myReady;
  toHost('ready', { on: myReady });
  renderLobby();
});
for (const [id, key] of [['cfgTarget', 'target'], ['cfgTime', 'time'], ['cfgMode', 'mode'], ['cfgMap', 'map']]) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !isHost || !host) return;
    host.setCfg({ ...host.cfg, [key]: key === 'mode' || key === 'map' ? b.dataset.v : +b.dataset.v });
  });
}
// 메뉴에서 맵 고르기 (연습장, 그리고 내가 방을 만들 때 처음 맵)
function renderMenuMap() { for (const b of $('menuMap').children) b.classList.toggle('on', b.dataset.v === wantMap); }
$('menuMap').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !MAP_BUILD[b.dataset.v]) return;
  wantMap = b.dataset.v;
  try { localStorage.setItem(MKEY, wantMap); } catch { /* 무시 */ }
  renderMenuMap();
  if (state !== 'play') useMap(wantMap);
});
renderMenuMap();
$('btnTeam').addEventListener('click', () => { const t = teamOf(me()); if (t === 0 || t === 1) toHost('team', { t: 1 - t }); });
$('btnSettings').addEventListener('click', () => openSettings());
$('btnHelp').addEventListener('click', () => show('help', true));
$('btnHelpClose').addEventListener('click', closeOverlay);
$('btnResume').addEventListener('click', requestLock);
$('btnPauseSettings').addEventListener('click', () => openSettings());
$('btnPauseClass').addEventListener('click', () => openClassMenu());
$('btnLbClass').addEventListener('click', () => openClassMenu());
$('btnClass').addEventListener('click', () => openClassMenu());
$('btnPauseHelp').addEventListener('click', () => show('help', true));
$('btnQuit').addEventListener('click', toMenu);
nickInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') startGame('practice'); });

function closeOverlay() {
  show('help', false); show('settings', false); show('records', false);
  if (classMenu.isOpen) return;
  if (state === 'play' && !locked) {
    paused = true;
    if (mode === 'room' && phase() === 'result') return;
    if (mode === 'room' && phase() === 'lobby') { renderLobby(); show('lobby', true); } else show('pause', true);
  }
}

function readNick() {
  nick = nickInput.value.trim().slice(0, 10) || '플레이어';
  try { localStorage.setItem(NKEY, nick); } catch { /* 무시 */ }
  return nick;
}

// ── 무기·클래스
// 권총·칼은 클래스와 상관없이 정해진 속도 (권총 110%, 칼 130%), 주무기는 클래스 속도 × 총 배율
function speedNow() { return gunDef && gunDef.fixedSpeed ? gunDef.fixedSpeed : cls.speed * (gunDef ? gunDef.speedMul : 1); }
function showWeapon() {
  hud.setWeapon(gunDef.name, cls.name);
  hud.setSlots(guns.map((g) => g.def.name), slot);
  player.speedMul = speedNow();
}
// 새로 받은 탄창으로 세 무기를 다시 만들고 주무기를 듦
function buildGuns() {
  guns = slotsOf(lo).map((k) => new Gun(WEAPONS[k]));
  slot = 0; lastSlot = 1;
  gun = guns[0]; gunDef = gun.def;
  gun.equip();
  vm.setWeapon(gunDef);
  showWeapon();
  sendGunHello();
}
function switchTo(i) {
  if (i === slot || !guns[i] || dead) return;
  lastSlot = slot; slot = i;
  gun = guns[i]; gunDef = gun.def;
  gun.equip();
  vm.setWeapon(gunDef);
  audio.play('draw');
  showWeapon();
  sendGunHello();
}
function sendGunHello() { if (net && net.me && net.me.gun !== gunDef.key) net.sendHello({ gun: gunDef.key }); }
function applyLoadout(l, mh) {
  lo = cleanLoadout(l);
  cls = CLASSES[lo.c];
  maxHp = mh || cls.hp;
  buildGuns();
  hud.setHp(hp, maxHp);
  updateTitleClass();
}
function updateTitleClass() { $('titleClass').textContent = `${CLASSES[wantLo.c].name} · ${WEAPONS[wantLo.p].name}`; }

const classMenu = new ClassMenu((chosen) => {
  if (chosen) {
    const changed = JSON.stringify(chosen) !== JSON.stringify(wantLo);
    wantLo = chosen;
    try { localStorage.setItem(LKEY, JSON.stringify(wantLo)); } catch { /* 무시 */ }
    updateTitleClass();
    if (changed) onLoadoutChosen();
  }
  if (state === 'play') {
    if (mode === 'room' && phase() === 'lobby' && !locked) { renderLobby(); show('lobby', true); }
    else if (!locked) { paused = true; show('pause', true); }
  }
});
// 역전 버프 (방장이 정함: 이번 경기 데스 5↑ & (킬+도움)/데스 ≤ 0.45, 또는 저장된 전적 데스 5↑ & 킬/데스 ≤ 0.45): 받는 피해 -25%, 장전 즉시, 경기 중 클래스 바로 변경
let buffOn = false;
Gun.onInstant = () => audio.play('magIn');
function myBuff() { const r = mode === 'room' && rowOf(me()); return !!(r && r[9]); }
function updateBuff() {
  const on = myBuff() && phase() === 'play';
  Gun.instantReload = on;
  if (on === buffOn) return;
  buffOn = on;
  $('buffTag').classList.toggle('hidden', !on);
  if (on) hud.toast('역전 버프! 받는 피해 -25% · 장전 즉시 · 클래스 바로 변경 (B)', 3500);
}
function openClassMenu() {
  if (state === 'play' && document.pointerLockElement) document.exitPointerLock();
  show('pause', false); show('lobby', false);
  const inMatch = state === 'play' && mode === 'room' && (phase() === 'play' || phase() === 'countdown');
  classMenu.open(wantLo, inMatch ? (myBuff() && !dead ? '역전 버프: 지금 바로 바뀌어요' : '경기 중에는 다음 부활 때 바뀌어요') : '');
}
// 고른 장비 적용: 연습장·메뉴는 바로, 방에서는 호스트에게 알림 (대기실은 바로, 경기 중은 다음 부활)
function onLoadoutChosen() {
  if (state !== 'play' || mode === 'practice') {
    applyLoadout(wantLo);
    hp = maxHp; hud.setHp(hp, maxHp);
    return;
  }
  if (!net) return;
  net.sendHello({ lo: wantLo });
  if (isHost && host) host.setLoadout(net.selfId, wantLo);
  if ((phase() === 'play' || phase() === 'countdown') && !(myBuff() && !dead)) hud.toast(`다음 부활 때 ${CLASSES[wantLo.c].name}(으)로 바뀌어요`, 2500);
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
  $('modeLabel').classList.remove('hidden');
  $('score').classList.toggle('hidden', room);
  $('roomInfo').classList.toggle('hidden', !room);
  $('pauseRoom').classList.toggle('hidden', !room);
  $('btnQuit').textContent = room ? '방 나가기' : '메인 메뉴로';
  if (room) $('roomCode').textContent = net.code;
  if (!room) { useMap(wantMap); applyLoadout(wantLo); }
  respawn();
  Object.assign(stats, { shots: 0, hits: 0, heads: 0, kills: 0, bestTtk: 0 });
  hud.setKills(0);
  playStart = performance.now() / 1000;
  fpsSamples.length = 0;
  hp = maxHp; hud.setHp(hp, maxHp);
  dead = false; protectUntil = 0;
  $('score').classList.toggle('hidden', room);
  $('matchInfo').classList.add('hidden');
  if (room) {
    // 대기실부터. 경기 중에 들어왔다면 호스트가 바로 부활시켜 줌
    renderLobby();
    if (phase() === 'lobby') { show('lobby', true); return; }
  }
  requestLock();
  if (!locked) show('lockPrompt', true);
}

function toMenu() {
  leaveRoom();
  useMap(wantMap);
  buffOn = false; Gun.instantReload = false; $('buffTag').classList.add('hidden');
  for (const t of targets) t.root.visible = true;
  state = 'menu'; paused = false;
  show('pause', false); show('lockPrompt', false); hud.show(false);
  show('title', true);
  // 메뉴로 돌아오면 버튼들이 다시 톡톡 올라옴
  const t = $('title'); t.classList.remove('enter'); void t.offsetWidth; t.classList.add('enter');
  if (document.pointerLockElement) document.exitPointerLock();
}

function respawn() {
  const sp = world.spawns[Math.floor(Math.random() * world.spawns.length)];
  player.spawn(sp.x, sp.y + 0.001, sp.z, sp.yaw);
  fellAt = 0;
  if (mode === 'practice') applyLoadout(wantLo); else buildGuns();
  hp = maxHp; hud.setHp(hp, maxHp);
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

function netFail(msg, title = '연결하지 못했어요') {
  leaveRoom();
  if (state === 'play') toMenu();
  connecting(title, msg, true);
}

function makeNet() {
  return new Net({
    onPeer: (id, hello) => {
      // 방이 가득 찼으면(나 포함 9번째) 방장이 "가득 찼다"고 알려 내보냄. 다른 사람 화면에도 띄우지 않음
      if (isHost && host) {
        if (!host.addPlayer(id, hello.nick, hello.lo, hello.rk)) { net.sendGame('full', {}, id); return; }
        peerLo.set(id, JSON.stringify(hello.lo));
      } else if (net.list().length >= MAX_PLAYERS) return;
      addRemote(id, hello);
      onHostClaim(id, hello);
      hud.sysMessage(`${hello.nick}님이 들어왔어요`);
      if (state === 'play') audio.play('countdown');
      pickSkin();
      // 코드로 들어가는 중이었다면 첫 사람과 이어진 순간 입장
      if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; startGame('room'); }
    },
    onPeerUpdate: (id, hello) => {
      const r = remotes.get(id);
      if (r && (r.skin !== hello.skin || r.nick !== hello.nick)) { removeRemote(id); addRemote(id, hello, r); }
      else if (r) r.setGun(gunUrlOf(hello.gun));
      onHostClaim(id, hello);
      if (isHost && host) {
        host.setNick(id, hello.nick);
        const l = JSON.stringify(hello.lo);
        if (peerLo.get(id) !== l) { peerLo.set(id, l); host.setLoadout(id, hello.lo); }
        if (hello.rk) host.setCareer(id, hello.rk);
      }
      pickSkin();
    },
    onLeave: (id, hello) => {
      const shown = remotes.has(id); // 가득 차서 내보낸 사람은 화면에 띄운 적이 없음
      removeRemote(id);
      if (isHost && host) host.removePlayer(id);
      if (id === hostId) {
        // 방이 끝나지 않고, 남은 사람 중 가장 먼저 들어온 사람이 방장을 이어 맡음
        setHost(null);
        hostWait = performance.now() - (HOST_WAIT_MS - HOST_SWAP_MS);
        hud.sysMessage(`방장 ${hello.nick}님이 나갔어요. 새 방장을 정하는 중…`);
        renderLobby();
        return;
      }
      if (state === 'play' && shown) hud.sysMessage(`${hello.nick}님이 나갔어요`);
      renderLobby();
    },
    onPos: (id, snap, t) => { const r = remotes.get(id); if (r) r.push(snap, t); },
    onShot: (id, d) => { if (isHost && host) host.onShot(id); remoteShot(id, d); },
    onGame: (t, d, from) => onGame(t, d, from),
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

const peerLo = new Map(); // 호스트: 사람마다 마지막으로 받은 장비
const gunUrlOf = (key) => (WEAPONS[key] || WEAPONS.AssaultRifle_2).model;
function addRemote(id, hello, old) {
  const r = new RemotePlayer(scene, { id, nick: hello.nick, skin: hello.skin, gunUrl: gunUrlOf(hello.gun) });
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
  isHost = true;
  try {
    await net.join(code, { nick, skin: mySkin, gun: wantLo.p, lo: wantLo, rk: careerOf(), host: true });
  } catch (e) {
    console.error(e);
    netFail('접속 기능을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    return;
  }
  if (!net) return; // 그 사이 취소
  startHosting();
  applyLoadout(wantLo);
  history.replaceState(null, '', `?r=${code}`);
  startGame('room');
}

// 내가 방장이 되어 경기 규칙(HostMatch)을 돌림
function startHosting() {
  isHost = true; hostId = net.selfId; hostWait = 0;
  host = new HostMatch({
    now: () => performance.now(),
    get spawns() { return world.spawns; },
    get safeDist() { return world.safeDist; },
    setMap: (id) => useMap(id),
    visible: lineClear,
    posOf: (id) => (id === net.selfId ? player.pos : remotes.get(id) ? remotes.get(id).pos.toArray() : null),
    send: hostSend,
  });
  // 방장을 이어 맡으면 하던 규칙·맵을 그대로, 새 방이면 메뉴에서 고른 맵으로
  if (match && match.cfg) host.cfg = { ...host.cfg, ...match.cfg };
  else host.cfg.map = curMap;
  host.mapNow = curMap;
  host.addPlayer(net.selfId, nick, wantLo, careerOf());
  for (const p of net.list()) { host.addPlayer(p.id, p.nick, p.lo, p.rk); peerLo.set(p.id, JSON.stringify(p.lo)); }
}

// ── 방장 정하기
// 방장이 나갔거나, 모두 코드로만 들어와 방장이 없으면 → 가장 먼저 들어온 사람(같으면 id 순)이 방장을 맡는다.
// 모두 같은 규칙으로 고르므로 한 사람만 방장이 된다.
const HOST_WAIT_MS = 4000;  // 처음 들어왔을 때: 방장 인사가 늦게 올 수도 있어 넉넉히 기다림
const HOST_SWAP_MS = 800;   // 방장이 나갔을 때: 바로 이어 맡음
let hostWait = 0;
let hostElected = false;    // 방을 만든 게 아니라 이어 맡은 방장인지
const hostRank = (a, b) => (a.joinedAt - b.joinedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
function setHost(id) {
  if (hostId === id) return;
  hostId = id;
  myReady = false; // 새 방장은 내 준비 상태를 모름
  renderLobby();
}
function onHostClaim(id, hello) {
  if (hello.host) {
    if (isHost) {
      // 이어 맡은 방장끼리 겹치면 먼저 들어온 쪽만 남음
      if (hostElected && hostRank({ id, joinedAt: hello.joinedAt }, { id: net.selfId, joinedAt: net.me.joinedAt }) < 0) stepDown(id);
      return;
    }
    // 방장은 정해진 한 명만 인정 (다른 사람이 방장인 척 못 하게)
    if (!hostId) { setHost(id); hostWait = 0; }
  } else if (id === hostId && !isHost) {
    // 방장이 방장을 내려놓음 → 다시 정함
    setHost(null);
    hostWait = performance.now() - (HOST_WAIT_MS - HOST_SWAP_MS);
  }
}
function stepDown(newHost) {
  isHost = false; host = null; hostElected = false; peerLo.clear();
  net.sendHello({ host: false });
  setHost(newHost);
  renderLobby();
}
function electTick(now) {
  if (mode !== 'room' || !net || !net.selfId || isHost || hostId || joinTimer) { if (hostId || isHost) hostWait = 0; return; }
  // 이미 방장이라고 인사한 사람이 있으면 그 사람을 따름
  const claimed = net.list().filter((p) => p.host).sort(hostRank)[0];
  if (claimed) { setHost(claimed.id); hostWait = 0; renderLobby(); return; }
  if (!hostWait) { hostWait = now; renderLobby(); return; }
  if (now - hostWait < HOST_WAIT_MS) return;
  const first = [{ id: net.selfId, joinedAt: net.me.joinedAt }, ...net.list()].sort(hostRank)[0];
  if (first.id !== net.selfId) return; // 다른 사람이 맡을 차례
  const wasMatch = !!match;
  startHosting();
  hostElected = true;
  net.sendHello({ host: true });
  // 하던 경기는 끝나고 대기실로: 모두 다시 살아남
  if (wasMatch) for (const p of host.players.values()) host.spawn(p, false);
  host.broadcast();
  hud.sysMessage('내가 방장이 됐어요');
  renderLobby();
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
  isHost = false;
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
    applyLoadout(wantLo);
    await net.join(code, { nick, skin: mySkin, gun: wantLo.p, lo: wantLo, rk: careerOf() });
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
  isHost = false; hostId = null; host = null; match = null; peerLo.clear(); hostWait = 0; hostElected = false;
  dead = false; protectUntil = 0; myReady = false;
  for (const id of ['lobby', 'result']) show(id, false);
  closeChat(); $('chatLog').innerHTML = '';
  $('countdown').classList.add('hidden'); $('death').classList.add('hidden');
}

// ── 개인전 (3단계)
// a 에서 b 까지 막는 것이 없으면 true (부활 지점이 적 눈에 보이는지)
function lineClear(a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const dist = Math.hypot(d[0], d[1], d[2]);
  if (dist < 0.01) return true;
  return !world.raycast(a, [d[0] / dist, d[1] / dist, d[2] / dist], dist);
}
const phase = () => (match ? match.ph : 'lobby');
const me = () => (net ? net.selfId : null);
function nickOf(id) {
  if (id === me()) return nick;
  const p = net && net.peers.get(id);
  if (p && p.hello) return p.hello.nick;
  const row = match && match.list.find((r) => r[0] === id);
  return row ? row[1] : '???';
}
const skinOf = (id) => (id === me() ? mySkin : (net && net.peers.get(id)?.hello?.skin) || 0);
// 팀 데스매치 (5단계)
const isTdm = () => mode === 'room' && !!match && match.cfg.mode === 'tdm';
const rowOf = (id) => (match ? match.list.find((r) => r[0] === id) : null);
// 팀전이면 0 빨강 / 1 파랑, 개인전이면 -1
function teamOf(id) { if (!isTdm()) return -1; const r = rowOf(id); return r && (r[7] === 0 || r[7] === 1) ? r[7] : -1; }
const ally = (id) => isTdm() && id !== me() && teamOf(id) >= 0 && teamOf(id) === teamOf(me());
const TEAM_NAME = ['빨강', '파랑'];

// 호스트가 보내는 메시지: 모두에게 보내고 나에게도 바로 적용
function hostSend(t, d, to) {
  if (!net) return;
  if (!to) { net.sendGame(t, d); applyGame(t, d); }
  else if (to === net.selfId) applyGame(t, d);
  else net.sendGame(t, d, to);
}
// 호스트에게 보내기 (내가 호스트면 바로 처리)
function toHost(t, d) {
  if (isHost && host) hostRecv(t, d, net.selfId);
  else if (hostId) net.sendGame(t, d, hostId);
}
function hostRecv(t, d, from) {
  if (!host || !d || typeof d !== 'object') return;
  if (t === 'hit') host.onHit(from, d);
  else if (t === 'ready') host.setReady(from, d.on);
  else if (t === 'fell') host.onFell(from);
  else if (t === 'team') host.setTeam(from, d.t | 0);
}

function onGame(t, d, from) {
  if (t === 'chat') { onChat(d, from); return; }
  if (t === 'full') {
    // 방장이 보낸 것만 (방장 인사보다 먼저 와도 되게 인사에 적힌 방장 표시도 봄)
    if (from === hostId || net.list().find((p) => p.id === from)?.host) netFail(`방이 가득 찼어요 (최대 ${MAX_PLAYERS}명)`, '들어갈 수 없어요');
    return;
  }
  if (isHost && (t === 'hit' || t === 'ready' || t === 'fell' || t === 'team')) { hostRecv(t, d, from); return; }
  // 체력·처치·부활·경기 상태는 호스트가 보낸 것만 믿음
  if (from !== hostId || !d || typeof d !== 'object') return;
  if (['hp', 'kill', 'spawn', 'match', 'lo'].includes(t)) applyGame(t, d);
}

// 방장이 보낸 경기 상태를 화면에 넣기 전에 정리 (숫자는 숫자로, 아이디는 정해진 모양만)
const int = (v) => (Number.isFinite(+v) ? Math.trunc(+v) : 0);
const okId = (v) => typeof v === 'string' && ID_RE.test(v);
const pair = (v) => (Array.isArray(v) && okId(v[0]) ? [v[0], int(v[1])] : null);
function cleanMatch(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.list)) return null;
  const c = d.cfg && typeof d.cfg === 'object' ? d.cfg : {};
  const list = d.list.filter((r) => Array.isArray(r) && okId(r[0])).slice(0, MAX_PLAYERS)
    .map((r) => [r[0], String(r[1] ?? '').slice(0, 10), int(r[2]), int(r[3]), int(r[4]), r[5] ? 1 : 0, r[6] ? 1 : 0, r[7] === 1 ? 1 : 0, int(r[8]), r[9] === 1 ? 1 : 0]);
  const ts = (v) => (Array.isArray(v) ? [int(v[0]), int(v[1])] : [0, 0]);
  const r = d.res && typeof d.res === 'object' ? d.res : null;
  return {
    ph: ['lobby', 'countdown', 'play', 'result'].includes(d.ph) ? d.ph : 'lobby',
    left: Math.max(0, Number(d.left) || 0),
    cfg: { mode: c.mode === 'tdm' ? 'tdm' : 'ffa', target: int(c.target), time: int(c.time), map: MAP_NAME[c.map] ? c.map : 'harbor' },
    mp: MAP_BUILD[d.mp] ? d.mp : null,
    ts: ts(d.ts), ot: d.ot ? 1 : 0, list,
    res: r && {
      reason: String(r.reason || '').slice(0, 40), mode: r.mode === 'tdm' ? 'tdm' : 'ffa', ts: ts(r.ts),
      winTeam: r.winTeam === 0 || r.winTeam === 1 ? r.winTeam : -1, win: okId(r.win) ? r.win : null,
      mvp: pair(r.mvp), head: pair(r.head), streak: pair(r.streak),
    },
  };
}

function applyGame(t, d) {
  if (t === 'match') {
    const prev = match ? match.ph : null;
    d = cleanMatch(d); if (!d) return;
    match = d; matchAt = performance.now();
    if (d.mp && !isHost) useMap(d.mp); // 방장이 고른 맵으로
    if (prev !== d.ph) onPhase(prev, d.ph);
    updateBuff();
    renderLobby();
    if (d.ph === 'result') renderResult();
  } else if (t === 'lo') {
    // 대기실에서 바꾼 장비를 호스트가 받아 줌
    if (d.v === me()) { hp = Math.max(0, Number(d.hp) || 0); applyLoadout(d.lo, Number(d.mh) || 0); }
  } else if (t === 'spawn') {
    if (d.v === me()) spawnAt(d.p | 0, d.pr | 0, d);
    else { const r = remotes.get(d.v); if (r) r.markAlive(); }
  } else if (t === 'hp') {
    if (d.v === me() && !dead) {
      const before = hp;
      hp = Math.max(0, Number(d.hp) || 0);
      hud.setHp(hp, maxHp);
      if (hp < before) {
        audio.play('hurt');
        hud.hurt((before - hp) / maxHp);
        // 맞으면 화면이 옆으로 툭 기울어짐 (조준 방향은 그대로)
        camFx.hitRoll += (Math.random() < 0.5 ? -1 : 1) * (1.2 + 4 * Math.min(1, (before - hp) / maxHp)) * DEG;
        const r = remotes.get(d.a);
        if (r) {
          // 화면 위쪽 = 내가 보는 방향, 시계 방향 각도
          const ang = Math.atan2(r.pos.x - player.pos[0], r.pos.z - player.pos[2]);
          const fwd = Math.atan2(-Math.sin(player.yaw), -Math.cos(player.yaw));
          hud.hitDir(-(ang - fwd));
        }
      }
    }
  } else if (t === 'kill') {
    const victim = d.v === me();
    if (d.self) {
      // 자폭 (바주카포에 내가 맞음)
      hud.killfeed(nickOf(d.v), `${d.w} 자폭`, '', false, victim, teamOf(d.v));
      if (victim) { recDeath(); die(d.v, d.w, false, true); }
      else { const r = remotes.get(d.v); if (r) r.markDead(null); }
      return;
    }
    const mine = !!d.k && d.k === me();
    if (!d.k) hud.killfeed(nickOf(d.v), '바다에 빠짐', '', false, victim, teamOf(d.v));
    else hud.killfeed(nickOf(d.k), d.f ? '바다로 떨어뜨림' : d.sb ? '자폭 유도' : d.w, nickOf(d.v), !!d.h, mine || victim, teamOf(d.k), teamOf(d.v));
    if (mine) {
      hud.hitmarker('kill'); audio.play('kill');
      const n = myMultiKill();
      recKill(d, n);
    } else if (d.k) {
      // 다른 사람의 연속 처치는 처치 알림 줄에 (2~5, 그 뒤로는 5명마다)
      const n = Number(d.s) || 0;
      if (n >= 2 && (n <= 5 || n % 5 === 0)) hud.killStreak(`${nickOf(d.k)} ${multiName(n)}!`);
    }
    if (victim) { recDeath(); die(d.k, d.w, !!d.f, false, d); }
    else {
      const r = remotes.get(d.v);
      if (r) {
        // 쏜 사람 반대쪽으로 밀려 쓰러짐
        const kp = d.k === me() ? { x: player.pos[0], z: player.pos[2] } : remotes.get(d.k) ? remotes.get(d.k).pos : null;
        r.markDead(kp && !d.f ? [r.pos.x - kp.x, r.pos.z - kp.z] : null);
      }
    }
  }
}

// ── 멀티 킬: 시간 제한 없이 죽지 않고 이어서 처치한 수 (2 = DOUBLE KILL)
const MULTI_NAME = { 2: 'DOUBLE KILL', 3: 'TRIPLE KILL', 4: 'QUADRA KILL', 5: 'PENTA KILL' };
const multiName = (n) => MULTI_NAME[n] || `${n} KILLS`;
let myMulti = 0;
function myMultiKill() {
  myMulti++;
  if (myMulti >= 2) { hud.multiKill(myMulti); audio.play('multi', myMulti); }
  return myMulti;
}

// ── 내 전적 (친구 방 경기만)
let rec = loadRecords();
const keyOfName = (name) => Object.keys(WEAPONS).find((k) => WEAPONS[k].name === name) || null;
function recKill(d, multi) {
  rec.kills++;
  if (d.h) rec.heads++;
  rec.bestStreak = Math.max(rec.bestStreak, Number(d.s) || 0);
  rec.bestMulti = Math.max(rec.bestMulti, multi);
  const k = keyOfName(d.w);
  if (k) rec.weapons[k] = (rec.weapons[k] || 0) + 1;
  const r = remotes.get(d.v);
  if (r && !d.f) rec.farKill = Math.max(rec.farKill, Math.round(Math.hypot(r.pos.x - player.pos[0], r.pos.y - player.pos[1], r.pos.z - player.pos[2])));
  saveRecords(rec);
}
function recDeath() { rec.deaths++; saveRecords(rec); }
// 저장된 전적 [킬, 데스] → 방장에게 (역전 버프 판단). 방에 들어갈 때와 경기가 끝날 때 보냄
const careerOf = () => [rec.kills | 0, rec.deaths | 0];
function sendCareer() {
  if (!net) return;
  const c = careerOf();
  if (isHost && host) host.setCareer(net.selfId, c);
  net.sendHello({ rk: c });
}
let recSaveAt = 0;
function recTick(dt) {
  if (mode !== 'room' || phase() !== 'play') return;
  rec.playSec += dt;
  const now = performance.now();
  if (now - recSaveAt > 15000) { recSaveAt = now; saveRecords(rec); }
}
window.addEventListener('pagehide', () => saveRecords(rec));

function renderRecords() {
  rec = loadRecords();
  const R = rec, pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const kd = R.deaths ? (R.kills / R.deaths).toFixed(2) : R.kills.toFixed(2);
  const min = Math.round(R.playSec / 60);
  const time = min >= 60 ? `${Math.floor(min / 60)}<em>시간</em> ${min % 60}<em>분</em>` : `${min}<em>분</em>`;
  const tiles = [
    ['처치', R.kills, true], ['죽음', R.deaths], ['K/D', kd, true], ['머리 처치', `${pct(R.heads, R.kills)}<em>%</em>`],
    ['경기', R.matches], ['승리', `${R.wins}<em>(${pct(R.wins, R.matches)}%)</em>`, true], ['최고 연속 처치', R.bestStreak],
    ['가장 먼 처치', `${R.farKill}<em>m</em>`], ['플레이 시간', time],
  ];
  $('recTiles').innerHTML = tiles.map(([n, v, hi]) => `<div class="${hi ? 'hi' : ''}"><small>${n}</small><b>${v}</b></div>`).join('');
  const guns = Object.entries(R.weapons).filter(([k, v]) => WEAPONS[k] && v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const top = guns.length ? guns[0][1] : 1;
  $('recGuns').innerHTML = guns.length
    ? guns.map(([k, v]) => `<div class="g"><span>${escapeHtml(WEAPONS[k].name)}</span><i><em style="width:${Math.round((v / top) * 100)}%"></em></i><span>${v}</span></div>`).join('')
    : '<div class="none">아직 처치 기록이 없어요. 친구 방에서 경기를 해 보세요!</div>';
  const d = new Date(R.since);
  $('recSince').textContent = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일부터 기록`;
}
$('btnRecords').addEventListener('click', () => { renderRecords(); show('records', true); });
$('btnRecClose').addEventListener('click', () => show('records', false));
$('btnRecClear').addEventListener('click', () => {
  if (!confirm('내 전적을 모두 지울까요? 되돌릴 수 없어요.')) return;
  rec = clearRecords(); renderRecords();
});

let deathZoom = 1;
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// 처치한 사람 머리 위 빨간 표시 (벽 너머로도 보임)
const killerMark = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ff4d5a'; g.strokeStyle = '#2a1f3d'; g.lineWidth = 6; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(10, 14); g.lineTo(54, 14); g.lineTo(32, 52); g.closePath(); g.stroke(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true }));
  m.scale.set(0.045, 0.045, 1); m.renderOrder = 999; m.visible = false;
  return m;
})();
scene.add(killerMark);
function updateKillerMark(now) {
  const kr = dead && deathBy && remotes.get(deathBy.id);
  killerMark.visible = !!(kr && kr.seen);
  if (!killerMark.visible) return;
  killerMark.position.set(kr.pos.x, kr.pos.y + kr.height + 0.45 + Math.sin(now * 5) * 0.06, kr.pos.z);
}
function die(killer, weapon, fell = false, self = false, info = null) {
  dead = true; deadAt = performance.now();
  deathBy = killer ? { nick: nickOf(killer), weapon, id: killer } : null;
  myMulti = 0;
  deathZoom = 1;
  showDeathCard(self ? null : killer, weapon, info);
  hp = 0; hud.setHp(0, maxHp);
  mouse.left = false;
  if (self) $('deathBy').innerHTML = `내 <em>${escapeHtml(weapon || '')}</em>에 맞았어요`;
  else if (!killer) $('deathBy').textContent = '바다에 빠졌어요';
  else if (fell) $('deathBy').innerHTML = `<em>${escapeHtml(deathBy.nick)}</em>님에게 맞고 바다에 빠짐`;
  else if (info && info.sb) $('deathBy').innerHTML = `<em>${escapeHtml(deathBy.nick)}</em>님에게 맞은 뒤 내 바주카포에 맞음 (처치는 ${escapeHtml(deathBy.nick)}님)`;
  else $('deathBy').innerHTML = `<em>${escapeHtml(deathBy.nick)}</em>님에게 처치됨 <small>(${escapeHtml(weapon || '')})</small>`;
  $('death').classList.remove('hidden');
}

// 처치 화면: 나를 처치한 사람의 이름·무기·남은 체력·거리
function showDeathCard(killer, weapon, info) {
  const card = $('deathCard');
  const r = killer && killer !== me() ? remotes.get(killer) : null;
  if (!r || !info) { card.classList.add('hidden'); return; }
  const ah = Math.max(0, Number(info.ah) || 0), am = Math.max(1, Number(info.am) || 100);
  const dist = Math.hypot(r.pos.x - player.pos[0], r.pos.y - player.pos[1], r.pos.z - player.pos[2]);
  $('dcSkin').style.background = '#' + SKINS[skinOf(killer) % SKINS.length].shirt.toString(16).padStart(6, '0');
  $('dcNick').textContent = nickOf(killer);
  $('dcWeapon').textContent = weapon || '';
  $('dcHpBar').style.width = `${Math.round(Math.min(1, ah / am) * 100)}%`;
  $('dcInfo').textContent = `남은 체력 ${ah}/${am} · ${Math.round(dist)}m${info.h ? ' · 머리' : ''}${info.f ? ' · 바다로 떨어뜨림' : ''}`;
  card.classList.remove('hidden');
}

function spawnAt(idx, protectMs, d = {}) {
  if (d.m && MAP_BUILD[d.m]) useMap(d.m); // 다른 맵의 부활 지점이면 맵부터 바꿈
  const S = world.spawns;
  const sp = S[Math.max(0, Math.min(S.length - 1, idx))];
  player.spawn(sp.x, sp.y + 0.001, sp.z, sp.yaw);
  fellAt = 0;
  player.pitch = 0;
  dead = false;
  killerMark.visible = false; deathZoom = 1;
  if (d.lo) applyLoadout(d.lo, Number(d.mh) || 0); else buildGuns();
  hp = maxHp; hud.setHp(hp, maxHp);
  deathBy = null;
  $('death').classList.add('hidden');
  protectUntil = protectMs ? performance.now() + protectMs : 0;
}

function onPhase(prev, ph) {
  const cd = $('countdown');
  if (ph === 'countdown') {
    show('lobby', false); show('result', false); show('pause', false);
    Object.assign(stats, { shots: 0, hits: 0, heads: 0, kills: 0, bestTtk: 0 });
    lastCount = -1;
    if (!locked && !BF.bot) show('lockPrompt', true);
  } else if (ph === 'play') {
    if (prev === 'countdown') { cd.textContent = '시작!'; cd.className = 'go'; audio.play('go'); setTimeout(() => cd.classList.add('hidden'), 900); }
    show('lobby', false); show('result', false);
    if (!locked && !BF.bot) show('lockPrompt', true);
  } else if (ph === 'result') {
    cd.classList.add('hidden');
    setTimeout(sendCareer, 500); // 이번 경기까지 더한 전적
    $('death').classList.add('hidden');
    show('pause', false); show('lockPrompt', false);
    show('result', true);
    if (document.pointerLockElement) document.exitPointerLock();
    const res = match.res || {};
    const win = res.mode === 'tdm' ? res.winTeam === (rowOf(me()) || [])[7] : res.win === me();
    audio.play(win ? 'win' : 'lose');
    // 끝까지 한 경기만 전적에 (경기 중에 들어왔어도 포함)
    if (prev === 'play') { rec.matches++; if (win) rec.wins++; saveRecords(rec); }
  } else if (ph === 'lobby') {
    show('result', false);
    myReady = false;
    if (!locked) show('lobby', true);
  }
}

function sortedList() {
  return (match ? match.list.slice() : []).sort((a, b) => b[2] - a[2] || a[3] - b[3] || b[4] - a[4]);
}

const MINI_HAT = '<svg class="hat" viewBox="0 0 120 90" aria-hidden="true"><path d="M14 66 C30 30 60 6 92 10 C104 12 110 22 104 34 C96 26 86 26 78 34 C70 44 66 56 64 66 Z" fill="#e8434f" stroke="#2a1f3d" stroke-width="6" stroke-linejoin="round"/><rect x="6" y="60" width="72" height="20" rx="10" fill="#fff" stroke="#2a1f3d" stroke-width="6"/><circle cx="104" cy="38" r="12" fill="#fff" stroke="#2a1f3d" stroke-width="6"/></svg>';
function renderLobby() {
  if (!net || mode !== 'room') return;
  $('lbCode').textContent = net.code;
  const pings = new Map(net.list().map((p) => [p.id, p.ping]));
  const rows = match ? match.list.slice() : [[me(), nick, 0, 0, 0, 1, 0, 0, 0, 0], ...net.list().map((p) => [p.id, p.nick, 0, 0, 0, 1, 0, 0, 0, 0])];
  const tdm = !!match && match.cfg.mode === 'tdm';
  if (tdm) rows.sort((a, b) => a[7] - b[7]);
  // 참가자 카드: 개인전은 8칸, 팀전은 팀마다 4칸. 빈 칸을 누르면 초대 링크 복사
  const card = (r) => {
    const [id, n, , , , , ready, team] = r;
    const c = '#' + SKINS[skinOf(id) % SKINS.length].shirt.toString(16).padStart(6, '0');
    const badge = id === hostId ? '<span class="badge host">방장</span>' : ready ? '<span class="badge ready">준비 완료</span>' : '<span class="badge wait">기다리는 중</span>';
    const pg = pings.get(id);
    const ping = id === me() ? '' : pg ? `<small class="ping ${pingColor(pg)}">${pg}ms</small>` : '<small class="ping">…</small>';
    return `<div class="pCard${id === me() ? ' me' : ''}${tdm ? ' t' + team : ''}${ready || id === hostId ? ' isReady' : ''}" data-id="${escapeHtml(id)}"><div class="pAva" style="--c:${c}"><i></i>${MINI_HAT}</div><b>${escapeHtml(n)}</b>${badge}${ping}</div>`;
  };
  const empty = (k) => `<button class="pCard empty" data-invite="1" data-id="empty${k}"><span>+</span><small>친구 초대</small></button>`;
  let html = '';
  if (tdm) {
    for (const t of [0, 1]) {
      const mem = rows.filter((r) => r[7] === t);
      html += `<div class="teamLabel t${t}">${TEAM_NAME[t]} 팀 <small>${mem.length}/4</small></div>`;
      html += mem.map(card).join('') + Array.from({ length: Math.max(0, 4 - mem.length) }, (_, k) => empty(t * 4 + k)).join('');
    }
  } else {
    html = rows.map(card).join('') + Array.from({ length: Math.max(0, MAX_PLAYERS - rows.length) }, (_, k) => empty(k)).join('');
  }
  const tb = $('lbRows');
  tb.classList.toggle('tdm', tdm);
  if (tb._html !== html) {
    // 새로 들어온 사람 카드만 톡 튀어나오게 (핑이 바뀔 때마다 다시 움직이지 않도록)
    const seen = tb._ids;
    tb._html = html; tb.innerHTML = html;
    tb._ids = new Set(rows.map((r) => r[0]));
    if (seen) for (const el of tb.querySelectorAll('.pCard:not(.empty)')) if (!seen.has(el.dataset.id)) el.classList.add('new');
  }
  const cfg = (match && match.cfg) || { mode: 'ffa', target: 25, time: 8 };
  // 목표 킬 버튼: 개인전 10/25/40, 팀전 30/50/75
  const tv = cfg.mode === 'tdm' ? [30, 50, 75] : [10, 25, 40];
  [...$('cfgTarget').children].forEach((b, i) => { b.dataset.v = tv[i]; b.textContent = tv[i]; });
  for (const b of $('cfgMode').children) b.classList.toggle('on', b.dataset.v === cfg.mode);
  $('lbMode').textContent = tdm ? '팀 데스매치' : '개인전';
  $('lbMode').classList.toggle('tdm', tdm);
  $('btnTeam').classList.toggle('hidden', !tdm);
  if (tdm) $('btnTeam').textContent = `${TEAM_NAME[1 - (teamOf(me()) === 1 ? 1 : 0)]} 팀으로 옮기기`;
  for (const b of $('cfgTarget').children) b.classList.toggle('on', +b.dataset.v === cfg.target);
  for (const b of $('cfgTime').children) b.classList.toggle('on', +b.dataset.v === cfg.time);
  for (const b of $('cfgMap').children) b.classList.toggle('on', b.dataset.v === (cfg.map || 'harbor'));
  $('lbMap').textContent = MAP_NAME[curMap] + (cfg.map === 'random' ? ' (무작위)' : '');
  $('lbCfg').classList.toggle('locked', !isHost);
  document.querySelector('.lbSide').classList.toggle('locked', !isHost);
  $('lbCount').textContent = `${rows.length} / ${MAX_PLAYERS}명`;
  const btn = $('btnReady');
  const n = rows.length;
  if (isHost) {
    const can = host && host.canStart(net.selfId);
    btn.textContent = '경기 시작';
    btn.disabled = !can;
    btn.classList.remove('on');
    btn.classList.toggle('go', !!can);
    $('lbStatus').textContent = n < 2 ? '친구가 들어오면 시작할 수 있어요. 방 코드를 알려 주세요.' : can ? '모두 준비됐어요. 경기를 시작하세요!' : '모두 [준비]를 누르면 시작할 수 있어요.';
  } else if (!hostId) {
    btn.disabled = true;
    btn.textContent = '준비';
    btn.classList.remove('on', 'go');
    $('lbStatus').textContent = '방장이 없어서 새 방장을 정하는 중이에요… 잠시만 기다려 주세요.';
  } else {
    btn.disabled = false;
    btn.textContent = myReady ? '준비 완료 (취소)' : '준비';
    btn.classList.toggle('on', myReady);
    btn.classList.toggle('go', !myReady);
    $('lbStatus').textContent = `방장이 ${tdm ? '팀 데스매치' : '개인전'} · 목표 ${tdm ? '팀 ' : ''}${cfg.target}킬 · ${cfg.time}분으로 정했어요. ${myReady ? '방장이 시작하길 기다리는 중…' : '[준비]를 눌러 주세요.'}`;
  }
}

function renderResult() {
  if (!match || !match.res) return;
  const res = match.res, list = sortedList();
  const tdm = res.mode === 'tdm';
  const myTeam = (rowOf(me()) || [])[7];
  const win = tdm ? res.winTeam === myTeam : res.win === me();
  if (tdm) {
    $('resTitle').textContent = res.winTeam < 0 ? '무승부' : win ? `${TEAM_NAME[res.winTeam]} 팀 승리! 이겼어요` : `${TEAM_NAME[res.winTeam]} 팀 승리`;
    $('resTeams').innerHTML = `<span class="t0">${res.ts[0]}</span><small>빨강 : 파랑</small><span class="t1">${res.ts[1]}</span>`;
  } else $('resTitle').textContent = win ? '1등! 승리했어요' : `${nickOf(res.win)} 승리`;
  $('resTeams').classList.toggle('hidden', !tdm);
  $('resTitle').className = win ? 'win' : '';
  $('resReason').textContent = res.reason || `${tdm ? '팀 ' : ''}${match.cfg.target}킬 먼저 달성`;
  $('resRows').innerHTML = list.map((r, i) => `<tr class="${r[0] === me() ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:#${SKINS[skinOf(r[0]) % SKINS.length].shirt.toString(16).padStart(6, '0')}"></i><span class="${tdm ? 't' + r[7] : ''}">${escapeHtml(r[1])}</span></td><td>${r[2]}</td><td>${r[3]}</td><td>${r[8]}</td><td>${r[4]}</td></tr>`).join('');
  const aw = (label, v, unit) => `<div><small>${label}</small><b>${v && v[1] > 0 ? escapeHtml(nickOf(v[0])) : '—'}</b><span>${v && v[1] > 0 ? v[1] + unit : ''}</span></div>`;
  $('resAwards').innerHTML = aw('MVP (최다 킬)', res.mvp, '킬') + aw('머리 명중왕', res.head, '번') + aw('최장 연속 처치', res.streak, '연속');
}

// 매 프레임: 남은 시간·점수·카운트다운·부활 대기 표시
function updateMatchHud() {
  if (mode !== 'room' || !match) return;
  const left = Math.max(0, match.left - (performance.now() - matchAt));
  const ph = match.ph;
  $('roomInfo').classList.toggle('hidden', ph === 'play' || ph === 'countdown');
  $('modeLabel').classList.toggle('hidden', ph === 'play' || ph === 'countdown');
  $('matchInfo').classList.toggle('hidden', ph !== 'play' && ph !== 'countdown');
  if (ph === 'play' || ph === 'countdown') {
    const sec = Math.ceil(ph === 'play' ? left / 1000 : match.cfg.time * 60);
    hud.set('mt', $('mTimer'), `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    $('mTimer').classList.toggle('low', ph === 'play' && sec <= 30);
    const list = sortedList();
    const top = list[0], mine = list.find((r) => r[0] === me());
    const ts = match.ts || [0, 0];
    const txt = match.cfg.mode === 'tdm'
      ? `<span class="tsc t0">${ts[0]}</span> : <span class="tsc t1">${ts[1]}</span> <small>/ 목표 ${match.cfg.target}</small>${match.ot ? '<span class="ot">연장전 · 먼저 1킬 하는 팀 승리</span>' : ''}`
      : top ? (top[0] === me() ? `<b>1등 나 ${top[2]}</b>` : `1등 ${escapeHtml(top[1])} ${top[2]} · <b>나 ${mine ? mine[2] : 0}</b>`) + ` / 목표 ${match.cfg.target}` : '';
    const el = $('mScore'); if (el._h !== txt) { el._h = txt; el.innerHTML = txt; }
  }
  const cd = $('countdown');
  if (ph === 'countdown') {
    const n = Math.ceil(left / 1000);
    if (n !== lastCount && n > 0) { lastCount = n; cd.textContent = String(n); cd.className = ''; audio.play('countdown'); }
  }
  if (ph === 'result') hud.set('rb', $('resBack'), `${Math.ceil(left / 1000)}초 뒤 대기실로 돌아가요`);
  if (dead) {
    const r = Math.max(0, Math.ceil((RESPAWN_MS - (performance.now() - deadAt)) / 1000));
    hud.set('dt', $('deathTimer'), r > 0 ? `${r}초 뒤 부활` : '부활하는 중…');
  }
}

// 위치 보내기 (고정 틱 2번에 1번 = 초당 30번)
function sendPos() {
  const f = (player.onGround ? 1 : 0) | (player.crouching ? 2 : 0) | (player.sprinting ? 4 : 0) | (adsT > 0.5 ? 8 : 0) | (gun.reloading ? 16 : 0)
    | (dead ? 32 : 0) | (protectUntil > performance.now() ? 64 : 0);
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
  const def = (typeof d.w === 'string' && Object.hasOwn(WEAPONS, d.w) && WEAPONS[d.w]) || WEAPONS.AssaultRifle_2;
  const m = r.muzzleWorld(tmpV);
  const dist = camera.position.distanceTo(m);
  audio.playAt(def.sound, dist, panOf(m.x, m.z));
  if (d.k === 'melee') { r.swing(d.sd === -1 ? -1 : 1); return; }
  r.fired();
  if (d.k === 'rocket') {
    const dir = Array.isArray(d.d) && d.d.length === 3 && d.d.every(Number.isFinite) ? d.d : null;
    if (!dir || !def.rocket) return;
    // 연사 속도보다 빨리 오는 로켓은 무시 (도배 방지)
    const now = performance.now();
    if (now - (r.lastRocket || 0) < 60000 / def.rpm * 0.7) return;
    r.lastRocket = now;
    const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    rockets.spawn({ o: e, d: dir.map((x) => x / l), from: [m.x, m.y, m.z], def, owner: id, mine: false });
    fx.flash([m.x, m.y, m.z]);
    fx.puff([m.x, m.y, m.z], 'smoke', 4, 0.8, 1.4);
    return;
  }
  const from = [m.x, m.y, m.z];
  fx.tracer(from, e);
  fx.flash(from);
  if (d.k === 'world' && Array.isArray(d.n) && d.n.length === 3) {
    if (d.s !== 'water') fx.decal(e, d.n);
    fx.burst(e, d.n, typeof d.s === 'string' ? d.s : 'concrete', 4);
    audio.playImpact(typeof d.s === 'string' ? d.s : 'concrete', Math.hypot(e[0] - camera.position.x, e[1] - camera.position.y, e[2] - camera.position.z));
  }
}

function updateRemotes(dt) {
  const t = performance.now();
  for (const r of remotes.values()) {
    r.setTeam(teamOf(r.id));
    r.update(dt, t);
    for (const ev of r.events) {
      if (state !== 'play') continue;
      const dist = camera.position.distanceTo(r.pos), pan = panOf(r.pos.x, r.pos.z);
      if (ev === 'step') {
        if (dist < 30) audio.playStepAt(world.surfaceAt(r.pos.x, r.pos.y, r.pos.z), r.sprinting ? 1.1 : 0.8, dist, pan);
        if (world.snowAt(r.pos.x, r.pos.y, r.pos.z)) snowFx.step(r.id, r.pos.x, r.pos.y, r.pos.z, r.yaw);
      } else if (ev === 'land') {
        if (dist < 30) audio.playStepAt(world.surfaceAt(r.pos.x, r.pos.y, r.pos.z), 1.3, dist, pan);
      } else if (ev === 'jump') { if (dist < 25) audio.playAt('jump', dist, pan); }
      else if (ev === 'reload') { if (dist < 25) audio.playAt('magOut', dist * 1.3, pan); }
    }
    r.events.length = 0;
  }
}

function pingColor(ms) { return ms < 80 ? 'good' : ms < 150 ? 'mid' : 'bad'; }
function updateBoard(on) {
  $('board').classList.toggle('hidden', !on);
  if (!on) return;
  const pings = new Map((net ? net.list() : []).map((p) => [p.id, p.ping]));
  const rows = sortedList();
  $('bdCode').textContent = net ? net.code : '';
  const tdm = isTdm();
  $('bdCount').textContent = `${rows.length}/${MAX_PLAYERS}명 · ${tdm ? '팀 데스매치 · 목표 팀 ' : '목표 '}${match ? match.cfg.target : 25}킬`;
  const tb = $('bdRows');
  if (tdm) rows.sort((a, b) => a[7] - b[7]);
  let lastTeam = -1, rank = 0;
  const html = rows.map((r) => {
    let head = '';
    if (tdm && r[7] !== lastTeam) {
      lastTeam = r[7]; rank = 0;
      head = `<tr class="teamHead t${r[7]}"><td colspan="7">${TEAM_NAME[r[7]]} 팀 · ${(match.ts || [0, 0])[r[7]]}킬</td></tr>`;
    }
    const i = rank++;
    const [id, n, k, d, h, , , , as, bf] = r;
    const c = '#' + SKINS[skinOf(id) % SKINS.length].shirt.toString(16).padStart(6, '0');
    const pg = pings.get(id);
    const ping = id === me() ? '<td>나</td>' : pg ? `<td class="${pingColor(pg)}">${pg}</td>` : '<td>…</td>';
    return `${head}<tr class="${id === me() ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:${c}"></i>${escapeHtml(n)}${id === hostId ? ' <small>방장</small>' : ''}${bf ? ' <small class="buffMini">버프</small>' : ''}</td><td>${k}</td><td>${d}</td><td>${as}</td><td>${h}</td>${ping}</tr>`;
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
let sprintRecover = 0, sprintLatch = false;
let wasSprinting = false;
let shake = 0;
let crossGap = 14;
const camFx = { bob: 0, roll: 0, sprintFov: 0, punch: 0, hitRoll: 0 }; // punch: 쏠 때 시야 살짝 넓어짐, hitRoll: 맞을 때 고개 기울어짐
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
  electTick(performance.now());
  if (host) host.tick();
  fx.update(dt);
  if (state === 'play') rockets.update(dt, rocketTargets, onRocketBoom); else if (rockets.list.length) rockets.clear();
  world.update(now);
  snowFx.update(dt, camera, state === 'play' ? vm.light : 1);

  if (state === 'play') playFrame(dt, now);
  else menuFrame(dt);

  pressed.clear(); mouse.leftPressed = false;
  render();
}

function menuFrame(dt) {
  menuAngle += dt * 0.04;
  const r = 72, [cx, , cz] = world.center;
  camera.position.set(cx + Math.cos(menuAngle) * r, 32, cz + Math.sin(menuAngle) * r * 0.85);
  camera.lookAt(cx, 4, cz + 4);
  camera.fov = 55; camera.updateProjectionMatrix();
}

// 바다에 빠짐 (계획서 8장): 연습은 바로 다시 시작, 방에서는 호스트에게 알려 데스 처리
// 바다에 빠지면 바로 죽지 않고 천천히 가라앉는다 (그동안 맞힐 수 있음). 머리까지 잠기면 빠진 것으로 침
const SINK_START = 0.55, SINK_RATE = 0.3, SINK_MAX_S = 5.5;
let sinkPrev = 0;
function sunkNow(now) {
  // 발이 수면 - 1.75 아래 (눈까지 잠김) 이거나 너무 오래 걸리면
  return player.pos[1] < world.seaY - 1.75 || now - fellAt > SINK_MAX_S * 1000;
}
function checkSea() {
  const now = performance.now();
  if (fellAt) {
    // 가라앉는 높이: 처음엔 물 위로 가슴까지, 그 뒤 초당 0.3m
    const t = (now - fellAt) / 1000;
    const floor = world.seaY - SINK_START - SINK_RATE * t;
    // 물에 들어가면 빠르게 가슴까지 잠기고(초당 5m), 그 뒤 floor 를 따라 천천히. 멈춘 상태(경기 중 얼림)에서도 직접 내림
    const dt = Math.min(0.1, (now - (sinkPrev || now)) / 1000); sinkPrev = now;
    player.pos[1] = Math.max(floor, player.pos[1] - Math.max(SINK_RATE, (player.pos[1] - floor) * 5) * dt);
    player.prev[1] = Math.min(player.prev[1], player.pos[1] + 0.05);
    player.vel[0] = player.vel[2] = 0; player.vel[1] = Math.max(player.vel[1], -SINK_RATE);
    if (dead || !sunkNow(now)) return;
    if (mode === 'room' && net) {
      // 방장이 못 받았으면(방장이 바뀌는 중 등) 다시 알림 → 물속에 갇히지 않게
      if (now - fellSentAt > 3500) { fellSentAt = now; toHost('fell', {}); }
    } else if (!fellSentAt) {
      fellSentAt = now; hud.toast('바다에 빠졌어요');
      setTimeout(() => { if (state === 'play' && mode === 'practice' && fellAt) respawn(); }, 600);
    }
    return;
  }
  if (dead || player.pos[1] > world.deathY || player.pos[2] < world.seaZ - 0.5) return;
  fellAt = now; fellSentAt = 0; sinkPrev = now;
  fx.splash([player.pos[0], world.seaY, player.pos[2]]);
  audio.play('splash');
  // 대기실·카운트다운에서는 바로 다시 세움
  if (mode === 'room' && net && phase() !== 'play') { fellSentAt = now; toHost('fell', {}); }
}

function playFrame(dt, now) {
  recTick(dt);
  const inp = readInput();
  const active = !paused && (locked || BF.bot);
  // 죽었거나 카운트다운 중이면 움직이거나 쏠 수 없음 (시점은 돌릴 수 있음)
  const frozen = (mode === 'room' && (dead || phase() === 'countdown' || phase() === 'result')) || fellAt > 0;

  // 마우스 시점 (프레임마다 바로 반영)
  if (active && !BF.bot) {
    // 조준경: 확대한 만큼 감도를 낮춰 화면 속 움직임이 비슷하게
    const k = 0.0018 * settings.sens * (adsT > 0.5 ? settings.adsSens * (gunDef.scope ? 1.3 / gunDef.scope : 1) : 1);
    player.yaw -= mouse.dx * k;
    player.pitch -= mouse.dy * k;
    player.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, player.pitch));
  }
  lastFrameDx = mouse.dx; lastFrameDy = mouse.dy;
  mouse.dx = 0; mouse.dy = 0;

  const can = active && !frozen && !chatOpen;
  if (active && !chatOpen && mode === 'room') {
    if (pressed.has('Enter') || pressed.has('NumpadEnter')) openChat(false);
    else if (pressed.has('KeyT')) openChat(true);
  }
  hud.chatFade(chatOpen);
  const fire = can && inp.trigger;
  const adsWant = can && inp.ads && !gun.reloading && !gun.melee;
  // 한 번 달리기 시작하면 Shift 를 떼도 앞으로 가는 동안 계속 달림 → Shift 를 누른 채 Space 가 안 먹는 키보드·한글 입력기에서도 달리며 점프 가능
  const sprintWant = can && (inp.sprint || (sprintLatch && inp.fwd > 0.5)) && !fire && !adsWant;
  if (can && (pressed.has('KeyC') || inp.crouchPressed)) player.toggleCrouch();
  if (can && (pressed.has('KeyR') || inp.reloadPressed)) gun.startReload();
  // 무기 바꾸기: 1 2 3, Q = 직전 무기, 휠 = 다음·이전
  if (can) {
    if (pressed.has('Digit1')) switchTo(0);
    else if (pressed.has('Digit2')) switchTo(1);
    else if (pressed.has('Digit3')) switchTo(2);
    else if (pressed.has('KeyQ')) switchTo(lastSlot);
    else if (inp.slot !== undefined) { switchTo(inp.slot); inp.slot = undefined; }
    else if (wheelAcc) switchTo((slot + (wheelAcc > 0 ? 1 : 2)) % 3);
  }
  wheelAcc = 0;
  if (active && pressed.has('KeyB')) openClassMenu();
  if (BF.bot) { inp.crouchPressed = false; inp.reloadPressed = false; }

  adsT += ((adsWant ? 1 : 0) - adsT) * Math.min(1, dt / gunDef.adsTime);
  if (Math.abs(adsT - (adsWant ? 1 : 0)) < 0.01) adsT = adsWant ? 1 : 0;
  player.ads = adsT > 0.5;

  // 이동 (초당 60번 고정)
  acc += dt;
  const pin = can ? { fwd: inp.fwd, side: inp.side, jump: inp.jump, sprint: sprintWant } : { fwd: 0, side: 0, jump: false, sprint: false };
  let steps = 0;
  while (acc >= TICK && steps < 6) {
    // 마을: 깊은 눈은 85%, 강 얼음 위는 미끄러움
    const pp = player.pos;
    pin.speedMul = world.speedAt(pp[0], pp[1], pp[2]);
    pin.ice = world.iceAt(pp[0], pp[1], pp[2]);
    player.tick(TICK, pin);
    acc -= TICK; steps++;
    if (net && mode === 'room' && (++tickCount & 1) === 0) sendPos();
    for (const ev of player.events) {
      if (ev === 'step') {
        audio.playStep(world.surfaceAt(player.pos[0], player.pos[1], player.pos[2]), player.sprinting ? 1.2 : 0.8);
        if (world.snowAt(player.pos[0], player.pos[1], player.pos[2])) snowFx.step('me', player.pos[0], player.pos[1], player.pos[2], player.yaw);
      }
      else if (ev === 'land') audio.playStep(world.surfaceAt(player.pos[0], player.pos[1], player.pos[2]), 1.4);
      else if (ev === 'jump') audio.play('jump');
      else if (ev === 'pad') audio.play('pad');
      else if (ev === 'climb') audio.playStep('metal', 0.5);
    }
  }
  if (steps === 6) acc = 0;
  checkSea();
  sprintLatch = player.sprinting;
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
  // 눈이 물속이면 파랗게
  const under = camera.position.y < world.seaY && camera.position.z > world.seaZ;
  if (under !== underwater.on) { underwater.on = under; underwater.el.style.opacity = under ? '1' : '0'; }
  shake *= Math.exp(-20 * dt);
  // 조준경을 보면 조금 흔들림 (앉으면 절반)
  const scoped = !!gunDef.scope && adsT > 0.85;
  const swayK = scoped ? (player.crouching ? 0.5 : 1) * 0.12 * DEG : 0;
  camFx.punch *= Math.exp(-16 * dt);
  camFx.hitRoll *= Math.exp(-9 * dt);
  camera.rotation.set(
    player.pitch + gun.recoilP * DEG + (Math.random() - 0.5) * shake + Math.sin(now * 1.1) * swayK,
    player.yaw + gun.recoilY * DEG + (Math.random() - 0.5) * shake + Math.sin(now * 0.7 + 1) * swayK * 1.3,
    camFx.roll + camFx.hitRoll,
  );
  if (dead) {
    // 쓰러지는 시점: 눈높이가 바닥으로, 고개가 기울고, 처치한 사람 쪽으로 천천히 돌아봄
    const k = Math.min(1, (performance.now() - deadAt) / 450);
    camera.position.y = py + 0.35 + (player.eye - 0.35) * (1 - k * k);
    camera.rotation.z = k * 0.45;
    const kr = deathBy && remotes.get(deathBy.id);
    if (kr) {
      const want = Math.atan2(-(kr.pos.x - px), -(kr.pos.z - pz));
      let d = want - player.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      player.yaw += d * Math.min(1, dt * 2.5);
      camera.rotation.y = player.yaw;
      // 처치 화면: 쓰러진 뒤 처치한 사람의 가슴 쪽을 올려다보며 당겨 봄 (멀수록 더 확대)
      const look = smoothstep(0.35, 0.9, (performance.now() - deadAt) / 1000);
      const hd = Math.hypot(kr.pos.x - px, kr.pos.z - pz);
      const wantP = Math.atan2(kr.pos.y + 1.15 - camera.position.y, Math.max(0.5, hd));
      player.pitch += (wantP - player.pitch) * Math.min(1, dt * 3) * look;
      camera.rotation.x = player.pitch;
      camera.rotation.z = k * 0.45 * (1 - 0.7 * look);
      const zt = 1 + (Math.min(2.6, Math.max(1, hd / 7)) - 1) * look;
      deathZoom += (zt - deathZoom) * Math.min(1, dt * 3);
    }
  } else deathZoom = 1;
  updateKillerMark(now);
  const zoom = (1 + ((gunDef.scope || gunDef.adsZoom) - 1) * adsT) / (1 + 0.06 * camFx.sprintFov) / (1 + camFx.punch) * deathZoom;
  const fv = vfov(settings.fov, camera.aspect, zoom);
  if (Math.abs(camera.fov - fv) > 0.01) { camera.fov = fv; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();

  // 사격
  const gst = {
    trigger: fire, triggerPressed: active && inp.triggerPressed, sprinting: player.sprinting, sprintRecover,
    ads: adsT, hSpeed: player.hSpeed || 0, onGround: player.onGround, crouch: player.crouching, launched: player.launched,
  };
  const shots = gun.update(dt, now, gst, audio.play);
  strikeSwing(now);
  for (let i = 0; i < shots; i++) { if (gun.melee) swing(now); else shoot(gst, now); }
  if (BF.bot) { BF.bot.triggerPressed = false; }

  // 화면 표시
  const spread = gun.spread(gst);
  const half = Math.tan((camera.fov * DEG) / 2);
  // 조준점 간격 = 실제 탄이 퍼지는 반지름 (점프·착지 때 툭 튀지 않게 부드럽게)
  const gapT = (Math.tan(spread * DEG) / half) * (window.innerHeight / 2) + 3;
  crossGap += (gapT - crossGap) * (1 - Math.exp(-(gapT > crossGap ? 30 : 14) * dt));
  BF.crossGap = crossGap; BF.crossGapTarget = gapT;
  hud.crosshair(crossGap, settings.crosshair, player.sprinting, adsT > 0.5);
  hud.setScope(scoped && !dead);
  hud.setAmmo(gun.melee ? -1 : gun.ammo, gunDef.mag);
  hud.setReload(gun.reloadProgress);
  if (mode === 'room' && net) {
    const list = net.list();
    const pings = list.map((p) => p.ping).filter((x) => x > 0);
    hud.setPing(list.length ? (pings.length ? `핑 ${Math.round(pings.reduce((a, b) => a + b, 0) / pings.length)}ms` : '핑 …') : '핑 — (친구를 기다리는 중)');
    hud.set('rc', $('roomCount'), `${list.length + 1}/${MAX_PLAYERS}명`);
  } else hud.setPing('핑 — (혼자)');
  const prot = protectUntil > performance.now();
  hud.setHint(dead ? '' : prot ? '부활 보호 중 (쏘면 풀림)' : mode === 'room' && phase() === 'lobby' ? '대기실 · 맞혀도 데미지 없음 · Esc 대기실 화면' : gun.ammo === 0 && !gun.reloading && !gunDef.melee ? 'R 재장전' : (player.crouching && !player.free(player.pos[0], player.pos[1], player.pos[2], BODY.height) ? '머리 위가 막혀 일어설 수 없음' : ''));
  updateMatchHud();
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
      const mate = ally(r.id);
      return { id: 'p:' + r.id, cls: 'player', name: r.nick, team: teamOf(r.id), pos: top, visible: r.alive && (mate ? dist < 150 : !hit && dist < 90), dist: mate ? Math.min(dist, 40) * 0.6 : dist * 0.6 };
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
  vm.light += (world.indoorAt(px, py + 1.2, pz) - vm.light) * Math.min(1, dt * 4);
  vm.update({
    dt, ads: adsT, sprint: player.sprinting, speed: player.moving, onGround: player.onGround,
    crouch: player.crouching, reload: gunDef.reloadEach ? -1 : gun.reloadProgress, dx: lastFrameDx, dy: lastFrameDy, landDip: player.landDip,
    shell: gunDef.reloadEach && gun.reloading ? gun.reloadT / gunDef.reloadEach : -1, hide: scoped,
  });
}

// 쏜 결과 하나(한 발 또는 산탄 한 알)를 처리. agg: 같은 발사에서 맞은 대상별 데미지 합
function onResult(res, d, now, agg, pellet) {
  if (res.kind === 'world') {
    if (res.sound !== 'water') fx.decal(res.point, res.normal);
    fx.burst(res.point, res.normal, res.sound, pellet ? 2 : 6);
    if (!pellet || !agg.impact) { audio.playImpact(res.sound, res.dist); agg.impact = true; }
  } else if (res.kind === 'target' && res.target instanceof RemotePlayer) {
    // 쏜 사람 화면 기준으로 판정 → 호스트에게 알림. 명중 표시는 바로 (호스트가 막으면 체력만 안 줄어듦)
    const r = res.target, head = res.part === 'head';
    const counts = phase() === 'play' && !r.protectedNow && res.dmg > 0;
    fx.burst(res.point, [-d[0], -d[1], -d[2]], counts ? (head ? 'head' : 'hit') : 'target', counts ? (head ? 14 : 8) / (pellet ? 2 : 1) : 3);
    if (counts) {
      r.hitFx(head);
      addAgg(agg, r, res);
      toHost('hit', { v: r.id, part: res.part, dist: Math.round(res.dist * 100) / 100, w: gunDef.key, s: shotSeq, t: Math.round(shotClock) });
    }
  } else if (res.kind === 'target') {
    const t = res.target;
    if (!t.alive) return;
    if (res.dmg <= 0) { fx.burst(res.point, [-d[0], -d[1], -d[2]], 'target', 3); return; }
    if (t.hp === t.maxHp) ttkStart.set(t, now);
    const killed = t.damage(res.dmg);
    fx.burst(res.point, [-d[0], -d[1], -d[2]], res.part === 'head' ? 'head' : 'hit', (res.part === 'head' ? 14 : 8) / (pellet ? 2 : 1));
    const g = addAgg(agg, t, res);
    if (killed) g.killed = true;
    BF.lastHit = { part: res.part, dmg: res.dmg, dist: res.dist, killed };
  }
}
function addAgg(agg, t, res) {
  let g = agg.map.get(t);
  if (!g) { g = { dmg: 0, head: false, point: res.point, n: 0 }; agg.map.set(t, g); }
  g.dmg += res.dmg; g.n++;
  if (res.part === 'head') { g.head = true; g.point = res.point; }
  return g;
}
// 발사 하나가 끝난 뒤: 대상마다 데미지 숫자 하나, 명중 표시·소리 한 번
function finishShot(agg, now) {
  let any = false;
  for (const [t, g] of agg.map) {
    any = true;
    stats.hits++; if (g.head) stats.heads++;
    hud.damageNumber(g.point, g.dmg, g.head);
    if (g.killed) {
      stats.kills++;
      const ttk = now - (ttkStart.get(t) ?? now);
      if (ttk > 0 && (!stats.bestTtk || ttk < stats.bestTtk)) stats.bestTtk = ttk;
      hud.setKills(stats.kills);
      hud.hitmarker('kill');
      audio.play('kill');
      hud.killfeed(nick, gunDef.name, t.name, g.head, true);
      myMultiKill();
    } else {
      hud.hitmarker(g.head ? 'head' : 'body');
      audio.play(g.head ? 'headshot' : 'hit');
    }
  }
  BF.lastShot = { hits: [...agg.map.values()].map((g) => ({ dmg: g.dmg, n: g.n, head: g.head })), any };
}

function aimVectors() {
  camera.getWorldDirection(fwdV);
  rightV.set(1, 0, 0).applyQuaternion(camera.quaternion);
  upV.set(0, 1, 0).applyQuaternion(camera.quaternion);
  return [[fwdV.x, fwdV.y, fwdV.z], [rightV.x, rightV.y, rightV.z], [upV.x, upV.y, upV.z]];
}
function netShot(msg) {
  if (!(net && mode === 'room')) return;
  shotSeq++;
  shotClock = Math.max(performance.now(), shotClock + 60000 / gunDef.rpm);
  protectUntil = 0; // 쏘면 부활 보호가 풀림
  if (isHost && host) host.onShot(net.selfId);
  net.sendShot({ ...msg, w: gunDef.key });
}
const r3 = (a) => a.map((x) => Math.round(x * 100) / 100);

function shoot(gst, now) {
  stats.shots++;
  const [f, rt, up] = aimVectors();
  const spread = gun.spread(gst);
  const o = [camera.position.x, camera.position.y, camera.position.z];
  if (gunDef.rocket) { fireRocket(o, spreadDir(f, rt, up, spread)); return; }
  const tg = mode === 'room' ? [...remotes.values()].filter((r) => !ally(r.id)) : targets;
  // 산탄: 조준 방향(퍼짐 적용)을 가운데로 pellets 알이 다시 퍼짐
  const center = spreadDir(f, rt, up, spread);
  const n = gunDef.pellets;
  const results = [];
  for (let i = 0; i < n; i++) {
    const d = n > 1 ? spreadDir(center, rt, up, gun.pelletSpread(gst)) : center;
    results.push([traceShot(world, tg, o, d, gunDef), d]);
  }
  const res0 = results[0][0];
  netShot(res0.kind === 'world' ? { e: r3(res0.point), k: 'world', n: r3(res0.normal), s: res0.sound } : { e: r3(res0.point), k: res0.kind === 'target' ? 'player' : 'none' });

  vm.fire(gunDef.recoil.kick);
  camFx.punch = Math.min(0.06, camFx.punch + 0.012 * gunDef.recoil.kick * (1 - adsT * 0.5));
  audio.play(gunDef.sound);
  shake += 0.0025 * (gunDef.pellets > 1 || gunDef.scope ? 2 : gunDef.kind === 'heavy' ? 2.2 : 1);
  // 총구 위치 (화면상 총구를 지나는 광선). 조준경으로 볼 때는 화면 아래 가운데에서
  vm.muzzleNDC(ndc);
  if (gunDef.scope && adsT > 0.85) ndc.set(0, -0.6);
  const m = tmpV.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(camera.position).normalize();
  const from = [o[0] + m.x * 0.5, o[1] + m.y * 0.5, o[2] + m.z * 0.5];
  fx.flash([o[0] + fwdV.x * 0.8, o[1] + fwdV.y * 0.8, o[2] + fwdV.z * 0.8]);
  const agg = { map: new Map(), impact: false };
  results.forEach(([res, d], i) => {
    if (i < 4) fx.tracer(from, res.point);
    onResult(res, d, now, agg, n > 1);
  });
  finishShot(agg, now);
}

// ── 바주카포: 로켓은 눈 위치에서 조준 방향으로 날아감. 다른 사람 화면에서도 같은 길로 날아가 터진다
function fireRocket(o, dir) {
  const dr = dir.map((x) => Math.round(x * 1000) / 1000);
  netShot({ e: r3(o), k: 'rocket', d: dr });
  vm.muzzleNDC(ndc);
  const m = tmpV.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(camera.position).normalize();
  const from = [o[0] + m.x * 0.6, o[1] + m.y * 0.6, o[2] + m.z * 0.6];
  rockets.spawn({ o, d: dir, from, def: gunDef, owner: me(), mine: true, seq: shotSeq, t: Math.round(shotClock) });
  vm.fire(1.8); vm.kz += 0.11; // 어깨가 뒤로 크게 밀림
  camFx.punch = Math.min(0.11, camFx.punch + 0.075);
  camFx.hitRoll += (Math.random() < 0.5 ? -1 : 1) * 2.2 * DEG;
  audio.play(gunDef.sound);
  shake += 0.028;
  fx.flash([o[0] + dir[0] * 0.8, o[1] + dir[1] * 0.8, o[2] + dir[2] * 0.8]);
  // 뒤로 뿜는 연기
  fx.puff([o[0] - dir[0] * 0.6 + rightV.x * 0.25, o[1] - dir[1] * 0.6, o[2] - dir[2] * 0.6 + rightV.z * 0.25], 'smoke', 5, 1.2, 1.5);
}

// 내 몸 판정 상자 (다른 사람 로켓이 나한테 부딪히는지 볼 때)
const selfTarget = {
  get alive() { return mode === 'room' && !dead; },
  boxes() {
    const [x, y, z] = player.pos, H = player.height, r = BODY.radius;
    return {
      head: { min: [x - 0.21, y + H - BODY.headSize, z - 0.21], max: [x + 0.21, y + H, z + 0.21] },
      body: { min: [x - r, y, z - r], max: [x + r, y + H - BODY.headSize, z + r] },
    };
  },
};
const sameTeam = (a, b) => isTdm() && a !== b && teamOf(a) >= 0 && teamOf(a) === teamOf(b);
// 로켓이 부딪힐 수 있는 대상: 쏜 사람과 그 팀원은 지나감
function rocketTargets(rk) {
  if (mode !== 'room') return targets;
  const out = [];
  for (const r of remotes.values()) if (r.id !== rk.owner && !sameTeam(r.id, rk.owner)) out.push(r);
  if (rk.owner !== me() && !sameTeam(me(), rk.owner)) out.push(selfTarget);
  return out;
}
const boxCenter = (b) => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
// 폭발 중심에서 몸까지 벽에 가리지 않았는지
function boomSees(pt, b) {
  const c = boxCenter(b);
  const d = [c[0] - pt[0], c[1] - pt[1], c[2] - pt[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  if (l < 0.05) return true;
  const h = world.raycast(pt, [d[0] / l, d[1] / l, d[2] / l], l);
  return !h || h.t > l - 0.3;
}
function bodyBox(t) { const b = t.boxes(); return { min: b.body.min, max: [b.body.max[0], b.head.max[1], b.body.max[2]] }; }

function onRocketBoom(rk, pt, normal, direct, water) {
  const R = rk.def.rocket;
  fx.explosion(pt, R.radius, normal, water);
  const cam = camera.position;
  const dist = Math.hypot(pt[0] - cam.x, pt[1] - cam.y, pt[2] - cam.z);
  audio.playAt('explode', dist, panOf(pt[0], pt[2]));
  // 가까울수록 크게 흔들리고, 아주 가까우면 화면이 번쩍이고 귀가 먹먹해짐
  shake += Math.max(0, 0.07 * (1 - dist / 35));
  camFx.punch = Math.min(0.12, camFx.punch + Math.max(0, 0.05 * (1 - dist / 14)));
  const near = Math.max(0, 1 - dist / (R.radius * 2.5));
  if (near > 0 && !dead) {
    camFx.hitRoll += (Math.random() < 0.5 ? -1 : 1) * near * 5 * DEG;
    hud.blastFlash(near);
    audio.deafen(near);
  }

  // 폭발에 밀려남 (내 화면에서 나만 계산)
  if (!dead) {
    const b = selfTarget.boxes(), bb = bodyBox(selfTarget);
    const r = distToBox(pt, bb);
    if (r < R.radius && boomSees(pt, b.body)) {
      const k = 1 - r / R.radius;
      const c = boxCenter(bb);
      let dx = c[0] - pt[0], dy = c[1] - pt[1], dz = c[2] - pt[2];
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      const push = 9 * k;
      player.vel[0] += dx * push; player.vel[2] += dz * push;
      player.vel[1] = Math.max(player.vel[1], 0) + (Math.max(0, dy) * push + 3.5 * k);
      player.onGround = false;
    }
  }

  if (!rk.mine) return;
  const agg = { map: new Map(), impact: true };
  const now = performance.now();
  if (mode === 'room') {
    if (phase() !== 'play') return;
    const hits = [];
    for (const r of remotes.values()) {
      if (!r.alive || ally(r.id)) continue;
      const rr = r === direct ? 0 : distToBox(pt, bodyBox(r));
      if (r !== direct && (rr > R.radius || !boomSees(pt, r.boxes().body))) continue;
      hits.push([r, rr, r === direct]);
    }
    // 나도 맞음
    if (!dead) {
      const rr = distToBox(pt, bodyBox(selfTarget));
      if (rr <= R.radius && boomSees(pt, selfTarget.boxes().body)) hits.push([selfTarget, rr, false]);
    }
    const flown = Math.round(Math.min(rk.age * R.speed, R.speed * R.life) * 100) / 100;
    for (const [t, rr, dir] of hits) {
      const v = t === selfTarget ? me() : t.id;
      toHost('hit', { v, part: dir ? 'direct' : 'splash', r: Math.round(rr * 100) / 100, dist: flown, w: rk.def.key, s: rk.seq, t: rk.t });
      if (t === selfTarget || t.protectedNow) continue;
      t.hitFx(dir);
      const dmg = splashDamage(R, rr, dir);
      agg.map.set(t, { dmg, head: dir, point: boxCenter(t.boxes().head), n: 1 });
    }
  } else {
    for (const t of targets) {
      if (!t.alive) continue;
      const bb = bodyBox(t);
      const rr = t === direct ? 0 : distToBox(pt, bb);
      if (t !== direct && (rr > R.radius || !boomSees(pt, t.boxes().body))) continue;
      const dmg = splashDamage(R, rr, t === direct);
      if (t.hp === t.maxHp) ttkStart.set(t, now);
      const killed = t.damage(dmg);
      agg.map.set(t, { dmg, head: t === direct, point: boxCenter(t.boxes().head), n: 1, killed });
      BF.lastHit = { part: t === direct ? 'direct' : 'splash', dmg, dist: rr, killed };
    }
    // 혼자 연습: 내 로켓에 나도 다침 (죽으면 잠깐 뒤 다시 태어남)
    if (!dead) {
      const rr = distToBox(pt, bodyBox(selfTarget));
      if (rr <= R.radius && boomSees(pt, selfTarget.boxes().body)) {
        const dmg = splashDamage(R, rr, false);
        hp = Math.max(0, hp - dmg); hud.setHp(hp, maxHp);
        audio.play('hurt'); hud.hurt(dmg / maxHp);
        BF.selfHit = { dmg, dist: rr };
        if (hp <= 0) {
          die(null, rk.def.name, false, true);
          setTimeout(() => {
            if (state !== 'play' || mode !== 'practice' || !dead) return;
            dead = false; deathBy = null; $('death').classList.add('hidden'); respawn();
          }, 1800);
        }
      }
    }
  }
  const keep = gunDef;
  gunDef = rk.def; // 처치 알림에 바주카포 이름이 나오게
  finishShot(agg, now);
  gunDef = keep;
}

// 칼: 앞 2.4m 안을 벤다
let swingSide = -1, lastSwingAt = -10;
let pendingSwing = null; // 휘두르기 시작 → 칼날이 조준점을 지나는 순간에 판정
function swing(now) {
  stats.shots++;
  const [f] = aimVectors();
  const o = [camera.position.x, camera.position.y, camera.position.z];
  // 이어서 휘두르면 오른쪽→왼쪽, 왼쪽→오른쪽 번갈아 (잠깐 쉬었으면 다시 오른쪽부터)
  swingSide = now - lastSwingAt < 0.8 ? -swingSide : 1;
  lastSwingAt = now;
  netShot({ e: r3([o[0] + f[0] * 2, o[1] + f[1] * 2, o[2] + f[2] * 2]), k: 'melee', sd: swingSide });
  vm.swing(swingSide, false);
  // 휘두르는 쪽으로 고개가 살짝 따라감
  camFx.hitRoll += swingSide * 0.7 * DEG;
  audio.play('swing');
  pendingSwing = { at: now + SWING_TIME * HIT_AT, gun };
}

// 칼이 들어가는 순간: 그때 보고 있는 방향으로 판정 (무기를 바꿨거나 죽었으면 취소)
function strikeSwing(now) {
  const p = pendingSwing;
  if (!p || now < p.at) return;
  pendingSwing = null;
  if (dead || state !== 'play' || gun !== p.gun) return;
  const [f, rt, up] = aimVectors();
  const o = [camera.position.x, camera.position.y, camera.position.z];
  const tg = mode === 'room' ? [...remotes.values()].filter((r) => !ally(r.id)) : targets;
  const res = traceMelee(world, tg, o, f, rt, up, gunDef);
  vm.setSwingHit(res.kind === 'target');
  const agg = { map: new Map(), impact: false };
  if (res.kind === 'world') { fx.burst(res.point, res.normal, res.sound, 3); audio.playImpact(res.sound, res.dist); }
  else if (res.kind === 'target') onResult(res, f, now, agg, false);
  finishShot(agg, now);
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
  if (BF.camHook) BF.camHook(camera); // 시험용: 카메라 위치를 바꿔 찍기
  renderer.render(scene, camera);
  if (state === 'play' && !dead && !(gunDef.scope && adsT > 0.85)) {
    renderer.clearDepth();
    renderer.render(vm.scene, vm.camera);
  }
}

// 자동 시험용 (개발자 도구에서 BF 로 확인 가능)
const BF = {
  bot: null, lastHit: null, player, world, targets, stats, scene, fx, rockets,
  get gun() { return gun; }, get guns() { return guns; }, get slot() { return slot; }, get lo() { return lo; }, get maxHp() { return maxHp; },
  switchTo: (i) => switchTo(i), setLoadout: (l) => { wantLo = cleanLoadout(l); onLoadoutChosen(); }, classMenu, vm, get state() { return state; }, get fps() { return fpsShown; },
  get adsT() { return adsT; }, camera, settings: () => settings,
  get draw() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
  start: () => startGame('practice'),
  create: () => createRoom(), join: (c) => joinRoom(c), leave: () => toMenu(),
  get net() { return net; }, remotes, get mode() { return mode; },
  get host() { return host; }, get match() { return match; }, get dead() { return dead; }, get hp() { return hp; },
  get protectUntil() { return protectUntil; }, get myId() { return me(); }, get hostId() { return hostId; }, get isHost() { return isHost; },
  chat: (m, team) => { openChat(!!team); chatInput.value = m; sendChat(); }, teamOf: (id) => teamOf(id),
  ready: () => $('btnReady').click(),
  get rec() { return rec; }, get deathZoom() { return deathZoom; }, killerMark,
  useMap: (id) => useMap(id), get map() { return curMap; }, snowFx, worlds,
};
window.BF = BF;

// ── 시작: 입장 애니메이션이 도는 동안 불러오고, 둘 다 끝나면 메뉴가 차례로 올라옴
let introDone = false, bootDone = false;
const maybeEnter = () => { if (introDone && bootDone) $('title').classList.add('enter'); };
startXmas();
playIntro(() => { introDone = true; maybeEnter(); });
async function boot() {
  resize();
  applySettings();
  updateTitleClass();
  try {
    applyLoadout(wantLo);
    await vm.preload(gunDef.model);
  } catch (e) {
    $('loadMsg').textContent = '총 모델을 불러오지 못했어요. 새로고침해 주세요.';
    console.error(e);
    return;
  }
  // 첫 화면 뒤 장면을 미리 한 번 그려 셰이더를 준비
  menuFrame(0); render();
  state = 'menu';
  show('loading', false);
  bootDone = true; maybeEnter();
  preloadNet();
  // 나머지 총 모델은 뒤에서 미리 받아 둠 (바꿀 때 멈칫하지 않게)
  for (const w of Object.values(WEAPONS)) vm.preload(w.model).catch(() => {});
  // 초대 링크(?r=코드)로 들어오면 입장 창을 바로 띄움
  const inv = cleanCode(new URLSearchParams(location.search).get('r'));
  if (validCode(inv)) openJoin(inv);
  requestAnimationFrame(frame);
}
boot();
