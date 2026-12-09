// 좌표계: x = 오른쪽, y = 위, z = 골대 방향(전방). 단위: m, s
export const G = 9.8, BALL_R = 0.12, RIM_R = 0.28, RIM_Y = 3.05, RIM_Z = 13.0, BOARD_Z = 13.45;
export const ARC = 0.75;                 // 시선 방향에 더해지는 발사 각도(rad)
export const EYE = 1.7, RELEASE_Y = 1.95;
export const THREE_PT = 6.75;
export const GAME_TIME = 90;
export const FIXED_DT = 1 / 120;
export const AIM_LIMIT = 1.0;            // 락온 기준 좌우 시선 한계(rad)
export const COURT = { xMin: -7, xMax: 7, zMin: 1, zMax: 12.4 };
