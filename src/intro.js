// 입장 애니메이션 (한그산 사이트의 입장 연출을 본떠 만들고 크리스마스 색으로 꾸밈)
// HANIL HIGH SCHOOL → "Hanil High Gun Game" 한 글자씩 타이핑 → 머리글자만 남고 접힘 → HIH GG 로 모임
// 탭(창)마다 한 번만. 누르거나 키를 치면 바로 넘어간다. 움직임 줄이기 설정이면 건너뜀.

import { addLights, addProp } from './xmas.js';

const HAT = '<svg class="inHat" viewBox="0 0 120 90"><path d="M14 66 C30 30 60 6 92 10 C104 12 110 22 104 34 C96 26 86 26 78 34 C70 44 66 56 64 66 Z" fill="#e8434f" stroke="#2a1f3d" stroke-width="6" stroke-linejoin="round"/><rect x="6" y="60" width="72" height="20" rx="10" fill="#fff" stroke="#2a1f3d" stroke-width="6"/><circle cx="104" cy="38" r="12" fill="#fff" stroke="#2a1f3d" stroke-width="6"/></svg>';

// 각 단어에서 남길 글자 (Hanil 의 H·i → HI, High 의 H, Gun 의 G, Game 의 G)
const WORDS = [
  { w: 'Hanil', keep: [0, 3] },
  { w: 'High', keep: [0] },
  { w: 'Gun', keep: [0] },
  { w: 'Game', keep: [0] },
];
// 접힌 뒤 단어 사이 간격: Hanil|High 붙음, High|Gun 띄움, Gun|Game 붙음 → HIH GG
const JOIN = [0.02, 0.42, 0.02];

export function playIntro(onDone) {
  let seen = false;
  try { seen = sessionStorage.getItem('hihgg:intro') === '1'; } catch { /* 무시 */ }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (seen || reduce) { onDone(); return; }
  try { sessionStorage.setItem('hihgg:intro', '1'); } catch { /* 무시 */ }

  const el = document.createElement('div');
  el.id = 'intro';
  el.setAttribute('aria-hidden', 'true');
  let k = 0;
  const line = WORDS.map((wd, wi) => {
    const letters = [...wd.w].map((ch, ci) => {
      const keep = wd.keep.includes(ci);
      const shown = keep && ch === 'i' ? 'I' : ch; // 접힐 때 i 는 대문자 I 로
      return `<span class="ch ${keep ? 'key' : 'fold'}" style="--k:${k++}" data-up="${shown}">${ch}</span>`;
    }).join('');
    const gap = wi < WORDS.length - 1 ? `<span class="gap" style="--k:${k++};--join:${JOIN[wi]}em"> </span>` : '';
    return `<span class="word w${wi}">${letters}</span>${gap}`;
  }).join('');
  el.innerHTML = `
    <div class="inHills"><i></i><i></i><i></i></div>
    <div class="inInner">
      <div class="inBrand">HANIL HIGH SCHOOL</div>
      <div class="inLine">${line}<span class="caret"></span>${HAT}</div>
      <div class="inSub">메리 크리스마스 · 친구끼리 하는 블록 슈팅</div>
    </div>
    <span class="inSkip">눌러서 건너뛰기</span>`;
  addLights(el, 30);
  addProp(el, 'tree', 'inTree'); addProp(el, 'snowman', 'inSnowman');
  document.body.appendChild(el);

  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    el.classList.add('out');
    document.removeEventListener('keydown', finish, true);
    onDone();
    setTimeout(() => el.remove(), 900);
  };
  el.addEventListener('pointerdown', finish);
  document.addEventListener('keydown', finish, true);
  at(9000, finish); // 혹시 멈춰도 9초 뒤에는 넘어감

  const chars = [...el.querySelectorAll('.inLine .ch, .inLine .gap')];
  // 글자마다 폭을 재 둠 (타이핑으로 펼치고, 접을 때도 max-width 로)
  const measure = () => {
    el.classList.add('measure');
    for (const c of chars) c.style.setProperty('--w', `${c.getBoundingClientRect().width + 1}px`);
    el.classList.remove('measure');
  };

  const start = async () => {
    try { await Promise.race([document.fonts && document.fonts.ready, new Promise((r) => setTimeout(r, 700))]); } catch { /* 무시 */ }
    if (finished) return;
    measure();
    at(40, () => el.classList.add('s1'));               // HANIL HIGH SCHOOL
    const T0 = 520, STEP = 58;                           // 한 글자씩 타이핑
    chars.forEach((c, i) => at(T0 + i * STEP, () => c.classList.add('on')));
    const typed = T0 + chars.length * STEP;              // 약 1.7초
    at(typed + 380, () => el.classList.add('s2'));       // 머리글자 빛남
    at(typed + 900, () => {                              // 나머지 글자가 접힘, i → I
      el.classList.add('s3');
      for (const c of el.querySelectorAll('.ch.key')) c.textContent = c.dataset.up;
    });
    at(typed + 1750, () => el.classList.add('s4'));      // HIH GG 로 모이고 통 튀며 산타 모자가 떨어짐
    at(typed + 3000, finish);
  };
  start();
}
