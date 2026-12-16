// 이동·몸 수치 (계획서 9장). 여기 숫자만 바꾸면 게임 전체에 반영된다.
export const MOVE = {
  walkSpeed: 5.5,        // 초당 m (클래스 배율 적용 전)
  sprintMul: 1.4,
  crouchMul: 0.5,
  adsMul: 0.7,
  jumpHeight: 1.2,       // m
  gravity: 20,           // m/s² (올라갈 때)
  fallGravityMul: 1.3,   // 내려올 때 중력 배율 → 덜 둥둥 뜨고 착지가 빠름 (점프 높이 1.2m는 그대로)
  maxFall: 35,           // 최대 낙하 속도
  groundAccel: 12,       // 땅 가속 (클수록 빨리 최고 속도) → 약 0.13초
  friction: 7,           // 땅 마찰 (클수록 빨리 멈춤) → 걷다 멈추는 데 약 0.2초
  stopSpeed: 3,          // 이 속도 이하에서는 일정하게 감속해 미끄러지지 않고 딱 멈춤
  airAccel: 10,          // 공중 방향 조절 (m/s²). 공중에서는 뛰기 전 속도보다 빨라지지 않음
  hardLanding: 11,       // 이 속도 이상으로 떨어지면 잠깐 느려짐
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
