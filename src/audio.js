// 효과음 합성 (Web Audio, 소리 파일 없음)
let ctx = null, master = null, noiseBuf = null, verb = null;
let bus = null; // 지금 소리를 내보낼 곳 (보통 master, 멀리서 나는 소리는 거리·방향 노드)
let volume = 0.7;
let muff = null, comp = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
  // 마지막에 가볍게 눌러 찢어지는 소리 방지
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 6;
  // 귀 먹먹함용 필터 (평소에는 다 통과)
  muff = ctx.createBiquadFilter(); muff.type = 'lowpass'; muff.frequency.value = 20000; muff.Q.value = 0.5;
  master.connect(muff).connect(comp).connect(ctx.destination);
  bus = master;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // 골목 울림 (짧은 반향)
  verb = ctx.createGain(); verb.gain.value = 0.22;
  const dl = ctx.createDelay(); dl.delayTime.value = 0.09;
  const fb = ctx.createGain(); fb.gain.value = 0.35;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
  verb.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(master);
}

// 가까운 폭발: 잠깐 소리가 먹먹해지고 삐- 하는 이명 (k: 0~1)
export function deafen(k) {
  if (!ctx || !muff) return;
  // 쾅 소리는 그대로 들리고, 그 뒤 0.12초부터 먹먹해짐
  const t = ctx.currentTime, t0 = t + 0.12, hold = 0.25 + k * 1.2, low = Math.max(250, 1600 - k * 1300);
  const f = muff.frequency;
  f.cancelScheduledValues(t);
  f.setValueAtTime(Math.max(f.value, 300), t0);
  f.exponentialRampToValueAtTime(low, t0 + 0.06);
  f.setValueAtTime(low, t0 + hold);
  f.exponentialRampToValueAtTime(20000, t0 + hold + 1.2);
  // 이명 (삐-): 먹먹함 필터를 거치지 않게 압축기로 바로. 음량 설정은 따름
  const o = ctx.createOscillator(), g = ctx.createGain(), v = 0.07 * k * volume;
  o.type = 'sine'; o.frequency.value = 3600 + Math.random() * 400;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t0 + 0.08);
  g.gain.setValueAtTime(v, t0 + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + hold + 1.4);
  o.connect(g).connect(comp);
  o.start(t); o.stop(t0 + hold + 1.5);
}

export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
export function audioTime() { return ctx ? ctx.currentTime : 0; }

function noise(t, dur, { type = 'bandpass', freq = 1000, q = 1, gain = 1, attack = 0.002, decay = dur, out = bus, rate = 1, sweep = 0 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.playbackRate.value = rate;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.8); src.stop(t + dur + 0.05);
  return g;
}

function tone(t, dur, { freq = 440, to = null, type = 'sine', gain = 0.3, attack = 0.003, out = bus } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.05);
}

// 발사음 공용 틀. pitch: 높을수록 가볍게, len: 꼬리 길이, body: 저음 세기, tail: 울림 길이
function shot(pitch, len, body, tail) {
  const t = ctx.currentTime, p = pitch * (0.94 + Math.random() * 0.12);
  noise(t, 0.08 * len, { type: 'highpass', freq: 1800 * p, gain: 0.5, decay: 0.065 * len });
  const g = noise(t, 0.2 * len + tail * 0.3, { type: 'lowpass', freq: 2600 * p, q: 0.7, gain: 0.85, decay: 0.18 * len + tail * 0.3, sweep: 0.25 });
  if (bus === master) g.connect(verb);
  tone(t, 0.13 * len, { freq: 150 * p, to: 46, type: 'triangle', gain: 1.05 * body });
  tone(t, 0.09 * len, { freq: 75 * p, to: 38, type: 'sine', gain: 0.6 * body });
  tone(t, 0.05, { freq: 900 * p, to: 300, type: 'square', gain: 0.05 });
}

const SND = {
  // 소총 발사: 날카로운 잡음 + 낮은 쿵 + 울림
  rifle() {
    const t = ctx.currentTime, p = 0.94 + Math.random() * 0.12;
    noise(t, 0.09, { type: 'highpass', freq: 1800 * p, gain: 0.55, decay: 0.07 });
    const g = noise(t, 0.22, { type: 'lowpass', freq: 2600 * p, q: 0.7, gain: 0.9, decay: 0.2, sweep: 0.25 });
    if (bus === master) g.connect(verb);
    tone(t, 0.14, { freq: 150 * p, to: 48, type: 'triangle', gain: 1.1 });
    tone(t, 0.1, { freq: 75 * p, to: 40, type: 'sine', gain: 0.6 });
    tone(t, 0.05, { freq: 900 * p, to: 300, type: 'square', gain: 0.05 });
  },
  // 총마다 다른 발사음: 높이(p)·길이·저음 세기를 바꾼 같은 틀
  smg() { shot(1.25, 0.6, 0.55, 0.14); },
  heavy() { shot(0.85, 1.1, 1.0, 0.24); },
  sniper() { shot(0.7, 1.5, 1.3, 0.5); },
  pistol() { shot(1.35, 0.55, 0.5, 0.12); },
  revolver() { shot(0.9, 1.2, 1.05, 0.3); },
  shotgun() {
    const t = ctx.currentTime, p = 0.92 + Math.random() * 0.1;
    const g = noise(t, 0.4, { type: 'lowpass', freq: 1500 * p, q: 0.6, gain: 1.1, decay: 0.36, sweep: 0.2 });
    if (bus === master) g.connect(verb);
    noise(t, 0.12, { type: 'highpass', freq: 1200, gain: 0.5, decay: 0.1 });
    tone(t, 0.25, { freq: 110 * p, to: 38, type: 'triangle', gain: 1.0 });
  },
  // 바주카포 발사: 쿵 + 쉬익
  rocket() {
    const t = ctx.currentTime;
    const g = noise(t, 0.5, { type: 'lowpass', freq: 900, q: 0.7, gain: 1.0, decay: 0.45, sweep: 0.4 });
    if (bus === master) g.connect(verb);
    tone(t, 0.22, { freq: 90, to: 35, type: 'triangle', gain: 1.1 });
    noise(t + 0.03, 0.7, { type: 'bandpass', freq: 2400, q: 0.8, gain: 0.35, attack: 0.05, decay: 0.65, sweep: 0.5 });
  },
  // 폭발: 낮고 긴 쾅
  explode() {
    const t = ctx.currentTime;
    const g = noise(t, 1.2, { type: 'lowpass', freq: 1400, q: 0.5, gain: 1.4, decay: 1.1, sweep: 0.12 });
    if (bus === master) g.connect(verb);
    noise(t, 0.15, { type: 'highpass', freq: 1500, gain: 0.5, decay: 0.12 });
    tone(t, 0.6, { freq: 70, to: 24, type: 'sine', gain: 1.3 });
    tone(t, 0.35, { freq: 140, to: 40, type: 'triangle', gain: 0.8 });
    noise(t + 0.25, 0.8, { type: 'bandpass', freq: 500, q: 0.6, gain: 0.25, attack: 0.1, decay: 0.7 });
  },
  // 칼 휘두르기 "휙"
  swing() { const t = ctx.currentTime; noise(t, 0.16, { type: 'bandpass', freq: 1400, q: 1.2, gain: 0.3, attack: 0.04, decay: 0.15, sweep: 2.2 }); },
  // 산탄 한 발 넣기
  shell() {
    const t = ctx.currentTime;
    noise(t, 0.04, { type: 'bandpass', freq: 1800, q: 3, gain: 0.35, decay: 0.035 });
    tone(t + 0.02, 0.05, { freq: 600, to: 450, type: 'square', gain: 0.04 });
  },
  // 펌프 "철컥"
  pump() {
    const t = ctx.currentTime;
    noise(t, 0.07, { type: 'bandpass', freq: 1300, q: 2, gain: 0.45, decay: 0.06 });
    noise(t + 0.16, 0.07, { type: 'bandpass', freq: 2200, q: 3, gain: 0.55, decay: 0.06 });
    tone(t + 0.16, 0.06, { freq: 500, type: 'square', gain: 0.05 });
  },
  // 권총 슬라이드·장전 손잡이 "착"
  slide() {
    const t = ctx.currentTime;
    noise(t, 0.05, { type: 'bandpass', freq: 3000, q: 3, gain: 0.45, decay: 0.04 });
    tone(t, 0.04, { freq: 1300, type: 'square', gain: 0.04 });
  },
  // 무기 꺼내기 "스륵"
  draw() { const t = ctx.currentTime; noise(t, 0.12, { type: 'bandpass', freq: 2600, q: 2, gain: 0.16, attack: 0.02, decay: 0.11 }); },
  emptyClick() {
    const t = ctx.currentTime;
    noise(t, 0.03, { type: 'bandpass', freq: 3500, q: 4, gain: 0.35, decay: 0.025 });
    tone(t, 0.02, { freq: 1800, type: 'square', gain: 0.04 });
  },
  magOut() {
    const t = ctx.currentTime;
    noise(t, 0.05, { type: 'bandpass', freq: 2400, q: 3, gain: 0.45, decay: 0.04 });
    tone(t + 0.01, 0.08, { freq: 820, to: 600, type: 'square', gain: 0.05 });
    noise(t + 0.06, 0.06, { type: 'bandpass', freq: 1200, q: 2, gain: 0.2, decay: 0.05 });
  },
  magIn() {
    const t = ctx.currentTime;
    noise(t, 0.04, { type: 'bandpass', freq: 1600, q: 2, gain: 0.35, decay: 0.03 });
    noise(t + 0.07, 0.05, { type: 'bandpass', freq: 3200, q: 4, gain: 0.55, decay: 0.04 });
    tone(t + 0.07, 0.07, { freq: 1100, to: 900, type: 'square', gain: 0.06 });
  },
  bolt() {
    const t = ctx.currentTime;
    noise(t, 0.05, { type: 'bandpass', freq: 2000, q: 3, gain: 0.4, decay: 0.04 });
    noise(t + 0.12, 0.06, { type: 'bandpass', freq: 2800, q: 3, gain: 0.5, decay: 0.05 });
    tone(t + 0.12, 0.06, { freq: 700, type: 'square', gain: 0.05 });
  },
  // 명중 "띠"
  // 명중: 높은 "띠" + 둔탁한 "퍽" (맞힌 느낌)
  hit() {
    const t = ctx.currentTime;
    tone(t, 0.07, { freq: 1750, type: 'sine', gain: 0.24 }); tone(t, 0.05, { freq: 3500, type: 'sine', gain: 0.05 });
    noise(t, 0.05, { type: 'lowpass', freq: 900, q: 1, gain: 0.45, decay: 0.045 });
    tone(t, 0.08, { freq: 230, to: 110, type: 'triangle', gain: 0.35 });
  },
  // 머리 명중 "팅"
  headshot() {
    const t = ctx.currentTime;
    tone(t, 0.16, { freq: 2600, type: 'sine', gain: 0.25 });
    tone(t, 0.12, { freq: 3900, type: 'sine', gain: 0.1 });
    tone(t, 0.05, { freq: 5200, type: 'triangle', gain: 0.05 });
    noise(t, 0.06, { type: 'bandpass', freq: 1500, q: 1.5, gain: 0.5, decay: 0.05 });
    tone(t, 0.09, { freq: 300, to: 120, type: 'triangle', gain: 0.4 });
  },
  // 멀티 킬: 처치 수만큼 올라가는 화음 (2 = 더블)
  multi(n = 2) {
    const t = ctx.currentTime + 0.12;
    const notes = [784, 988, 1175, 1319, 1568, 1760];
    for (let i = 0; i < Math.min(n + 1, notes.length); i++) tone(t + i * 0.07, 0.2, { freq: notes[i], type: 'square', gain: 0.07 });
    tone(t + Math.min(n + 1, notes.length) * 0.07, 0.4, { freq: notes[Math.min(n + 1, notes.length - 1)] * 2, type: 'triangle', gain: 0.16 });
  },
  // 처치 "띠링"
  kill() {
    const t = ctx.currentTime;
    tone(t, 0.1, { freq: 1320, type: 'triangle', gain: 0.25 });
    tone(t + 0.09, 0.22, { freq: 1980, type: 'triangle', gain: 0.25 });
    tone(t, 0.2, { freq: 140, to: 55, type: 'sine', gain: 0.55 });
    noise(t, 0.12, { type: 'lowpass', freq: 700, gain: 0.35, decay: 0.1 });
  },
  hurt() { const t = ctx.currentTime; tone(t, 0.16, { freq: 170, to: 70, type: 'sine', gain: 0.7 }); noise(t, 0.1, { type: 'lowpass', freq: 500, gain: 0.45 }); },
  // 점프대: 위로 솟는 "슝"
  pad() { const t = ctx.currentTime; tone(t, 0.35, { freq: 260, to: 1100, type: 'sine', gain: 0.22 }); noise(t, 0.3, { type: 'bandpass', freq: 900, q: 0.8, gain: 0.18, sweep: 2 }); },
  // 물에 빠짐 "첨벙"
  splash() { const t = ctx.currentTime; noise(t, 0.5, { type: 'lowpass', freq: 1400, gain: 0.55, decay: 0.45 }); noise(t + 0.05, 0.35, { type: 'bandpass', freq: 600, q: 0.7, gain: 0.3 }); tone(t, 0.18, { freq: 150, to: 60, gain: 0.3 }); },
  jump() { const t = ctx.currentTime; noise(t, 0.06, { type: 'lowpass', freq: 700, gain: 0.12, decay: 0.05 }); },
  countdown() { const t = ctx.currentTime; tone(t, 0.15, { freq: 880, type: 'square', gain: 0.08 }); },
  go() { const t = ctx.currentTime; tone(t, 0.55, { freq: 1320, type: 'square', gain: 0.08 }); },
  win() { const t = ctx.currentTime; [660, 880, 1100, 1320].forEach((f, i) => tone(t + i * 0.12, 0.22, { freq: f, type: 'triangle', gain: 0.22 })); },
  lose() { const t = ctx.currentTime; [660, 520, 400].forEach((f, i) => tone(t + i * 0.16, 0.26, { freq: f, type: 'triangle', gain: 0.2 })); },
};

const STEP = {
  concrete: (t, g) => { noise(t, 0.07, { type: 'bandpass', freq: 1400, q: 1.2, gain: 0.25 * g, decay: 0.06 }); tone(t, 0.04, { freq: 120, to: 70, gain: 0.12 * g }); },
  metal: (t, g) => { noise(t, 0.09, { type: 'bandpass', freq: 2600, q: 5, gain: 0.25 * g, decay: 0.08 }); tone(t, 0.12, { freq: 520, type: 'triangle', gain: 0.05 * g }); tone(t, 0.06, { freq: 140, to: 80, gain: 0.12 * g }); },
  grass: (t, g) => { noise(t, 0.1, { type: 'lowpass', freq: 900, q: 0.6, gain: 0.25 * g, attack: 0.01, decay: 0.09 }); },
  wood: (t, g) => { noise(t, 0.07, { type: 'bandpass', freq: 650, q: 1.5, gain: 0.3 * g, decay: 0.06 }); tone(t, 0.07, { freq: 190, to: 110, type: 'triangle', gain: 0.15 * g }); },
  // 눈 밟는 뽀드득 소리: 짧은 잡음 두 번
  snow: (t, g) => { noise(t, 0.05, { type: 'bandpass', freq: 3200, q: 0.9, gain: 0.16 * g, decay: 0.04 }); noise(t + 0.035, 0.07, { type: 'lowpass', freq: 1200, q: 0.7, gain: 0.2 * g, decay: 0.06 }); },
  ice: (t, g) => { noise(t, 0.05, { type: 'bandpass', freq: 3800, q: 3, gain: 0.14 * g, decay: 0.04 }); tone(t, 0.05, { freq: 160, to: 90, gain: 0.1 * g }); },
};

const IMPACT = {
  water: (t) => noise(t, 0.12, { type: 'lowpass', freq: 1800, gain: 0.12 }),
  concrete: (t) => noise(t, 0.05, { type: 'bandpass', freq: 2200, q: 1.5, gain: 0.12, decay: 0.04 }),
  metal: (t) => { noise(t, 0.04, { type: 'bandpass', freq: 4200, q: 6, gain: 0.12 }); tone(t, 0.12, { freq: 2400 + Math.random() * 800, type: 'triangle', gain: 0.03 }); },
  grass: (t) => noise(t, 0.05, { type: 'lowpass', freq: 700, gain: 0.08 }),
  wood: (t) => noise(t, 0.05, { type: 'bandpass', freq: 900, q: 2, gain: 0.14 }),
  snow: (t) => noise(t, 0.06, { type: 'lowpass', freq: 900, gain: 0.1 }),
  ice: (t) => noise(t, 0.04, { type: 'bandpass', freq: 3600, q: 4, gain: 0.1 }),
};

export function play(name, arg) { if (ctx && SND[name]) SND[name](arg); }
export function playStep(surface, loud = 1) { if (ctx) (STEP[surface] || STEP.concrete)(ctx.currentTime, loud); }

// 다른 사람이 낸 소리: 거리만큼 작게, 방향(pan -1 왼쪽 ~ 1 오른쪽)에 맞춰 좌우로
function through(gain, pan, fn) {
  if (!ctx || gain < 0.01) return;
  const g = ctx.createGain(); g.gain.value = gain;
  let node = g;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
  node.connect(master);
  bus = g;
  try { fn(); } finally { bus = master; }
  setTimeout(() => { try { node.disconnect(); g.disconnect(); } catch { /* 무시 */ } }, 1500);
}
export function distGain(dist, near = 6, far = 90) {
  if (dist <= near) return 1;
  if (dist >= far) return 0;
  return Math.pow(near / dist, 0.85) * (1 - (dist - near) / (far - near) * 0.3);
}
export function playAt(name, dist, pan) { if (SND[name]) through(distGain(dist) * 0.9, pan * 0.8, () => SND[name]()); }
export function playStepAt(surface, loud, dist, pan) { through(distGain(dist, 2, 30), pan * 0.8, () => (STEP[surface] || STEP.concrete)(ctx.currentTime, loud)); }
export function playImpact(surface, dist) {
  if (!ctx || dist > 40) return;
  (IMPACT[surface] || IMPACT.concrete)(ctx.currentTime + dist / 340);
}
