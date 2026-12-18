// 화면 표시: 조준점, 체력, 탄약, 킬피드, 명중 표시, 데미지 숫자, 과녁 이름표
import * as THREE from 'three';
import { CROSSHAIR_COLORS } from './config.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'), fps: $('fps'), ping: $('ping'), ammo: $('ammo'), reserve: $('reserve'),
      reloadBar: document.querySelector('.reloadBar'), reloadFill: $('reloadFill'),
      hpNum: $('hpNum'), hpFill: $('hpFill'), cross: $('crosshair'), hit: $('hitmarker'),
      kf: $('killfeed'), labels: $('labels'), dmg: $('dmgLayer'), toast: $('toast'), hint: $('hint'),
      kills: $('kills'), stats: $('stats'), weaponName: $('weaponName'), className: $('className'),
    };
    this.hitT = 0; this.hitDur = 0.25;
    this.nums = [];
    this.labels = new Map();
    this._v = new THREE.Vector3();
    this.last = {};
  }

  show(on) { this.el.hud.classList.toggle('hidden', !on); }

  set(key, el, val) { if (this.last[key] !== val) { this.last[key] = val; el.textContent = val; } }

  setFps(n) { this.set('fps', this.el.fps, `FPS ${n}`); }
  setPing(t) { this.set('ping', this.el.ping, t); }
  setWeapon(name, cls) { this.el.weaponName.textContent = name; this.el.className.textContent = cls; }
  // 무기 칸 (1 주무기 · 2 보조 · 3 칼)
  setSlots(names, cur) {
    const html = names.map((n, i) => `<div class="${i === cur ? 'on' : ''}"><kbd>${i + 1}</kbd>${n.replace(/[&<>]/g, '')}</div>`).join('');
    if (this.last.slots !== html) { this.last.slots = html; $('slots').innerHTML = html; }
  }
  setScope(on) {
    if (this.last.scope === on) return;
    this.last.scope = on;
    $('scope').classList.toggle('hidden', !on);
    this.el.cross.style.visibility = on ? 'hidden' : '';
  }
  // a < 0 = 칼 (탄약 없음)
  setAmmo(a, mag) {
    const knife = a < 0;
    if (this.last.knife !== knife) { this.last.knife = knife; document.querySelector('.ammoRow').style.visibility = knife ? 'hidden' : ''; }
    if (knife) return;
    this.set('ammo', this.el.ammo, String(a));
    const low = a <= Math.ceil(mag * 0.2);
    if (this.last.low !== low) { this.last.low = low; this.el.ammo.classList.toggle('low', low); }
  }
  setReload(p) {
    const on = p >= 0;
    if (this.last.rOn !== on) { this.last.rOn = on; this.el.reloadBar.classList.toggle('on', on); }
    if (on) this.el.reloadFill.style.width = `${(p * 100).toFixed(1)}%`;
  }
  setHp(hp, max) {
    this.set('hp', this.el.hpNum, String(Math.ceil(hp)));
    this.el.hpFill.style.width = `${(hp / max) * 100}%`;
  }
  setKills(n) { this.set('kills', this.el.kills, String(n)); }
  setHint(t) { this.set('hint', this.el.hint, t); }

  crosshair(gap, color, sprint, ads) {
    const g = Math.round(gap);
    if (this.last.gap !== g) { this.last.gap = g; this.el.cross.style.setProperty('--gap', `${g}px`); }
    const c = CROSSHAIR_COLORS[color] || '#fff';
    if (this.last.cc !== c) { this.last.cc = c; this.el.cross.style.setProperty('--c', c); }
    const len = ads ? '5px' : '7px';
    if (this.last.len !== len) { this.last.len = len; this.el.cross.style.setProperty('--len', len); }
    if (this.last.sp !== sprint) { this.last.sp = sprint; this.el.cross.classList.toggle('sprint', sprint); }
  }

  // kind: body | head | kill
  hitmarker(kind) {
    const h = this.el.hit;
    h.style.setProperty('--c', kind === 'body' ? '#ffffff' : '#ff3b30');
    this.hitBase = kind === 'kill' ? 1.7 : kind === 'head' ? 1.25 : 1;
    this.hitDur = kind === 'kill' ? 0.5 : 0.28;
    this.hitT = this.hitDur;
  }

  damageNumber(pos, dmg, head) {
    const d = document.createElement('div');
    d.className = 'dmg' + (head ? ' head' : '');
    d.textContent = dmg;
    this.el.dmg.appendChild(d);
    this.nums.push({ el: d, pos: new THREE.Vector3(pos[0], pos[1], pos[2]), t: 0, dx: (Math.random() - 0.5) * 30 });
    if (this.nums.length > 24) { const n = this.nums.shift(); n.el.remove(); }
  }

  // kt, vt: 팀전에서 처치한 사람·당한 사람의 팀 (0 빨강, 1 파랑, 없으면 개인전)
  killfeed(killer, gun, victim, head, me, kt, vt) {
    const row = document.createElement('div');
    row.className = 'kf' + (me ? ' me' : '');
    const a = document.createElement('span'); a.textContent = killer;
    const g = document.createElement('span'); g.className = 'gun'; g.textContent = gun;
    const v = document.createElement('span'); v.textContent = victim;
    if (kt === 0 || kt === 1) a.className = 'tn t' + kt;
    if (vt === 0 || vt === 1) v.className = 'tn t' + vt;
    row.append(a, g);
    if (head) { const hs = document.createElement('span'); hs.className = 'hs'; hs.title = '머리'; row.append(hs); }
    row.append(v);
    this.el.kf.appendChild(row);
    while (this.el.kf.children.length > 5) this.el.kf.firstChild.remove();
    setTimeout(() => { row.style.opacity = '0'; setTimeout(() => row.remove(), 450); }, 5000);
  }

  // 멀티 킬: 화면 가운데 위에 크게 (n = 짧은 사이 처치 수, 2부터)
  multiKill(n) {
    const names = { 2: '더블 킬', 3: '트리플 킬', 4: '쿼드라 킬', 5: '펜타 킬' };
    let el = document.getElementById('multiKill');
    if (!el) { el = document.createElement('div'); el.id = 'multiKill'; this.el.hud.appendChild(el); }
    el.innerHTML = `<b>${names[n] || '멀티 킬'}</b>${n > 5 ? `<small>${n}명 연속!</small>` : ''}`;
    el.className = 'lv' + Math.min(5, n);
    void el.offsetWidth; el.classList.add('on');
    clearTimeout(this._mk);
    this._mk = setTimeout(() => el.classList.remove('on'), 1700);
  }

  killStreak(text) {
    const row = document.createElement('div');
    row.className = 'kf me';
    row.textContent = text;
    this.el.kf.appendChild(row);
    while (this.el.kf.children.length > 5) this.el.kf.firstChild.remove();
    setTimeout(() => { row.style.opacity = '0'; setTimeout(() => row.remove(), 450); }, 5000);
  }

  toast(msg, ms = 2500) {
    const t = this.el.toast;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(this._tt);
    this._tt = setTimeout(() => t.classList.remove('on'), ms);
  }

  showStats(on, s) {
    this.el.stats.classList.toggle('hidden', !on);
    if (!on) return;
    $('stShots').textContent = s.shots;
    $('stHits').textContent = s.hits;
    $('stAcc').textContent = s.shots ? `${Math.round((s.hits / s.shots) * 100)}%` : '0%';
    $('stHead').textContent = s.heads;
    $('stKills').textContent = s.kills;
    $('stTtk').textContent = s.bestTtk ? `${s.bestTtk.toFixed(2)}초` : '—';
  }

  // 과녁 이름표: list = [{id, name, pos(Vector3 머리 위), hp, max, visible}]
  updateLabels(list, camera, w, h) {
    for (const it of list) {
      let el = this.labels.get(it.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'tlabel' + (it.cls ? ' ' + it.cls : '');
        el.innerHTML = '<span></span><div class="bar"><i></i></div>';
        this.el.labels.appendChild(el);
        this.labels.set(it.id, el);
        el._name = el.querySelector('span'); el._bar = el.querySelector('i');
      }
      const v = this._v.copy(it.pos).project(camera);
      const vis = it.visible && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      el.style.display = vis ? '' : 'none';
      if (!vis) continue;
      el.style.left = `${((v.x + 1) / 2) * w}px`;
      el.style.top = `${((1 - v.y) / 2) * h}px`;
      el.style.opacity = String(Math.max(0.35, Math.min(1, 1.6 - it.dist / 40)));
      if (el._lastName !== it.name) { el._lastName = it.name; el._name.textContent = it.name; }
      const tc = it.team === 0 ? 't0' : it.team === 1 ? 't1' : '';
      if (el._team !== tc) { el._team = tc; el.classList.remove('t0', 't1'); if (tc) el.classList.add(tc); }
      if (it.max) el._bar.style.width = `${(it.hp / it.max) * 100}%`;
    }
  }

  // 맞은 방향 (angle: 화면 위쪽=0, 시계 방향 라디안)
  hitDir(angle) {
    const el = document.createElement('i');
    el.style.transform = `rotate(${angle}rad)`;
    $('hitDir').appendChild(el);
    el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 1000 }).onfinish = () => el.remove();
    while ($('hitDir').children.length > 4) $('hitDir').firstChild.remove();
  }
  // 가까운 폭발: 하얀 섬광 → 주황으로 식음
  blastFlash(k) {
    let el = document.getElementById('blastFlash');
    if (!el) {
      el = document.createElement('div'); el.id = 'blastFlash';
      el.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(255,250,230,.95) 0%,rgba(255,190,90,.75) 55%,rgba(255,120,40,.55) 100%);';
      $('hurt').after(el);
    }
    el.animate([{ opacity: Math.min(0.9, 0.25 + k * 0.7) }, { opacity: k * 0.25, offset: 0.25 }, { opacity: 0 }], { duration: 300 + k * 600, easing: 'ease-out' });
  }
  hurt(strength) {
    $('hurt').animate([{ opacity: Math.min(1, 0.55 + strength * 1.5) }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
  }

  removeLabel(id) {
    const el = this.labels.get(id);
    if (el) { el.remove(); this.labels.delete(id); }
  }
  hideLabels(prefix) {
    for (const [id, el] of this.labels) if (String(id).startsWith(prefix)) el.style.display = 'none';
  }

  // 들어옴·나감 같은 알림을 킬피드 자리에
  sysMessage(text) {
    const row = document.createElement('div');
    row.className = 'kf sys';
    row.textContent = text;
    this.el.kf.appendChild(row);
    while (this.el.kf.children.length > 5) this.el.kf.firstChild.remove();
    setTimeout(() => { row.style.opacity = '0'; setTimeout(() => row.remove(), 450); }, 5000);
  }

  // 채팅 한 줄. team: 보낸 사람 팀(팀전), teamOnly: 팀 채팅
  chat(name, text, team, teamOnly, sys = false) {
    const row = document.createElement('div');
    row.className = 'cl' + (sys ? ' sys' : '');
    if (!sys) {
      const n = document.createElement('b');
      n.textContent = (teamOnly ? '[팀] ' : '') + name;
      if (team === 0 || team === 1) n.className = 't' + team;
      row.append(n);
    }
    const t = document.createElement('span'); t.textContent = text;
    row.append(t);
    const log = $('chatLog');
    log.appendChild(row);
    while (log.children.length > 30) log.firstChild.remove();
    row._at = performance.now();
    log.scrollTop = log.scrollHeight;
  }
  // 채팅 줄은 8초 뒤 흐려짐 (입력 중에는 모두 보임)
  chatFade(open) {
    const now = performance.now();
    $('chat').classList.toggle('open', open);
    for (const r of $('chatLog').children) r.classList.toggle('old', now - r._at > 8000);
  }

  update(dt, camera, w, h) {
    if (this.hitT > 0) {
      this.hitT -= dt;
      const u = Math.max(0, this.hitT / this.hitDur);
      this.el.hit.style.opacity = String(Math.min(1, u * 1.6));
      // 처음에 크게 튀었다가 제자리로 (톡 튀는 X)
      const pop = 1 + 0.9 * Math.pow(Math.max(0, (u - 0.6) / 0.4), 2);
      this.el.hit.style.setProperty('--s', (this.hitBase * pop).toFixed(3));
    }
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.t += dt;
      const v = this._v.copy(n.pos).project(camera);
      if (n.t > 0.8 || v.z > 1) { n.el.remove(); this.nums.splice(i, 1); continue; }
      const x = ((v.x + 1) / 2) * w + n.dx * n.t * 2, y = ((1 - v.y) / 2) * h - n.t * 70;
      n.el.style.left = `${x}px`; n.el.style.top = `${y}px`;
      n.el.style.opacity = String(Math.min(1, (0.8 - n.t) / 0.3));
    }
  }
}
