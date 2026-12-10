// 순수 시뮬레이션 (렌더링/DOM 의존 없음). step(state, cmds, dt) 만으로 상태가 진행된다.
// cmds[i] = { mx, mz, aim, pitch, fire, sprint, move(0~3), layup }  ← 키보드/AI/온라인 상대 모두 같은 형태.
import * as C from "./const.js";

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const emptyCmd = () => ({ mx: 0, mz: 0, aim: 0, pitch: 0.12, fire: false, sprint: false, move: 0, layup: false });

// 드리블 기술: 1 크로스오버, 2 비하인드 백, 3 비트윈 더 레그
export const MOVES = {
  1: { name: "crossover", dur: 0.30, side: 4.2, fwd: 1.0, ankle: 0.55 },
  2: { name: "behind", dur: 0.45, side: 3.0, fwd: 2.2, ankle: 0.45 },
  3: { name: "between", dur: 0.38, side: 2.2, fwd: 3.0, ankle: 0.50 }
};
export const LAYUP = { dur: 0.8, release: 0.58, maxDist: 4.3, minDist: 1.0 };

const newPlayer = () => ({
  x: 0, z: 0, yaw: 0, pitch: 0.12, vx: 0, vz: 0, aim: 0,
  charging: false, chargeT: 0, wasFire: false,
  hand: 1, move: null, moveCd: 0, wasMove: 0,
  layup: null, wasLayup: false, jumpY: 0, stun: 0, release: 0
});

export function createState(seed = 1) {
  const s = {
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
  Object.assign(a, { x: 0, z: 5.8, vx: 0, vz: 0, charging: false, chargeT: 0, aim: 0, wasFire: false, move: null, layup: null, jumpY: 0, stun: 0, hand: 1, release: 0 });
  Object.assign(d, { x: 0, z: 7.3, vx: 0, vz: 0, charging: false, chargeT: 0, aim: 0, wasFire: false, move: null, layup: null, jumpY: 0, stun: 0, hand: 1, release: 0 });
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

function shoot(s, i) {
  const p = s.players[i], b = s.ball, d = s.players[1 - i];
  const pw = power(p.chargeT); let v = 5 + pw * 10;
  const rx = p.x + Math.sin(p.yaw) * 0.4, rz = p.z + Math.cos(p.yaw) * 0.4;
  let yaw = p.yaw, err = wrap(Math.atan2(0 - rx, C.RIM_Z - rz) - yaw);
  if (Math.abs(err) < 0.05) yaw += err * 0.7;                    // 약한 조준 보정
  const dx = d.x - p.x, dz = d.z - p.z, dd = Math.hypot(dx, dz);
  const front = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) > 0;
  const contest = front ? clamp(1 - (dd - 0.5) / 2, 0, 1) : 0;
  yaw += (s.rnd() - 0.5) * 0.07 * contest; v += (s.rnd() - 0.5) * 1.0 * contest;
  const th = clamp(p.pitch + C.ARC, 0.2, 1.45);
  Object.assign(b, {
    x: rx, y: C.RELEASE_Y, z: rz, mode: "flying", age: 0, scored: false, touched: false, spin: 0, shooter: i, kind: "shot",
    vx: Math.sin(yaw) * Math.cos(th) * v, vy: Math.sin(th) * v, vz: Math.cos(yaw) * Math.cos(th) * v,
    shotFrom: Math.hypot(rx, C.RIM_Z - rz)
  });
  p.charging = false; p.release = 0.5; s.events.push({ type: "shoot", contest });
}

// ---------- 드리블 기술 ----------
function startMove(s, i, type) {
  const p = s.players[i], d = s.players[1 - i], spec = MOVES[type];
  p.move = { type, t: 0, dur: spec.dur, sgn: -p.hand, sw: false };    // 새 손 쪽으로 이동
  s.events.push({ type: "move", move: type, who: i });
  // 수비수가 반대로 쏠려 있으면 발목 꺾기
  const [rx, rz] = rightOf(p.yaw), sx = rx * p.move.sgn, sz = rz * p.move.sgn;
  const dd = Math.hypot(d.x - p.x, d.z - p.z), dvs = d.vx * sx + d.vz * sz;
  const chance = spec.ankle * clamp(1.25 - dd / 2.0, 0, 1) * (dvs < 0.4 ? 1 : 0.35);
  if (dd < 2.2 && s.rnd() < chance) { d.stun = 0.8; s.events.push({ type: "ankle", who: 1 - i }); }
}
function moveVelocity(p) {
  const m = p.move, spec = MOVES[m.type], u = Math.min(1, m.t / m.dur), bell = Math.sin(Math.PI * u);
  const [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw), sg = m.sgn * spec.side * bell, fw = spec.fwd * bell;
  return [rx * sg + fx * fw, rz * sg + fz * fw];
}

// ---------- 레이업 ----------
function startLayup(s, i) {
  const p = s.players[i];
  p.layup = { t: 0, sx: p.x, sz: p.z, tx: p.x * 0.4, tz: C.RIM_Z - 0.95, released: false };
  p.move = null; p.charging = false;
}
function layupShot(s, i) {
  const p = s.players[i], b = s.ball, d = s.players[1 - i];
  const contest = contestOf(p, d, 0.4, 1.4), y0 = 1.9 + p.jumpY + 0.35;
  Object.assign(b, { x: p.x, y: y0, z: p.z + 0.3, mode: "flying", age: 0, scored: false, touched: false, spin: 0, shooter: i, kind: "layup", shotFrom: Math.hypot(p.x, C.RIM_Z - p.z) });
  p.release = 0.5;
  if (s.rnd() < 0.35 * contest) {                                  // 블락
    b.vx = (s.rnd() - 0.5) * 3; b.vy = 3; b.vz = -3.5; b.touched = true;
    s.events.push({ type: "block", who: 1 - i }); return;
  }
  const make = s.rnd() < 0.88 - 0.5 * contest, sg = s.rnd() < 0.5 ? -1 : 1;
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
    p.moveCd = Math.max(0, p.moveCd - dt); p.release = Math.max(0, p.release - dt); p.stun = Math.max(0, p.stun - dt);
    const holding = b.mode === "held" && b.holder === i && s.phase === "live";
    const dRim = Math.hypot(p.x, C.RIM_Z - p.z);
    // 락온: 공격은 골대, 수비는 상대를 바라봄. 마우스(aim)는 그 기준 ±AIM_LIMIT
    const base = i === s.offense ? Math.atan2(0 - p.x, C.RIM_Z - p.z) : Math.atan2(o.x - p.x, o.z - p.z);
    p.aim = p.layup ? 0 : clamp(c.aim, -C.AIM_LIMIT, C.AIM_LIMIT);
    p.yaw = base + p.aim; p.pitch = p.layup ? 0.5 : clamp(c.pitch, -1.1, 1.2);

    if (holding && c.layup && !p.wasLayup && !p.layup && !p.charging && dRim <= LAYUP.maxDist && dRim >= LAYUP.minDist) startLayup(s, i);
    p.wasLayup = !!c.layup;
    if (holding && c.move && c.move !== p.wasMove && MOVES[c.move] && !p.layup && !p.charging && !p.move && p.moveCd <= 0) startMove(s, i, c.move);
    p.wasMove = c.move || 0;

    if (!updateLayup(s, i, dt)) {
      const [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw);
      const ml = Math.hypot(c.mx, c.mz) || 1, k = Math.min(1, ml);
      const sp = (c.sprint ? 5.2 : 3.8) * (p.charging ? 0.3 : 1) * (s.phase === "reset" ? 0.2 : 1) * (p.stun > 0 ? 0.1 : 1);
      let tx = (rx * c.mx + fx * c.mz) / ml * sp * k, tz = (rz * c.mx + fz * c.mz) / ml * sp * k, rate = 10;
      if (p.move) {
        const mv = moveVelocity(p); tx = mv[0] + tx * 0.25; tz = mv[1] + tz * 0.25; rate = 18;
        p.move.t += dt;
        if (!p.move.sw && p.move.t >= p.move.dur * 0.5) { p.move.sw = true; p.hand = -p.hand; }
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
        else shoot(s, i);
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
      else { a.x -= nx * push / 2; a.z -= nz * push / 2; d.x += nx * push / 2; d.z += nz * push / 2; }
    }
  }
  // --- 공 ---
  if (b.mode === "held") {
    const p = s.players[b.holder], [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw);
    const prev = b.dribPhase; b.dribPhase = (b.dribPhase + dt * 1.7) % 1;
    if (b.dribPhase < prev && !p.move) s.events.push({ type: "dribble" });
    let ox = 0.32 * p.hand, of_ = 0.55, y = 0.12 + 0.95 * Math.pow(Math.abs(Math.sin(Math.PI * b.dribPhase)), 0.8);
    if (p.charging) { ox = 0.1; of_ = 0.35; y = 1.7; }
    b.x = p.x + rx * ox + fx * of_; b.z = p.z + rz * ox + fz * of_; b.y = y; b.vx = b.vy = b.vz = 0;
    s.stealCd -= dt;
    const d = s.players[1 - b.holder], dd = Math.hypot(d.x - p.x, d.z - p.z);
    if (s.phase === "live" && !p.charging && !p.move && !p.layup && d.stun <= 0 && dd < 0.95 && s.stealCd <= 0 && s.rnd() < 0.25 * dt) {
      s.events.push({ type: "steal" }); s.phase = "reset"; s.resetT = 0.9; b.mode = "loose"; b.vx = 0; b.vy = 2; b.vz = 0;
    }
  } else {
    b.age += dt;
    for (let i = 0; i < 4; i++) stepBall(s, dt / 4);
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    if (s.phase === "live" && ((b.age > 0.8 && b.y <= C.BALL_R + 0.02 && speed < 1.2) || b.age > 6)) {
      if (!b.scored) s.events.push({ type: "miss" });
      s.phase = "reset"; s.resetT = 0.6;
    }
  }
  // --- 진행 ---
  if (s.phase === "live" || s.phase === "reset") { if (b.mode === "held" || s.phase === "reset") s.timeLeft = Math.max(0, s.timeLeft - dt); }
  if (s.phase === "reset") {
    s.resetT -= dt;
    if (s.resetT <= 0) { if (s.timeLeft <= 0) { s.phase = "over"; s.events.push({ type: "over" }); } else setupPossession(s, 0); }
  } else if (s.phase === "live" && s.timeLeft <= 0 && b.mode === "held") { s.phase = "over"; s.events.push({ type: "over" }); }
}
