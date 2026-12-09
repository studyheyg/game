// AI 수비: 상대(공격자)와 골대 사이에 서서 따라붙는다. 반응 지연으로 드리블 속임수가 통하게 만들 예정.
import * as C from './const.js';
import { emptyCmd } from './sim.js';

export function createAI(opts = {}) {
  return { hist: [], reaction: opts.reaction ?? 0.22, standOff: opts.standOff ?? 1.3 };
}
export function think(ai, s, idx, dt) {
  const me = s.players[idx], foe = s.players[1 - idx], cmd = emptyCmd();
  ai.hist.push({ t: s.t, x: foe.x, z: foe.z });
  while (ai.hist.length > 2 && ai.hist[1].t <= s.t - ai.reaction) ai.hist.shift();
  const seen = ai.hist[0];                                         // reaction초 전의 상대 위치
  if (s.offense === idx) return cmd;                               // (공격 AI는 이후 단계에서)
  const gx = 0 - seen.x, gz = C.RIM_Z - seen.z, gl = Math.hypot(gx, gz) || 1;
  const tx = seen.x + gx / gl * ai.standOff, tz = seen.z + gz / gl * ai.standOff;
  const dx = tx - me.x, dz = tz - me.z, dist = Math.hypot(dx, dz);
  if (dist > 0.12) {
    const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
    const k = Math.min(1, dist / 0.5);
    cmd.mx = (dx * rx + dz * rz) / dist * k; cmd.mz = (dx * fx + dz * fz) / dist * k;
    cmd.sprint = dist > 1.5;
  }
  return cmd;
}
