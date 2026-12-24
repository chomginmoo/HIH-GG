// 코드로 그리는 16×16 픽셀 텍스처 (이미지 파일 없음)
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(size = 16) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

const hex = (r, g, b) => `rgb(${r | 0},${g | 0},${b | 0})`;
function px(g, x, y, col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
function noiseFill(g, size, base, amt, r) {
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = (r() - 0.5) * amt;
    px(g, x, y, hex(base[0] + n, base[1] + n, base[2] + n));
  }
}

const painters = {
  brick(g, r) {
    // 빨간 벽돌: 4px 높이 줄, 엇갈림
    g.fillStyle = hex(176, 164, 150); g.fillRect(0, 0, 16, 16);
    for (let row = 0; row < 4; row++) {
      const off = row % 2 ? 4 : 0;
      for (let b = -1; b < 2; b++) {
        const x0 = b * 8 + off;
        const shade = 0.85 + r() * 0.3;
        for (let y = row * 4; y < row * 4 + 3; y++) for (let x = x0; x < x0 + 7; x++) {
          if (x < 0 || x > 15) continue;
          const n = (r() - 0.5) * 18;
          px(g, x, y, hex(150 * shade + n, 70 * shade + n * 0.6, 52 * shade + n * 0.5));
        }
      }
    }
  },
  block(g, r) {
    // 회색 콘크리트 블록 벽
    g.fillStyle = hex(120, 122, 126); g.fillRect(0, 0, 16, 16);
    for (let row = 0; row < 2; row++) {
      const off = row % 2 ? 4 : 0;
      for (let b = -1; b < 2; b++) {
        const x0 = b * 8 + off, sh = 0.9 + r() * 0.2;
        for (let y = row * 8; y < row * 8 + 7; y++) for (let x = x0; x < x0 + 7; x++) {
          if (x < 0 || x > 15) continue;
          const n = (r() - 0.5) * 16;
          px(g, x, y, hex(165 * sh + n, 166 * sh + n, 168 * sh + n));
        }
      }
    }
  },
  plaster(g, r) {
    noiseFill(g, 16, [214, 200, 172], 16, r);
    for (let i = 0; i < 6; i++) px(g, (r() * 16) | 0, (r() * 16) | 0, hex(190, 176, 150));
    g.fillStyle = hex(186, 170, 142); g.fillRect(0, 15, 16, 1);
  },
  concrete(g, r) {
    noiseFill(g, 16, [158, 158, 154], 14, r);
    for (let i = 0; i < 5; i++) px(g, (r() * 16) | 0, (r() * 16) | 0, hex(134, 134, 130));
  },
  tiles(g, r) {
    // 광장 바닥: 큰 타일 2장
    noiseFill(g, 16, [172, 168, 160], 12, r);
    g.fillStyle = hex(128, 124, 118);
    g.fillRect(0, 0, 16, 1); g.fillRect(0, 8, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(8, 0, 1, 16);
  },
  asphalt(g, r) {
    noiseFill(g, 16, [70, 72, 76], 14, r);
    for (let i = 0; i < 10; i++) px(g, (r() * 16) | 0, (r() * 16) | 0, hex(96, 97, 100));
  },
  grass(g, r) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = r();
      const c = n > 0.9 ? [118, 170, 72] : n < 0.15 ? [70, 118, 48] : [92, 146, 60];
      const j = (r() - 0.5) * 10;
      px(g, x, y, hex(c[0] + j, c[1] + j, c[2] + j));
    }
  },
  crate(g, r) {
    // 나무 상자: 테두리 + 가로 판자 + 대각 보강
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const plank = (y >> 2) % 2;
      const n = (r() - 0.5) * 14;
      const b = plank ? [176, 128, 74] : [190, 140, 82];
      px(g, x, y, hex(b[0] + n, b[1] + n, b[2] + n));
    }
    g.fillStyle = hex(120, 82, 44);
    for (let i = 2; i < 14; i++) { g.fillRect(i, i, 1, 1); g.fillRect(i + 1, i, 1, 1); }
    g.fillStyle = hex(108, 72, 38);
    g.fillRect(0, 0, 16, 2); g.fillRect(0, 14, 16, 2); g.fillRect(0, 0, 2, 16); g.fillRect(14, 0, 2, 16);
    g.fillStyle = hex(80, 80, 84);
    [[1, 1], [14, 1], [1, 14], [14, 14]].forEach(([x, y]) => g.fillRect(x, y, 1, 1));
  },
  metal(g, r) {
    // 컨테이너 골판: 세로 골 (흰색 계열, 재질 색으로 물들임)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const ridge = [1.08, 0.7, 0.86, 1.0][x % 4];
      const n = (r() - 0.5) * 10;
      const v = 210 * ridge + n;
      px(g, x, y, hex(v, v, v));
    }
    for (let i = 0; i < 5; i++) { const x = (r() * 16) | 0, y = (r() * 16) | 0; px(g, x, y, hex(150, 110, 90)); px(g, x, y + 1, hex(165, 125, 100)); }
  },
  steel(g, r) {
    // 철판 바닥·벽: 체크판 무늬
    noiseFill(g, 16, [128, 132, 138], 10, r);
    g.fillStyle = hex(160, 164, 170);
    for (let y = 1; y < 16; y += 4) for (let x = (y >> 2) % 2 ? 3 : 1; x < 16; x += 4) { g.fillRect(x, y, 2, 1); }
    g.fillStyle = hex(96, 100, 106); g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
  },
  roof(g, r) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = (r() - 0.5) * 10;
      const v = (x % 4 === 0 ? 70 : 92) + n;
      px(g, x, y, hex(v, v + 2, v + 6));
    }
  },
  wood(g, r) {
    // 나무 판자 (선반·팔레트)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = (r() - 0.5) * 16;
      const seam = y % 4 === 3;
      px(g, x, y, seam ? hex(110, 78, 46) : hex(168 + n, 124 + n, 76 + n));
    }
  },
  barrel(g, r) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const band = y === 3 || y === 12;
      const n = (r() - 0.5) * 12;
      px(g, x, y, band ? hex(70, 70, 74) : hex(200 + n, 200 + n, 200 + n));
    }
  },
  window(g) {
    g.fillStyle = hex(40, 52, 66); g.fillRect(0, 0, 16, 16);
    g.fillStyle = hex(92, 120, 146);
    g.fillRect(1, 1, 6, 6); g.fillRect(9, 1, 6, 6); g.fillRect(1, 9, 6, 6); g.fillRect(9, 9, 6, 6);
    g.fillStyle = hex(150, 180, 205); g.fillRect(2, 2, 2, 1); g.fillRect(10, 2, 2, 1);
  },
  door(g, r) {
    noiseFill(g, 16, [96, 70, 50], 10, r);
    g.fillStyle = hex(70, 50, 34); g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
    g.fillStyle = hex(200, 180, 90); g.fillRect(12, 8, 2, 1);
  },
  // ── 화물항용
  cladding(g, r) {
    // 창고 외벽 골판 (세로 골, 재질 색으로 물들임). metal 보다 골이 넓고 아래쪽이 살짝 때 묻음
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const ridge = [1.06, 1.0, 0.78, 0.92][(x >> 1) % 4];
      const n = (r() - 0.5) * 8;
      const dirt = y > 12 ? 0.9 : 1;
      const v = 205 * ridge * dirt + n;
      px(g, x, y, hex(v, v, v));
    }
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, 16, 1);
  },
  panel(g, r) {
    // 냉동 창고 단열 패널: 흰 판, 넓은 이음매
    noiseFill(g, 16, [228, 232, 234], 6, r);
    g.fillStyle = hex(176, 184, 190); g.fillRect(0, 0, 1, 16); g.fillRect(8, 0, 1, 16);
    g.fillStyle = hex(244, 246, 248); g.fillRect(1, 0, 1, 16); g.fillRect(9, 0, 1, 16);
  },
  hull(g, r) {
    // 선체: 칠한 철판 + 용접선 + 녹물 자국 (재질 색으로 물들임)
    noiseFill(g, 16, [214, 214, 214], 10, r);
    g.fillStyle = hex(170, 170, 170); g.fillRect(0, 7, 16, 1); g.fillRect(5, 0, 1, 7); g.fillRect(12, 8, 1, 8);
    for (let i = 0; i < 3; i++) { const x = (r() * 16) | 0; for (let y = 8; y < 8 + 3 + r() * 6; y++) px(g, x, y, 'rgba(120,70,40,0.55)'); }
  },
  deck(g, r) {
    // 갑판: 녹색 칠 철판, 판 이음매와 미끄럼 방지 점
    noiseFill(g, 16, [92, 118, 96], 10, r);
    g.fillStyle = hex(70, 92, 74); g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
    g.fillStyle = hex(110, 136, 112);
    for (let y = 3; y < 16; y += 4) for (let x = (y >> 2) % 2 ? 3 : 1; x < 16; x += 4) g.fillRect(x, y, 1, 1);
  },
  grate(g, r) {
    // 철망 발판 (캐트워크·크레인)
    g.fillStyle = hex(58, 62, 66); g.fillRect(0, 0, 16, 16);
    g.fillStyle = hex(120, 126, 132);
    for (let i = 0; i < 16; i += 4) { g.fillRect(i, 0, 1, 16); g.fillRect(0, i, 16, 1); }
    for (let i = 0; i < 6; i++) px(g, (r() * 16) | 0, (r() * 16) | 0, hex(150, 155, 160));
  },
  hazard(g) {
    // 노랑·검정 경고 줄무늬 (대각선)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(g, x, y, ((x + y) >> 2) % 2 ? hex(34, 34, 36) : hex(236, 190, 40));
  },
  cdoor(g, r) {
    // 컨테이너 문 쪽: 두 짝 문 + 세로 잠금 막대 (재질 색으로 물들임)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = (r() - 0.5) * 8;
      const v = (x === 7 || x === 8 ? 150 : 205) + n;
      px(g, x, y, hex(v, v, v));
    }
    g.fillStyle = hex(80, 80, 84);
    for (const x of [3, 5, 10, 12]) g.fillRect(x, 1, 1, 14);
    g.fillStyle = hex(60, 60, 64); g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
    g.fillStyle = hex(190, 170, 60); g.fillRect(3, 7, 1, 2); g.fillRect(12, 7, 1, 2);
  },
  pad(g) {
    // 점프대: 남색 테두리 안에 밝은 하늘색 동심 사각형 (어느 쪽에서 봐도 같은 모양)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) | 0;
      const col = d >= 7 ? hex(30, 60, 90) : d % 3 === 0 ? hex(230, 250, 255) : hex(60, 200, 255);
      px(g, x, y, col);
    }
  },
  water(g, r) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const w = Math.sin((x + y * 0.5) * 0.8) * 8 + (r() - 0.5) * 10;
      px(g, x, y, hex(48 + w, 112 + w, 150 + w));
    }
    g.fillStyle = 'rgba(220,240,255,0.5)';
    for (let i = 0; i < 5; i++) g.fillRect((r() * 14) | 0, (r() * 16) | 0, 2, 1);
  },
  // ── 눈 덮인 마을
  snow(g, r) {
    // 눈: 아주 밝은 흰색에 푸른 기 도는 작은 얼룩
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = (r() - 0.5) * 8, b = r() < 0.07 ? -16 : 0;
      px(g, x, y, hex(236 + n + b, 240 + n + b, 247 + n + b * 0.5));
    }
    for (let i = 0; i < 4; i++) px(g, (r() * 16) | 0, (r() * 16) | 0, hex(255, 255, 255));
  },
  snowroad(g, r) {
    // 다져진 눈길: 회색 바퀴 자국
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = (r() - 0.5) * 12, rut = (x === 3 || x === 4 || x === 11 || x === 12) ? -22 : 0;
      px(g, x, y, hex(206 + n + rut, 210 + n + rut, 218 + n + rut * 0.7));
    }
  },
  ice(g, r) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const w = Math.sin((x * 0.7 + y * 0.3)) * 6 + (r() - 0.5) * 8;
      px(g, x, y, hex(176 + w, 210 + w, 228 + w));
    }
    g.fillStyle = hex(236, 248, 255);
    for (let i = 0; i < 3; i++) { const x = (r() * 12) | 0, y = (r() * 16) | 0; g.fillRect(x, y, 4, 1); }
  },
  stone(g, r) {
    // 돌 쌓은 벽: 크기가 다른 네모 돌
    g.fillStyle = hex(92, 90, 88); g.fillRect(0, 0, 16, 16);
    const rows = [[0, 5], [5, 4], [9, 4], [13, 3]];
    rows.forEach(([y0, h], ri) => {
      let x = ri % 2 ? -3 : 0;
      while (x < 16) {
        const w = 4 + ((r() * 4) | 0), sh = 0.85 + r() * 0.3;
        for (let y = y0; y < y0 + h - 1; y++) for (let xx = x; xx < x + w - 1; xx++) {
          if (xx < 0 || xx > 15) continue;
          const n = (r() - 0.5) * 14;
          px(g, xx, y, hex(150 * sh + n, 146 * sh + n, 138 * sh + n));
        }
        x += w;
      }
    });
  },
  cobble(g, r) {
    g.fillStyle = hex(98, 96, 96); g.fillRect(0, 0, 16, 16);
    for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
      const sh = 0.85 + r() * 0.3, o = cy % 2 ? 2 : 0;
      for (let y = cy * 4; y < cy * 4 + 3; y++) for (let x = cx * 4 + o; x < cx * 4 + o + 3; x++) {
        const n = (r() - 0.5) * 12;
        px(g, x % 16, y, hex(146 * sh + n, 142 * sh + n, 138 * sh + n));
      }
    }
  },
  timber(g, r) {
    // 세로 판자 벽 (흰 바탕 → 집마다 색을 입힘)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = (r() - 0.5) * 14, seam = x % 4 === 3;
      const v = seam ? 150 : 222 + n;
      px(g, x, y, hex(v, v, v));
    }
    for (let i = 0; i < 4; i++) px(g, ((r() * 4) | 0) * 4 + 1, (r() * 16) | 0, hex(180, 180, 180));
  },
  shingle(g, r) {
    // 지붕 널: 엇갈린 비늘
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const row = y >> 2, o = row % 2 ? 2 : 0, edge = y % 4 === 3 || (x + o) % 4 === 0;
      const n = (r() - 0.5) * 12, v = edge ? 150 : 214 + n;
      px(g, x, y, hex(v, v, v));
    }
  },
  bark(g, r) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = (r() - 0.5) * 16, groove = x % 5 === 0 ? -24 : 0;
      px(g, x, y, hex(104 + n + groove, 74 + n + groove, 52 + n + groove));
    }
  },
  pine(g, r) {
    // 소나무 잎 + 쌓인 눈 점
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const k = r();
      const c = k > 0.86 ? [226, 234, 240] : k < 0.25 ? [30, 70, 48] : [44, 92, 62];
      const n = (r() - 0.5) * 10;
      px(g, x, y, hex(c[0] + n, c[1] + n, c[2] + n));
    }
  },
  log(g, r) {
    // 통나무 옆면: 가로 결
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = (r() - 0.5) * 14, line = y % 4 === 0 ? -20 : 0;
      px(g, x, y, hex(150 + n + line, 104 + n + line, 64 + n + line));
    }
  },
  rug(g, r) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const border = x < 2 || x > 13 || y < 2 || y > 13, n = (r() - 0.5) * 10;
      const c = border ? [196, 160, 80] : ((x + y) % 4 < 2 ? [150, 46, 44] : [128, 36, 40]);
      px(g, x, y, hex(c[0] + n, c[1] + n, c[2] + n));
    }
  },
  tire(g, r) { noiseFill(g, 16, [40, 40, 42], 8, r); g.fillStyle = hex(26, 26, 28); for (let y = 1; y < 16; y += 3) g.fillRect(0, y, 16, 1); },
};

const cache = new Map();
export function getTexture(name, anisotropy = 4) {
  if (cache.has(name)) return cache.get(name);
  const [c, g] = canvas(16);
  painters[name](g, rng(name.length * 977 + name.charCodeAt(0) * 131));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = anisotropy;
  cache.set(name, t);
  return t;
}

// 총알 자국
export function bulletHoleTexture() {
  const [c, g] = canvas(16);
  g.clearRect(0, 0, 16, 16);
  g.fillStyle = 'rgba(40,36,32,0.55)'; g.fillRect(4, 4, 8, 8);
  g.fillStyle = 'rgba(20,18,16,0.95)'; g.fillRect(6, 6, 4, 4);
  g.fillStyle = 'rgba(30,28,24,0.6)'; g.fillRect(5, 7, 1, 2); g.fillRect(10, 7, 1, 2); g.fillRect(7, 5, 2, 1); g.fillRect(7, 10, 2, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

// 총구 불꽃 (별 모양)
export function muzzleFlashTexture() {
  const [c, g] = canvas(64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,230,1)');
  grd.addColorStop(0.25, 'rgba(255,220,120,0.95)');
  grd.addColorStop(0.6, 'rgba(255,140,40,0.35)');
  grd.addColorStop(1, 'rgba(255,100,20,0)');
  g.fillStyle = grd;
  g.beginPath();
  const spikes = 7;
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const rr = i % 2 ? 9 : 31;
    g.lineTo(32 + Math.cos(a) * rr, 32 + Math.sin(a) * rr);
  }
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
