// 클래스·무기 선택 화면: 왼쪽 클래스, 가운데 총 미리보기(돌아감)와 총 고르기, 오른쪽 수치 막대
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WEAPONS, SECONDARIES, killStats } from './weapons.js';
import { CLASSES, CLASS_LIST, cleanLoadout } from './classes.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 막대 길이 (0~1). 가장 센 총이 꽉 차도록 대략 맞춤
const FALL_END = { none: 1, rifle: 0.85, longRifle: 0.9, pistol: 0.6, smg: 0.45, smgShort: 0.42, shotgun: 0.25, doubleBarrel: 0.2 };
function bars(def, cls) {
  const spd = def.fixedSpeed || cls.speed * def.speedMul;
  const dmg = def.body * def.pellets;
  return [
    ['데미지', Math.min(1, dmg / 100), def.pellets > 1 ? `${def.body}×${def.pellets}` : `${def.body}`],
    ['연사', Math.min(1, def.rpm / 1100), `${def.rpm}/분`],
    ['탄창', def.mag ? Math.min(1, Math.sqrt(def.mag / 100)) : 0, def.mag ? `${def.mag}발` : '—'],
    ['사거리', def.melee ? 0.03 : FALL_END[def.falloff] ?? 1, def.melee ? '2.4m' : def.minRange ? `${def.minRange}m 안 0` : def.falloff === 'none' ? '감소 없음' : ''],
    ['이동', Math.min(1, spd / 1.35), `${Math.round(spd * 100)}%`],
  ];
}

export class ClassMenu {
  constructor(onApply) {
    this.onApply = onApply;
    this.el = $('classSel');
    this.lo = cleanLoadout(null);
    this.focus = 'p';            // 미리보기에 보여줄 것: 주무기(p) 또는 보조(s)
    this.models = new Map();
    this.open_ = false;
    $('csCancel').addEventListener('click', () => this.close(false));
    $('csOk').addEventListener('click', () => this.close(true));
    $('csClasses').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-c]'); if (!b) return;
      const c = b.dataset.c;
      if (c === this.lo.c) return;
      // 클래스를 바꾸면 그 클래스에서 마지막으로 고른 주무기(없으면 기본)
      this.lo = cleanLoadout({ ...this.lo, c, p: this.lastPrim[c] });
      this.focus = 'p';
      this.render();
    });
    $('csPrim').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-w]'); if (!b) return;
      this.lo.p = b.dataset.w; this.lastPrim[this.lo.c] = b.dataset.w; this.focus = 'p'; this.render();
    });
    $('csSec').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-w]'); if (!b) return;
      this.lo.s = b.dataset.w; this.focus = 's'; this.render();
    });
    this.lastPrim = {};
    window.addEventListener('keydown', (e) => {
      if (!this.open_) return;
      if (e.key === 'Escape') { e.preventDefault(); this.close(false); }
      if (e.key === 'Enter') { e.preventDefault(); this.close(true); }
    });
  }

  get isOpen() { return this.open_; }

  // note: 화면 위쪽 안내 (예: 경기 중에는 다음 부활 때 적용)
  open(lo, note = '') {
    this.lo = cleanLoadout(lo);
    this.lastPrim[this.lo.c] = this.lo.p;
    this.focus = 'p';
    $('csNote').textContent = note;
    this.el.classList.remove('hidden');
    this.open_ = true;
    this.initView();
    this.render();
    // 빨리 닫았다 열어도 그리기 반복이 두 개로 늘지 않게
    const id = (this.loopId = (this.loopId || 0) + 1);
    const loop = () => { if (!this.open_ || this.loopId !== id) return; this.draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  close(apply) {
    if (!this.open_) return;
    this.open_ = false;
    this.el.classList.add('hidden');
    if (apply) this.onApply(cleanLoadout(this.lo));
    else this.onApply(null);
  }

  render() {
    const lo = this.lo, cls = CLASSES[lo.c];
    $('csClasses').innerHTML = CLASS_LIST.map((c) => {
      const k = CLASSES[c];
      return `<button data-c="${c}" class="${c === lo.c ? 'on' : ''}"><b>${esc(k.name)}</b><small>체력 ${k.hp} · 이동 ${Math.round(k.speed * 100)}%</small></button>`;
    }).join('');
    const btn = (w, on) => `<button data-w="${w}" class="${on ? 'on' : ''}">${esc(WEAPONS[w].name)}</button>`;
    $('csPrim').innerHTML = cls.primary.map((w) => btn(w, w === lo.p)).join('');
    $('csSec').innerHTML = SECONDARIES.map((w) => btn(w, w === lo.s)).join('');
    const def = WEAPONS[this.focus === 's' ? lo.s : lo.p];
    $('csName').textContent = def.name;
    $('csDesc').textContent = `${cls.name} · ${cls.desc}`;
    $('csBars').innerHTML = bars(def, cls).map(([n, v, t]) => `<div class="csBar"><span>${n}</span><i><em style="width:${Math.round(v * 100)}%"></em></i><small>${esc(t)}</small></div>`).join('');
    const k = killStats(def, 100);
    const head = Math.ceil(100 / (def.head * def.pellets));
    const extra = [];
    if (def.pair) extra.push('두 발씩 쏘고 펌프질');
    else if (def.burst) extra.push(`${def.burst.n}발 점사`);
    else if (def.auto) extra.push('자동');
    else if (!def.melee) extra.push('단발');
    if (def.scope) extra.push(`조준경 ${def.scope}배`);
    if (def.reloadEach) extra.push('한 발씩 장전');
    $('csKill').innerHTML = `<b>${esc(def.note || '')}</b><br>100HP 처치: 몸 ${k.shots}${def.melee ? '번' : '발'}${head < k.shots ? ` · 머리 ${head}${def.melee ? '번' : '발'}` : ''}${extra.length ? `<br>${extra.join(' · ')}` : ''}`;
    this.showModel(def.model);
  }

  // ── 미리보기 (작은 캔버스 하나, 열려 있을 때만 그림)
  initView() {
    if (this.renderer) return;
    const canvas = $('csView');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xeef4ff, 0x5a5048, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(1, 2, 1.5); this.scene.add(sun);
    this.camera = new THREE.PerspectiveCamera(30, 2, 0.01, 20);
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.angle = 0.6;
  }

  showModel(url) {
    if (this.url === url) return;
    this.url = url;
    if (!this.models.has(url)) {
      this.models.set(url, new GLTFLoader().loadAsync(url).then((g) => {
        const m = g.scene;
        m.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshLambertMaterial({ color: o.material.color.clone().multiplyScalar(2.2) }); });
        // 가운데로 옮기고 길이 1 로 맞춤
        const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
        const holder = new THREE.Group();
        m.position.sub(c);
        holder.add(m);
        holder.scale.setScalar(1 / Math.max(s.x, s.y, s.z));
        return holder;
      }).catch(() => null));
    }
    this.models.get(url).then((h) => {
      if (!h || this.url !== url) return;
      this.pivot.clear();
      this.pivot.add(h);
    });
  }

  draw() {
    const c = this.renderer.domElement;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * this.renderer.getPixelRatio())) this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.camera.position.set(0, 0.25, 2.3); this.camera.lookAt(0, 0, 0);
    this.angle += 0.008;
    this.pivot.rotation.y = this.angle;
    this.renderer.render(this.scene, this.camera);
  }
}
