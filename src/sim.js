// 순수 시뮬레이션 (렌더링/DOM 의존 없음). step(state, cmds, dt) 만으로 상태가 진행된다.
// cmds[i] = { mx, mz, aim, pitch, fire, sprint }  ← 키보드/AI/온라인 상대 모두 같은 형태.
import * as C from './const.js';

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const emptyCmd = () => ({ mx: 0, mz: 0, aim: 0, pitch: 0.12, fire: false, sprint: false });

export function createState(seed = 1) {
  const s = {
    t: 0, rnd: mulberry(seed), events: [],
    phase: "live",            // live | reset | over
    resetT: 0, timeLeft: C.GAME_TIME, score: [0, 0],
    offense: 0,               // 공격 중인 플레이어 index
    players: [0, 1].map(() => ({ x: 0, z: 0, yaw: 0, pitch: 0.12, vx: 0, vz: 0, charging: false, chargeT: 0, wasFire: false, aim: 0 })),
    ball: { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, mode: "held", holder: 0, age: 0, scored: false, touched: false, shotFrom: 0, spin: 0, dribPhase: 0, shooter: 0 },
    stealCd: 0
  };
  setupPossession(s, 0);
  return s;
}

export function setupPossession(s, off) {
  s.offense = off; s.phase = "live";
  const a = s.players[off], d = s.players[1 - off];
  Object.assign(a, { x: 0, z: 5.8, vx: 0, vz: 0, charging: false, chargeT: 0, aim: 0, wasFire: false });
  Object.assign(d, { x: 0, z: 7.3, vx: 0, vz: 0, charging: false, chargeT: 0, aim: 0, wasFire: false });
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

function shoot(s, i) {
  const p = s.players[i], b = s.ball, d = s.players[1 - i];
  const pw = power(p.chargeT); let v = 5 + pw * 10;
  const rx = p.x + Math.sin(p.yaw) * 0.4, rz = p.z + Math.cos(p.yaw) * 0.4;
  let yaw = p.yaw, err = wrap(Math.atan2(0 - rx, C.RIM_Z - rz) - yaw);
  if (Math.abs(err) < 0.05) yaw += err * 0.7;                    // 약한 조준 보정
  // 수비 압박: 앞쪽에 가까이 붙은 수비수일수록 오차 증가
  const dx = d.x - p.x, dz = d.z - p.z, dd = Math.hypot(dx, dz);
  const front = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) > 0;
  const contest = front ? clamp(1 - (dd - 0.5) / 2, 0, 1) : 0;
  yaw += (s.rnd() - 0.5) * 0.07 * contest; v += (s.rnd() - 0.5) * 1.0 * contest;
  const th = clamp(p.pitch + C.ARC, 0.2, 1.45);
  Object.assign(b, {
    x: rx, y: C.RELEASE_Y, z: rz, mode: "flying", age: 0, scored: false, touched: false, spin: 0, shooter: i,
    vx: Math.sin(yaw) * Math.cos(th) * v, vy: Math.sin(th) * v, vz: Math.cos(yaw) * Math.cos(th) * v,
    shotFrom: Math.hypot(rx, C.RIM_Z - rz)
  });
  p.charging = false; s.events.push({ type: "shoot", contest });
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
    const pts = b.shotFrom > C.THREE_PT ? 3 : 2;
    s.score[b.shooter] += pts;
    s.events.push({ type: "score", pts, swish: !b.touched, who: b.shooter });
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
    // 락온: 공격은 골대, 수비는 상대를 바라봄. 마우스(aim)는 그 기준 ±AIM_LIMIT
    const base = i === s.offense ? Math.atan2(0 - p.x, C.RIM_Z - p.z) : Math.atan2(o.x - p.x, o.z - p.z);
    p.aim = clamp(c.aim, -C.AIM_LIMIT, C.AIM_LIMIT);
    p.yaw = base + p.aim; p.pitch = clamp(c.pitch, -0.5, 1.2);
    const [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw);
    const ml = Math.hypot(c.mx, c.mz) || 1, k = Math.min(1, ml);
    const sp = (c.sprint ? 5.2 : 3.8) * (p.charging ? 0.3 : 1) * (s.phase === "reset" ? 0.2 : 1);
    const tx = (rx * c.mx + fx * c.mz) / ml * sp * k, tz = (rz * c.mx + fz * c.mz) / ml * sp * k;
    const a = Math.min(1, 10 * dt);
    p.vx += (tx - p.vx) * a; p.vz += (tz - p.vz) * a;
    p.x = clamp(p.x + p.vx * dt, C.COURT.xMin, C.COURT.xMax); p.z = clamp(p.z + p.vz * dt, C.COURT.zMin, C.COURT.zMax);
    // 슛 차지
    const holding = b.mode === "held" && b.holder === i && s.phase === "live";
    if (holding && c.fire && !p.charging && !p.wasFire) { p.charging = true; p.chargeT = 0; }
    if (p.charging) {
      if (!holding) p.charging = false;
      else if (c.fire) p.chargeT += dt / 0.9;
      else shoot(s, i);
    }
    p.wasFire = c.fire;
  }
  // 선수끼리 겹침 방지
  {
    const [a, d] = s.players, dx = d.x - a.x, dz = d.z - a.z, dist = Math.hypot(dx, dz), min = 0.8;
    if (dist < min && dist > 1e-6) { const push = (min - dist) / 2, nx = dx / dist, nz = dz / dist; a.x -= nx * push; a.z -= nz * push; d.x += nx * push; d.z += nz * push; }
  }
  // --- 공 ---
  if (b.mode === "held") {
    const p = s.players[b.holder], [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw);
    const prev = b.dribPhase; b.dribPhase = (b.dribPhase + dt * 1.7) % 1;
    if (b.dribPhase < prev) s.events.push({ type: "dribble" });
    let ox = 0.32, of_ = 0.55, y = 0.12 + 0.95 * Math.pow(Math.abs(Math.sin(Math.PI * b.dribPhase)), 0.8);
    if (p.charging) { ox = 0.1; of_ = 0.35; y = 1.7; }
    b.x = p.x + rx * ox + fx * of_; b.z = p.z + rz * ox + fz * of_; b.y = y; b.vx = b.vy = b.vz = 0;
    // 스틸 (플레이어 0이 공격일 때 AI 수비가 노림)
    s.stealCd -= dt;
    const d = s.players[1 - b.holder], dd = Math.hypot(d.x - p.x, d.z - p.z);
    if (s.phase === "live" && !p.charging && dd < 0.95 && s.stealCd <= 0 && s.rnd() < 0.25 * dt) {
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
