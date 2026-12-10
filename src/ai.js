// AI: 수비(따라붙기/스틸/블락 점프) + 공격(드리블 기술, 레이업, 점프슛, 스텝백, 페이드어웨이).
// 사람과 같은 명령(cmd)만 만든다 → 온라인에서 상대 입력으로 그대로 교체 가능.
import * as C from "./const.js";
import { emptyCmd, idealPower, LAYUP, mulberry } from "./sim.js";

export function createAI(opts = {}) {
  return { hist: [], reaction: opts.reaction ?? 0.14, standOff: opts.standOff ?? 1.2, rnd: mulberry(opts.seed ?? 7), off: null, stealCd: 0, layBlock: false, layDecided: false, jmp: false, jmpDecided: false };
}
export function think(ai, s, idx, dt) { return s.offense === idx ? offense(ai, s, idx, dt) : defense(ai, s, idx, dt); }

function toLocal(me, dx, dz) {                       // 월드 벡터 → (오른쪽, 앞) 성분
  const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
  return [dx * rx + dz * rz, dx * fx + dz * fz];
}

// ---------------- 수비 ----------------
function defense(ai, s, idx, dt) {
  ai.off = null;
  const me = s.players[idx], foe = s.players[1 - idx], cmd = emptyCmd(), b = s.ball;
  ai.hist.push({ t: s.t, x: foe.x, z: foe.z });
  while (ai.hist.length > 2 && ai.hist[1].t <= s.t - ai.reaction) ai.hist.shift();
  const seen = ai.hist[0];                                           // reaction초 전의 상대 위치(드리블 기술에 속는 이유)
  let tx, tz, sprint = false;
  if (foe.layup) { tx = foe.layup.tx * 0.8; tz = foe.layup.tz - 0.5; sprint = true; }   // 레이업 → 림 아래로 달려가 블락 준비
  else {
    const gx = 0 - seen.x, gz = C.RIM_Z - seen.z, gl = Math.hypot(gx, gz) || 1;
    tx = seen.x + gx / gl * ai.standOff; tz = seen.z + gz / gl * ai.standOff;
  }
  const dx = tx - me.x, dz = tz - me.z, dist = Math.hypot(dx, dz);
  if (dist > 0.12) {
    const [mx, mz] = toLocal(me, dx / dist, dz / dist), k = Math.min(1, dist / 0.5);
    cmd.mx = mx * k; cmd.mz = mz * k; cmd.sprint = sprint || dist > 1.5;
  }
  const dd = Math.hypot(foe.x - me.x, foe.z - me.z), live = s.phase === "live";
  // 스틸 시도
  ai.stealCd -= dt;
  if (live && b.mode === "held" && b.holder === 1 - idx && dd < 1.1 && ai.stealCd <= 0 && !foe.move && !foe.layup && !foe.shotMove && ai.rnd() < 0.6 * dt) { cmd.steal = true; ai.stealCd = 1.3; }
  // 블락 점프: 레이업은 거의 항상, 점프슛은 가끔 (타이밍은 상대 동작 기준)
  const can = live && !me.block && me.blockCd <= 0 && me.stun <= 0;
  if (foe.layup) {
    if (!ai.layDecided) { ai.layDecided = true; ai.layBlock = ai.rnd() < 0.6; }
    if (ai.layBlock && can && dd < 3 && foe.layup.t > 0.18) { cmd.block = true; ai.layBlock = false; }
  } else ai.layDecided = false;
  if (foe.charging) {
    if (!ai.jmpDecided) { ai.jmpDecided = true; ai.jmp = ai.rnd() < 0.55; }
    if (ai.jmp && can && dd < 1.9 && foe.chargeT > 0.25) { cmd.block = true; ai.jmp = false; }
  } else ai.jmpDecided = false;
  return cmd;
}

// ---------------- 공격 ----------------
function newPlan(ai, me) {
  const r = ai.rnd(), type = r < 0.4 ? "layup" : r < 0.72 ? "mid" : "three";
  const dist = type === "layup" ? 3.3 : type === "mid" ? 5.2 : 7.1;
  const x = (ai.rnd() * 2 - 1) * (type === "layup" ? 1.4 : type === "mid" ? 3.2 : 4.5), zOff = Math.sqrt(Math.max(1, dist * dist - x * x));
  return { type, spot: [x, Math.max(C.COURT.zMin, C.RIM_Z - zOff)], t: 0, moveCd: 0.8 + ai.rnd(), pre: type === "layup" ? null : ai.rnd() < 0.35 ? "stepback" : ai.rnd() < 0.35 ? "fade" : null, preDone: false, target: null };
}
function offense(ai, s, idx, dt) {
  const me = s.players[idx], foe = s.players[1 - idx], cmd = emptyCmd(), b = s.ball;
  ai.stealCd = 0.5;
  if (s.phase !== "live") { ai.off = null; return cmd; }
  if (!(b.mode === "held" && b.holder === idx)) return cmd;            // 던진 뒤에는 대기
  const o = ai.off || (ai.off = newPlan(ai, me));
  o.t += dt; o.moveCd -= dt;
  if (o.t < 0.7) return cmd;                                           // 체크볼 직후 잠깐 대기
  const dRim = Math.hypot(me.x, C.RIM_Z - me.z), dd = Math.hypot(foe.x - me.x, foe.z - me.z);
  if (me.shotMove || me.layup || me.fade) return cmd;                   // 동작 중
  // 차지 중: 목표 파워에 도달하면 놓는다
  if (me.charging) {
    cmd.fire = me.chargeT < o.target;
    return cmd;
  }
  // 이동 + 드리블 기술로 수비 흔들기
  const dx = o.spot[0] - me.x, dz = o.spot[1] - me.z, dist = Math.hypot(dx, dz), arrived = dist < 0.4 || o.t > 6;
  if (!arrived) {
    const [mx, mz] = toLocal(me, dx / dist, dz / dist); cmd.mx = mx; cmd.mz = mz; cmd.sprint = dist > 3;
    const avail = [1, 2, 3].filter(k => k === 1 || me.used[k] < 1);                // 드리블 기술은 공격당 종류별 1회 → 남은 것 중에서 고름
    if (avail.length && dd < 2.4 && o.moveCd <= 0 && !me.move && ai.rnd() < 1.5 * dt) { cmd.move = avail[Math.floor(ai.rnd() * avail.length)]; o.moveCd = 1.0 + ai.rnd() * 1.2; }
    return cmd;
  }
  // 도착: 슛 실행
  if (o.type === "layup") {
    if (dRim <= LAYUP.maxDist && dRim >= LAYUP.minDist) cmd.layup = true;
    else { const [mx, mz] = toLocal(me, -me.x, C.RIM_Z - me.z); cmd.mx = mx; cmd.mz = mz; }
    return cmd;
  }
  if (o.pre && !o.preDone) { o.preDone = true; if (me.used[o.pre] < 1) { cmd[o.pre] = true; return cmd; } }    // 스텝백/페이드어웨이 준비 동작 → 끝나면 슛
  const ip = idealPower(s, idx);
  if (ip === null) { o.type = "layup"; o.spot = [0, C.RIM_Z - 3.3]; o.t = 0; return cmd; }   // 이 거리에선 못 던짐 → 안쪽으로
  o.target = Math.max(0.05, ip + (ai.rnd() - 0.5) * 0.04);                                  // 타이밍 오차 ±0.02
  cmd.fire = true;
  return cmd;
}
