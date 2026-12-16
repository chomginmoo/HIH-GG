// 이동·몸 수치 (계획서 9장). 여기 숫자만 바꾸면 게임 전체에 반영된다.
export const MOVE = {
  walkSpeed: 5.5,        // 초당 m (클래스 배율 적용 전)
  sprintMul: 1.4,
  crouchMul: 0.5,
  adsMul: 0.7,
  jumpHeight: 1.2,       // m
  gravity: 20,           // m/s²
  groundAccel: 14,       // 클수록 즉시 반응
  airAccel: 2.2,
  stepHeight: 0.55,      // 계단·턱 자동으로 올라가는 높이 (상자 1m는 점프 필요)
};

export const BODY = {
  radius: 0.35,
  height: 1.8,
  crouchHeight: 1.3,
  eye: 1.6,
  crouchEye: 1.1,
  headSize: 0.3,         // 머리 판정: 위쪽 0.3m 상자
};

export const TICK = 1 / 60;   // 이동·충돌 계산은 초당 60번 고정

export const DEFAULT_SETTINGS = {
  sens: 1.0,            // 0.1 ~ 5.0
  adsSens: 0.8,         // 0.3 ~ 1.5
  fov: 85,              // 70 ~ 110 (가로 시야각)
  resScale: 100,        // 50 ~ 100 (%)
  shadows: false,
  volume: 70,           // 0 ~ 100
  crosshair: 'white',   // white | green | yellow | cyan
};

export const CROSSHAIR_COLORS = {
  white: '#ffffff',
  green: '#4dff6a',
  yellow: '#ffe14d',
  cyan: '#5fe3ff',
};
