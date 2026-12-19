// 내 전적: 친구 방 경기 기록을 이 브라우저에 저장한다 (혼자 연습은 따로, 저장 안 함)
const KEY = 'hihgg.records.v1';

const fresh = () => ({
  kills: 0, deaths: 0, heads: 0,       // 처치·죽음·머리로 처치
  matches: 0, wins: 0,                 // 끝까지 한 경기·이긴 경기
  bestStreak: 0, bestMulti: 0,         // 한 목숨 최다 연속 처치·최다 멀티 킬(지금은 화면에 안 보여 줌)
  farKill: 0,                          // 가장 먼 처치 (m)
  playSec: 0,                          // 경기 중 플레이 시간 (초)
  weapons: {},                         // 무기 키 → 처치 수
  since: Date.now(),
});

const num = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);

export function loadRecords() {
  const r = fresh();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') {
      for (const k of Object.keys(r)) if (k !== 'weapons' && k in s) r[k] = num(s[k]);
      if (s.weapons && typeof s.weapons === 'object') for (const [k, v] of Object.entries(s.weapons)) if (typeof k === 'string' && k.length < 40) r.weapons[k] = num(v);
      if (!r.since) r.since = Date.now();
    }
  } catch { /* 깨진 기록은 새로 시작 */ }
  return r;
}

export function saveRecords(r) {
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* 저장 공간이 없으면 무시 */ }
}

export function clearRecords() {
  const r = fresh();
  saveRecords(r);
  return r;
}
