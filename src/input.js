// 키보드/마우스 → 명령. 이 파일만 바꾸면 게임패드/터치/온라인 입력으로 교체 가능.
import * as C from './const.js';
export function createInput(canvas) {
  const k = {}; let aim = 0, pitch = 0.12, mouse = false;
  addEventListener("keydown", e => { k[e.code] = true; if (e.code === "Space") e.preventDefault(); });
  addEventListener("keyup", e => { k[e.code] = false; });
  addEventListener("mousedown", e => { if (e.button === 0) mouse = true; });
  addEventListener("mouseup", e => { if (e.button === 0) mouse = false; });
  addEventListener("mousemove", e => {
    if (document.pointerLockElement !== canvas) return;
    aim = Math.max(-C.AIM_LIMIT, Math.min(C.AIM_LIMIT, aim + e.movementX * 0.002));
    pitch = Math.max(-0.5, Math.min(1.2, pitch - e.movementY * 0.002));
  });
  const arrows = () => (aim = Math.max(-C.AIM_LIMIT, Math.min(C.AIM_LIMIT, aim + ((k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0)) * 1.6 * C.FIXED_DT)));
  const pitchArrows = () => (pitch = Math.max(-0.5, Math.min(1.2, pitch + ((k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0)) * 1.2 * C.FIXED_DT)));
  return {
    keys: k,
    reset() { aim = 0; pitch = 0.12; },
    cmd() {
      return {
        mx: (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), mz: (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0),
        aim: arrows(), pitch: pitchArrows(),
        fire: mouse || !!k.Space, sprint: !!(k.ShiftLeft || k.ShiftRight)
      };
    }
  };
}
