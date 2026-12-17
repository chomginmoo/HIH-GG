// 크리스마스 장식: 내리는 눈 (캔버스 하나) + 반짝이는 전구 줄
// 눈은 첫 화면·대기실·입장 애니메이션이 보일 때만 그린다 (게임 중에는 멈춤).

const BULB_COLORS = ['#ff4d5a', '#ffcf4a', '#36d07a', '#4fa3ff', '#ff8ad8'];

// 화면 위쪽에 늘어진 전구 줄. el 안에 넣는다.
export function addLights(el, n = 26) {
  const box = document.createElement('div');
  box.className = 'lights';
  box.setAttribute('aria-hidden', 'true');
  // 전선: 세 번 출렁이는 곡선 (viewBox 1000 × 60)
  const dips = 4, W = 1000;
  let d = 'M0 6';
  for (let i = 0; i < dips; i++) {
    const x0 = (W / dips) * i, x1 = (W / dips) * (i + 1);
    d += ` Q${(x0 + x1) / 2} 58 ${x1} 6`;
  }
  box.innerHTML = `<svg viewBox="0 0 1000 60" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="#2a1f3d" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>`;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;                       // 0..1
    const seg = (t * dips) % 1;                    // 출렁임 한 칸 안에서 위치
    const y = 6 + 104 * seg * (1 - seg);          // Q 곡선 위 높이
    const b = document.createElement('i');
    b.style.left = `${t * 100}%`;
    b.style.top = `${(y / 60) * 100}%`;
    b.style.setProperty('--c', BULB_COLORS[i % BULB_COLORS.length]);
    b.style.animationDelay = `${(i % 3) * 0.45 + (i % 2) * 0.2}s`;
    b.style.transform = `translate(-50%, 0) rotate(${(seg - 0.5) * -24}deg)`;
    box.appendChild(b);
  }
  el.appendChild(box);
  return box;
}


// ── 소품 (모두 직접 그린 SVG, 테두리는 같은 남색)
const K = '#2a1f3d';
export const PROPS = {
  cane: `<svg viewBox="0 0 50 110"><g fill="none" stroke-linecap="round"><path d="M16 104 V32 A12 12 0 0 1 40 32 V40" stroke="${K}" stroke-width="17"/><path d="M16 104 V32 A12 12 0 0 1 40 32 V40" stroke="#fff" stroke-width="10"/><path d="M16 104 V32 A12 12 0 0 1 40 32 V40" stroke="#ff4d5a" stroke-width="10" stroke-dasharray="6 7"/></g></svg>`,
  holly: `<svg viewBox="0 0 84 60"><g stroke="${K}" stroke-width="3.5" stroke-linejoin="round"><path d="M42 36 C32 20 16 16 4 22 C10 27 7 33 14 35 C9 41 18 46 23 41 C27 48 36 44 42 36Z" fill="#2fae66"/><path d="M42 36 C52 20 68 16 80 22 C74 27 77 33 70 35 C75 41 66 46 61 41 C57 48 48 44 42 36Z" fill="#36c072"/><circle cx="36" cy="34" r="7" fill="#ff4d5a"/><circle cx="48" cy="34" r="7" fill="#e8343f"/><circle cx="42" cy="25" r="7" fill="#ff5d68"/></g><g fill="#fff" opacity=".8"><circle cx="34" cy="31" r="2"/><circle cx="40" cy="22" r="2"/><circle cx="46" cy="31" r="2"/></g></svg>`,
  snowman: `<svg viewBox="0 0 110 140"><g stroke="${K}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 72 L2 56 M88 72 L108 54 M8 61 L4 52 M102 59 L106 50" fill="none"/><circle cx="55" cy="100" r="36" fill="#fff"/><circle cx="55" cy="50" r="26" fill="#fff"/><path d="M30 68 Q55 80 80 68 L82 78 Q55 90 28 78Z" fill="#ff4d5a"/><path d="M68 74 L76 98 L64 98 L60 80Z" fill="#ff4d5a"/><path d="M55 54 L76 58 L55 61Z" fill="#ff9a3c"/><path d="M30 34 Q55 14 80 34 L80 40 Q55 30 30 40Z" fill="#36c072"/><path d="M33 30 Q55 6 77 30" fill="#36c072"/><circle cx="55" cy="10" r="7" fill="#fff"/></g><g fill="${K}"><circle cx="46" cy="46" r="3.5"/><circle cx="64" cy="46" r="3.5"/><circle cx="55" cy="96" r="3.5"/><circle cx="55" cy="110" r="3.5"/><circle cx="46" cy="64" r="2"/><circle cx="53" cy="67" r="2"/><circle cx="61" cy="66" r="2"/></g><ellipse cx="38" cy="56" rx="5" ry="3" fill="#ffb3bd"/><ellipse cx="72" cy="56" rx="5" ry="3" fill="#ffb3bd"/></svg>`,
  tree: `<svg viewBox="0 0 100 130"><g stroke="${K}" stroke-width="4" stroke-linejoin="round"><rect x="42" y="104" width="16" height="22" rx="3" fill="#8a5a3b"/><path d="M50 52 L90 108 H10Z" fill="#1f9d55"/><path d="M50 32 L80 78 H20Z" fill="#2fae66"/><path d="M50 12 L70 50 H30Z" fill="#36c072"/><path d="M14 104 Q30 96 44 104 Q60 96 86 104" fill="none" stroke="#fff" stroke-width="5"/><path d="M50 3 L54 11 L63 12 L56 18 L58 27 L50 22 L42 27 L44 18 L37 12 L46 11Z" fill="#ffcf4a"/></g><g stroke="${K}" stroke-width="3"><circle cx="38" cy="66" r="5" fill="#ff4d5a"/><circle cx="62" cy="90" r="5" fill="#4fa3ff"/><circle cx="58" cy="42" r="4.5" fill="#ffcf4a"/><circle cx="30" cy="94" r="4.5" fill="#ff8ad8"/><circle cx="66" cy="66" r="4.5" fill="#ffcf4a"/></g></svg>`,
  star: `<svg viewBox="0 0 40 40"><path d="M20 3 L25 14 L37 15 L28 23 L31 35 L20 29 L9 35 L12 23 L3 15 L15 14Z" fill="#ffcf4a" stroke="${K}" stroke-width="3" stroke-linejoin="round"/><circle cx="16" cy="17" r="2.2" fill="#fff" opacity=".8"/></svg>`,
  cookie: `<svg viewBox="0 0 80 92"><path d="M40 4 a15 15 0 0 1 11 25 h15 a8 8 0 0 1 0 16 h-13 l9 30 a8 8 0 0 1 -14 7 l-8 -18 l-8 18 a8 8 0 0 1 -14 -7 l9 -30 h-13 a8 8 0 0 1 0 -16 h15 a15 15 0 0 1 11 -25z" fill="#c98a50" stroke="${K}" stroke-width="4" stroke-linejoin="round"/><g fill="${K}"><circle cx="34" cy="17" r="2.6"/><circle cx="46" cy="17" r="2.6"/></g><path d="M34 24 Q40 28 46 24" fill="none" stroke="${K}" stroke-width="2.6" stroke-linecap="round"/><g fill="#ff4d5a" stroke="${K}" stroke-width="2"><circle cx="40" cy="42" r="3.4"/><circle cx="40" cy="54" r="3.4"/></g><path d="M18 37 l4 4 l4 -4 M54 37 l4 4 l4 -4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  ball: (c) => `<svg viewBox="0 0 40 54"><g stroke="${K}" stroke-width="3"><rect x="14" y="6" width="12" height="9" rx="2" fill="#ffcf4a"/><circle cx="20" cy="34" r="16" fill="${c}"/><path d="M5 30 L12 36 L20 30 L28 36 L35 30" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></g><circle cx="14" cy="26" r="3.5" fill="#fff" opacity=".7"/></svg>`,
};

// 소품 하나를 parent 에 붙임. cls 로 위치를 정함 (theme.css 의 .pp-*)
export function addProp(parent, name, cls, arg) {
  if (!parent) return null;
  const el = document.createElement('div');
  el.className = `prop ${cls}`;
  el.setAttribute('aria-hidden', 'true');
  const p = PROPS[name];
  el.innerHTML = typeof p === 'function' ? p(arg) : p;
  parent.appendChild(el);
  return el;
}
// 실에 매달린 장식 공
function addBall(parent, cls, color, len) {
  const el = addProp(parent, 'ball', `hang ${cls}`, color);
  if (el) el.style.setProperty('--len', `${len}px`);
}

export function startXmas() {
  const title = document.getElementById('title');
  const lobby = document.getElementById('lobby');
  if (title) addLights(title, 30);
  if (lobby) addLights(lobby, 30);
  // 첫 화면 소품: 하늘의 별, 전구 줄에 매달린 장식 공, 눈밭의 눈사람·트리·지팡이 사탕·쿠키, 버튼 위 호랑가시
  if (title) {
    for (const [i, c] of [['a', 0], ['b', 1], ['c', 2], ['d', 3], ['e', 4]]) addProp(title, 'star', `pp-star s${i}`).style.animationDelay = `${c * 0.7}s`;
    addBall(title, 'b1', '#ff4d5a', 40); addBall(title, 'b2', '#ffcf4a', 74); addBall(title, 'b3', '#36c072', 52); addBall(title, 'b4', '#4fa3ff', 88);
    addProp(title, 'tree', 'pp-tree');
    addProp(title, 'snowman', 'pp-snowman');
    addProp(title, 'cane', 'pp-cane c1'); addProp(title, 'cane', 'pp-cane c2');
    addProp(title, 'cookie', 'pp-cookie');
    addProp(document.getElementById('btnClass'), 'holly', 'pp-holly h1');
    addProp(document.getElementById('btnCreate'), 'holly', 'pp-holly h2');
    addProp(document.querySelector('#title .pChip'), 'star', 'pp-chipStar');
  }
  if (lobby) {
    addBall(lobby, 'b1', '#ff4d5a', 60); addBall(lobby, 'b2', '#36c072', 96); addBall(lobby, 'b3', '#ffcf4a', 50); addBall(lobby, 'b4', '#4fa3ff', 84);
    addProp(lobby, 'tree', 'pp-tree');
    addProp(lobby, 'snowman', 'pp-snowman');
    const panel = lobby.querySelector('.lobbyPanel');
    addProp(panel, 'holly', 'pp-holly h3');
    addProp(lobby.querySelector('.lbCode'), 'cane', 'pp-cane c3');
    addProp(lobby.querySelector('.lbSide'), 'cookie', 'pp-cookie k2');
  }

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.createElement('canvas');
  cv.id = 'snow';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const g = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const N = reduce ? 40 : 110;
  const flakes = Array.from({ length: N }, () => ({
    x: Math.random(), y: Math.random(),
    r: 1 + Math.random() * Math.random() * 3.4,     // 작은 눈이 많고 큰 눈은 가끔
    v: 0.018 + Math.random() * 0.035,                // 화면 높이/초
    ph: Math.random() * Math.PI * 2, sw: 0.4 + Math.random() * 0.8,
  }));

  const visible = () => !!document.getElementById('intro') || (title && !title.classList.contains('hidden')) || (lobby && !lobby.classList.contains('hidden'));
  let last = performance.now(), wasOn = true;
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const on = visible();
    if (!on) { if (wasOn) { g.clearRect(0, 0, W, H); cv.style.display = 'none'; wasOn = false; } return; }
    if (!wasOn) { cv.style.display = ''; wasOn = true; }
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#fff';
    const T = now / 1000;
    for (const f of flakes) {
      if (!reduce) {
        f.y += f.v * (0.6 + f.r * 0.25) * dt;
        f.x += Math.sin(T * f.sw + f.ph) * 0.012 * dt + 0.004 * dt;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        if (f.x > 1.02) f.x -= 1.04;
      }
      g.globalAlpha = 0.35 + f.r * 0.16;
      g.beginPath();
      g.arc(f.x * W, f.y * H, f.r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  };
  requestAnimationFrame(frame);
}
