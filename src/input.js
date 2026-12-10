// 키보드/마우스 → 명령. 이 파일만 바꾸면 게임패드/터치/온라인 입력으로 교체 가능.
import * as C from "./const.js";
const PMIN = -1.1, PMAX = 1.2;
export function createInput(canvas) {
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));   // (-π, π]로 감아서 끝없이 회전 가능
  const k = {}; let aim = 0, pitch = 0.12, mouse = false, rmouse = false;
  addEventListener("keydown", e => { k[e.code] = true; if (e.code === "Space") e.preventDefault(); });
  addEventListener("keyup", e => { k[e.code] = false; });
  addEventListener("mousedown", e => { if (e.button === 0) mouse = true; if (e.button === 2) rmouse = true; });
  addEventListener("mouseup", e => { if (e.button === 0) mouse = false; if (e.button === 2) rmouse = false; });
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  addEventListener("mousemove", e => {
    if (document.pointerLockElement !== canvas) return;
    aim = wrapA(aim + e.movementX * 0.002);
    pitch = Math.max(PMIN, Math.min(PMAX, pitch - e.movementY * 0.002));
  });
  const arrowAim = () => (aim = wrapA(aim + ((k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0)) * 1.6 * C.FIXED_DT));
  const arrowPitch = () => (pitch = Math.max(PMIN, Math.min(PMAX, pitch + ((k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0)) * 1.2 * C.FIXED_DT)));
  return {
    keys: k,
    reset() { aim = 0; pitch = 0.12; },
    setLook(a, p) { aim = a; pitch = p; },
    cmd() {
      return {
        mx: (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), mz: (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0),
        aim: arrowAim(), pitch: arrowPitch(),
        fire: mouse || !!k.Space, sprint: !!(k.ShiftLeft || k.ShiftRight),
        move: k.KeyQ ? 1 : k.KeyE ? 2 : k.KeyR ? 3 : 0,       // Q 크로스오버 / E 비하인드 백 / R 비트윈 더 레그
        layup: rmouse || !!k.KeyF,                             // 우클릭 또는 F: 레이업
        stepback: !!k.KeyZ,                                    // Z: 스텝백 (준비 동작 후 슛 타임)
        fade: !!k.KeyX,                                        // X: 페이드어웨이 (준비 동작 후 슛 타임)
        steal: mouse || !!k.Space,                             // 수비: 클릭/스페이스 = 스틸(손 뻗기)
        block: rmouse || !!k.KeyF                              // 수비: 우클릭/F = 블락 점프
      };
    }
  };
}
