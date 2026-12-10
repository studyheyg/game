// 순수 시뮬레이션 (렌더링/DOM 의존 없음). step(state, cmds, dt) 만으로 상태가 진행된다.
// cmds[i] = { mx, mz, aim, pitch, fire, sprint, move(0~3), layup, stepback, fade, steal, block }  ← 키보드/AI/온라인 상대 모두 같은 형태.
import * as C from "./const.js";

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const emptyCmd = () => ({ mx: 0, mz: 0, aim: 0, pitch: 0.12, fire: false, sprint: false, move: 0, layup: false, stepback: false, fade: false, steal: false, block: false });

// 드리블 기술: 1 크로스오버, 2 비하인드 백, 3 비트윈 더 레그
export const MOVES = {
  // delay: 준비 동작(텀) 비율 — 이 동안은 제자리에서 공을 잡고 자세를 낮춘다 / swAt: 공이 반대 손으로 넘어가는 시점 / ankleAt: 수비 속임수 판정 시점
  1: { name: "crossover", dur: 0.30, side: 4.2, fwd: 1.0, ankle: 0.55, delay: 0.0, swAt: 0.5, ankleAt: 0.0 },
  2: { name: "behind", dur: 0.62, side: 3.0, fwd: 2.2, ankle: 0.45, delay: 0.30, swAt: 0.62, ankleAt: 0.30 },
  3: { name: "between", dur: 0.66, side: 2.2, fwd: 3.0, ankle: 0.50, delay: 0.28, swAt: 0.55, ankleAt: 0.28 }
};
// 슛 기술(스텝백/페이드어웨이): 준비 동작(텀, delay 비율) 후 동작 → 이어서 슛 타임(window초) 동안 그 기술의 슛으로 인정
export const SHOTMOVES = {
  stepback: { dur: 0.55, delay: 0.25, speed: 5.0, window: 2.0 },
  fade: { dur: 0.50, delay: 0.20, speed: 1.6, window: 2.0 }
};
export const STEPBACK = { contestMul: 0.8 };
export const UNLIMITED = { 1: true };         // 제한 없는 기술: 크로스오버
export const RESET_WAIT = 1.0;   // 공격 실패/공 뺏김 후 다음 공격까지 대기(초)
export const TECH_USES = 1;                     // 드리블 기술 3종 + 스텝백/페이드어웨이: 한 번의 공격(포제션)당 각 기술 사용 횟수
export const freshUsed = () => ({ 1: 0, 2: 0, 3: 0, stepback: 0, fade: 0 });
export const FADE = { dur: 0.5, speed: 2.6, jump: 0.38, contestMul: 0.45 };
export const DEFENSE = { stealDur: 0.4, stealHit: 0.12, stealReach: 1.25, blockDur: 0.55, blockJump: 0.45, blockWin: [0.1, 0.48] };
export const SPRINT = { dur: 0.5, regen: 0.25, resume: 0.3 };   // Shift 달리기: 0.5초 가속 후 탈진, 천천히 충전(0.3 이상 차야 다시 사용)
export const LAYUP = { dur: 0.8, release: 0.58, maxDist: 4.3, minDist: 1.0 };

const newPlayer = () => ({
  x: 0, z: 0, yaw: 0, pitch: 0.12, vx: 0, vz: 0, aim: 0,
  charging: false, chargeT: 0, wasFire: false,
  hand: 1, move: null, moveCd: 0, wasMove: 0,
  layup: null, wasLayup: false, jumpY: 0, stun: 0, release: 0,
  shotMove: null, shotKind: null, kindT: 0, wasStep: false, wasFade: false, fade: null, used: freshUsed(),
  steal: null, stealCd: 0, wasSteal: false, block: null, blockCd: 0, wasBlock: false,
  sprintLeft: SPRINT.dur, sprintOut: false, sprinting: false, spd: 1, ai: false
});

export function createState(seed = 1, mode = "offense") {
  const s = {
    mode,                     // offense: 항상 사람이 공격 / alternate: 공수 교대
    nextOff: 0,
    t: 0, rnd: mulberry(seed), events: [],
    phase: "live",            // live | reset | over
    resetT: 0, timeLeft: C.GAME_TIME, score: [0, 0],
    offense: 0,
    players: [newPlayer(), newPlayer()],
    ball: { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, mode: "held", holder: 0, age: 0, scored: false, touched: false, shotFrom: 0, spin: 0, dribPhase: 0, shooter: 0, kind: "shot" },
    stealCd: 0
  };
  setupPossession(s, 0);
  return s;
}

export function setupPossession(s, off) {
  s.offense = off; s.phase = "live";
  const a = s.players[off], d = s.players[1 - off];
  Object.assign(a, { x: 0, z: 5.8, vx: 0, vz: 0, charging: false, chargeT: 0, aim: 0, wasFire: false, move: null, layup: null, jumpY: 0, stun: 0, hand: 1, release: 0, shotMove: null, fade: null, shotKind: null, kindT: 0, steal: null, block: null, stealCd: 0, blockCd: 0, used: freshUsed(), sprintLeft: SPRINT.dur, sprintOut: false });
  Object.assign(d, { x: 0, z: 7.3, vx: 0, vz: 0, charging: false, chargeT: 0, aim: 0, wasFire: false, move: null, layup: null, jumpY: 0, stun: 0, hand: 1, release: 0, shotMove: null, fade: null, shotKind: null, kindT: 0, steal: null, block: null, stealCd: 0, blockCd: 0, used: freshUsed(), sprintLeft: SPRINT.dur, sprintOut: false });
  a.yaw = 0; d.yaw = Math.PI;
  Object.assign(s.ball, { mode: "held", holder: off, scored: false, touched: false, age: 0 });
  s.stealCd = 1.0;
}

export const power = t => { const m = t % 2; return m < 1 ? m : 2 - m; };
const fwdOf = yaw => [Math.sin(yaw), Math.cos(yaw)];
const rightOf = yaw => [Math.cos(yaw), -Math.sin(yaw)];

export function idealPower(s, i) {
  const p = s.players[i];
  const rx = p.x + Math.sin(p.yaw) * 0.4, rz = p.z + Math.cos(p.yaw) * 0.4;
  const th = clamp(p.pitch + C.ARC, 0.2, 1.45), D = Math.hypot(-rx, C.RIM_Z - rz), dy = C.RIM_Y - C.RELEASE_Y;
  const den = 2 * Math.cos(th) ** 2 * (D * Math.tan(th) - dy);
  if (den <= 0) return null;
  const pw = (Math.sqrt(C.G * D * D / den) - 5) / 10;
  return pw >= 0 && pw <= 1 ? pw : null;
}

// 수비수가 공격수 앞(골대 쪽)에 얼마나 가까이 붙었는지 0~1
function contestOf(p, d, near, far) {
  const dx = d.x - p.x, dz = d.z - p.z, dd = Math.hypot(dx, dz);
  const toHoop = [0 - p.x, C.RIM_Z - p.z];
  const front = dx * toHoop[0] + dz * toHoop[1] > 0;
  return front ? clamp(1 - (dd - near) / far, 0, 1) : 0;
}

function blockWindow(d) { return d.block && d.block.t >= DEFENSE.blockWin[0] && d.block.t <= DEFENSE.blockWin[1]; }
function deflect(s, i) {                                          // 블락: 공이 슈터 쪽으로 튕겨 나감
  const b = s.ball; b.vx = (s.rnd() - 0.5) * 3; b.vy = 3; b.vz = -3.5; b.touched = true; b.blocked = true;
  s.events.push({ type: "block", who: 1 - i });
}
function doSteal(s, i) {
  const p = s.players[i], foe = s.players[1 - i], b = s.ball;
  if (!(b.mode === "held" && b.holder === 1 - i && s.phase === "live")) { s.events.push({ type: "whiff", who: i }); return; }
  const dx = foe.x - p.x, dz = foe.z - p.z, dd = Math.hypot(dx, dz), front = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) > 0;
  let base = 0.45;
  if (foe.move) base = 0.1; else if (foe.layup || foe.shotMove || foe.fade) base = 0.05; else if (foe.charging) base = 0.3;
  const chance = dd < DEFENSE.stealReach && front ? base * clamp(1.35 - dd, 0.35, 1) : 0;
  if (s.rnd() < chance) {
    s.events.push({ type: "steal", who: i }); s.phase = "reset"; s.resetT = RESET_WAIT; s.nextOff = s.mode === "alternate" ? i : 0;
    b.mode = "loose"; b.vx = 0; b.vy = 2; b.vz = 0;
  } else s.events.push({ type: "whiff", who: i });
}
function awayFrom(p, d) { const dx = p.x - d.x, dz = p.z - d.z, l = Math.hypot(dx, dz); return l < 0.1 ? [-Math.sin(p.yaw), -Math.cos(p.yaw)] : [dx / l, dz / l]; }
function shoot(s, i, fade) {
  const p = s.players[i], b = s.ball, d = s.players[1 - i];
  const pw = power(p.chargeT); let v = 5 + pw * 10;
  const rx = p.x + Math.sin(p.yaw) * 0.4, rz = p.z + Math.cos(p.yaw) * 0.4;
  let yaw = p.yaw, err = wrap(Math.atan2(0 - rx, C.RIM_Z - rz) - yaw);
  if (Math.abs(err) < 0.05) yaw += err * 0.7;                    // 약한 조준 보정
  const dx = d.x - p.x, dz = d.z - p.z, dd = Math.hypot(dx, dz);
  const front = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) > 0;
  let contest = front ? clamp(1 - (dd - 0.5) / 2, 0, 1) : 0;
  const stepback = p.shotKind === "stepback" && p.kindT > 0, kind = fade ? "fade" : stepback ? "stepback" : "shot";
  p.shotMove = null;                                              // 동작 중에 놓으면 그 자리에서 슛
  if (stepback) contest *= STEPBACK.contestMul;
  if (fade) { contest *= FADE.contestMul; yaw += (s.rnd() - 0.5) * 0.05; v += (s.rnd() - 0.5) * 0.6; }   // 페이드어웨이: 수비 영향↓ 대신 기본 오차↑
  yaw += (s.rnd() - 0.5) * 0.07 * contest; v += (s.rnd() - 0.5) * 1.0 * contest;
  const th = clamp(p.pitch + C.ARC, 0.2, 1.45);
  Object.assign(b, {
    x: rx, y: C.RELEASE_Y + (fade ? 0.2 : 0), z: rz, mode: "flying", age: 0, scored: false, touched: false, spin: 0, shooter: i, kind, blocked: false,
    vx: Math.sin(yaw) * Math.cos(th) * v, vy: Math.sin(th) * v, vz: Math.cos(yaw) * Math.cos(th) * v,
    shotFrom: Math.hypot(rx, C.RIM_Z - rz)
  });
  p.charging = false; p.release = 0.5; p.shotKind = null; p.kindT = 0;
  if (fade) { const [ax, az] = awayFrom(p, d); p.fade = { t: 0, ax, az }; }
  s.events.push({ type: "shoot", contest, kind });
  if (blockWindow(d) && dd < 1.5 && front && s.rnd() < (fade ? 0.3 : stepback ? 0.4 : 0.6)) deflect(s, i);   // 점프한 수비의 블락
}

// ---------- 드리블 기술 ----------
function startMove(s, i, type) {
  const p = s.players[i], spec = MOVES[type];
  p.move = { type, t: 0, dur: spec.dur, sgn: -p.hand, sw: false, ank: spec.ankleAt <= 0 };    // 새 손 쪽으로 이동
  p.used[type]++;
  s.events.push({ type: "move", move: type, name: TECH_NAME[type], who: i });
  if (p.move.ank) ankleCheck(s, i);
}
// 수비수가 반대로 쏠려 있으면 발목 꺾기 (텀이 있는 기술은 실제로 치고 나가는 시점에 판정)
function ankleCheck(s, i) {
  const p = s.players[i], d = s.players[1 - i], m = p.move, spec = MOVES[m.type];
  const [rx, rz] = rightOf(p.yaw), sx = rx * m.sgn, sz = rz * m.sgn;
  const dd = Math.hypot(d.x - p.x, d.z - p.z), dvs = d.vx * sx + d.vz * sz;
  const chance = spec.ankle * clamp(1.25 - dd / 2.0, 0, 1) * (dvs < 0.4 ? 1 : 0.35);
  if (dd < 2.2 && s.rnd() < chance) { d.stun = 0.8; s.events.push({ type: "ankle", who: 1 - i }); }
}
function moveVelocity(p) {
  const m = p.move, spec = MOVES[m.type], u = Math.min(1, m.t / m.dur);
  const bell = Math.sin(Math.PI * clamp((u - spec.delay) / (1 - spec.delay), 0, 1));         // 준비 동작 동안은 속도 0
  const [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw), sg = m.sgn * spec.side * bell, fw = spec.fwd * bell;
  return [rx * sg + fx * fw, rz * sg + fz * fw];
}

// ---------- 슛 기술: 스텝백 / 페이드어웨이 (준비 동작 → 슛 타임) ----------
const TECH_NAME = { 1: "크로스오버", 2: "비하인드 백", 3: "비트윈 더 레그", stepback: "스텝백", fade: "페이드어웨이" };
function startShotMove(s, i, kind) {
  const p = s.players[i], d = s.players[1 - i], spec = SHOTMOVES[kind], [ax, az] = awayFrom(p, d);
  p.shotMove = { kind, t: 0, dur: spec.dur, delay: spec.delay, ax, az }; p.move = null;
  p.shotKind = kind; p.kindT = spec.dur + spec.window; p.used[kind]++;
  s.events.push({ type: "move", move: kind, name: TECH_NAME[kind], who: i });
  const dd = Math.hypot(d.x - p.x, d.z - p.z);
  if (kind === "stepback" && dd < 1.8 && s.rnd() < 0.3 * clamp(1.5 - dd / 1.2, 0, 1)) { d.stun = 0.7; s.events.push({ type: "ankle", who: 1 - i }); }
}

// ---------- 레이업 ----------
function startLayup(s, i) {
  const p = s.players[i];
  p.layup = { t: 0, sx: p.x, sz: p.z, tx: p.x * 0.4, tz: C.RIM_Z - 0.95, released: false };
  p.move = null; p.charging = false;
}
function layupShot(s, i) {
  const p = s.players[i], b = s.ball, d = s.players[1 - i];
  const contest = contestOf(p, d, 0.4, 1.8), y0 = 1.9 + p.jumpY + 0.35, dd = Math.hypot(d.x - p.x, d.z - p.z);
  Object.assign(b, { x: p.x, y: y0, z: p.z + 0.3, mode: "flying", age: 0, scored: false, touched: false, spin: 0, shooter: i, kind: "layup", blocked: false, shotFrom: Math.hypot(p.x, C.RIM_Z - p.z) });
  p.release = 0.5;
  // 블락 확률: 점프로 타이밍을 맞춘 수비는 거의 막고, 그냥 붙어 있어도 상당히 막는다
  const pBlock = blockWindow(d) && dd < 1.7 ? 0.7 : 0.05 + 0.45 * contest;
  if (s.rnd() < pBlock) { deflect(s, i); return; }
  const make = s.rnd() < 0.85 - 0.45 * contest, sg = s.rnd() < 0.5 ? -1 : 1;
  const ex = make ? 0.03 * (s.rnd() - 0.5) : sg * (0.22 + 0.2 * s.rnd()), ez = make ? 0 : (s.rnd() - 0.5) * 0.4;
  const T = 0.62;
  b.vx = (ex - b.x) / T; b.vz = (C.RIM_Z + ez - b.z) / T; b.vy = (C.RIM_Y - y0 + 0.5 * C.G * T * T) / T;
  s.events.push({ type: "layup", who: i });
}
function updateLayup(s, i, dt) {
  const p = s.players[i], L = p.layup; if (!L) return false;
  L.t += dt; const u = Math.min(1, L.t / LAYUP.dur), e = 1 - Math.pow(1 - u, 1.6);
  const nx = L.sx + (L.tx - L.sx) * e, nz = L.sz + (L.tz - L.sz) * e;
  p.vx = (nx - p.x) / dt; p.vz = (nz - p.z) / dt; p.x = nx; p.z = nz;
  p.jumpY = 0.55 * Math.sin(Math.PI * clamp((u - 0.15) / 0.85, 0, 1));
  if (!L.released && u >= LAYUP.release && s.ball.mode === "held" && s.ball.holder === i) { L.released = true; layupShot(s, i); }
  if (u >= 1) { p.layup = null; p.jumpY = 0; p.vx = p.vz = 0; }
  return true;
}

function stepBall(s, dt) {
  const b = s.ball, R = C.BALL_R, py = b.y;
  b.vy -= C.G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.spin += (b.vx + b.vz) * dt * 2;
  if (b.y < R) { b.y = R; if (Math.abs(b.vy) > 1) s.events.push({ type: "bounce", v: Math.abs(b.vy) }); b.vy = b.vy < -0.8 ? -b.vy * 0.72 : 0; b.vx *= 0.9; b.vz *= 0.9; }
  if (Math.abs(b.x) > 13.8) { b.x = Math.sign(b.x) * 13.8; b.vx *= -0.5; }
  if (b.z > 19.8) { b.z = 19.8; b.vz *= -0.5; }
  if (b.z < -13.8) { b.z = -13.8; b.vz *= -0.5; }
  if (b.vz > 0 && b.z + R > C.BOARD_Z && b.z < C.BOARD_Z + 0.2 && Math.abs(b.x) < 0.95 && b.y > 2.7 && b.y < 4.05) {
    b.z = C.BOARD_Z - R; b.vz *= -0.55; b.touched = true; s.events.push({ type: "board" });
  }
  const tube = 0.02;
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2, cx = C.RIM_R * Math.cos(a), cz = C.RIM_Z + C.RIM_R * Math.sin(a);
    const dx = b.x - cx, dy = b.y - C.RIM_Y, dz = b.z - cz, d = Math.hypot(dx, dy, dz), min = R + tube;
    if (d < min && d > 1e-6) {
      const nx = dx / d, ny = dy / d, nz = dz / d, vn = b.vx * nx + b.vy * ny + b.vz * nz;
      b.x = cx + nx * min; b.y = C.RIM_Y + ny * min; b.z = cz + nz * min;
      if (vn < 0) { b.vx -= 1.55 * vn * nx; b.vy -= 1.55 * vn * ny; b.vz -= 1.55 * vn * nz; b.touched = true; if (-vn > 0.8) s.events.push({ type: "rim" }); }
    }
  }
  const hd = Math.hypot(b.x, b.z - C.RIM_Z);
  if (!b.scored && py > C.RIM_Y && b.y <= C.RIM_Y && b.vy < 0 && hd < C.RIM_R - 0.04) {
    b.scored = true;
    const pts = b.shotFrom > C.THREE_PT ? 2 : 1;
    s.score[b.shooter] += pts;
    s.events.push({ type: "score", pts, swish: !b.touched, who: b.shooter, kind: b.kind });
  }
  if (b.scored && b.y < C.RIM_Y && b.y > C.RIM_Y - 0.5 && hd < C.RIM_R + 0.05) { b.vx *= 0.92; b.vz *= 0.92; if (b.vy < -3) b.vy *= 0.97; }
}

export function step(s, cmds, dt) {
  if (s.phase === "over") return;
  s.t += dt;
  const b = s.ball;
  // --- 플레이어 ---
  for (let i = 0; i < 2; i++) {
    const p = s.players[i], c = cmds[i] || emptyCmd(), o = s.players[1 - i];
    p.moveCd = Math.max(0, p.moveCd - dt); p.release = Math.max(0, p.release - dt); p.stun = Math.max(0, p.stun - dt); p.kindT = Math.max(0, p.kindT - dt); p.stealCd = Math.max(0, p.stealCd - dt); p.blockCd = Math.max(0, p.blockCd - dt);
    const holding = b.mode === "held" && b.holder === i && s.phase === "live";
    const dRim = Math.hypot(p.x, C.RIM_Z - p.z);
    // 락온: 공격은 골대, 수비는 상대를 바라봄. 마우스(aim)는 그 기준 360° 자유 회전
    const base = i === s.offense ? Math.atan2(0 - p.x, C.RIM_Z - p.z) : Math.atan2(o.x - p.x, o.z - p.z);
    p.aim = p.layup ? 0 : Math.atan2(Math.sin(c.aim), Math.cos(c.aim));
    p.yaw = base + p.aim; p.pitch = p.layup ? 0.5 : clamp(c.pitch, -1.1, 1.2);

    if (holding && c.layup && !p.wasLayup && !p.layup && !p.charging && !p.shotMove && !p.fade && dRim <= LAYUP.maxDist && dRim >= LAYUP.minDist) startLayup(s, i);
    p.wasLayup = !!c.layup;
    const free = holding && !p.layup && !p.charging && !p.move && !p.shotMove && !p.fade && p.moveCd <= 0;
    const tryTech = (key, start) => { if (!UNLIMITED[key] && p.used[key] >= TECH_USES) s.events.push({ type: "denied", who: i, name: TECH_NAME[key] }); else start(); };   // 공격 한 번에 기술당 1회
    if (free && c.move && c.move !== p.wasMove && MOVES[c.move]) tryTech(c.move, () => startMove(s, i, c.move));
    p.wasMove = c.move || 0;
    if (free && c.stepback && !p.wasStep && dRim > 1.5) tryTech("stepback", () => startShotMove(s, i, "stepback"));
    p.wasStep = !!c.stepback;
    if (free && c.fade && !p.wasFade && dRim > 1.5) tryTech("fade", () => startShotMove(s, i, "fade"));
    p.wasFade = !!c.fade;

    // 수비 액션: 스틸(손 뻗기) / 블락(점프)
    const defending = i !== s.offense && s.phase === "live";
    if (defending && c.steal && !p.wasSteal && !p.steal && !p.block && p.stealCd <= 0 && p.stun <= 0) p.steal = { t: 0, done: false };
    p.wasSteal = !!c.steal;
    if (defending && c.block && !p.wasBlock && !p.block && !p.steal && p.blockCd <= 0 && p.stun <= 0) p.block = { t: 0 };
    p.wasBlock = !!c.block;
    if (p.steal) {
      p.steal.t += dt;
      if (!p.steal.done && p.steal.t >= DEFENSE.stealHit) { p.steal.done = true; doSteal(s, i); }
      if (p.steal && p.steal.t >= DEFENSE.stealDur) { p.steal = null; p.stealCd = 0.8; }
    }
    if (p.block) {
      p.block.t += dt; const u = Math.min(1, p.block.t / DEFENSE.blockDur); p.jumpY = DEFENSE.blockJump * Math.sin(Math.PI * u);
      if (u >= 1) { p.block = null; p.jumpY = 0; p.blockCd = 0.9; }
    }

    if (!updateLayup(s, i, dt)) {
      const [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw);
      const ml = Math.hypot(c.mx, c.mz) || 1, k = Math.min(1, ml);
      const moving = Math.hypot(c.mx, c.mz) > 0.05;
      const wantSprint = c.sprint && moving && (p.ai || (!p.sprintOut && p.sprintLeft > 0));   // AI는 달리기 제한 없음
      p.sprinting = wantSprint;
      if (p.ai) p.sprintLeft = SPRINT.dur;
      else if (wantSprint) { p.sprintLeft = Math.max(0, p.sprintLeft - dt); if (p.sprintLeft <= 0) p.sprintOut = true; }
      else { p.sprintLeft = Math.min(SPRINT.dur, p.sprintLeft + SPRINT.regen * dt); if (p.sprintOut && p.sprintLeft >= SPRINT.resume) p.sprintOut = false; }
      const sp = (wantSprint ? 5.2 : 3.8) * p.spd * (p.charging ? 0.3 : 1) * (s.phase === "reset" ? 0.2 : 1) * (p.stun > 0 ? 0.1 : 1) * (p.steal ? 0.5 : 1);
      let tx = (rx * c.mx + fx * c.mz) / ml * sp * k, tz = (rz * c.mx + fz * c.mz) / ml * sp * k, rate = 10;
      if (p.shotMove) {                                              // 준비 동작(텀) 후 스텝백은 수비 반대쪽으로 물러나고, 페이드어웨이는 몸을 젖힘
        const m = p.shotMove, spec = SHOTMOVES[m.kind], u = Math.min(1, m.t / m.dur), bell = Math.sin(Math.PI * clamp((u - m.delay) / (1 - m.delay), 0, 1));
        tx = m.ax * spec.speed * bell + tx * 0.2; tz = m.az * spec.speed * bell + tz * 0.2; rate = 18; m.t += dt;
        if (m.t >= m.dur) { p.shotMove = null; p.moveCd = 0.05; p.kindT = Math.max(p.kindT, spec.window); if (!p.charging) p.wasFire = false; }
      } else if (p.fade) {                                           // 페이드어웨이: 점프하며 뒤로 밀려남
        const f = p.fade, u = Math.min(1, f.t / FADE.dur), bell = Math.sin(Math.PI * u);
        tx = f.ax * FADE.speed * bell; tz = f.az * FADE.speed * bell; rate = 14; f.t += dt; p.jumpY = FADE.jump * bell;
        if (f.t >= FADE.dur) { p.fade = null; p.jumpY = 0; }
      } else if (p.move) {
        const mv = moveVelocity(p); tx = mv[0] + tx * 0.25; tz = mv[1] + tz * 0.25; rate = 18;
        p.move.t += dt;
        const mspec = MOVES[p.move.type];
        if (!p.move.ank && p.move.t >= mspec.ankleAt * p.move.dur) { p.move.ank = true; ankleCheck(s, i); }
        if (!p.move.sw && p.move.t >= p.move.dur * mspec.swAt) { p.move.sw = true; p.hand = -p.hand; }
        if (p.move.t >= p.move.dur) { p.move = null; p.moveCd = 0.08; }
      }
      const a = Math.min(1, rate * dt);
      p.vx += (tx - p.vx) * a; p.vz += (tz - p.vz) * a;
      p.x = clamp(p.x + p.vx * dt, C.COURT.xMin, C.COURT.xMax); p.z = clamp(p.z + p.vz * dt, C.COURT.zMin, C.COURT.zMax);
      // 슛 차지
      if (holding && c.fire && !p.charging && !p.wasFire && !p.layup) { p.charging = true; p.chargeT = 0; if (p.move) { p.move = null; } }
      if (p.charging) {
        if (!holding) p.charging = false;
        else if (c.fire) p.chargeT += dt / 0.9;
        else shoot(s, i, p.shotKind === "fade" && p.kindT > 0);
      }
    }
    p.wasFire = c.fire;
  }
  // 선수끼리 겹침 방지 (레이업 중인 선수는 밀리지 않고 수비를 민다)
  {
    const [a, d] = s.players, dx = d.x - a.x, dz = d.z - a.z, dist = Math.hypot(dx, dz), min = 0.8;
    if (dist < min && dist > 1e-6) {
      const push = min - dist, nx = dx / dist, nz = dz / dist;
      if (a.layup) { d.x += nx * push; d.z += nz * push; }
      else if (d.layup) { a.x -= nx * push; a.z -= nz * push; }
      else { a.x -= nx * push * 0.7; a.z -= nz * push * 0.7; d.x += nx * push * 0.3; d.z += nz * push * 0.3; }   // 몸싸움: 수비가 자리를 더 잘 지킴(공격이 더 많이 밀림)
    }
  }
  // --- 공 ---
  if (b.mode === "held") {
    const p = s.players[b.holder], [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw);
    const prev = b.dribPhase; b.dribPhase = (b.dribPhase + dt * 1.7) % 1;
    if (b.dribPhase < prev && !p.move) s.events.push({ type: "dribble" });
    let ox = 0.32 * p.hand, of_ = 0.55, y = 0.12 + 0.95 * Math.pow(Math.abs(Math.sin(Math.PI * b.dribPhase)), 0.8);
    if (p.charging) { ox = 0.1; of_ = 0.35; y = 1.7; }
    else if (p.shotMove && p.shotMove.t / p.shotMove.dur > p.shotMove.delay) { ox = 0.1; of_ = 0.35; y = 1.35; }   // 슛 자세로 공을 가슴 앞에
    b.x = p.x + rx * ox + fx * of_; b.z = p.z + rz * ox + fz * of_; b.y = y; b.vx = b.vy = b.vz = 0;
  } else {
    b.age += dt;
    let floor = false;
    for (let i = 0; i < 4; i++) { stepBall(s, dt / 4); if (b.y <= C.BALL_R + 1e-6) floor = true; }   // 서브스텝 중 바닥 접촉 감지(튕겨 올라가도 놓치지 않음)
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    if (s.phase === "live" && ((b.scored && b.y < C.RIM_Y - 0.6) || (b.age > 0.4 && floor) || (!b.scored && b.age > 0.5 && b.vy < 0 && b.y < C.RIM_Y - 0.4) || b.age > 2.5)) {   // 득점 후 네트를 빠져나오거나, 실패한 공이 림 아래로 떨어지거나, 바닥에 닿거나, 2.5초 지나면 공격 종료
      if (!b.scored && !b.blocked) s.events.push({ type: "miss", who: b.shooter });
      s.nextOff = s.mode === "alternate" ? (b.scored ? s.offense : 1 - s.offense) : 0;   // 득점하면 그 선수가 계속 공격, 실패/블락이면 수비가 공격권
      s.phase = "reset"; s.resetT = RESET_WAIT;
    }
  }
  // --- 진행 ---
  if (s.phase === "live" || s.phase === "reset") { if (b.mode === "held" || s.phase === "reset") s.timeLeft = Math.max(0, s.timeLeft - dt); }
  if (s.phase === "reset") {
    s.resetT -= dt;
    if (s.resetT <= 0) { if (s.timeLeft <= 0) { s.phase = "over"; s.events.push({ type: "over" }); } else setupPossession(s, s.nextOff ?? 0); }
  } else if (s.phase === "live" && s.timeLeft <= 0 && b.mode === "held") { s.phase = "over"; s.events.push({ type: "over" }); }
}
